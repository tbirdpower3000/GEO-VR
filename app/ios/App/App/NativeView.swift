import UIKit
import Metal
import MetalKit
import CoreMotion
import ARKit
import GameController
import ImageIO
import simd
import JavaScriptCore
import CoreHaptics
import AVFoundation
import CoreVideo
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
//
// (app 8, Brian 8 Dec: "can we start a build an updated swift version to accommodate these new features") The page
// fetches and works out; Swift draws:
//   - Jet flight (LB starts and lands; B lands too): Swift runs the page's own src/flight.js, handed over as text when
//     the view opens, in JavaScriptCore, so both views fly the same sums (lift, drag, thrust, stalls, warnings). Left
//     stick rolls and pulls, RT throttle up, LT throttle down and air brake. The warning shows under the picture.
//   - The plane: the page reads the 3D model (assets/models, src/glb-mesh.js) and hands its triangles over; pressing the
//     right stick in flight switches first person (no plane) and third person (the plane ahead of you).
//   - See-through (D-pad down): ARKit's camera picture behind the ground, in both eyes, so the room shows round the
//     table and the sky is the real one when standing. ARKit must be on (it is switched on if it was off).
//
// (app 9, Brian 8 Dec: "can we add as many features in the backend for the next app version so we can add a bunch of
// stuff in later") Groundwork, so later features come as changes to the page with no new app:
//   - available() says what this app can do (api 9 and a list of features), so the page can tell.
//   - Scenes from the page (NativeScene): meshes (colours or a picture), points (stars), lines, in the ground's metres,
//     on the table or fixed to the head; added, moved, shown, hidden and removed when the view opens (scene: [ops]),
//     while it is open (NativeView.scene({ ops })), or by a hook each picture. The ops are listed at NativeScene.apply.
//   - The ground from the page: any square height grid, with a picture over it if wanted (the Moon, the sea floor).
//   - Hooks: small scripts from the page (hooks: [text]) run every picture in JavaScriptCore, as jet flight does.
//     Each calls nativeHook({ step(dt, s, emit) { ... }, message(data) { ... } }); s has the time, the mode, the head,
//     the eyes' place, the flight, the controller (sticks, triggers, buttons down and each press with its exact time,
//     for reaction timing), the barometer's height change and the frame rate; what step returns (or emits) are ops.
//   - Out: rumble (the controller's own motors), a tap on the phone, speech (spoken callouts; never sound effects,
//     CORRECTIONS.md C10), text under the picture, and messages to the page (its "message" listener).

