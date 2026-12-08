import UIKit
import Metal
import MetalKit
import CoreMotion
import ARKit
import GameController
import ImageIO
import simd
import Capacitor

// (native part 6) The native view: a trial of GEO-VR's headset view drawn by the app's own Swift code, beside the web
// page's view, so the two can be compared on the same phone (Brian, 8 Dec 2026: "can we make it in swift and run it").
// It draws the same places as the page (the terrain demo's list, the same Terrarium height tiles), the same way the
// page's table view does (a 1.4 m model 1.15 m in front, heights x 1.5, 257 x 257 points, 80 degree eyes, 64 mm
// apart, side by side for a Cardboard viewer), with Apple's Metal straight on the graphics chip, the head's turn from
// ARKit (camera and motion sensors, with the head's position in metres, as the page uses) or the motion sensors alone
// (CoreMotion, no camera; D-pad up switches) and the Xbox controller through GameController. Its readout counts
// pictures a second, late pictures, the worst gap, chip and processor time per picture, and the phone's heat and
// battery, and the page shows the same figures when it is closed (src/native-view.js).
//
// Controller: left stick moves, right stick turns (left and right) and zooms (up and down) the table; A stands at the
// middle of the table at full size, B goes back to the table (and from the table closes); D-pad left and right step
// through the places; X switches 60 and 120 pictures a second; Y switches full and two-thirds sharpness; pressing the
// left stick faces the view forward again; D-pad up switches the head between ARKit and the motion sensors alone; Menu
// closes. In standing, RT rises and LT sinks. RB is never used. Without a
// controller: a double tap closes, a single tap faces forward.

@objc(NativeViewPlugin)
public class NativeViewPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NativeViewPlugin"
    public let jsName = "NativeView"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
                                                   CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise)]
    private var showing = false

    @objc func available(_ call: CAPPluginCall) {
        call.resolve(["metal": MTLCreateSystemDefaultDevice() != nil])
    }

    // places: names, tiles ("z/x0-x1/y0-y1"), sizes (metres across); start: which one first
    @objc func open(_ call: CAPPluginCall) {
        let names = call.getArray("names", String.self) ?? []
        let tiles = call.getArray("tiles", String.self) ?? []
        let sizes = call.getArray("sizes", Double.self) ?? []
        var places: [NativePlace] = []
        for i in 0..<min(names.count, min(tiles.count, sizes.count)) {
            if let p = NativePlace(name: names[i], tiles: tiles[i], size: sizes[i]) { places.append(p) }
        }
        let start = max(0, min(call.getInt("start", 0), places.count - 1))
        DispatchQueue.main.async {
            guard !places.isEmpty else { call.reject("No places to show."); return }
            guard !self.showing else { call.reject("The native view is already open."); return }
            guard let device = MTLCreateSystemDefaultDevice() else { call.reject("This phone has no Metal graphics chip."); return }
            guard let host = self.bridge?.viewController else { call.reject("No screen to show the native view on."); return }
            let vc = NativeViewController(device: device, places: places, start: start)
            vc.onClose = { [weak self] result in self?.showing = false; call.resolve(result) }
            vc.modalPresentationStyle = .fullScreen
            self.showing = true
            host.present(vc, animated: true)
        }
    }
}

struct NativePlace {
    let name: String, z: Int, x0: Int, x1: Int, y0: Int, y1: Int, size: Double
    init?(name: String, tiles: String, size: Double) {
        let p = tiles.split(separator: "/")
        guard p.count == 3, let z = Int(p[0]) else { return nil }
        let xs = p[1].split(separator: "-").compactMap { Int($0) }, ys = p[2].split(separator: "-").compactMap { Int($0) }
        guard xs.count == 2, ys.count == 2, xs[1] >= xs[0], ys[1] >= ys[0], xs[1] - xs[0] < 4, ys[1] - ys[0] < 4, size > 0 else { return nil }
        self.name = name; self.z = z; x0 = xs[0]; x1 = xs[1]; y0 = ys[0]; y1 = ys[1]; self.size = size
    }
}

// what the graphics chip is handed for each eye (the same layout as the Metal struct U below)
struct NativeUniforms {
    var mvp: simd_float4x4
    var normal: simd_float4x4
    var sun: simd_float4
    var fogColour: simd_float4
    var fogRange: simd_float4
}

struct NativeTerrain {
    let vbuf: MTLBuffer, ibuf: MTLBuffer, count: Int, n: Int
    let heights: [Float], size: Float, low: Float, high: Float
    // the ground's height at x, z (metres from the middle), the nearest point of the grid
    func ground(_ x: Float, _ z: Float) -> Float {
        let i = max(0, min(n - 1, Int(((x / size) + 0.5) * Float(n - 1) + 0.5)))
        let j = max(0, min(n - 1, Int(((z / size) + 0.5) * Float(n - 1) + 0.5)))
        return heights[j * n + i]
    }
}