@objc(NativeViewPlugin)
public class NativeViewPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NativeViewPlugin"
    public let jsName = "NativeView"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
                                                   CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
                                                   CAPPluginMethod(name: "scene", returnType: CAPPluginReturnPromise)]
    private var showing = false
    private weak var current: NativeViewController?
    static let api = 9
    static let features = ["terrain", "arkit", "fps120", "flight", "model", "seeThrough", "scene", "ground", "hooks", "live",
                           "pressTimes", "rumble", "haptics", "speech", "altimeter", "texture", "points", "lines", "headSpace"]

    @objc func available(_ call: CAPPluginCall) {
        call.resolve(["metal": MTLCreateSystemDefaultDevice() != nil, "api": Self.api, "features": Self.features])
    }

    // (app 9) changes to the scene while the view is open: { ops: [...] }
    @objc func scene(_ call: CAPPluginCall) {
        let ops = call.options["ops"] as? [[String: Any]] ?? []
        DispatchQueue.main.async {
            guard let vc = self.current else { call.resolve(["open": false]); return }
            for op in ops { vc.applyOp(op, from: "page") }
            call.resolve(["open": true, "applied": ops.count])
        }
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
        // (app 8) jet flight's sums (src/flight.js as text) and the plane's numbers and triangles, from the page
        var extra = NativeExtras()
        extra.flightJs = call.getString("flightJs") ?? ""
        if let perf = call.getObject("perf") { for (k, v) in perf { if let n = v as? NSNumber { extra.perf[k] = n.doubleValue } } }
        extra.modelName = call.getString("modelName") ?? ""
        let b64: (String) -> Data? = { k in call.getString(k).flatMap { Data(base64Encoded: $0) } }
        extra.modelPos = b64("modelPos"); extra.modelNrm = b64("modelNrm"); extra.modelCol = b64("modelCol"); extra.modelIdx = b64("modelIdx")
        // (app 9) the first scene ops and the hooks' scripts
        extra.startSee = call.getBool("seeThrough", false)
        extra.lens = call.getBool("lens", true); extra.lensSize = Float(call.getDouble("lensSize", 100))
        extra.sceneOps = call.options["scene"] as? [[String: Any]] ?? []
        extra.hooks = call.options["hooks"] as? [String] ?? []
        DispatchQueue.main.async {
            guard !places.isEmpty else { call.reject("No places to show."); return }
            guard !self.showing else { call.reject("The native view is already open."); return }
            guard let device = MTLCreateSystemDefaultDevice() else { call.reject("This phone has no Metal graphics chip."); return }
            guard let host = self.bridge?.viewController else { call.reject("No screen to show the native view on."); return }
            let vc = NativeViewController(device: device, places: places, start: start, extra: extra)
            vc.onClose = { [weak self] result in self?.showing = false; self?.current = nil; call.resolve(result) }
            vc.onMessage = { [weak self] data in self?.notifyListeners("message", data: data) }
            self.current = vc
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

// (app 8) what the page hands over besides the places
struct NativeExtras {
    var flightJs = "", perf: [String: Double] = [:], modelName = ""
    var modelPos: Data?, modelNrm: Data?, modelCol: Data?, modelIdx: Data?
    var sceneOps: [[String: Any]] = [], hooks: [String] = []
    var startSee = false // (app 9) opened from the start page's See-through tile: the camera's picture from the first moment
    var lens = true, lensSize: Float = 100 // (app 9) the 2015 Cardboard's lenses, as the page's own (src/view/lenses.js)
}

// (app 9, Brian 8 Dec: "can we fix the lenses in Swift") The page's lens fitting (src/view/lenses.js), the same figures
// and sums: Google's viewer profile for the 2015 Cardboard (lenses 63.9 mm apart, 39.3 mm from the screen, centres 35 mm
// above the edge the phone rests on, stretch 1 + k1 r^2 + k2 r^4). Each eye is drawn flat, with the field of view the
// lens really shows (wider towards the nose and the outside edge as the screen allows, up to 45 degrees), into a picture
// of its own; that is then put on the screen through the opposite of the lens's stretch, centred on the lens.
struct NativeLens {
    static let lensSep: Float = 63.9, toScreen: Float = 39.3, baseline: Float = 35, k1: Float = 0.33582564, k2: Float = 0.55348791, maxDeg: Float = 45
    static let ptPerMm: Float = 460 / 3 / 25.4, bezelMm: Float = 2.8, eyeCap: Float = 2200
    var outer: Float = 1, inner: Float = 1, up: Float = 1, down: Float = 1, ew = 64, eh = 64
    var size = simd_float2(1, 1), centre = [simd_float2(0.5, 0.5), simd_float2(0.5, 0.5)], cap: Float = 1
    static func stretch(_ r: Float) -> Float { r * (1 + k1 * r * r + k2 * r * r * r * r) }
    // w, h: the whole screen in points (landscape); pr: pixels a point; pct: the picture's size (the page's lens size)
    init(w: Float, h: Float, pr: Float, pct: Float) {
        let mm = Self.ptPerMm * (pct / 100), wmm = w / mm, hmm = h / mm, d = Self.toScreen
        let top = tan(Self.maxDeg * .pi / 180); cap = top
        let see = { (dist: Float) -> Float in min(top, NativeLens.stretch(max(0, dist) / d)) }
        let below = min(hmm * 0.7, max(hmm * 0.3, Self.baseline - Self.bezelMm))
        outer = see((wmm - Self.lensSep) / 2); inner = see(Self.lensSep / 2); down = see(below); up = see(hmm - below)
        let perTan = d * mm * pr, k = min(1, Self.eyeCap / ((outer + inner) * perTan), Self.eyeCap / ((up + down) * perTan))
        ew = max(64, Int(((outer + inner) * perTan * k).rounded())); eh = max(64, Int(((up + down) * perTan * k).rounded()))
        size = simd_float2(wmm / d, hmm / d)
        centre = [simd_float2(0.5 - Self.lensSep / 2 / wmm, below / hmm), simd_float2(0.5 + Self.lensSep / 2 / wmm, below / hmm)]
    }
    // the eye's tangents: left, right, down, up (eye 0 is the left: its outer side is on the left)
    func tans(_ eye: Int) -> simd_float4 { eye == 0 ? simd_float4(outer, inner, down, up) : simd_float4(inner, outer, down, up) }
    // an off-centre view for that eye (Metal's depth, 0 to 1)
    func proj(_ eye: Int, _ near: Float, _ far: Float) -> simd_float4x4 {
        let t = tans(eye), l = -t.x, r = t.y, b = -t.z, u = t.w, z = far / (near - far)
        return simd_float4x4(columns: (simd_float4(2 / (r - l), 0, 0, 0), simd_float4(0, 2 / (u - b), 0, 0),
                                       simd_float4((r + l) / (r - l), (u + b) / (u - b), z, -1), simd_float4(0, 0, z * near, 0)))
    }
    var fovDeg: (across: Float, upDown: Float) { ((atan(outer) + atan(inner)) * 180 / .pi, (atan(up) + atan(down)) * 180 / .pi) }
}

// what the lens pass hands the chip for one eye (the same layout as the Metal struct LU)
struct NativeLensUniforms {
    var screen: simd_float4 // x, y: the screen in pixels; z: this eye's place in the eyes' picture (0 or 0.5); w: unused
    var sizeC: simd_float4  // x, y: the screen in lens units; z, w: the lens centre, 0-1 across and up
    var tans: simd_float4   // left, right, down, up
    var k: simd_float4      // k1, k2, the edge, unused
}

// (app 9) one thing the page put in the scene. Four float4 a point: place, normal, colour, picture place (u, v).
final class NativeObj {
    let vbuf: MTLBuffer, ibuf: MTLBuffer?, count: Int, kind: Int // kind: 0 triangles, 1 points, 2 lines
    var tex: MTLTexture?, m = matrix_identity_float4x4, show = true, space = 0, size: Float = 3, unlit = false, face = false
    init(vbuf: MTLBuffer, ibuf: MTLBuffer?, count: Int, kind: Int) { self.vbuf = vbuf; self.ibuf = ibuf; self.count = count; self.kind = kind }
}

// what each scene object hands the chip (the same layout as the Metal struct OU)
struct NativeObjUniforms {
    var mvp: simd_float4x4
    var normal: simd_float4x4
    var sun: simd_float4
    var fogColour: simd_float4
    var fogRange: simd_float4
    var flags: simd_float4 // x: has a picture, y: point size in pixels, z: unlit
}

enum NativeSceneMaker {
    static func data(_ v: Any?) -> Data? { (v as? String).flatMap { Data(base64Encoded: $0) } }
    static func floats(_ v: Any?) -> [Float]? {
        if let d = data(v) { return d.withUnsafeBytes { Array($0.bindMemory(to: Float.self)) } }
        if let a = v as? [NSNumber] { return a.map { $0.floatValue } }
        return nil
    }
    static func matrix(_ v: Any?) -> simd_float4x4? {
        guard let a = v as? [NSNumber], a.count == 16 else { return nil }
        let f = a.map { $0.floatValue } // column by column, as three.js's Matrix4.elements
        return simd_float4x4(columns: (simd_float4(f[0], f[1], f[2], f[3]), simd_float4(f[4], f[5], f[6], f[7]),
                                       simd_float4(f[8], f[9], f[10], f[11]), simd_float4(f[12], f[13], f[14], f[15])))
    }
    static func texture(_ device: MTLDevice, _ v: Any?) -> MTLTexture? {
        guard let d = data(v) else { return nil }
        return try? MTKTextureLoader(device: device).newTexture(data: d, options: [.SRGB: false, .generateMipmaps: true, .textureUsage: MTLTextureUsage.shaderRead.rawValue])
    }
    // op: kind ("mesh", "points", "lines"), pos (x y z), nrm, col (0-255 RGBA bytes) or rgb ([r, g, b] 0-1), uv (u v),
    // idx (uint32), tex (a PNG or JPEG), space ("world", "table", "head"), m (16 numbers), size, unlit, show
    static func build(_ device: MTLDevice, _ op: [String: Any]) -> NativeObj? {
        guard let pos = floats(op["pos"]), pos.count >= 3 else { return nil }
        let n = pos.count / 3
        let kind = (op["kind"] as? String) == "points" ? 1 : (op["kind"] as? String) == "lines" ? 2 : 0
        let idx: [UInt32]? = data(op["idx"]).map { d in d.withUnsafeBytes { Array($0.bindMemory(to: UInt32.self)) } } ?? (op["idx"] as? [NSNumber])?.map { $0.uint32Value }
        if let i = idx, !i.allSatisfy({ Int($0) < n }) { return nil }
        let col: [UInt8]? = data(op["col"]).map { [UInt8]($0) }
        let rgb = (op["rgb"] as? [NSNumber])?.map { $0.floatValue } ?? [0.85, 0.85, 0.85]
        let uv = floats(op["uv"])
        var nrm = floats(op["nrm"]) ?? []
        if nrm.count != pos.count {
            var acc = [simd_float3](repeating: simd_float3(0, 0, 0), count: n)
            if kind == 0 {
                let P = { (i: Int) in simd_float3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]) }
                let tri = idx ?? (0..<UInt32(n)).map { $0 }
                for t in stride(from: 0, to: tri.count - 2, by: 3) {
                    let a = Int(tri[t]), b = Int(tri[t + 1]), c = Int(tri[t + 2])
                    let f = simd_cross(P(b) - P(a), P(c) - P(a)); acc[a] += f; acc[b] += f; acc[c] += f
                }
            }
            nrm = acc.flatMap { v -> [Float] in let u = simd_length(v) > 0 ? simd_normalize(v) : simd_float3(0, 1, 0); return [u.x, u.y, u.z] }
        }
        var verts = [simd_float4](repeating: simd_float4(0, 0, 0, 0), count: n * 4)
        for i in 0..<n {
            verts[i * 4] = simd_float4(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], 1)
            verts[i * 4 + 1] = simd_float4(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2], 0)
            if let c = col, c.count >= n * 4 { verts[i * 4 + 2] = simd_float4(Float(c[i * 4]) / 255, Float(c[i * 4 + 1]) / 255, Float(c[i * 4 + 2]) / 255, Float(c[i * 4 + 3]) / 255) }
            else { verts[i * 4 + 2] = simd_float4(rgb.count > 0 ? rgb[0] : 0.85, rgb.count > 1 ? rgb[1] : 0.85, rgb.count > 2 ? rgb[2] : 0.85, 1) }
            if let u = uv, u.count >= n * 2 { verts[i * 4 + 3] = simd_float4(u[i * 2], u[i * 2 + 1], 0, 0) }
        }
        guard let vb = device.makeBuffer(bytes: verts, length: verts.count * MemoryLayout<simd_float4>.stride, options: .storageModeShared) else { return nil }
        var ib: MTLBuffer? = nil
        if let i = idx, !i.isEmpty { ib = device.makeBuffer(bytes: i, length: i.count * MemoryLayout<UInt32>.stride, options: .storageModeShared) }
        let o = NativeObj(vbuf: vb, ibuf: ib, count: idx?.count ?? n, kind: kind)
        o.tex = texture(device, op["tex"])
        style(o, op)
        return o
    }
    static func style(_ o: NativeObj, _ op: [String: Any]) {
        if let m = matrix(op["m"]) { o.m = m }
        if let v = op["show"] as? Bool { o.show = v }
        if let v = op["space"] as? String { o.space = v == "table" ? 1 : v == "head" ? 2 : 0 }
        if let v = op["size"] as? NSNumber { o.size = v.floatValue }
        if let v = op["unlit"] as? Bool { o.unlit = v }
        if let v = op["face"] as? Bool { o.face = v } // (always turned to the eyes: labels and cards)
    }
}

// (app 9) the hooks: the page's small scripts, run every picture
final class NativeHooks {
    private let ctx: JSContext
    private(set) var err = "", count = 0
    init?(_ scripts: [String]) {
        guard !scripts.isEmpty, let c = JSContext() else { return nil }
        ctx = c
        c.exceptionHandler = { [weak self] _, e in self?.err = e?.toString() ?? "an error" }
        c.evaluateScript("""
        var __hooks = []; function nativeHook(h) { if (h && typeof h === 'object') __hooks.push(h); }
        function __run(dt, s) { const out = []; const emit = (o) => { if (o) out.push(o); };
          for (const h of __hooks) { try { const r = h.step ? h.step(dt, s, emit) : null; if (Array.isArray(r)) for (const o of r) emit(o); else if (r && r.op) emit(r); }
            catch (e) { out.push({ op: 'error', text: String(e && e.message || e) }); } }
          return out; }
        function __tell(d) { for (const h of __hooks) { try { if (h.message) h.message(d); } catch (e) {} } }
        """)
        for js in scripts {
            let plain = js.replacingOccurrences(of: "export function ", with: "function ").replacingOccurrences(of: "export const ", with: "const ")
                .replacingOccurrences(of: "export default ", with: "")
            c.evaluateScript("(function () {\n" + plain + "\n})();") // (each in its own scope: two scripts can use the same names)
        }
        count = Int(c.evaluateScript("__hooks.length")?.toInt32() ?? 0)
    }
    func run(_ dt: Double, _ state: [String: Any]) -> [[String: Any]] {
        guard count > 0, let js = try? JSONSerialization.data(withJSONObject: state), let st = String(data: js, encoding: .utf8) else { return [] }
        return ctx.evaluateScript("__run(\(dt), \(st))")?.toArray() as? [[String: Any]] ?? []
    }
    // (app 9) nativeGround(x, z): the ground's height in metres at a spot (NaN off the ground), for the hooks
    func setGround(_ t: NativeTerrain?) {
        let ground: @convention(block) (Double, Double) -> Double = { x, z in
            guard let t = t, abs(Float(x)) <= t.size / 2, abs(Float(z)) <= t.size / 2 else { return .nan }
            return Double(t.ground(Float(x), Float(z)))
        }
        ctx.setObject(unsafeBitCast(ground, to: AnyObject.self), forKeyedSubscript: "nativeGround" as NSString)
    }
    func tell(_ data: Any) {
        guard let js = try? JSONSerialization.data(withJSONObject: ["d": data]), let st = String(data: js, encoding: .utf8) else { return }
        ctx.evaluateScript("__tell((\(st)).d)")
    }
}

struct NativeModel { let vbuf: MTLBuffer, ibuf: MTLBuffer, count: Int, tris: Int, length: Float }

enum NativeModelMaker {
    // pos: float32 x y z (metres, y up, nose to -z, the mesh standard); nrm: float32 x y z or none (then made from the
    // triangles); col: 0-255 RGBA (sRGB); idx: uint32 triangle list. Three float4 a point: place, normal, colour.
    static func build(_ device: MTLDevice, _ x: NativeExtras) -> NativeModel? {
        guard let pd = x.modelPos, let cd = x.modelCol, let id = x.modelIdx else { return nil }
        let pos: [Float] = pd.withUnsafeBytes { Array($0.bindMemory(to: Float.self)) }
        let col: [UInt8] = [UInt8](cd)
        let idx: [UInt32] = id.withUnsafeBytes { Array($0.bindMemory(to: UInt32.self)) }
        let n = pos.count / 3
        guard n > 0, col.count >= n * 4, idx.count >= 3, idx.allSatisfy({ Int($0) < n }) else { return nil }
        var nrm: [Float] = x.modelNrm.map { d in d.withUnsafeBytes { Array($0.bindMemory(to: Float.self)) } } ?? []
        if nrm.count != pos.count {
            var acc = [simd_float3](repeating: .zero, count: n)
            let P = { (i: Int) in simd_float3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]) }
            for t in stride(from: 0, to: idx.count - 2, by: 3) {
                let a = Int(idx[t]), b = Int(idx[t + 1]), c = Int(idx[t + 2])
                let f = simd_cross(P(b) - P(a), P(c) - P(a)); acc[a] += f; acc[b] += f; acc[c] += f
            }
            nrm = acc.flatMap { v -> [Float] in let u = simd_length(v) > 0 ? simd_normalize(v) : simd_float3(0, 1, 0); return [u.x, u.y, u.z] }
        }
        var verts = [simd_float4](repeating: .zero, count: n * 3), zMin = Float.greatestFiniteMagnitude, zMax = -Float.greatestFiniteMagnitude
        for i in 0..<n {
            verts[i * 3] = simd_float4(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], 1)
            verts[i * 3 + 1] = simd_float4(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2], 0)
            verts[i * 3 + 2] = simd_float4(Float(col[i * 4]) / 255, Float(col[i * 4 + 1]) / 255, Float(col[i * 4 + 2]) / 255, 1)
            zMin = min(zMin, pos[i * 3 + 2]); zMax = max(zMax, pos[i * 3 + 2])
        }
        guard let vb = device.makeBuffer(bytes: verts, length: verts.count * MemoryLayout<simd_float4>.stride, options: .storageModeShared),
              let ib = device.makeBuffer(bytes: idx, length: idx.count * MemoryLayout<UInt32>.stride, options: .storageModeShared) else { return nil }
        return NativeModel(vbuf: vb, ibuf: ib, count: idx.count, tris: idx.count / 3, length: zMax - zMin)
    }
}

// (app 8) jet flight: the page's own src/flight.js, run by JavaScriptCore (no copy of its sums in Swift to drift apart)
final class NativeFlight {
    private let ctx: JSContext
    private(set) var ok = false, err = ""
    struct State { var x: Float = 0, y: Float = 0, z: Float = 0, hdg: Float = 0, pitch: Float = 0, bank: Float = 0, v: Float = 0, lean: Float = 0, warn = "", stalls = 0, top: Float = 0, km: Float = 0 }
    init?(_ js: String, perf: [String: Double]) {
        guard !js.isEmpty, let c = JSContext() else { return nil }
        ctx = c
        c.exceptionHandler = { [weak self] _, e in self?.err = e?.toString() ?? "an error" }
        // an ES module's "export" words dropped: what is left is plain script
        let plain = js.replacingOccurrences(of: "export function ", with: "function ").replacingOccurrences(of: "export const ", with: "const ")
        c.evaluateScript(plain)
        c.setObject(perf, forKeyedSubscript: "__perf" as NSString)
        c.evaluateScript("var __f = flight(Object.keys(__perf).length ? __perf : null);")
        ok = err.isEmpty && c.objectForKeyedSubscript("__f")?.isObject == true
    }
    func setGround(_ t: NativeTerrain?) {
        let ground: @convention(block) (Double, Double) -> Double = { x, z in
            guard let t = t, abs(Float(x)) <= t.size / 2, abs(Float(z)) <= t.size / 2 else { return .nan }
            return Double(t.ground(Float(x), Float(z)))
        }
        ctx.setObject(unsafeBitCast(ground, to: AnyObject.self), forKeyedSubscript: "__ground" as NSString)
        ctx.evaluateScript("var __half = \(Double((t?.size ?? 2) / 2));")
    }
    func start(x: Float, z: Float, groundTop: Float, facing: Float) {
        ctx.evaluateScript("__f.start(\(x), \(z), \(groundTop), \(facing));")
    }
    func stop() { ctx.evaluateScript("__f.stop();") }
    func step(_ dt: Float, sx: Float, sy: Float, thr: Float, brk: Float) -> State {
        let r = ctx.evaluateScript("__f.step(\(dt), {sx: \(sx), sy: \(sy), thr: \(thr), brk: \(brk)}, __ground, __half, 0); [__f.x, __f.y, __f.z, __f.hdg, __f.pitch, __f.bank, __f.v, __f.lean(), __f.warn.text, __f.stalls, __f.top, __f.flown / 1000]")
        var s = State()
        guard let a = r?.toArray(), a.count >= 12 else { return s }
        let f = { (i: Int) -> Float in (a[i] as? NSNumber)?.floatValue ?? 0 }
        s.x = f(0); s.y = f(1); s.z = f(2); s.hdg = f(3); s.pitch = f(4); s.bank = f(5); s.v = f(6); s.lean = f(7)
        s.warn = a[8] as? String ?? ""; s.stalls = Int(f(9)); s.top = f(10); s.km = f(11)
        return s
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
        var hs = [Float](repeating: 0, count: n * n)
        for j in 0..<n { for i in 0..<n {
            let x = min(W - 1, i * W / (n - 1)), y = min(H - 1, j * H / (n - 1))
            hs[j * n + i] = all[y * W + x]
        } }
        return grid(device, hs, size: size, n: n)
    }