// The terrain from its tiles, made off the main thread (kept outside the view's class, which runs on the main thread).
enum NativeTerrainMaker {
    // a Terrarium tile's heights in metres: red x 256 + green + blue / 256 - 32768
    static func heights(_ data: Data) -> [Float]? {
        guard let src = CGImageSourceCreateWithData(data as CFData, nil), let cg = CGImageSourceCreateImageAtIndex(src, 0, nil) else { return nil }
        let w = cg.width, h = cg.height
        guard w == 256, h == 256 else { return nil }
        var out = [Float](repeating: 0, count: w * h)
        // straight from the decoded bytes when they are plain 8-bit RGB(A), so no colour matching can change them
        if cg.bitsPerComponent == 8, cg.bitsPerPixel == 24 || cg.bitsPerPixel == 32, let cf = cg.dataProvider?.data, let b = CFDataGetBytePtr(cf) {
            let bpp = cg.bitsPerPixel / 8, row = cg.bytesPerRow
            let a = cg.alphaInfo
            let first = a == .first || a == .premultipliedFirst || a == .noneSkipFirst
            let little = cg.byteOrderInfo == .order32Little
            var r = 0, g = 1, bl = 2
            if bpp == 4 {
                if little { if first { (r, g, bl) = (2, 1, 0) } else { (r, g, bl) = (3, 2, 1) } }
                else if first { (r, g, bl) = (1, 2, 3) }
            }
            for y in 0..<h { for x in 0..<w {
                let o = y * row + x * bpp
                out[y * w + x] = Float(b[o + r]) * 256 + Float(b[o + g]) + Float(b[o + bl]) / 256 - 32768
            } }
            return out
        }
        // otherwise drawn into plain RGBA (a palette PNG, say)
        var px = [UInt8](repeating: 0, count: w * h * 4)
        guard let space = CGColorSpace(name: CGColorSpace.sRGB),
              let ctx = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: space,
                                  bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
        ctx.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
        for i in 0..<(w * h) { out[i] = Float(px[i * 4]) * 256 + Float(px[i * 4 + 1]) + Float(px[i * 4 + 2]) / 256 - 32768 }
        return out
    }

    static func build(_ device: MTLDevice, _ tiles: [(Int, Int, [Float])], cols: Int, rows: Int, size: Float, n: Int) -> NativeTerrain? {
        let W = cols * 256, H = rows * 256
        var all = [Float](repeating: 0, count: W * H)
        for (i, j, h) in tiles { for y in 0..<256 { for x in 0..<256 { all[(j * 256 + y) * W + i * 256 + x] = h[y * 256 + x] } } }
        var hs = [Float](repeating: 0, count: n * n), low = Float.greatestFiniteMagnitude, high = -Float.greatestFiniteMagnitude
        for j in 0..<n { for i in 0..<n {
            let x = min(W - 1, i * W / (n - 1)), y = min(H - 1, j * H / (n - 1))
            let v = all[y * W + x]; hs[j * n + i] = v; low = min(low, v); high = max(high, v)
        } }
        let span = max(1, high - low), step = size / Float(n - 1)
        var verts = [simd_float4](repeating: .zero, count: n * n * 2)
        for j in 0..<n { for i in 0..<n {
            let k = j * n + i
            let hl = hs[j * n + max(0, i - 1)], hr = hs[j * n + min(n - 1, i + 1)]
            let hu = hs[max(0, j - 1) * n + i], hd = hs[min(n - 1, j + 1) * n + i]
            let nrm = simd_normalize(simd_float3((hl - hr) / (2 * step), 1, (hu - hd) / (2 * step)))
            verts[k * 2] = simd_float4((Float(i) / Float(n - 1) - 0.5) * size, hs[k], (Float(j) / Float(n - 1) - 0.5) * size, (hs[k] - low) / span)
            verts[k * 2 + 1] = simd_float4(nrm, 0)
        } }
        var idx = [UInt32](); idx.reserveCapacity((n - 1) * (n - 1) * 6)
        for j in 0..<(n - 1) { for i in 0..<(n - 1) {
            let a = UInt32(j * n + i), b = a + 1, c = a + UInt32(n), d = c + 1
            idx.append(contentsOf: [a, c, b, b, c, d])
        } }
        guard let vb = device.makeBuffer(bytes: verts, length: verts.count * MemoryLayout<simd_float4>.stride, options: .storageModeShared),
              let ib = device.makeBuffer(bytes: idx, length: idx.count * MemoryLayout<UInt32>.stride, options: .storageModeShared) else { return nil }
        return NativeTerrain(vbuf: vb, ibuf: ib, count: idx.count, n: n, heights: hs, size: size, low: low, high: high)
    }
}

// Counts the graphics chip's time per picture; its answers come on another thread.
final class NativeGpuClock {
    private let lock = NSLock(); private var sum: Double = 0, n = 0
    func add(_ g: Double) { lock.lock(); sum += g; n += 1; lock.unlock() }
    var ms: Double { lock.lock(); defer { lock.unlock() }; return n > 0 ? sum / Double(n) * 1000 : 0 }
}