    // (app 9) a square grid of heights in metres, row by row from the north-west corner (the page's own ground)
    static func grid(_ device: MTLDevice, _ hs: [Float], size: Float, n: Int) -> NativeTerrain? {
        guard n >= 2, hs.count >= n * n else { return nil }
        var low = Float.greatestFiniteMagnitude, high = -Float.greatestFiniteMagnitude
        for v in hs.prefix(n * n) { low = min(low, v); high = max(high, v) }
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
    // (app 8) jet flight, the plane and see-through
    private let extra: NativeExtras
    private var flight: NativeFlight?, flying = false, fl = NativeFlight.State(), flyHdg0: Float = 0, thirdPerson = false
    private var flights = 0, flySecs = 0, thirdSecs = 0, topSpeed: Float = 0, flownKm: Float = 0, stallsAll = 0, warnCounts: [String: Int] = [:], warnWas = ""
    private var model: NativeModel?, modelPipe: MTLRenderPipelineState?, camPipe: MTLRenderPipelineState?, camDepth: MTLDepthStencilState?
    private var seeThrough = false, seeSecs = 0, camCache: CVMetalTextureCache?, flightErr = ""
    // (app 9) the page's scene, hooks and the rest
    var onMessage: (([String: Any]) -> Void)?
    private var objs: [String: NativeObj] = [:], objPipe: MTLRenderPipelineState?, ptsPipe: MTLRenderPipelineState?, blank: MTLTexture?
    private var hooks: NativeHooks?, hookErrs = 0, hookLastErr = "", hookCounts: [String: Int] = [:], opsDone = 0, pageOps = 0
    private var claimed = Set<String>(), presses: [[Any]] = [], hud = "", sky: simd_float4? = nil, groundName = "", groundTex: MTLTexture?
    private let altimeter = CMAltimeter(), speech = AVSpeechSynthesizer()
    private var picCount = 0, placePics: [Int: MTLTexture?] = [:]
    private var pressObs: NSObjectProtocol?, camVideoRange = false, camFormatErr = ""
    private var lens: NativeLens?, lensKey = "", lensTex: MTLTexture?, lensDepth: MTLTexture?, lensPipe: MTLRenderPipelineState?, lensPass: MTLRenderPassDescriptor?
    private var relAlt: Double = 0, pressure: Double = 0, padEngine: CHHapticEngine?, rumbles = 0, says = 0, taps = 0, messages = 0

    init(device: MTLDevice, places: [NativePlace], start: Int, extra: NativeExtras) {
        self.device = device; queue = device.makeCommandQueue(); self.places = places; placeIdx = start; self.extra = extra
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
        if !extra.flightJs.isEmpty {
            flight = NativeFlight(extra.flightJs, perf: extra.perf)
            if let f = flight, !f.ok { flightErr = f.err.isEmpty ? "the flight sums did not start" : f.err; errs.append("jet flight: " + flightErr); flight = nil }
        }
        model = NativeModelMaker.build(device, extra)
        if extra.modelPos != nil, model == nil { errs.append("the plane's model could not be read") }
        CVMetalTextureCacheCreate(nil, nil, device, nil, &camCache)
        // (app 9) a one-point white picture, bound when an object has none
        let td = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: 1, height: 1, mipmapped: false)
        blank = device.makeTexture(descriptor: td)
        var white: [UInt8] = [255, 255, 255, 255]
        blank?.replace(region: MTLRegionMake2D(0, 0, 1, 1), mipmapLevel: 0, withBytes: &white, bytesPerRow: 4)
        hooks = NativeHooks(extra.hooks)
        if let h = hooks, !h.err.isEmpty { errs.append("hooks: " + h.err) }
        if CMAltimeter.isRelativeAltitudeAvailable() {
            altimeter.startRelativeAltitudeUpdates(to: .main) { [weak self] d, _ in
                if let d = d { self?.relAlt = d.relativeAltitude.doubleValue; self?.pressure = d.pressure.doubleValue }
            }
        }
        watchPresses()
        for op in extra.sceneOps { applyOp(op, from: "open") }
        if extra.startSee { applyOp(["op": "see", "on": true], from: "open") }
        if groundName.isEmpty { load(placeIdx) }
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
        altimeter.stopRelativeAltitudeUpdates()
        if let o = pressObs { NotificationCenter.default.removeObserver(o); pressObs = nil }
        speech.stopSpeaking(at: .immediate)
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
                    self.groundName = ""; self.groundTex = self.placePics[idx] ?? nil
                    self.terrain = m; self.placeIdx = idx; self.tv = (0, 1, 0, 0); self.stand = .zero
                    if self.flying { self.flight?.stop(); self.flying = false; self.standing = true }
                    self.flight?.setGround(m); self.hooks?.setGround(m)
                    self.loads.append("\(p.name) \(ms) ms")
                    // (app 9) the page is told, so it can send this place's photo (op groundPic) and anything else of it
                    self.onMessage?(["event": "place", "index": idx, "name": p.name, "size": Double(m.size)]); self.hooks?.tell(["event": "place", "index": idx, "name": p.name])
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
    struct O { float4 pos [[position]]; float3 n; float h; float d; float2 uv; };
    vertex O vmain(const device float4* v [[buffer(0)]], constant U& u [[buffer(1)]], uint id [[vertex_id]]) {
        float4 p = v[id * 2]; float4 n = v[id * 2 + 1];
        O o; o.pos = u.mvp * float4(p.xyz, 1.0); o.n = (u.normal * float4(n.xyz, 0.0)).xyz; o.h = p.w; o.d = o.pos.w;
        o.uv = float2(p.x / max(u.fogRange.z, 1.0) + 0.5, p.z / max(u.fogRange.z, 1.0) + 0.5); return o;
    }
    fragment float4 fmain(O i [[stage_in]], constant U& u [[buffer(1)]], texture2d<float> gt [[texture(0)]]) {
        float3 c0 = float3(0.33, 0.38, 0.24), c1 = float3(0.56, 0.48, 0.34), c2 = float3(0.74, 0.60, 0.44), c3 = float3(0.95, 0.94, 0.92);
        float h = i.h;
        float3 c = h < 0.45 ? mix(c0, c1, h / 0.45) : (h < 0.85 ? mix(c1, c2, (h - 0.45) / 0.4) : mix(c2, c3, (h - 0.85) / 0.15));
        if (u.fogRange.w > 0.5) { constexpr sampler gs(filter::linear, mip_filter::linear, address::clamp_to_edge); c = gt.sample(gs, i.uv).rgb; } // (app 9) the page's picture over its ground
        float l = max(dot(normalize(i.n), u.sun.xyz), 0.0) * 0.85 + 0.22;
        if (u.fogRange.w > 0.5) l = mix(1.0, l, 0.35); // (a photo has its own shadows: the sun's shading a little only, as the page's photos)
        float f = clamp((i.d - u.fogRange.x) / max(u.fogRange.y - u.fogRange.x, 1.0), 0.0, 1.0);
        return float4(mix(c * l, u.fogColour.rgb, f), 1.0);
    }
    // (app 8) a model (the plane): place, normal and colour a point
    struct MO { float4 pos [[position]]; float3 n; float3 c; float d; };
    vertex MO vmodel(const device float4* v [[buffer(0)]], constant U& u [[buffer(1)]], uint id [[vertex_id]]) {
        float4 p = v[id * 3]; float4 n = v[id * 3 + 1]; float4 c = v[id * 3 + 2];
        MO o; o.pos = u.mvp * float4(p.xyz, 1.0); o.n = (u.normal * float4(n.xyz, 0.0)).xyz; o.c = c.rgb; o.d = o.pos.w; return o;
    }
    fragment float4 fmodel(MO i [[stage_in]], constant U& u [[buffer(1)]]) {
        float l = abs(dot(normalize(i.n), u.sun.xyz)) * 0.7 + 0.3;
        float f = clamp((i.d - u.fogRange.x) / max(u.fogRange.y - u.fogRange.x, 1.0), 0.0, 1.0);
        return float4(mix(i.c * l, u.fogColour.rgb, f), 1.0);
    }
    // (app 9) the lenses: each eye's flat picture put on the screen through the opposite of the lens's stretch
    struct LU { float4 screen; float4 sizeC; float4 tans; float4 k; };
    struct LO { float4 pos [[position]]; };
    vertex LO vlens(uint id [[vertex_id]]) { LO o; o.pos = float4(id == 1 ? 3.0 : -1.0, id == 2 ? 3.0 : -1.0, 0.0, 1.0); return o; }
    fragment float4 flens(LO i [[stage_in]], constant LU& u [[buffer(0)]], texture2d<float> eyes [[texture(0)]]) {
        constexpr sampler sm(filter::linear, address::clamp_to_edge);
        float2 su = float2(i.pos.x / u.screen.x, 1.0 - i.pos.y / u.screen.y); // (0-1 across the whole screen, up from the bottom)
        float2 p = (su - u.sizeC.zw) * u.sizeC.xy; float r2 = dot(p, p);
        float2 v = p * (1.0 + r2 * u.k.x + r2 * r2 * u.k.y);
        float2 t = float2((v.x + u.tans.x) / (u.tans.x + u.tans.y), (v.y + u.tans.z) / (u.tans.z + u.tans.w));
        if (t.x < 0.0 || t.x > 1.0 || t.y < 0.0 || t.y > 1.0) return float4(0, 0, 0, 1);
        float shade = 1.0 - smoothstep(u.k.z * 0.87, u.k.z, length(v));
        return float4(eyes.sample(sm, float2(u.screen.z + t.x * 0.5, 1.0 - t.y)).rgb * shade, 1.0);
    }
    // (app 9) the page's scene objects: place, normal, colour and picture place a point
    struct OU { float4x4 mvp; float4x4 normal; float4 sun; float4 fogColour; float4 fogRange; float4 flags; };
    struct OO { float4 pos [[position]]; float3 n; float4 c; float2 uv; float d; float ps [[point_size]]; };
    vertex OO vobj(const device float4* v [[buffer(0)]], constant OU& u [[buffer(1)]], uint id [[vertex_id]]) {
        float4 p = v[id * 4]; float4 n = v[id * 4 + 1];
        OO o; o.pos = u.mvp * float4(p.xyz, 1.0); o.n = (u.normal * float4(n.xyz, 0.0)).xyz; o.c = v[id * 4 + 2]; o.uv = v[id * 4 + 3].xy;
        o.d = o.pos.w; o.ps = max(u.flags.y, 1.0); return o;
    }
    fragment float4 fobj(OO i [[stage_in]], constant OU& u [[buffer(1)]], texture2d<float> t [[texture(0)]]) {
        constexpr sampler sm(filter::linear, mip_filter::linear, address::repeat);
        float4 c = i.c; if (u.flags.x > 0.5) c *= t.sample(sm, i.uv);
        if (c.a < 0.02) discard_fragment();
        float l = u.flags.z > 0.5 ? 1.0 : abs(dot(normalize(i.n), u.sun.xyz)) * 0.7 + 0.3;
        float f = u.flags.z > 0.5 ? 0.0 : clamp((i.d - u.fogRange.x) / max(u.fogRange.y - u.fogRange.x, 1.0), 0.0, 1.0);
        return float4(mix(c.rgb * l, u.fogColour.rgb, f), 1.0);
    }
    fragment float4 fpts(OO i [[stage_in]], float2 pc [[point_coord]]) {
        float r = length(pc - float2(0.5)); if (r > 0.5) discard_fragment();
        return float4(i.c.rgb * (1.0 - smoothstep(0.3, 0.5, r) * 0.6), 1.0);
    }
    // (app 8) see-through: ARKit's camera picture (luma and chroma planes) over the whole eye, behind everything
    struct CO { float4 pos [[position]]; float2 uv; };
    vertex CO vcam(uint id [[vertex_id]], constant float4* t [[buffer(0)]]) {
        float2 p = float2(id == 1 ? 3.0 : -1.0, id == 2 ? 3.0 : -1.0);
        float2 s = float2((p.x + 1.0) * 0.5, (1.0 - p.y) * 0.5);
        CO o; o.pos = float4(p, 1.0, 1.0); o.uv = float2(t[0].x * s.x + t[0].z * s.y + t[1].x, t[0].y * s.x + t[0].w * s.y + t[1].y); return o;
    }
    // (app 9, Brian 8 Dec: "the color channels were raw") ARKit hands over the camera's own picture, before the Camera
    // app's finishing: its brightness and colour in two planes (YCbCr). k.x: 1 when the picture uses the narrower
    // "video" range (16-235), which is stretched to full first; then BT.601 to RGB (ARKit's own sums), then a light
    // finish like a phone camera's: a gentle S curve for contrast (k.y) and more colour (k.z).
    fragment float4 fcam(CO i [[stage_in]], texture2d<float> yT [[texture(0)]], texture2d<float> cT [[texture(1)]], constant float4& k [[buffer(0)]]) {
        constexpr sampler sm(filter::linear, address::clamp_to_edge);
        float y = yT.sample(sm, i.uv).r; float2 c = cT.sample(sm, i.uv).rg - float2(0.5, 0.5);
        if (k.x > 0.5) { y = (y - 16.0 / 255.0) * (255.0 / 219.0); c *= 255.0 / 224.0; }
        float3 rgb = clamp(float3(y + 1.402 * c.y, y - 0.344136 * c.x - 0.714136 * c.y, y + 1.772 * c.x), 0.0, 1.0);
        float3 s = rgb * rgb * (3.0 - 2.0 * rgb); rgb = mix(rgb, s, k.y);
        float l = dot(rgb, float3(0.299, 0.587, 0.114)); rgb = clamp(mix(float3(l), rgb, k.z), 0.0, 1.0);
        return float4(rgb, 1.0);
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
            d.vertexFunction = lib.makeFunction(name: "vmodel"); d.fragmentFunction = lib.makeFunction(name: "fmodel")
            modelPipe = try device.makeRenderPipelineState(descriptor: d)
            d.vertexFunction = lib.makeFunction(name: "vcam"); d.fragmentFunction = lib.makeFunction(name: "fcam")
            camPipe = try device.makeRenderPipelineState(descriptor: d)
            d.vertexFunction = lib.makeFunction(name: "vobj"); d.fragmentFunction = lib.makeFunction(name: "fobj")
            objPipe = try device.makeRenderPipelineState(descriptor: d)
            d.fragmentFunction = lib.makeFunction(name: "fpts")
            ptsPipe = try device.makeRenderPipelineState(descriptor: d)
            d.vertexFunction = lib.makeFunction(name: "vlens"); d.fragmentFunction = lib.makeFunction(name: "flens")
            lensPipe = try device.makeRenderPipelineState(descriptor: d)
        } catch { shaderErr = error.localizedDescription; errs.append("the drawing program: " + shaderErr) }
        let ds = MTLDepthStencilDescriptor(); ds.depthCompareFunction = .less; ds.isDepthWriteEnabled = true
        depthState = device.makeDepthStencilState(descriptor: ds)
        let cd = MTLDepthStencilDescriptor(); cd.depthCompareFunction = .always; cd.isDepthWriteEnabled = false
        camDepth = device.makeDepthStencilState(descriptor: cd)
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
        let was = prev[key] ?? false; prev[key] = on
        if claimed.contains(key) { return false } // (app 9) a hook has this button
        return on && !was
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
        if flying {
            // (app 8) jet flight: the page's own sums, step by step
            if let f = flight {
                fl = f.step(dt, sx: lx, sy: ly, thr: g.rightTrigger.value, brk: g.leftTrigger.value)
                topSpeed = max(topSpeed, fl.top); flownKm = fl.km; stallsAll = fl.stalls
                if fl.warn != warnWas { if !fl.warn.isEmpty { warnCounts[fl.warn, default: 0] += 1 }; warnWas = fl.warn; showWarn() }
            }
            if pressed("rs", g.rightThumbstickButton?.isPressed ?? false), model != nil { thirdPerson.toggle() }
        } else if let t = terrain, !claimed.contains("sticks") {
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
        if pressed("a", g.buttonA.isPressed), !standing, !flying { standing = true; stand = simd_float3(tv.cx, 0, tv.cz); stands += 1 }
        if pressed("lb", g.leftShoulder.isPressed) { if flying { land() } else { takeOff(head) } }
        if pressed("b", g.buttonB.isPressed) { if flying { land() } else if standing { standing = false } else { close(); return } }
        if pressed("dd", g.dpad.down.isPressed) { // (app 8) see-through: ARKit's camera picture behind the ground
            seeThrough.toggle()
            if seeThrough, !useAR, ARWorldTrackingConfiguration.isSupported { headMode = 0; headSwitches += 1; needCentre = true; arToMotion = nil; startAR() }
        }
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

    // ---------- (app 8) jet flight ----------

    private func takeOff(_ head: simd_float3x3) {
        guard let f = flight, let t = terrain else {
            setLabels(flight == nil ? "Jet flight needs the page's flight sums\n" + (flightErr.isEmpty ? "(open this from a page of 0.11.10 or later)" : flightErr) : "Wait for the place to load"); return
        }
        let x = standing ? stand.x : tv.cx, z = standing ? stand.z : tv.cz
        var fw = -head.columns.2; fw.y = 0; fw = simd_length(fw) > 0.01 ? simd_normalize(fw) : simd_float3(0, 0, -1)
        let facing = atan2(-fw.x, -fw.z)
        // taken off over the highest ground in the first 3 km ahead, as the page does, so no PULL UP at once
        var top = t.ground(x, z)
        for d in stride(from: Float(250), through: 3000, by: 250) {
            let px = x + fw.x * d, pz = z + fw.z * d
            if abs(px) <= t.size / 2, abs(pz) <= t.size / 2 { top = max(top, t.ground(px, pz)) }
        }
        f.setGround(t); f.start(x: x, z: z, groundTop: top, facing: facing)
        flyHdg0 = facing; flying = true; standing = true; flights += 1; warnWas = ""
        fl = f.step(0.001, sx: 0, sy: 0, thr: 0, brk: 0)
        setLabels("Jet flight · RT faster · LT slower · left stick roll and pull\nB or LB lands" + (model != nil ? " · right stick press: plane view" : ""))
    }

    private func land() {
        guard flying else { return }
        flight?.stop(); flying = false
        if let t = terrain { stand = simd_float3(max(-t.size / 2, min(t.size / 2, fl.x)), 0, max(-t.size / 2, min(t.size / 2, fl.z))) }
        standing = true; needCentre = true; warnWas = ""
    }

    private func showWarn() { if flying { setLabels(fl.warn.isEmpty ? String(format: "%.0f m/s", fl.v) : "⚠ " + fl.warn) } }

    // the plane's turn: heading, then climb, then bank (nose to -z, as the mesh standard has it)
    private func planeTurn() -> simd_float4x4 {
        let yawM = Self.yaw(fl.hdg)
        let cp = cos(fl.pitch), sp = sin(fl.pitch)
        let pitchM = simd_float4x4(columns: (simd_float4(1, 0, 0, 0), simd_float4(0, cp, sp, 0), simd_float4(0, -sp, cp, 0), simd_float4(0, 0, 0, 1)))
        let bankM = simd_float4x4(simd_quatf(angle: fl.bank, axis: simd_float3(0, 0, -1)))
        return yawM * pitchM * bankM
    }

    // ---------- (app 8) see-through: ARKit's camera picture ----------

    // (app 9) the lens fitting for this screen and sharpness, and the eyes' own picture (both eyes side by side)
    private func lensFit() {
        guard extra.lens else { lens = nil; return }
        let b = mtk.bounds.size, ds = mtk.drawableSize
        let key = "\(b.width)x\(b.height) \(ds.width)x\(ds.height) \(extra.lensSize)"
        if key == lensKey, lens != nil { return }
        lensKey = key
        guard b.width > 0, b.height > 0 else { lens = nil; return }
        let L = NativeLens(w: Float(max(b.width, b.height)), h: Float(min(b.width, b.height)), pr: Float(min(2.5, max(ds.width, ds.height) / max(b.width, b.height))), pct: extra.lensSize) // (at most 2.5 pixels a point, as the page: each eye 1186 across)
        let cd = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: L.ew * 2, height: L.eh, mipmapped: false)
        cd.usage = [.renderTarget, .shaderRead]; cd.storageMode = .private
        let dd = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .depth32Float, width: L.ew * 2, height: L.eh, mipmapped: false)
        dd.usage = .renderTarget; dd.storageMode = .private
        guard let ct = device.makeTexture(descriptor: cd), let dt = device.makeTexture(descriptor: dd) else { lens = nil; return }
        let rp = MTLRenderPassDescriptor()
        rp.colorAttachments[0].texture = ct; rp.colorAttachments[0].loadAction = .clear; rp.colorAttachments[0].storeAction = .store
        rp.depthAttachment.texture = dt; rp.depthAttachment.loadAction = .clear; rp.depthAttachment.storeAction = .dontCare; rp.depthAttachment.clearDepth = 1
        lensTex = ct; lensDepth = dt; lensPass = rp; lens = L
    }

    private func camTextures() -> (MTLTexture, MTLTexture, CVMetalTexture, CVMetalTexture, CGAffineTransform)? {
        guard seeThrough, let cache = camCache, let f = ar.currentFrame else { return nil }
        let pb = f.capturedImage
        guard CVPixelBufferGetPlaneCount(pb) >= 2 else { return nil }
        let pf = CVPixelBufferGetPixelFormatType(pb) // (app 9) 8-bit two-plane only; video range or full range
        guard pf == kCVPixelFormatType_420YpCbCr8BiPlanarFullRange || pf == kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange else {
            if camFormatErr.isEmpty { camFormatErr = "see-through: camera picture in a form this app cannot read (\(pf))"; errs.append(camFormatErr) }
            return nil
        }
        camVideoRange = pf == kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange
        var yRef: CVMetalTexture?, cRef: CVMetalTexture?
        CVMetalTextureCacheCreateTextureFromImage(nil, cache, pb, nil, .r8Unorm, CVPixelBufferGetWidthOfPlane(pb, 0), CVPixelBufferGetHeightOfPlane(pb, 0), 0, &yRef)
        CVMetalTextureCacheCreateTextureFromImage(nil, cache, pb, nil, .rg8Unorm, CVPixelBufferGetWidthOfPlane(pb, 1), CVPixelBufferGetHeightOfPlane(pb, 1), 0, &cRef)
        guard let yr = yRef, let cr = cRef, let yt = CVMetalTextureGetTexture(yr), let ct = CVMetalTextureGetTexture(cr) else { return nil }
        let ds = mtk.drawableSize
        // from the eye's own 0-1 corners into the camera picture's (ARKit's display transform, turned back)
        let vp = lens.map { CGSize(width: $0.ew, height: $0.eh) } ?? CGSize(width: ds.width / 2, height: ds.height)
        let t = f.displayTransform(for: orientation, viewportSize: vp).inverted()
        return (yt, ct, yr, cr, t)
    }