// When each picture actually reached the screen (the drawable's presented time), counted on the thread that hears it.
// A gap over 1.5 pictures' time is a late picture; a picture never shown (presented time 0) is a dropped one. This is
// the screen's own clock, so it does not wobble the way the start of each drawing does.
// The motion sensors' recent readings (100 a second), kept with their times so ARKit's older picture-based answer can be
// matched to the gyro reading taken at the same moment.
final class NativeMotionRing {
    struct Sample { let t: Double; let q: simd_quatf; let w: simd_float3 }
    private let lock = NSLock(); private var buf: [Sample] = []
    func add(_ m: CMDeviceMotion) {
        let a = m.attitude.quaternion, r = m.rotationRate
        let s = Sample(t: m.timestamp, q: simd_quatf(ix: Float(a.x), iy: Float(a.y), iz: Float(a.z), r: Float(a.w)), w: simd_float3(Float(r.x), Float(r.y), Float(r.z)))
        lock.lock(); buf.append(s); if buf.count > 64 { buf.removeFirst(buf.count - 64) }; lock.unlock()
    }
    var latest: Sample? { lock.lock(); defer { lock.unlock() }; return buf.last }
    func near(_ t: Double) -> Sample? {
        lock.lock(); defer { lock.unlock() }
        return buf.min(by: { abs($0.t - t) < abs($1.t - t) })
    }
}

final class NativeShownClock {
    private let lock = NSLock(); private var last: Double = 0
    private(set) var shown = 0, late = 0, dropped = 0, worst: Double = 0
    func add(_ t: Double, frame: Double) {
        lock.lock(); defer { lock.unlock() }
        if t <= 0 { dropped += 1; return }
        if last > 0 { let gap = t - last; worst = max(worst, gap); if gap > 1.5 * frame { late += 1 } }
        last = t; shown += 1
    }
    func read() -> (shown: Int, late: Int, dropped: Int, worst: Double) { lock.lock(); defer { lock.unlock() }; return (shown, late, dropped, worst) }
}

final class NativeViewController: UIViewController, MTKViewDelegate {
    var onClose: (([String: Any]) -> Void)?
    private let device: MTLDevice
    private let queue: MTLCommandQueue?
    private var pipeline: MTLRenderPipelineState?
    private var depthState: MTLDepthStencilState?
    private var mtk: MTKView!
    private let places: [NativePlace]
    private var placeIdx: Int
    private var terrain: NativeTerrain?
    private var loadingIdx = -1
    private let motion = CMMotionManager()
    private var labels: [UILabel] = []
    private var shaderErr = ""

    // the page's own table and eyes (src/draw-worker.js), so the two views can be compared
    private let N = 257, tableW: Float = 1.4, tableEx: Float = 1.5, eyeH: Float = 1.6, eyeSep: Float = 0.064, fovY: Float = 80
    private let tableAt = simd_float3(0, -0.62, -1.15)
    private var standing = false
    private var tv = (yaw: Float(0), zoom: Float(1), cx: Float(0), cz: Float(0))
    private var stand = simd_float3(0, 0, 0) // x, z in the terrain's metres; y = height above the ground (over eye height)
    private var heading0: Float = 0, needCentre = true
    private var target = 60, sharp: CGFloat = 1
    private var orientation: UIInterfaceOrientation = .landscapeRight, orientationLocked = false
    // (app 7) the head from ARKit, as the page's view does: turn and position in metres, the camera picture unused
    private let ar = ARSession()
    // (app 7) head modes, D-pad up cycles: 0 ARKit for place + gyro for turn, read at the last moment and guessed 25 ms
    // ahead; 1 ARKit alone; 2 the motion sensors alone (no camera)
    private var headMode = ARWorldTrackingConfiguration.isSupported ? 0 : 2, arRunning = false
    private var useAR: Bool { headMode != 2 }
    private let ring = NativeMotionRing(), motionQ = OperationQueue()
    private var arToMotion: simd_float3x3? = nil, modeSecs = [0, 0, 0], fusedFrames = 0, leadSum: Double = 0
    private let leadAhead = 0.025
    private var arOrigin = simd_float3.zero, headPos = simd_float3.zero, lastPos: simd_float3?
    private var arLastTs: TimeInterval = 0, arFrames = 0, arNormal = 0, arOther = 0, arSecs = 0, motionSecs = 0, moved: Float = 0, headSwitches = 0

    // what the readout and the page's result count
    private var openedAt = CACurrentMediaTime(), lastFrame: CFTimeInterval = 0, frames = 0, late = 0, worst: Double = 0
    private var secFrames = 0, secStart = CACurrentMediaTime(), lowestSec: Double = 999, lastSecFps: Double = 0
    private let gpu = NativeGpuClock()
    private let shownClock = NativeShownClock()
    private var cpuSum: Double = 0, cpuN = 0
    private var heat: [String: Int] = [:], heatWas = "", heatChanges = 0, b0: Float = -1, b1: Float = -1, lowPower = false
    private var loads: [String] = [], errs: [String] = [], stands = 0, placeSteps = 0, recentres = 0, padName = ""
    private var prev: [String: Bool] = [:]
    private var tick: Timer?

    init(device: MTLDevice, places: [NativePlace], start: Int) {
        self.device = device; queue = device.makeCommandQueue(); self.places = places; placeIdx = start
        super.init(nibName: nil, bundle: nil)
    }
    required init?(coder: NSCoder) { fatalError("not used") }