    // ---------- (app 9) the page's scene, hooks and outputs ----------

    // ops: add (id, and NativeSceneMaker.build's keys), set (id, m, show, space, size, unlit, tex), remove (id), clear,
    // ground (name, n, size, heights, tex), sky (rgb, or none), hud (text), claim (buttons: a b x y lb menu ls rs du dd dl
    // dr, and "sticks"; [] gives them back), rumble (strength 0-1, secs), tap (style: light, medium, heavy), say (text),
    // post (data: to the page), tell (data: to the hooks), count (key: counted in the result), error (text)
    func applyOp(_ op: [String: Any], from: String) {
        guard let kind = op["op"] as? String else { return }
        opsDone += 1; if from == "page" { pageOps += 1 }
        let id = op["id"] as? String ?? ""
        switch kind {
        case "add":
            if let o = NativeSceneMaker.build(device, op) { objs[id] = o } else { errs.append("scene: \(id) could not be made") }
        case "set":
            if let o = objs[id] { NativeSceneMaker.style(o, op); if op["tex"] != nil { o.tex = NativeSceneMaker.texture(device, op["tex"]) } }
        case "remove": objs[id] = nil
        case "clear": objs.removeAll()
        case "ground":
            let n = (op["n"] as? NSNumber)?.intValue ?? 0, size = (op["size"] as? NSNumber)?.floatValue ?? 0
            if let hs = NativeSceneMaker.floats(op["heights"]), size > 0, let g = NativeTerrainMaker.grid(device, hs, size: size, n: n) {
                loadingIdx = -1; terrain = g; groundName = op["name"] as? String ?? "the page's ground"; groundTex = NativeSceneMaker.texture(device, op["tex"])
                tv = (0, 1, 0, 0); stand = .zero
                if flying { flight?.stop(); flying = false; standing = true }
                flight?.setGround(g); hooks?.setGround(g); loads.append(groundName + " (from the page)")
            } else { errs.append("scene: the ground could not be made") }
        case "placePic": // { index, tex }: the picture over one of the places' ground (the page's aerial photo), kept for when it shows
            // made off the main thread (a big picture takes some milliseconds)
            guard let want = (op["index"] as? NSNumber)?.intValue else { break }
            let dev = device, v = op["tex"]
            DispatchQueue.global(qos: .userInitiated).async { [weak self] in
                let tx = NativeSceneMaker.texture(dev, v)
                DispatchQueue.main.async {
                    guard let self = self else { return }
                    self.placePics[want] = tx; if tx != nil { self.picCount += 1 } else { self.errs.append("photo for place \(want + 1) could not be read") }
                    if self.placeIdx == want, self.groundName.isEmpty, self.terrain != nil { self.groundTex = tx }
                }
            }
        case "see": // { on }: the camera's picture behind the ground, as D-pad down
            let on = op["on"] as? Bool ?? !seeThrough
            if on != seeThrough { seeThrough = on
                if seeThrough, !useAR, ARWorldTrackingConfiguration.isSupported { headMode = 0; headSwitches += 1; needCentre = true; arToMotion = nil; startAR() } }
        case "sky":
            if let c = op["rgb"] as? [NSNumber], c.count >= 3 { sky = simd_float4(c[0].floatValue, c[1].floatValue, c[2].floatValue, 1) } else { sky = nil }
        case "hud": hud = op["text"] as? String ?? ""; setLabels(hud)
        case "claim": claimed = Set((op["buttons"] as? [String]) ?? [])
        case "rumble": rumble(Float((op["strength"] as? NSNumber)?.doubleValue ?? 0.6), (op["secs"] as? NSNumber)?.doubleValue ?? 0.15)
        case "tap":
            let st = op["style"] as? String
            UIImpactFeedbackGenerator(style: st == "heavy" ? .heavy : st == "light" ? .light : .medium).impactOccurred(); taps += 1
        case "say":
            if let t = op["text"] as? String, !t.isEmpty { speech.speak(AVSpeechUtterance(string: t)); says += 1 }
        case "post": if let d = op["data"] as? [String: Any] { onMessage?(d); messages += 1 }
        case "tell": if let d = op["data"] { hooks?.tell(d) }
        case "count": if let k = op["key"] as? String { hookCounts[k, default: 0] += 1 }
        case "error": hookErrs += 1; hookLastErr = op["text"] as? String ?? ""
        default: break
        }
    }

    private func rumble(_ strength: Float, _ secs: Double) {
        guard let c = GCController.current ?? GCController.controllers().first, let h = c.haptics else { return }
        if padEngine == nil { padEngine = h.createEngine(withLocality: .default); try? padEngine?.start() }
        let e = CHHapticEvent(eventType: .hapticContinuous, parameters: [CHHapticEventParameter(parameterID: .hapticIntensity, value: max(0, min(1, strength)))],
                              relativeTime: 0, duration: max(0.02, min(2, secs)))
        if let p = try? CHHapticPattern(events: [e], parameters: []), let pl = try? padEngine?.makePlayer(with: p) { try? pl.start(atTime: CHHapticTimeImmediate); rumbles += 1 }
    }

    // each button press with the controller's own time for it (the same clock as CACurrentMediaTime), for reaction timing
    private func watchPresses() {
        let hook: () -> Void = { [weak self] in
            guard let self = self, let c = GCController.current ?? GCController.controllers().first, let g = c.extendedGamepad else { return }
            let named: [(String, GCControllerButtonInput)] = [("a", g.buttonA), ("b", g.buttonB), ("x", g.buttonX), ("y", g.buttonY), ("lb", g.leftShoulder),
                ("rb", g.rightShoulder), ("lt", g.leftTrigger), ("rt", g.rightTrigger), ("du", g.dpad.up), ("dd", g.dpad.down), ("dl", g.dpad.left),
                ("dr", g.dpad.right), ("menu", g.buttonMenu)]
            for (name, b) in named {
                b.pressedChangedHandler = { [weak self] _, _, on in
                    guard on, let self = self else { return }
                    self.presses.append([name, g.lastEventTimestamp])
                    if self.presses.count > 32 { self.presses.removeFirst(self.presses.count - 32) }
                }
            }
        }
        hook()
        pressObs = NotificationCenter.default.addObserver(forName: .GCControllerDidConnect, object: nil, queue: .main) { _ in hook() }
    }

    private func hookState(_ dt: Float, _ head: simd_float3x3) -> [String: Any] {
        var pad: [String: Any] = [:]
        if let c = GCController.current ?? GCController.controllers().first, let g = c.extendedGamepad {
            var down: [String] = []
            for (n, b) in [("a", g.buttonA), ("b", g.buttonB), ("x", g.buttonX), ("y", g.buttonY), ("lb", g.leftShoulder), ("rb", g.rightShoulder),
                           ("du", g.dpad.up), ("dd", g.dpad.down), ("dl", g.dpad.left), ("dr", g.dpad.right), ("menu", g.buttonMenu)] where b.isPressed { down.append(n) }
            pad = ["lx": g.leftThumbstick.xAxis.value, "ly": g.leftThumbstick.yAxis.value, "rx": g.rightThumbstick.xAxis.value, "ry": g.rightThumbstick.yAxis.value,
                   "lt": g.leftTrigger.value, "rt": g.rightTrigger.value, "down": down, "presses": presses]
        }
        presses = []
        let h = head
        var st: [String: Any] = ["t": CACurrentMediaTime() - openedAt, "now": CACurrentMediaTime(), "dt": dt, "mode": flying ? "fly" : standing ? "stand" : "table",
                  "place": groundName.isEmpty ? places[placeIdx].name : groundName, "pad": pad, "alt": relAlt, "kPa": pressure, "fps": lastSecFps,
                  "head": [h.columns.0.x, h.columns.0.y, h.columns.0.z, h.columns.1.x, h.columns.1.y, h.columns.1.z, h.columns.2.x, h.columns.2.y, h.columns.2.z],
                  "headPos": [headPos.x, headPos.y, headPos.z], "table": ["yaw": tv.yaw, "zoom": tv.zoom, "cx": tv.cx, "cz": tv.cz]]
        if let t = terrain {
            st["ground"] = ["size": t.size, "low": t.low, "high": t.high]
            st["stand"] = [stand.x, t.ground(stand.x, stand.z) + eyeH + stand.y, stand.z]
        }
        if flying { st["flight"] = ["x": fl.x, "y": fl.y, "z": fl.z, "hdg": fl.hdg, "pitch": fl.pitch, "bank": fl.bank, "v": fl.v, "warn": fl.warn] }
        return st
    }

    private func runHooks(_ dt: Float, _ head: simd_float3x3) {
        guard let h = hooks, h.count > 0 else { return }
        for op in h.run(Double(dt), hookState(dt, head)) { applyOp(op, from: "hook") }
    }