    // (app 7) locked to the way round the view opened: looking down at the ground could make iOS turn the picture 180
    // degrees mid-look (Brian, 8 Dec: "sometimes we flipped the camera view on the surface")
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        guard orientationLocked else { return .landscape }
        return orientation == .landscapeLeft ? .landscapeLeft : .landscapeRight
    }
    override var preferredInterfaceOrientationForPresentation: UIInterfaceOrientation { .landscapeRight }
    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        mtk = MTKView(frame: view.bounds, device: device)
        mtk.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        mtk.colorPixelFormat = .bgra8Unorm
        mtk.depthStencilPixelFormat = .depth32Float
        mtk.clearColor = MTLClearColor(red: 0x22 / 255.0, green: 0x1c / 255.0, blue: 0x17 / 255.0, alpha: 1)
        mtk.preferredFramesPerSecond = target
        mtk.autoResizeDrawable = false
        mtk.delegate = self
        view.addSubview(mtk)
        for _ in 0..<2 {
            let l = UILabel()
            l.font = .monospacedDigitSystemFont(ofSize: 11, weight: .semibold)
            l.textColor = UIColor(white: 0.94, alpha: 0.9); l.textAlignment = .center; l.numberOfLines = 3
            view.addSubview(l); labels.append(l)
        }
        let two = UITapGestureRecognizer(target: self, action: #selector(doubleTap)); two.numberOfTapsRequired = 2
        let one = UITapGestureRecognizer(target: self, action: #selector(singleTap)); one.require(toFail: two)
        view.addGestureRecognizer(two); view.addGestureRecognizer(one)
        makePipeline()
        let dev = UIDevice.current
        dev.isBatteryMonitoringEnabled = true
        b0 = dev.batteryLevel; b1 = b0
        if motion.isDeviceMotionAvailable {
            motion.deviceMotionUpdateInterval = 1.0 / 100
            let r = ring
            motion.startDeviceMotionUpdates(using: .xArbitraryZVertical, to: motionQ) { m, _ in if let m = m { r.add(m) } }
        }
        if useAR { startAR() }
        load(placeIdx)
        setLabels("Loading " + places[placeIdx].name + "\nA stand · B back · D-pad place · X 60/120 · Menu close")
        tick = Timer.scheduledTimer(timeInterval: 1, target: self, selector: #selector(everySecond), userInfo: nil, repeats: true)
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        UIApplication.shared.isIdleTimerDisabled = true // the page's controller lets it go when its view is covered
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        sizeDrawable()
        let w = view.bounds.width / 2, h = view.bounds.height
        for (i, l) in labels.enumerated() { l.frame = CGRect(x: CGFloat(i) * w + w * 0.2, y: h * 0.70, width: w * 0.6, height: 48) }
        if !orientationLocked, let o = view.window?.windowScene?.interfaceOrientation, o.isLandscape {
            orientation = o; orientationLocked = true; setNeedsUpdateOfSupportedInterfaceOrientations()
        }
    }

    private func sizeDrawable() {
        guard let m = mtk else { return }
        let s = view.traitCollection.displayScale * sharp
        m.drawableSize = CGSize(width: (view.bounds.width * s).rounded(), height: (view.bounds.height * s).rounded())
    }

    private func setLabels(_ t: String) { for l in labels { l.text = t } }

    @objc private func doubleTap() { close() }
    @objc private func singleTap() { needCentre = true; recentres += 1 }

    private func close() {
        guard onClose != nil else { return }
        tick?.invalidate(); tick = nil
        motion.stopDeviceMotionUpdates()
        ar.pause(); arRunning = false
        mtk.isPaused = true
        let r = result()
        let done = onClose; onClose = nil
        dismiss(animated: true) { done?(r) }
    }

    // ---------- the terrain: 9 Terrarium tiles, stitched, made into a 257 x 257 grid ----------

    private func load(_ idx: Int) {
        loadingIdx = idx
        let p = places[idx], t0 = CACurrentMediaTime()
        var urls: [(URL, Int, Int)] = []
        for y in p.y0...p.y1 { for x in p.x0...p.x1 {
            if let u = URL(string: "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/\(p.z)/\(x)/\(y).png") { urls.append((u, x - p.x0, y - p.y0)) }
        } }
        let cols = p.x1 - p.x0 + 1, rows = p.y1 - p.y0 + 1
        let group = DispatchGroup(), got = NSLock()
        var tiles: [(Int, Int, [Float])] = [], failed = ""
        for (u, i, j) in urls {
            group.enter()
            URLSession.shared.dataTask(with: u) { data, resp, err in
                defer { group.leave() }
                let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
                guard let d = data, code == 200, let h = NativeTerrainMaker.heights(d) else {
                    got.lock(); failed = err?.localizedDescription ?? "a tile answered \(code)"; got.unlock(); return
                }
                got.lock(); tiles.append((i, j, h)); got.unlock()
            }.resume()
        }
        let device = self.device, n = N
        group.notify(queue: .global(qos: .userInitiated)) { [weak self] in
            let mesh = tiles.count == urls.count ? NativeTerrainMaker.build(device, tiles, cols: cols, rows: rows, size: Float(p.size), n: n) : nil
            let ms = Int((CACurrentMediaTime() - t0) * 1000)
            DispatchQueue.main.async {
                guard let self = self, self.loadingIdx == idx else { return } // a newer place was asked for meanwhile
                if let m = mesh {
                    self.terrain = m; self.placeIdx = idx; self.tv = (0, 1, 0, 0); self.stand = .zero
                    self.loads.append("\(p.name) \(ms) ms")
                } else {
                    self.errs.append("\(p.name): \(failed.isEmpty ? "the heights could not be read" : failed)")
                    self.setLabels(p.name + " could not load:\n" + (failed.isEmpty ? "the heights could not be read" : failed))
                }
            }
        }
    }

    // ---------- the graphics chip's program (made from text when the view opens, so the project needs no .metal file) ----------

    private static let shader = """
    #include <metal_stdlib>
    using namespace metal;
    struct U { float4x4 mvp; float4x4 normal; float4 sun; float4 fogColour; float4 fogRange; };
    struct O { float4 pos [[position]]; float3 n; float h; float d; };
    vertex O vmain(const device float4* v [[buffer(0)]], constant U& u [[buffer(1)]], uint id [[vertex_id]]) {
        float4 p = v[id * 2]; float4 n = v[id * 2 + 1];
        O o; o.pos = u.mvp * float4(p.xyz, 1.0); o.n = (u.normal * float4(n.xyz, 0.0)).xyz; o.h = p.w; o.d = o.pos.w; return o;
    }
    fragment float4 fmain(O i [[stage_in]], constant U& u [[buffer(1)]]) {
        float3 c0 = float3(0.33, 0.38, 0.24), c1 = float3(0.56, 0.48, 0.34), c2 = float3(0.74, 0.60, 0.44), c3 = float3(0.95, 0.94, 0.92);
        float h = i.h;
        float3 c = h < 0.45 ? mix(c0, c1, h / 0.45) : (h < 0.85 ? mix(c1, c2, (h - 0.45) / 0.4) : mix(c2, c3, (h - 0.85) / 0.15));
        float l = max(dot(normalize(i.n), u.sun.xyz), 0.0) * 0.85 + 0.22;
        float f = clamp((i.d - u.fogRange.x) / max(u.fogRange.y - u.fogRange.x, 1.0), 0.0, 1.0);
        return float4(mix(c * l, u.fogColour.rgb, f), 1.0);
    }
    """

    private func makePipeline() {
        do {
            let lib = try device.makeLibrary(source: Self.shader, options: nil)
            let d = MTLRenderPipelineDescriptor()
            d.vertexFunction = lib.makeFunction(name: "vmain")
            d.fragmentFunction = lib.makeFunction(name: "fmain")
            d.colorAttachments[0].pixelFormat = .bgra8Unorm
            d.depthAttachmentPixelFormat = .depth32Float
            pipeline = try device.makeRenderPipelineState(descriptor: d)
        } catch { shaderErr = error.localizedDescription; errs.append("the drawing program: " + shaderErr) }
        let ds = MTLDepthStencilDescriptor(); ds.depthCompareFunction = .less; ds.isDepthWriteEnabled = true
        depthState = device.makeDepthStencilState(descriptor: ds)
    }

    // ---------- the head: the phone's turn from CoreMotion, as seen through a Cardboard viewer held sideways ----------

    private func startAR() {
        guard ARWorldTrackingConfiguration.isSupported, !arRunning else { return }
        let c = ARWorldTrackingConfiguration()
        c.worldAlignment = .gravity
        c.isLightEstimationEnabled = false
        // the smallest camera picture ARKit offers at 60 a second, 1280 or more across, as the page's ARKit uses
        if let f = ARWorldTrackingConfiguration.supportedVideoFormats
            .filter({ $0.framesPerSecond == 60 && $0.imageResolution.width >= 1280 })
            .min(by: { $0.imageResolution.width * $0.imageResolution.height < $1.imageResolution.width * $1.imageResolution.height }) { c.videoFormat = f }
        ar.run(c, options: [.resetTracking])
        arRunning = true; lastPos = nil
    }

    // columns: the eyes' right, up and back, in the view's world (y up, north-ish -z); headPos: the head's place in
    // metres from where it was when the view last faced forward (ARKit only; zero with the motion sensors alone)
    private func headBasis() -> simd_float3x3 {
        var raw: simd_float3x3? = nil, pos = simd_float3.zero
        // the eyes' axes in the phone's own axes (x across the screen held upright, y up it, z out of it)
        let eyes: simd_float3x3 = orientation == .landscapeLeft
            ? simd_float3x3(columns: (simd_float3(0, 1, 0), simd_float3(-1, 0, 0), simd_float3(0, 0, 1)))
            : simd_float3x3(columns: (simd_float3(0, -1, 0), simd_float3(1, 0, 0), simd_float3(0, 0, 1)))
        if useAR, let f = ar.currentFrame {
            let cam = f.camera
            var fresh = false
            if f.timestamp != arLastTs {
                arLastTs = f.timestamp; arFrames += 1; fresh = true
                if case .normal = cam.trackingState { arNormal += 1 } else { arOther += 1 }
            }
            if case .notAvailable = cam.trackingState {} else {
                let m = cam.transform
                let cx = simd_float3(m.columns.0.x, m.columns.0.y, m.columns.0.z), cy = simd_float3(m.columns.1.x, m.columns.1.y, m.columns.1.z)
                let cz = simd_float3(m.columns.2.x, m.columns.2.y, m.columns.2.z)
                // ARKit's camera axes are those of the phone held with its home side to the right (landscape right):
                // the same as the eyes there; turned half round for landscape left
                raw = orientation == .landscapeLeft ? simd_float3x3(columns: (-cx, -cy, cz)) : simd_float3x3(columns: (cx, cy, cz))
                pos = simd_float3(m.columns.3.x, m.columns.3.y, m.columns.3.z)
                // (mode 0) ARKit's answer is about a camera picture old; the gyro's newest reading is fresher. Each new
                // ARKit picture ties the gyro's frame to ARKit's world (the phone's turn in ARKit's world, times the
                // gyro's reading at that same moment, turned back), and every drawing then takes the gyro's newest
                // reading through that tie, guessed ahead by its turning speed to when the picture will show.
                if headMode == 0 {
                    if fresh || arToMotion == nil, let then = ring.near(f.timestamp), abs(then.t - f.timestamp) < 0.05 {
                        arToMotion = (raw! * eyes.transpose) * simd_float3x3(then.q).transpose
                    }
                    if let tie = arToMotion, let now = ring.latest {
                        let lead = min(0.06, max(0, CACurrentMediaTime() - now.t + leadAhead))
                        let speed = simd_length(now.w)
                        var dev = simd_float3x3(now.q)
                        if speed > 1e-4 { dev = dev * simd_float3x3(simd_quatf(angle: speed * Float(lead), axis: now.w / speed)) }
                        raw = tie * dev * eyes
                        fusedFrames += 1; leadSum += lead
                    }
                }
                if let lp = lastPos { moved += simd_length(pos - lp) }
                lastPos = pos
            }
        }
        if raw == nil {
            guard let now = ring.latest else { return matrix_identity_float3x3 }
            let dev = simd_float3x3(now.q) // the phone's axes in CoreMotion's frame (z up)
            // CoreMotion (x, y, z up) to the view's world (x, y up, z = -y)
            let toWorld = simd_float3x3(columns: (simd_float3(1, 0, 0), simd_float3(0, 0, -1), simd_float3(0, 1, 0)))
            raw = toWorld * dev * eyes
        }
        var b = raw!
        if needCentre { let f = -b.columns.2; heading0 = atan2(f.x, -f.z); arOrigin = pos; needCentre = false }
        let c = cos(heading0), s = sin(heading0)
        let turn = simd_float3x3(columns: (simd_float3(c, 0, -s), simd_float3(0, 1, 0), simd_float3(s, 0, c)))
        b = turn * b
        headPos = useAR ? turn * (pos - arOrigin) : .zero
        return b
    }

    private static func perspective(_ fovY: Float, _ aspect: Float, _ near: Float, _ far: Float) -> simd_float4x4 {
        let y = 1 / tan(fovY * .pi / 360), x = y / aspect, z = far / (near - far)
        return simd_float4x4(columns: (simd_float4(x, 0, 0, 0), simd_float4(0, y, 0, 0), simd_float4(0, 0, z, -1), simd_float4(0, 0, z * near, 0)))
    }
    private static func translate(_ t: simd_float3) -> simd_float4x4 {
        var m = matrix_identity_float4x4; m.columns.3 = simd_float4(t, 1); return m
    }
    private static func scale(_ s: simd_float3) -> simd_float4x4 {
        simd_float4x4(diagonal: simd_float4(s, 1))
    }
    private static func yaw(_ a: Float) -> simd_float4x4 {
        let c = cos(a), s = sin(a)
        return simd_float4x4(columns: (simd_float4(c, 0, -s, 0), simd_float4(0, 1, 0, 0), simd_float4(s, 0, c, 0), simd_float4(0, 0, 0, 1)))
    }

    // ---------- the controller ----------

    private func pressed(_ key: String, _ on: Bool) -> Bool {
        let was = prev[key] ?? false; prev[key] = on; return on && !was
    }

    private func readPad(_ dt: Float, _ head: simd_float3x3) {
        guard let c = GCController.current ?? GCController.controllers().first, let g = c.extendedGamepad else { return }
        if padName.isEmpty { padName = c.vendorName ?? "a controller" }
        let dz: (Float) -> Float = { abs($0) < 0.15 ? 0 : $0 }
        let lx = dz(g.leftThumbstick.xAxis.value), ly = dz(g.leftThumbstick.yAxis.value)
        let rx = dz(g.rightThumbstick.xAxis.value), ry = dz(g.rightThumbstick.yAxis.value)
        // forward and right along the ground, from where the head faces
        var f = -head.columns.2; f.y = 0; f = simd_length(f) > 0.01 ? simd_normalize(f) : simd_float3(0, 0, -1)
        let r = simd_float3(-f.z, 0, f.x)
        if let t = terrain {
            if standing {
                let v: Float = 120 * dt // metres a second at full stick
                let m = (f * ly + r * lx) * v
                stand.x = max(-t.size / 2, min(t.size / 2, stand.x + m.x)); stand.z = max(-t.size / 2, min(t.size / 2, stand.z + m.z))
                stand.y = max(0, stand.y + (g.rightTrigger.value - g.leftTrigger.value) * 80 * dt)
            } else {
                let s = (tableW / t.size) * tv.zoom
                let v = (0.4 * dt) / s // the table's own pace: 0.4 m a second on the table
                let m = (f * ly + r * lx) * v
                let cy = cos(-tv.yaw), sn = sin(-tv.yaw) // into the model's turned frame
                tv.cx = max(-t.size / 2, min(t.size / 2, tv.cx + m.x * cy + m.z * sn))
                tv.cz = max(-t.size / 2, min(t.size / 2, tv.cz - m.x * sn + m.z * cy))
                tv.yaw += rx * 1.4 * dt
                tv.zoom = max(0.5, min(8, tv.zoom * (1 + ry * 1.2 * dt)))
            }
        }
        if pressed("a", g.buttonA.isPressed), !standing { standing = true; stand = simd_float3(tv.cx, 0, tv.cz); stands += 1 }
        if pressed("b", g.buttonB.isPressed) { if standing { standing = false } else { close(); return } }
        if pressed("menu", g.buttonMenu.isPressed) { close(); return }
        if pressed("x", g.buttonX.isPressed) { target = target == 60 ? 120 : 60; mtk.preferredFramesPerSecond = target }
        if pressed("y", g.buttonY.isPressed) { sharp = sharp == 1 ? 2.0 / 3.0 : 1; sizeDrawable() }
        if pressed("ls", g.leftThumbstickButton?.isPressed ?? false) { needCentre = true; recentres += 1 }
        if pressed("du", g.dpad.up.isPressed), ARWorldTrackingConfiguration.isSupported { // (app 7) the three head modes in turn
            headMode = (headMode + 1) % 3; headSwitches += 1; needCentre = true; arToMotion = nil
            if useAR { startAR() } else { ar.pause(); arRunning = false }
        }
        let left = pressed("dl", g.dpad.left.isPressed), right = pressed("dr", g.dpad.right.isPressed)
        if left || right, places.count > 1 {
            let next = ((loadingIdx >= 0 ? loadingIdx : placeIdx) + (right ? 1 : places.count - 1)) % places.count
            placeSteps += 1; load(next)
        }
    }

    // ---------- each picture ----------

    func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {}

    func draw(in view: MTKView) {
        let now = CACurrentMediaTime()
        if lastFrame > 0 {
            let gap = now - lastFrame
            frames += 1; secFrames += 1
            worst = max(worst, gap)
            if gap > 1.5 / Double(target) { late += 1 }
        }
        let dt = lastFrame > 0 ? Float(min(0.1, now - lastFrame)) : 0
        lastFrame = now
        let c0 = CACurrentMediaTime()
        var head = headBasis()
        readPad(dt, head)
        head = headBasis()
        guard let pipe = pipeline, let q = queue, let rp = view.currentRenderPassDescriptor, let drawable = view.currentDrawable,
              let cb = q.makeCommandBuffer() else { return }
        rp.colorAttachments[0].clearColor = standing ? MTLClearColor(red: 0.62, green: 0.70, blue: 0.80, alpha: 1)
                                                     : MTLClearColor(red: 0x22 / 255.0, green: 0x1c / 255.0, blue: 0x17 / 255.0, alpha: 1)
        guard let enc = cb.makeRenderCommandEncoder(descriptor: rp) else { return }
        if let t = terrain {
            enc.setRenderPipelineState(pipe)
            enc.setDepthStencilState(depthState)
            enc.setCullMode(.none)
            enc.setVertexBuffer(t.vbuf, offset: 0, index: 0)
            let model: simd_float4x4, eyeAt: simd_float3, near: Float, far: Float, fog: simd_float4, fogC: simd_float4
            if standing {
                model = matrix_identity_float4x4
                eyeAt = simd_float3(stand.x, t.ground(stand.x, stand.z) + eyeH + stand.y, stand.z)
                near = 0.5; far = t.size * 3
                fog = simd_float4(t.size * 0.3, t.size * 1.4, 0, 0); fogC = simd_float4(0.62, 0.70, 0.80, 1)
            } else {
                let s = (tableW / t.size) * tv.zoom
                model = Self.translate(tableAt) * Self.yaw(tv.yaw) * Self.scale(simd_float3(s, s * tableEx, s)) * Self.translate(simd_float3(-tv.cx, -t.low, -tv.cz))
                eyeAt = .zero; near = 0.05; far = 60
                fog = simd_float4(1e6, 2e6, 0, 0); fogC = simd_float4(0.13, 0.11, 0.09, 1)
            }
            let normal = model.inverse.transpose
            let ds = view.drawableSize
            let w = Double(ds.width) / 2, h = Double(ds.height)
            let proj = Self.perspective(fovY, Float(w / max(h, 1)), near, far)
            let sun = simd_float4(simd_normalize(simd_float3(-0.4, 0.8, 0.45)), 0)
            for eye in 0..<2 {
                let at = eyeAt + headPos + head.columns.0 * (eye == 0 ? -eyeSep / 2 : eyeSep / 2)
                let rt = head.transpose
                var viewM = simd_float4x4(columns: (simd_float4(rt.columns.0, 0), simd_float4(rt.columns.1, 0), simd_float4(rt.columns.2, 0), simd_float4(0, 0, 0, 1)))
                viewM.columns.3 = simd_float4(-(rt * at), 1)
                var u = NativeUniforms(mvp: proj * viewM * model, normal: normal, sun: sun, fogColour: fogC, fogRange: fog)
                enc.setViewport(MTLViewport(originX: Double(eye) * w, originY: 0, width: w, height: h, znear: 0, zfar: 1))
                enc.setVertexBytes(&u, length: MemoryLayout<NativeUniforms>.stride, index: 1)
                enc.setFragmentBytes(&u, length: MemoryLayout<NativeUniforms>.stride, index: 1)
                enc.drawIndexedPrimitives(type: .triangle, indexCount: t.count, indexType: .uint32, indexBuffer: t.ibuf, indexBufferOffset: 0)
            }
        }
        enc.endEncoding()
        let clock = gpu
        cb.addCompletedHandler { b in
            let g = b.gpuEndTime - b.gpuStartTime
            if g > 0, g < 1 { clock.add(g) }
        }
        let shownAt = shownClock, frame = 1.0 / Double(target)
        drawable.addPresentedHandler { d in shownAt.add(d.presentedTime, frame: frame) }
        cb.present(drawable)
        cb.commit()
        cpuSum += CACurrentMediaTime() - c0; cpuN += 1
    }

    // ---------- once a second: the readout, the heat and the battery ----------

    private static func thermal() -> String {
        switch ProcessInfo.processInfo.thermalState {
        case .nominal: return "nominal"
        case .fair: return "fair"
        case .serious: return "serious"
        case .critical: return "critical"
        @unknown default: return "unknown"
        }
    }

    @objc private func everySecond() {
        let now = CACurrentMediaTime()
        lastSecFps = Double(secFrames) / max(0.001, now - secStart)
        if now - openedAt > 3 { lowestSec = min(lowestSec, lastSecFps) } // (the first seconds load the place)
        secFrames = 0; secStart = now
        if useAR { arSecs += 1 } else { motionSecs += 1 }
        modeSecs[headMode] += 1
        let t = Self.thermal()
        heat[t, default: 0] += 1
        if !heatWas.isEmpty, heatWas != t { heatChanges += 1 }
        heatWas = t
        let lvl = UIDevice.current.batteryLevel; if lvl >= 0 { if b0 < 0 { b0 = lvl }; b1 = lvl }
        lowPower = lowPower || ProcessInfo.processInfo.isLowPowerModeEnabled
        let chip = gpu.ms
        let name = terrain != nil ? places[placeIdx].name : "Loading " + places[loadingIdx >= 0 ? loadingIdx : placeIdx].name
        let help = now - openedAt < 8 ? "\nA stand · B back · D-pad place · up: head mode · Menu close" : ""
        setLabels(String(format: "Native · %.0f of %ld a second · chip %.1f ms · heat %@ · %@\n%@%@", lastSecFps, target, chip, t, ["ARKit+gyro", "ARKit", "motion"][headMode], name, help))
    }

    private func result() -> [String: Any] {
        let endLvl = UIDevice.current.batteryLevel; if endLvl >= 0 { b1 = endLvl } // (the end battery read at close, not up to a second old: Brian, 8 Dec)
        let chip = gpu.ms
        let secs = CACurrentMediaTime() - openedAt
        let ds = mtk.drawableSize
        let sh = shownClock.read()
        return ["shown": sh.shown, "shownLate": sh.late, "dropped": sh.dropped, "shownWorstMs": sh.worst * 1000, "drawLate": late, "drawWorstMs": worst * 1000,"seconds": secs, "frames": frames, "fps": secs > 0 ? Double(frames) / secs : 0, "lowestSecond": lowestSec < 999 ? lowestSec : 0,
                "late": late, "worstMs": worst * 1000, "target": target, "gpuMs": chip, "cpuMs": cpuN > 0 ? cpuSum / Double(cpuN) * 1000 : 0,
                "heat": heat, "heatChanges": heatChanges, "battery0": Double(b0), "battery1": Double(b1), "lowPower": lowPower,
                "pixels": "\(Int(ds.width)) x \(Int(ds.height))", "sharp": Double(sharp), "triangles": (N - 1) * (N - 1) * 2,
                "loads": loads, "errors": errs, "stands": stands, "placeSteps": placeSteps, "recentres": recentres,
                "controller": padName, "motion": motion.isDeviceMotionAvailable,
                "arSecs": arSecs, "motionSecs": motionSecs, "arFrames": arFrames, "arNormal": arNormal, "arOther": arOther,
                "arMoved": Double(moved), "headSwitches": headSwitches, "modeSecs": modeSecs, "fusedFrames": fusedFrames,
                "leadMs": fusedFrames > 0 ? leadSum / Double(fusedFrames) * 1000 : 0]
    }
}