    // the page's objects, in one eye: world (the ground's metres, with the ground), table (the table's own metres) or head
    private func drawObjs(_ enc: MTLRenderCommandEncoder, proj: simd_float4x4, viewM: simd_float4x4, ground: simd_float4x4, table: simd_float4x4,
                          sun: simd_float4, fogC: simd_float4, fog: simd_float4, eyes: simd_float3x3) {
        guard !objs.isEmpty, let op = objPipe, let pp = ptsPipe else { return }
        for (_, o) in objs where o.show {
            let base = o.space == 1 ? table : o.space == 2 ? matrix_identity_float4x4 : ground
            var full = base * o.m
            if o.face, o.space != 2 { // turned to face the eyes, keeping its place and size
                let sc = simd_length(simd_float3(full.columns.0.x, full.columns.0.y, full.columns.0.z))
                full = simd_float4x4(columns: (simd_float4(eyes.columns.0 * sc, 0), simd_float4(eyes.columns.1 * sc, 0), simd_float4(eyes.columns.2 * sc, 0), full.columns.3))
            }
            let mv = o.space == 2 ? full : viewM * full
            var u = NativeObjUniforms(mvp: proj * mv, normal: full.inverse.transpose, sun: sun, fogColour: fogC, fogRange: fog,
                                      flags: simd_float4(o.tex != nil ? 1 : 0, o.size * Float(view.traitCollection.displayScale * sharp), o.unlit || o.kind != 0 ? 1 : 0, 0))
            enc.setRenderPipelineState(o.kind == 1 ? pp : op)
            enc.setVertexBuffer(o.vbuf, offset: 0, index: 0)
            enc.setVertexBytes(&u, length: MemoryLayout<NativeObjUniforms>.stride, index: 1)
            enc.setFragmentBytes(&u, length: MemoryLayout<NativeObjUniforms>.stride, index: 1)
            enc.setFragmentTexture(o.tex ?? blank, index: 0)
            let prim: MTLPrimitiveType = o.kind == 1 ? .point : o.kind == 2 ? .line : .triangle
            if let ib = o.ibuf { enc.drawIndexedPrimitives(type: prim, indexCount: o.count, indexType: .uint32, indexBuffer: ib, indexBufferOffset: 0) }
            else { enc.drawPrimitives(type: prim, vertexStart: 0, vertexCount: o.count) }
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
        runHooks(dt, head)
        head = headBasis()
        lensFit()
        guard let pipe = pipeline, let q = queue, let screenRp = view.currentRenderPassDescriptor, let drawable = view.currentDrawable,
              let cb = q.makeCommandBuffer() else { return }
        let lensed = lens != nil && lensPass != nil && lensPipe != nil
        let rp = lensed ? lensPass! : screenRp
        // each eye's place in the picture drawn now: its half of the screen, or its half of the eyes' own picture
        let eyePxW = lensed ? Double(lens!.ew) : Double(view.drawableSize.width) / 2, eyePxH = lensed ? Double(lens!.eh) : Double(view.drawableSize.height)
        let eyeVP = { (eye: Int) in MTLViewport(originX: Double(eye) * eyePxW, originY: 0, width: eyePxW, height: eyePxH, znear: 0, zfar: 1) }
        rp.colorAttachments[0].clearColor = standing || flying ? MTLClearColor(red: 0.62, green: 0.70, blue: 0.80, alpha: 1)
                                                     : MTLClearColor(red: 0x22 / 255.0, green: 0x1c / 255.0, blue: 0x17 / 255.0, alpha: 1)
        let cam = camTextures()
        if let k = sky, standing || flying { rp.colorAttachments[0].clearColor = MTLClearColor(red: Double(k.x), green: Double(k.y), blue: Double(k.z), alpha: 1) }
        if terrain == nil, !objs.isEmpty { rp.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 1) }
        if cam != nil { rp.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 1) }
        guard let enc = cb.makeRenderCommandEncoder(descriptor: rp) else { return }
        if let c = cam, let cp = camPipe {
            let (yt, ct, yr, cr, tf) = c
            // the camera's picture first, in each eye, with nothing written to depth: the ground and plane go over it
            var m = [simd_float4(Float(tf.a), Float(tf.b), Float(tf.c), Float(tf.d)), simd_float4(Float(tf.tx), Float(tf.ty), 0, 0)]
            enc.setRenderPipelineState(cp); enc.setDepthStencilState(camDepth); enc.setCullMode(.none)
            enc.setVertexBytes(&m, length: MemoryLayout<simd_float4>.stride * 2, index: 0)
            enc.setFragmentTexture(yt, index: 0); enc.setFragmentTexture(ct, index: 1)
            var look = simd_float4(camVideoRange ? 1 : 0, 0.35, 1.18, 0); enc.setFragmentBytes(&look, length: MemoryLayout<simd_float4>.stride, index: 0)
            for eye in 0..<2 {
                enc.setViewport(eyeVP(eye))
                enc.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
            }
            cb.addCompletedHandler { _ in _ = yr; _ = cr } // (the camera's textures held until the chip is done with them)
        }
        if let t = terrain {
            enc.setRenderPipelineState(pipe)
            enc.setDepthStencilState(depthState)
            enc.setCullMode(.none)
            enc.setVertexBuffer(t.vbuf, offset: 0, index: 0)
            let model: simd_float4x4, eyeAt: simd_float3, near: Float, far: Float
            var fog: simd_float4, fogC: simd_float4
            if flying {
                model = matrix_identity_float4x4
                eyeAt = simd_float3(fl.x, fl.y, fl.z)
                near = 1; far = t.size * 4
                fog = simd_float4(t.size * 0.4, t.size * 2, 0, 0); fogC = sky ?? simd_float4(0.62, 0.70, 0.80, 1)
            } else if standing {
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
            if standing || flying, let k = sky { fogC = k }
            fog.z = t.size; fog.w = groundTex != nil ? 1 : 0 // (app 9) the ground's size, for its picture's place, and whether it has one
            enc.setFragmentTexture(groundTex ?? blank, index: 0)
            let tableM = Self.translate(tableAt) * Self.yaw(tv.yaw)
            let normal = model.inverse.transpose
            let flat = Self.perspective(fovY, Float(eyePxW / max(eyePxH, 1)), near, far)
            let sun = simd_float4(simd_normalize(simd_float3(-0.4, 0.8, 0.45)), 0)
            // (app 8) in flight: the head turned with the jet's heading, leaned into its bank; in third person, behind the plane
            var eyeBasis = head, planeM: simd_float4x4? = nil
            var eyeBase = eyeAt
            if flying {
                let body = simd_float3x3(simd_quatf(angle: fl.hdg - flyHdg0, axis: simd_float3(0, 1, 0)))
                let ahead = simd_float3(-sin(fl.hdg), 0, -cos(fl.hdg))
                eyeBasis = simd_float3x3(simd_quatf(angle: fl.lean, axis: ahead)) * body * head
                if thirdPerson, let plane = self.model {
                    let back = max(20, plane.length * 2.2)
                    planeM = Self.translate(eyeAt) * planeTurn()
                    eyeBase = eyeAt - ahead * back + simd_float3(0, back * 0.3, 0)
                    let gr = t.ground(eyeBase.x, eyeBase.z); if eyeBase.y < gr + 5 { eyeBase.y = gr + 5 }
                }
            }
            for eye in 0..<2 {
                let at = eyeBase + headPos + eyeBasis.columns.0 * (eye == 0 ? -eyeSep / 2 : eyeSep / 2)
                let rt = eyeBasis.transpose
                var viewM = simd_float4x4(columns: (simd_float4(rt.columns.0, 0), simd_float4(rt.columns.1, 0), simd_float4(rt.columns.2, 0), simd_float4(0, 0, 0, 1)))
                viewM.columns.3 = simd_float4(-(rt * at), 1)
                let proj = lens?.proj(eye, near, far) ?? flat
                var u = NativeUniforms(mvp: proj * viewM * model, normal: normal, sun: sun, fogColour: fogC, fogRange: fog)
                enc.setViewport(eyeVP(eye))
                enc.setVertexBytes(&u, length: MemoryLayout<NativeUniforms>.stride, index: 1)
                enc.setFragmentBytes(&u, length: MemoryLayout<NativeUniforms>.stride, index: 1)
                enc.drawIndexedPrimitives(type: .triangle, indexCount: t.count, indexType: .uint32, indexBuffer: t.ibuf, indexBufferOffset: 0)
                if !objs.isEmpty {
                    drawObjs(enc, proj: proj, viewM: viewM, ground: model, table: tableM, sun: sun, fogC: fogC, fog: simd_float4(fog.x, fog.y, 0, 0), eyes: eyeBasis)
                    enc.setRenderPipelineState(pipe); enc.setVertexBuffer(t.vbuf, offset: 0, index: 0); enc.setFragmentTexture(groundTex ?? blank, index: 0)
                }
                if let pm = planeM, let md = self.model, let mp = modelPipe {
                    var mu = NativeUniforms(mvp: proj * viewM * pm, normal: pm.inverse.transpose, sun: sun, fogColour: fogC, fogRange: fog)
                    enc.setRenderPipelineState(mp)
                    enc.setVertexBuffer(md.vbuf, offset: 0, index: 0)
                    enc.setVertexBytes(&mu, length: MemoryLayout<NativeUniforms>.stride, index: 1)
                    enc.setFragmentBytes(&mu, length: MemoryLayout<NativeUniforms>.stride, index: 1)
                    enc.drawIndexedPrimitives(type: .triangle, indexCount: md.count, indexType: .uint32, indexBuffer: md.ibuf, indexBufferOffset: 0)
                    enc.setRenderPipelineState(pipe); enc.setVertexBuffer(t.vbuf, offset: 0, index: 0)
                }
            }
        }
        enc.endEncoding()
        // (app 9) the lenses: both eyes' pictures onto the screen, each through its lens
        if lensed, let L = lens, let lp = lensPipe, let tex = lensTex {
            screenRp.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 1)
            screenRp.colorAttachments[0].loadAction = .clear
            if let le = cb.makeRenderCommandEncoder(descriptor: screenRp) {
                let ds = view.drawableSize
                le.setRenderPipelineState(lp); le.setDepthStencilState(camDepth); le.setCullMode(.none)
                le.setFragmentTexture(tex, index: 0)
                for eye in 0..<2 {
                    var lu = NativeLensUniforms(screen: simd_float4(Float(ds.width), Float(ds.height), eye == 0 ? 0 : 0.5, 0),
                                                sizeC: simd_float4(L.size.x, L.size.y, L.centre[eye].x, L.centre[eye].y),
                                                tans: L.tans(eye), k: simd_float4(NativeLens.k1, NativeLens.k2, L.cap, 0))
                    le.setViewport(MTLViewport(originX: Double(eye) * Double(ds.width) / 2, originY: 0, width: Double(ds.width) / 2, height: Double(ds.height), znear: 0, zfar: 1))
                    le.setFragmentBytes(&lu, length: MemoryLayout<NativeLensUniforms>.stride, index: 0)
                    le.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
                }
                le.endEncoding()
            }
        }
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
        if flying { flySecs += 1; if thirdPerson { thirdSecs += 1 } }
        if seeThrough { seeSecs += 1 }
        let t = Self.thermal()
        heat[t, default: 0] += 1
        if !heatWas.isEmpty, heatWas != t { heatChanges += 1 }
        heatWas = t
        let lvl = UIDevice.current.batteryLevel; if lvl >= 0 { if b0 < 0 { b0 = lvl }; b1 = lvl }
        lowPower = lowPower || ProcessInfo.processInfo.isLowPowerModeEnabled
        let chip = gpu.ms
        let name = !groundName.isEmpty ? groundName : terrain != nil ? places[placeIdx].name : "Loading " + places[loadingIdx >= 0 ? loadingIdx : placeIdx].name
        let help = now - openedAt < 8 ? "\nA stand · B back · D-pad place · up: head mode · Menu close" : ""
        if flying { showWarn(); return }
        if !hud.isEmpty { setLabels(hud); return }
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
                "leadMs": fusedFrames > 0 ? leadSum / Double(fusedFrames) * 1000 : 0,
                "app": 8, "flightReady": flight != nil, "flights": flights, "flySecs": flySecs, "thirdSecs": thirdSecs, "topSpeed": Double(topSpeed),
                "flownKm": Double(flownKm), "stalls": stallsAll, "warnings": warnCounts, "seeSecs": seeSecs,
                "model": model != nil ? extra.modelName : "", "modelTris": model?.tris ?? 0,
                "groundPics": picCount, "lens": lens != nil, "lensEye": lens.map { "\($0.ew) x \($0.eh)" } ?? "", "lensFov": lens.map { [Double($0.fovDeg.across), Double($0.fovDeg.upDown)] } ?? [],
                "api": NativeViewPlugin.api, "hooks": hooks?.count ?? 0, "hookErrors": hookErrs, "hookLastError": hookLastErr.isEmpty ? (hooks?.err ?? "") : hookLastErr,
                "hookCounts": hookCounts, "ops": opsDone, "pageOps": pageOps, "objects": objs.count, "ground": groundName,
                "rumbles": rumbles, "says": says, "taps": taps, "messages": messages, "altM": relAlt]
    }
}
