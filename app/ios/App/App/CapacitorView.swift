import SwiftUI
import UIKit
import CoreMotion
import WebKit
import Capacitor
import GameController
import CoreHaptics
import ARKit
import Vision
import CoreImage
import ImageIO
import RealityKit
import ModelIO
import ImageIO

// GEO-VR's iPhone app. The web page runs in Capacitor's web view: the site's page when online, or the copy built into
// the app (made by app/copy-web.cjs) when not. The native parts are added here, all kept in this one file so the Xcode
// project needs no new entries:
//  - GeoViewController: keeps the screen awake, drops the site's cached files when the app is put away, and
//    registers the parts below. (The status bar and home bar are hidden for the Cardboard viewer by Capacitor's
//    SystemBars setting in app/capacitor.config.json.)
//  - AltimeterPlugin: reads the barometer with Apple's altimeter (CMAltimeter), which Safari cannot do, and hands the
//    readings to the page (src/barometer.js asks for them once a second).
//  - ARTrackingPlugin: Apple's ARKit world tracking (camera plus motion sensors) for the head's turn and its position in
//    metres, Apple's hand finder (Vision) on ARKit's own camera pictures, and on phones with LiDAR a scanned mesh of
//    what is round you, coloured from the camera. The page's side is src/arkit.js.
//  - ScanFilesPlugin: keeps saved scans (3D files) in the app's own folder, which the Files app shows under
//    On My iPhone, GEO-VR, Scans; and hands one to the share sheet (AirDrop, Mail, Save to Files).
//  - (native part 4) PageWatch: a note when iOS closes the page, read by the page at its next start; ScanBlobs: the
//    LiDAR scan's pieces handed to the page as bytes (geoscan://) rather than as text.
//  - (native part 6) NativeViewPlugin, in its own file NativeView.swift: a trial of the headset view drawn by the
//    app's own Swift code (Metal), to compare with the page's view.
// The native part's number is GEO-VR-app/N in app/capacitor.config.json: raise it, and APP_NEEDS in src/barometer.js,
// when the page starts to use something new from here.

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        GeoViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

class GeoViewController: CAPBridgeViewController {
    private var pageWatch: PageWatch? // (native part 4) held here: a web view keeps its navigation delegate weakly

    // (native part 4) the web view is made with the scan's binary road (geoscan://, see ScanBlobs below)
    override func webViewConfiguration(for instanceConfiguration: InstanceConfiguration) -> WKWebViewConfiguration {
        let c = super.webViewConfiguration(for: instanceConfiguration)
        c.setURLSchemeHandler(ScanBlobs.shared, forURLScheme: ScanBlobs.scheme)
        return c
    }

    override func capacitorDidLoad() {
        // (native part 4) a note when iOS closes the page (see PageWatch); Capacitor's own handling still runs after it
        if let wv = webView { let w = PageWatch(wv.navigationDelegate); pageWatch = w; wv.navigationDelegate = w }
        bridge?.registerPluginInstance(AltimeterPlugin())
        bridge?.registerPluginInstance(ARTrackingPlugin())
        bridge?.registerPluginInstance(ScanFilesPlugin())
        bridge?.registerPluginInstance(DeviceStatePlugin())
        bridge?.registerPluginInstance(PadHapticsPlugin())
        bridge?.registerPluginInstance(ObjectCapturePlugin())
        bridge?.registerPluginInstance(NativeViewPlugin()) // (native part 6) the native view, in NativeView.swift
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        UIApplication.shared.isIdleTimerDisabled = true // the phone sits in a viewer: no screen lock mid-look
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        UIApplication.shared.isIdleTimerDisabled = false
    }

    // The app opens the site (server.url in app/capacitor.config.json), and the web view keeps the site's files for up
    // to 10 minutes. A merge in that time could give a new start page with older scripts. So whenever the app goes to
    // the background (as it does before it is closed), the site's cached files are dropped, and the next start fetches
    // one matching set. Saved settings (lens, place) and permissions are kept: only the cache goes.
    override func viewDidLoad() {
        super.viewDidLoad()
        NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { _ in
            GeoViewController.dropSiteCache()
        }
    }

    static func dropSiteCache() {
        let store = WKWebsiteDataStore.default()
        let kinds: Set<String> = [WKWebsiteDataTypeDiskCache, WKWebsiteDataTypeMemoryCache]
        store.fetchDataRecords(ofTypes: kinds) { records in
            store.removeData(ofTypes: kinds, for: records.filter { $0.displayName.contains("github.io") }) {}
        }
    }
}

// (native part 3) A pick, felt. Safari and the web view give a page no way to rumble a game controller on iOS, so the
// page asks here. With pad true (the pick came from the controller) and a controller that can rumble (an Xbox Wireless
// Controller can, through GameController's haptics), it is felt in the controller; otherwise as a short tap of the
// phone itself. kind: panel (a panel picked), move (it moves you), miss (nothing under the ring), back (to the table).
@objc(PadHapticsPlugin)
public class PadHapticsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PadHapticsPlugin"
    public let jsName = "PadHaptics"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnPromise)
    ]

    // Made, started and used only on the main queue. Made again when another controller is used or iOS stops it.
    private var engine: CHHapticEngine?
    private weak var engineFor: GCController?

    @objc func play(_ call: CAPPluginCall) {
        let kind = call.getString("kind") ?? "panel"
        let fromPad = call.getBool("pad") ?? true
        DispatchQueue.main.async {
            let (strength, sharpness, seconds) = Self.shape(kind)
            if fromPad && self.playOnPad(strength, sharpness, seconds) {
                call.resolve(["by": "controller"])
                return
            }
            let tap = UIImpactFeedbackGenerator(style: kind == "move" ? .medium : .light)
            tap.impactOccurred(intensity: CGFloat(max(0.35, strength)))
            call.resolve(["by": "phone"])
        }
    }

    // strength 0 to 1, sharpness 0 (a soft thud) to 1 (a crisp tick), and how long, in seconds
    static func shape(_ kind: String) -> (Float, Float, Double) {
        switch kind {
        case "move": return (0.9, 0.35, 0.09)
        case "miss": return (0.3, 0.9, 0.03)
        case "back": return (0.6, 0.6, 0.035)
        default: return (0.7, 0.8, 0.045)
        }
    }

    private func playOnPad(_ strength: Float, _ sharpness: Float, _ seconds: Double) -> Bool {
        guard let pad = GCController.current ?? GCController.controllers().first, let haptics = pad.haptics else { return false }
        do {
            if engine == nil || engineFor !== pad {
                engine?.stop(completionHandler: nil)
                guard let made = haptics.createEngine(withLocality: .default) else { return false }
                made.stoppedHandler = { [weak self] _ in DispatchQueue.main.async { self?.engine = nil } }
                made.resetHandler = { [weak self] in DispatchQueue.main.async { self?.engine = nil } }
                try made.start()
                engine = made
                engineFor = pad
            }
            guard let engine = engine else { return false }
            // a continuous event: the controllers' motors answer it more surely than a transient one
            let event = CHHapticEvent(eventType: .hapticContinuous, parameters: [
                CHHapticEventParameter(parameterID: .hapticIntensity, value: strength),
                CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness)
            ], relativeTime: 0, duration: seconds)
            let player = try engine.makePlayer(with: CHHapticPattern(events: [event], parameters: []))
            try player.start(atTime: CHHapticTimeImmediate)
            return true
        } catch {
            engine = nil
            return false
        }
    }
}

@objc(AltimeterPlugin)
public class AltimeterPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AltimeterPlugin"
    public let jsName = "Altimeter"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise)
    ]

    private let altimeter = CMAltimeter()
    // Written and read only on the main queue (the altimeter's updates are delivered there too).
    private var latest: JSObject = [:]

    // Starts the readings. Height change is measured from this moment. The first start shows iOS's
    // Motion & Fitness permission prompt (the text is NSMotionUsageDescription in Info.plist).
    @objc func start(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard CMAltimeter.isRelativeAltitudeAvailable() else {
                call.resolve(["available": false, "absolute": false])
                return
            }
            self.altimeter.stopRelativeAltitudeUpdates()
            self.latest = [:]
            self.altimeter.startRelativeAltitudeUpdates(to: .main) { data, error in
                if let error = error { self.latest["error"] = error.localizedDescription; return }
                guard let data = data else { return }
                self.latest["relativeAltitude"] = data.relativeAltitude.doubleValue // metres since start
                self.latest["pressureKPa"] = data.pressure.doubleValue // kilopascals
                self.latest["time"] = data.timestamp
            }
            var absolute = false
            if CMAltimeter.isAbsoluteAltitudeAvailable() {
                absolute = true
                self.altimeter.stopAbsoluteAltitudeUpdates()
                self.altimeter.startAbsoluteAltitudeUpdates(to: .main) { data, error in
                    guard error == nil, let data = data else { return }
                    self.latest["absoluteAltitude"] = data.altitude // metres above sea level
                    self.latest["absoluteAccuracy"] = data.accuracy
                    self.latest["absolutePrecision"] = data.precision
                }
            }
            call.resolve(["available": true, "absolute": absolute])
        }
    }

    // The newest readings (empty until the first one arrives, about a second after start).
    @objc func read(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            var out = self.latest
            out["authorization"] = Self.authorization()
            call.resolve(out)
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.altimeter.stopRelativeAltitudeUpdates()
            self.altimeter.stopAbsoluteAltitudeUpdates()
            call.resolve()
        }
    }

    private static func authorization() -> String {
        switch CMAltimeter.authorizationStatus() {
        case .authorized: return "allowed"
        case .denied: return "denied"
        case .restricted: return "restricted"
        case .notDetermined: return "not asked yet"
        @unknown default: return "unknown"
        }
    }
}

// ---------- ARKit ----------
// ARKit owns the back camera while it runs, so the web page's own camera (getUserMedia) is not used then: the hand is
// found here instead, with Apple's hand finder on ARKit's pictures, and sent to the page as 21 points in ARKit's world,
// at the distance the LiDAR measures (45 cm along the camera's line where there is no LiDAR).
// What goes to the page (as Capacitor events, which src/arkit.js listens for):
//  - "pose", every camera picture (60 a second): q, the phone's turn as a camera held upright (portrait), and p, its
//    position in metres, both in ARKit's world (y up, -z true north, x east: "gravity and heading"); s, the tracking state.
//  - "hand", up to 30 a second: j, the 21 points (wrist, then thumb, index, middle, ring, little, each from the knuckle
//    to the tip, the same order as Google's MediaPipe), in metres in ARKit's world; c, the camera's position then; d,
//    the hand's distance; ms, how long the look took. With no hand, j is missing.
// Asked for by the page: available, start, stop, scanStart, scanRead, scanStop, depth, photo.
// Everything here runs on one queue of its own (q), which is also ARKit's: no locks are needed.
@objc(ARTrackingPlugin)
public class ARTrackingPlugin: CAPPlugin, CAPBridgedPlugin, ARSessionDelegate {
    public let identifier = "ARTrackingPlugin"
    public let jsName = "ARTracking"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scanStart", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scanRead", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scanStop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "depth", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "photo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "camera", returnType: CAPPluginReturnPromise)
    ]

    private let q = DispatchQueue(label: "geovr.arkit")
    private let handQ = DispatchQueue(label: "geovr.hand")
    // The scan's heavy work (making the small pictures, colouring and packing the mesh) runs here, never on q, so ARKit's
    // next pictures, and with them the head's turn, never wait behind it. `snaps` is touched on packQ only.
    private let packQ = DispatchQueue(label: "geovr.scanpack", qos: .utility)
    private var snapBusy = false // (touched on q only)
    private var session: ARSession?
    private var config: ARWorldTrackingConfiguration?
    private var startCall: CAPPluginCall?
    private var frames = 0
    private var hands = true
    private var handBusy = false // (touched on q only)
    private let handReq: VNDetectHumanHandPoseRequest = {
        let r = VNDetectHumanHandPoseRequest()
        r.maximumHandCount = 1
        return r
    }()
    private static let joints: [VNHumanHandPoseObservation.JointName] = [
        .wrist, .thumbCMC, .thumbMP, .thumbIP, .thumbTip, .indexMCP, .indexPIP, .indexDIP, .indexTip,
        .middleMCP, .middlePIP, .middleDIP, .middleTip, .ringMCP, .ringPIP, .ringDIP, .ringTip,
        .littleMCP, .littlePIP, .littleDIP, .littleTip
    ]
    // the scan: mesh pieces changed since the page last asked, and pictures to colour them from
    private var scanning = false
    private var dirty = Set<UUID>()
    private var removed = Set<UUID>()
    private var snaps: [Snap] = []
    private var lastSnap: TimeInterval = 0
    private lazy var ci = CIContext(options: nil)
    // (app 9) the camera's picture sent to the page as it comes (for the web See-through with ARKit on): touched on q only
    private var camOn = false, camEvery: TimeInterval = 1.0 / 15, camWidth = 480, camLast: TimeInterval = 0, camBusy = false, camSent = 0

    private struct Snap {
        let rgb: [UInt8]; let w: Int; let h: Int // the picture, made small (about 480 across)
        let depth: [Float32]; let dw: Int; let dh: Int // the LiDAR's distances, if any
        let camFromWorld: simd_float4x4
        let fx: Float; let fy: Float; let cx: Float; let cy: Float // in the small picture's pixels
    }

    private static var lidar: Bool { ARWorldTrackingConfiguration.supportsSceneReconstruction(.mesh) }
    // (native part 5) while the phone is hot (iOS says serious or critical), the LiDAR's distances are switched off
    // unless a scan is running: the LiDAR fires its light many times a second whether or not anyone reads it, and the
    // page then pauses lining the ground up with it. They come back when the phone cools. (touched on q only)
    private var hot = false
    private var heatWatch: NSObjectProtocol?
    override public func load() {
        heatWatch = NotificationCenter.default.addObserver(forName: ProcessInfo.thermalStateDidChangeNotification, object: nil, queue: nil) { [weak self] _ in
            self?.q.async { self?.heatNow() }
        }
        q.async { self.heatNow() }
    }
    private func heatNow() {
        let t = ProcessInfo.processInfo.thermalState, h = t == .serious || t == .critical
        if h == hot { return }
        hot = h
        depthSet()
    }
    // the LiDAR's distances on or off by the heat and the scan (on q)
    private func depthSet() {
        guard Self.depthOK, let s = session, let c = config else { return }
        let want = scanning || !hot, has = c.frameSemantics.contains(.sceneDepth)
        if want == has { return }
        if want { c.frameSemantics.insert(.sceneDepth) } else { c.frameSemantics.remove(.sceneDepth) }
        s.run(c) // (no reset: the tracking carries on where it was)
    }
    private static var depthOK: Bool { ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth) }

    @objc func available(_ call: CAPPluginCall) {
        // (native part 4) bytes: where the page checks that it can fetch the scan's pieces as bytes (ScanBlobs)
        call.resolve(["supported": ARWorldTrackingConfiguration.isSupported, "lidar": Self.lidar, "depth": Self.depthOK,
                      "bytes": ScanBlobs.scheme + "://probe", "camera": true, "api": 9])
    }

    // Starts the tracking. Answers once the first picture is in (the first time, after iOS's camera question), or
    // with an error if the camera is not allowed or ARKit cannot run.
    @objc func start(_ call: CAPPluginCall) {
        let wantHands = call.getBool("hands", true)
        q.async {
            guard ARWorldTrackingConfiguration.isSupported else { call.reject("This phone cannot run ARKit world tracking."); return }
            let c = ARWorldTrackingConfiguration()
            c.worldAlignment = .gravityAndHeading
            c.isLightEstimationEnabled = false
            // (native part 5) the smallest camera picture ARKit offers at 60 a second, 1280 or more across: the camera's
            // picture is never shown in the headset (only the hand finder and the scan's colours read it), and a
            // smaller one is less work for the phone's camera chip every second it runs. Brian's 0.9.2 and 0.10.2 runs
            // reached "serious" heat in 3 to 4 minutes.
            if let f = ARWorldTrackingConfiguration.supportedVideoFormats
                .filter({ $0.framesPerSecond == 60 && $0.imageResolution.width >= 1280 })
                .min(by: { $0.imageResolution.width * $0.imageResolution.height < $1.imageResolution.width * $1.imageResolution.height }) { c.videoFormat = f }
            if Self.depthOK && !self.hot { c.frameSemantics.insert(.sceneDepth) }
            self.config = c
            self.hands = wantHands
            self.frames = 0
            self.handBusy = false
            self.startCall?.reject("Started again.")
            self.startCall = call
            let s = self.session ?? ARSession()
            s.delegate = self
            s.delegateQueue = self.q
            self.session = s
            s.run(c, options: [.resetTracking, .removeExistingAnchors])
            self.q.asyncAfter(deadline: .now() + 30) {
                if let pending = self.startCall, pending === call { self.startCall = nil; pending.reject("ARKit gave no camera picture in 30 seconds.") }
            }
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        q.async {
            self.session?.pause()
            self.camOn = false
            self.scanning = false; self.dirty = []; self.removed = []
            self.packQ.async { self.snaps = [] }
            ScanBlobs.shared.clear()
            call.resolve()
        }
    }

    // ---------- each camera picture ----------
    public func session(_ session: ARSession, didUpdate frame: ARFrame) {
        frames += 1
        if let call = startCall { startCall = nil; call.resolve(["started": true, "lidar": Self.lidar, "depth": frame.sceneDepth != nil, "video": "\(Int(frame.camera.imageResolution.width))x\(Int(frame.camera.imageResolution.height))"]) } // (native part 5: the camera picture's size, for the report)
        let cam = frame.camera
        let pose = simd_inverse(cam.viewMatrix(for: .portrait))
        let qv = simd_quatf(pose).vector
        let t = cam.transform.columns.3
        var state = "normal"
        switch cam.trackingState {
        case .normal: state = "normal"
        case .notAvailable: state = "not available"
        case .limited(let why):
            switch why {
            case .initializing: state = "starting"
            case .excessiveMotion: state = "moving too fast"
            case .insufficientFeatures: state = "too little to see"
            case .relocalizing: state = "finding its place again"
            @unknown default: state = "limited"
            }
        @unknown default: state = "unknown"
        }
        let data: [String: Any] = ["q": [Double(qv.x), Double(qv.y), Double(qv.z), Double(qv.w)], "p": [Double(t.x), Double(t.y), Double(t.z)], "t": frame.timestamp, "s": state,
                                   "w": Date().timeIntervalSince1970 * 1000] // (the wall clock as it leaves, so the page can say how long the bridge took)
        DispatchQueue.main.async { self.notifyListeners("pose", data: data) }
        if hands && !handBusy && frames % 2 == 0 { look(frame) }
        if scanning && !snapBusy && frame.timestamp - lastSnap > 0.5 { lastSnap = frame.timestamp; snap(frame) }
        if camOn && !camBusy && frame.timestamp - camLast >= camEvery * 0.9 { camLast = frame.timestamp; sendCamera(frame) }
    }

    // (app 9) camera({ on, fps (1-30, default 15), width (default 480) }): while on, a "camera" event for each picture:
    // jpeg (base64, upright), w, h, t (ARKit's time, the same as the "pose" event's), q and p (the camera's turn and place,
    // as "pose" gives them), and fx, fy, cx, cy, w0, h0 (the lens, in the full camera picture's pixels, as the sensor
    // lies: landscape, before it is turned upright). The JPEG is made off ARKit's queue; a picture is skipped while the
    // last is still being made, so the head's turn never waits for it.
    @objc func camera(_ call: CAPPluginCall) {
        let on = call.getBool("on", true), fps = max(1, min(30, call.getDouble("fps", 15))), width = max(64, min(1920, call.getInt("width", 480)))
        q.async {
            self.camOn = on; self.camEvery = 1 / fps; self.camWidth = width; self.camBusy = false
            call.resolve(["on": on, "running": self.session != nil, "sent": self.camSent])
        }
    }
    private func sendCamera(_ frame: ARFrame) {
        camBusy = true
        let buf = frame.capturedImage, cam = frame.camera, width = camWidth, t = frame.timestamp
        let K = cam.intrinsics, res = cam.imageResolution
        let pose = simd_inverse(cam.viewMatrix(for: .portrait)), qv = simd_quatf(pose).vector, p = cam.transform.columns.3
        let up = Self.uprightness(cam)
        packQ.async {
            let img = CIImage(cvPixelBuffer: buf).oriented(up)
            let s = CGFloat(width) / img.extent.width
            let small = img.transformed(by: CGAffineTransform(scaleX: s, y: s))
            let jpg = self.ci.jpegRepresentation(of: small, colorSpace: CGColorSpaceCreateDeviceRGB(), options: [kCGImageDestinationLossyCompressionQuality as CIImageRepresentationOption: 0.6])
            self.q.async { self.camBusy = false; if jpg != nil { self.camSent += 1 } }
            guard let j = jpg else { return }
            let data: [String: Any] = ["jpeg": j.base64EncodedString(), "w": Int(small.extent.width), "h": Int(small.extent.height), "t": t,
                                       "q": [Double(qv.x), Double(qv.y), Double(qv.z), Double(qv.w)], "p": [Double(p.x), Double(p.y), Double(p.z)],
                                       "fx": Double(K.columns.0.x), "fy": Double(K.columns.1.y), "cx": Double(K.columns.2.x), "cy": Double(K.columns.2.y),
                                       "w0": Double(res.width), "h0": Double(res.height)]
            DispatchQueue.main.async { self.notifyListeners("camera", data: data) }
        }
    }

    public func session(_ session: ARSession, didFailWithError error: Error) {
        let msg = (error as NSError).localizedDescription
        if let call = startCall { startCall = nil; call.reject(msg) }
        DispatchQueue.main.async { self.notifyListeners("trouble", data: ["error": msg]) }
    }

    public func sessionWasInterrupted(_ session: ARSession) {
        DispatchQueue.main.async { self.notifyListeners("trouble", data: ["error": "interrupted"]) }
    }

    public func session(_ session: ARSession, didAdd anchors: [ARAnchor]) {
        for a in anchors where a is ARMeshAnchor { dirty.insert(a.identifier); removed.remove(a.identifier) }
    }

    public func session(_ session: ARSession, didUpdate anchors: [ARAnchor]) {
        for a in anchors where a is ARMeshAnchor { dirty.insert(a.identifier) }
    }

    public func session(_ session: ARSession, didRemove anchors: [ARAnchor]) {
        for a in anchors where a is ARMeshAnchor { dirty.remove(a.identifier); removed.insert(a.identifier) }
    }

    // Which way up the camera's picture is, from gravity: Apple's hand finder works best on an upright picture.
    // ARKit's picture is the sensor's own: upright with the phone on its side, home end to the right.
    private static func uprightness(_ cam: ARCamera) -> CGImagePropertyOrientation {
        let gx = -cam.transform.columns.0.y, gy = -cam.transform.columns.1.y // gravity, along the picture's across and up
        if abs(gy) >= abs(gx) { return gy < 0 ? .up : .down }
        return gx > 0 ? .right : .left
    }

    // ---------- the hand, with Apple's hand finder ----------
    private func look(_ frame: ARFrame) {
        handBusy = true
        let pb = frame.capturedImage
        let depth = frame.sceneDepth?.depthMap
        let cam = frame.camera
        let ori = Self.uprightness(cam)
        let W = Float(cam.imageResolution.width), H = Float(cam.imageResolution.height)
        let K = cam.intrinsics, T = cam.transform
        handQ.async {
            let t0 = CACurrentMediaTime()
            var out: [String: Any] = [:]
            do {
                try VNImageRequestHandler(cvPixelBuffer: pb, orientation: ori, options: [:]).perform([self.handReq])
                if let obs = self.handReq.results?.first, let pts = try? obs.recognizedPoints(.all) {
                    // each point back in the sensor's picture (0 to 1, from the top left)
                    var uv = [SIMD2<Float>](); var conf = [Float]()
                    for name in Self.joints {
                        let p = pts[name]; let a = Float(p?.location.x ?? 0.5), b = 1 - Float(p?.location.y ?? 0.5)
                        switch ori {
                        case .up: uv.append(SIMD2(a, b))
                        case .down: uv.append(SIMD2(1 - a, 1 - b))
                        case .right: uv.append(SIMD2(b, 1 - a))
                        default: uv.append(SIMD2(1 - b, a))
                        }
                        conf.append(p?.confidence ?? 0)
                    }
                    if conf.filter({ $0 > 0.3 }).count >= 15 {
                        // the hand's distance: the middle of the LiDAR's distances at its points
                        var ds = [Float]()
                        if let dm = depth {
                            CVPixelBufferLockBaseAddress(dm, .readOnly)
                            let dw = CVPixelBufferGetWidth(dm), dh = CVPixelBufferGetHeight(dm), row = CVPixelBufferGetBytesPerRow(dm)
                            if let base = CVPixelBufferGetBaseAddress(dm) {
                                for (k, p) in uv.enumerated() where conf[k] > 0.3 {
                                    let x = min(dw - 1, max(0, Int(p.x * Float(dw)))), y = min(dh - 1, max(0, Int(p.y * Float(dh))))
                                    let d = base.advanced(by: y * row + x * 4).assumingMemoryBound(to: Float32.self).pointee
                                    if d.isFinite && d > 0.1 && d < 3 { ds.append(d) }
                                }
                            }
                            CVPixelBufferUnlockBaseAddress(dm, .readOnly)
                        }
                        let measured = ds.count >= 5
                        let d: Float = measured ? min(1.2, max(0.15, ds.sorted()[ds.count / 2])) : 0.45
                        var j = [Double]()
                        for p in uv {
                            let px = p.x * W, py = p.y * H
                            var r = SIMD3<Float>((px - K.columns.2.x) / K.columns.0.x, -(py - K.columns.2.y) / K.columns.1.y, -1)
                            if !measured { r = simd_normalize(r) * d } else { r = r * d }
                            let w = T * SIMD4<Float>(r.x, r.y, r.z, 1)
                            j.append(Double(w.x)); j.append(Double(w.y)); j.append(Double(w.z))
                        }
                        out["j"] = j
                        out["d"] = Double(d)
                        out["lidar"] = measured
                        out["c"] = [Double(T.columns.3.x), Double(T.columns.3.y), Double(T.columns.3.z)]
                    }
                }
            } catch {
                out["error"] = error.localizedDescription
            }
            out["ms"] = (CACurrentMediaTime() - t0) * 1000
            DispatchQueue.main.async { self.notifyListeners("hand", data: out) }
            self.q.async { self.handBusy = false }
        }
    }

    // ---------- the LiDAR scan ----------
    @objc func scanStart(_ call: CAPPluginCall) {
        q.async {
            guard Self.lidar, let s = self.session, let c = self.config else { call.reject(Self.lidar ? "ARKit is not running." : "This phone has no LiDAR."); return }
            c.sceneReconstruction = .mesh
            if Self.depthOK { c.frameSemantics.insert(.sceneDepth) } // (a scan colours and places its pieces with them, hot or not)
            self.dirty = []; self.removed = []; self.lastSnap = 0
            ScanBlobs.shared.clear() // (a block an earlier scan left behind is of no use now)
            self.packQ.async { self.snaps = [] }
            self.scanning = true
            s.run(c) // (no reset: the tracking carries on where it was)
            call.resolve(["scanning": true])
        }
    }

    @objc func scanStop(_ call: CAPPluginCall) {
        q.async {
            guard let s = self.session, let c = self.config else { call.resolve(); return }
            self.scanning = false
            self.packQ.async { self.snaps = [] }
            c.sceneReconstruction = []
            if self.hot && Self.depthOK { c.frameSemantics.remove(.sceneDepth) } // (native part 5: off again while hot)
            s.run(c)
            call.resolve()
        }
    }

    // The mesh pieces that changed since the last ask, at most about `budget` points at a time (the rest come next
    // time): each with its points in ARKit's world (base64 of 32-bit floats, x y z), a colour for each (base64 of
    // r g b a bytes; a = 0 where no picture saw it) and its triangles (base64 of 32-bit whole numbers).
    // (native part 4) With binary true the pieces come as one block of bytes instead, fetched by the page from
    // geoscan://blob/TOKEN (ScanBlobs): about a third smaller than text, and no text to make or unpick on either side.
    // Each piece is then { id, n, t, at }: n points, t triangles, starting `at` bytes into the block (its points, then
    // its colours, then its triangles). `again` is a list of piece ids the page asks for once more (a block it could
    // not fetch): they are counted as changed, so they come in a later read.
    @objc func scanRead(_ call: CAPPluginCall) {
        let budget = call.getInt("budget", 60000), binary = call.getBool("binary", false)
        let again = (call.getArray("again", String.self) ?? []).compactMap { UUID(uuidString: $0) }
        q.async {
            for u in again where !self.removed.contains(u) { self.dirty.insert(u) }
            guard let frame = self.session?.currentFrame else { call.resolve(["pieces": [Any](), "removed": [Any](), "pending": 0]); return }
            // on q, only a plain copy of each changed piece (its points already in ARKit's world)
            var raws = [RawPiece](); var used = 0
            for a in frame.anchors {
                guard let m = a as? ARMeshAnchor, self.dirty.contains(m.identifier) else { continue }
                let n = m.geometry.vertices.count
                if used > 0 && used + n > budget { continue }
                used += n; self.dirty.remove(m.identifier)
                raws.append(Self.copy(m))
            }
            let gone = self.removed.map { $0.uuidString }; self.removed = []
            let pending = self.dirty.count
            // the colouring and packing, on packQ
            self.packQ.async {
                if binary {
                    var blob = Data(), pieces = [[String: Any]]()
                    for r in raws {
                        let col = self.colours(r)
                        pieces.append(["id": r.id, "n": r.pos.count / 3, "t": r.idx.count / 3, "at": blob.count])
                        r.pos.withUnsafeBytes { blob.append(contentsOf: $0) }
                        col.withUnsafeBytes { blob.append(contentsOf: $0) }
                        r.idx.withUnsafeBytes { blob.append(contentsOf: $0) }
                    }
                    var out: [String: Any] = ["pieces": pieces, "removed": gone, "pending": pending, "bytes": blob.count]
                    if !raws.isEmpty { out["blob"] = ScanBlobs.shared.put(blob) }
                    call.resolve(out)
                    return
                }
                let pieces = raws.map { self.pack($0) }
                call.resolve(["pieces": pieces, "removed": gone, "pending": pending])
            }
        }
    }

    private struct RawPiece { let id: String; let pos: [Float32]; let idx: [UInt32] }

    private static func copy(_ m: ARMeshAnchor) -> RawPiece {
        let g = m.geometry, n = g.vertices.count, T = m.transform
        var pos = [Float32](repeating: 0, count: n * 3)
        let vb = g.vertices.buffer.contents().advanced(by: g.vertices.offset), stride = g.vertices.stride
        for i in 0..<n {
            let v = vb.advanced(by: i * stride).assumingMemoryBound(to: Float32.self)
            let w = T * SIMD4<Float>(v[0], v[1], v[2], 1)
            pos[i * 3] = w.x; pos[i * 3 + 1] = w.y; pos[i * 3 + 2] = w.z
        }
        let f = g.faces, tri = f.count, per = f.indexCountPerPrimitive, bpi = f.bytesPerIndex
        var idx = [UInt32](repeating: 0, count: tri * 3)
        let fb = f.buffer.contents()
        for k in 0..<(tri * 3) {
            let t = k / 3, c = k % 3, at = (t * per + c) * bpi
            idx[k] = bpi == 4 ? fb.advanced(by: at).assumingMemoryBound(to: UInt32.self).pointee : UInt32(fb.advanced(by: at).assumingMemoryBound(to: UInt16.self).pointee)
        }
        return RawPiece(id: m.identifier.uuidString, pos: pos, idx: idx)
    }

    // (on packQ) a colour for each point, and everything packed as text for the page
    private func colours(_ r: RawPiece) -> [UInt8] {
        let n = r.pos.count / 3
        var col = [UInt8](repeating: 0, count: n * 4)
        for i in 0..<n {
            if let c = colour(SIMD4<Float>(r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2], 1)) { col[i * 4] = c.0; col[i * 4 + 1] = c.1; col[i * 4 + 2] = c.2; col[i * 4 + 3] = 255 }
        }
        return col
    }

    private func pack(_ r: RawPiece) -> [String: Any] {
        let n = r.pos.count / 3, col = colours(r)
        let b64 = { (p: UnsafeRawBufferPointer) in Data(p).base64EncodedString() }
        return ["id": r.id, "n": n, "v": r.pos.withUnsafeBytes(b64), "c": col.withUnsafeBytes(b64), "i": r.idx.withUnsafeBytes(b64)]
    }

    // (on packQ) a point's colour from the newest small picture that saw it (and, with the LiDAR, saw it unhidden)
    private func colour(_ w: SIMD4<Float>) -> (UInt8, UInt8, UInt8)? {
        for s in snaps.reversed() {
            let c = s.camFromWorld * w
            if c.z > -0.05 { continue }
            let z = -c.z, u = s.fx * c.x / z + s.cx, v = -s.fy * c.y / z + s.cy
            if u < 0 || v < 0 || u >= Float(s.w) || v >= Float(s.h) { continue }
            if s.dw > 0 {
                let dx = min(s.dw - 1, Int(u / Float(s.w) * Float(s.dw))), dy = min(s.dh - 1, Int(v / Float(s.h) * Float(s.dh)))
                let d = s.depth[dy * s.dw + dx]
                if d.isFinite && d > 0 && abs(z - d) > 0.08 + 0.05 * d { continue }
            }
            let k = (Int(v) * s.w + Int(u)) * 3
            return (s.rgb[k], s.rgb[k + 1], s.rgb[k + 2])
        }
        return nil
    }

    // keeps a small copy of the camera's picture (and the LiDAR's distances), twice a second while scanning; the last 8.
    // Taken on q, made on packQ.
    private func snap(_ frame: ARFrame) {
        let pb = frame.capturedImage
        guard CVPixelBufferGetPlaneCount(pb) == 2 else { return }
        snapBusy = true
        let dm = frame.sceneDepth?.depthMap, camT = frame.camera.transform, K = frame.camera.intrinsics
        packQ.async {
            self.makeSnap(pb, dm, camT, K)
            self.q.async { self.snapBusy = false }
        }
    }

    private func makeSnap(_ pb: CVPixelBuffer, _ depthMap: CVPixelBuffer?, _ camT: simd_float4x4, _ K: simd_float3x3) {
        CVPixelBufferLockBaseAddress(pb, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(pb, .readOnly) }
        let W = CVPixelBufferGetWidthOfPlane(pb, 0), H = CVPixelBufferGetHeightOfPlane(pb, 0)
        let step = max(1, W / 480), w = W / step, h = H / step
        guard let yb = CVPixelBufferGetBaseAddressOfPlane(pb, 0), let cb = CVPixelBufferGetBaseAddressOfPlane(pb, 1) else { return }
        let yr = CVPixelBufferGetBytesPerRowOfPlane(pb, 0), cr = CVPixelBufferGetBytesPerRowOfPlane(pb, 1)
        let Y = yb.assumingMemoryBound(to: UInt8.self), C = cb.assumingMemoryBound(to: UInt8.self)
        var rgb = [UInt8](repeating: 0, count: w * h * 3)
        let clamp = { (x: Float) -> UInt8 in UInt8(max(0, min(255, x))) }
        for j in 0..<h {
            for i in 0..<w {
                let sx = i * step, sy = j * step
                let yv = Float(Y[sy * yr + sx])
                let at = (sy / 2) * cr + (sx / 2) * 2
                let u = Float(C[at]) - 128, v = Float(C[at + 1]) - 128
                let k = (j * w + i) * 3
                rgb[k] = clamp(yv + 1.402 * v); rgb[k + 1] = clamp(yv - 0.344136 * u - 0.714136 * v); rgb[k + 2] = clamp(yv + 1.772 * u)
            }
        }
        var depth = [Float32](); var dw = 0, dh = 0
        if let dm = depthMap {
            CVPixelBufferLockBaseAddress(dm, .readOnly)
            dw = CVPixelBufferGetWidth(dm); dh = CVPixelBufferGetHeight(dm)
            let row = CVPixelBufferGetBytesPerRow(dm)
            if let base = CVPixelBufferGetBaseAddress(dm) {
                depth = [Float32](repeating: 0, count: dw * dh)
                for y in 0..<dh { for x in 0..<dw { depth[y * dw + x] = base.advanced(by: y * row + x * 4).assumingMemoryBound(to: Float32.self).pointee } }
            } else { dw = 0; dh = 0 }
            CVPixelBufferUnlockBaseAddress(dm, .readOnly)
        }
        let sc = Float(w) / Float(W)
        snaps.append(Snap(rgb: rgb, w: w, h: h, depth: depth, dw: dw, dh: dh, camFromWorld: simd_inverse(camT),
                          fx: K.columns.0.x * sc, fy: K.columns.1.y * sc, cx: K.columns.2.x * sc, cy: K.columns.2.y * sc))
        if snaps.count > 8 { snaps.removeFirst() }
    }

    // ---------- for later use by the page, with no new install ----------
    // The LiDAR's distances now (base64 of 32-bit floats, metres, 256 x 192 on an iPhone 15 Pro), with the camera then.
    @objc func depth(_ call: CAPPluginCall) {
        q.async {
            guard let f = self.session?.currentFrame, let dm = f.sceneDepth?.depthMap else { call.reject(self.hot && Self.depthOK ? "the LiDAR is paused while the phone is hot" : "No LiDAR distances (no LiDAR, or ARKit is not running)."); return }
            CVPixelBufferLockBaseAddress(dm, .readOnly)
            let w = CVPixelBufferGetWidth(dm), h = CVPixelBufferGetHeight(dm), row = CVPixelBufferGetBytesPerRow(dm)
            var out = [Float32](repeating: 0, count: w * h)
            if let base = CVPixelBufferGetBaseAddress(dm) {
                for y in 0..<h { for x in 0..<w { out[y * w + x] = base.advanced(by: y * row + x * 4).assumingMemoryBound(to: Float32.self).pointee } }
            }
            CVPixelBufferUnlockBaseAddress(dm, .readOnly)
            let K = f.camera.intrinsics, T = f.camera.transform, R = f.camera.imageResolution
            call.resolve(["w": w, "h": h, "d": out.withUnsafeBytes { Data($0).base64EncodedString() },
                          "imageW": Double(R.width), "imageH": Double(R.height),
                          "fx": Double(K.columns.0.x), "fy": Double(K.columns.1.y), "cx": Double(K.columns.2.x), "cy": Double(K.columns.2.y),
                          "transform": (0..<4).flatMap { c in (0..<4).map { r in Double(T[c][r]) } }])
        }
    }

    // The camera's picture now, upright, as a JPEG (base64), `width` across (default 640).
    @objc func photo(_ call: CAPPluginCall) {
        let width = call.getInt("width", 640)
        q.async {
            guard let f = self.session?.currentFrame else { call.reject("ARKit is not running."); return }
            let img = CIImage(cvPixelBuffer: f.capturedImage).oriented(Self.uprightness(f.camera))
            let s = CGFloat(width) / img.extent.width
            let small = img.transformed(by: CGAffineTransform(scaleX: s, y: s))
            guard let jpg = self.ci.jpegRepresentation(of: small, colorSpace: CGColorSpaceCreateDeviceRGB(), options: [:]) else { call.reject("The picture could not be made."); return }
            call.resolve(["jpeg": jpg.base64EncodedString(), "w": Int(small.extent.width), "h": Int(small.extent.height)])
        }
    }
}

// ---------- saved scans ----------
// Files go in Documents/Scans. Info.plist's UIFileSharingEnabled and LSSupportsOpeningDocumentsInPlace make that folder
// show in the Files app (and in iTunes or the Apple Devices app on a PC). Names are kept to letters, digits, - _ and .
@objc(ScanFilesPlugin)
public class ScanFilesPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ScanFilesPlugin"
    public let jsName = "ScanFiles"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise)
    ]

    private func folder() throws -> URL {
        let docs = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        let dir = docs.appendingPathComponent("Scans", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    private func file(_ call: CAPPluginCall) throws -> URL {
        guard let name = call.getString("name"), !name.isEmpty, name.count <= 120,
              name.range(of: "^[A-Za-z0-9._-]+$", options: .regularExpression) != nil, !name.hasPrefix(".") else {
            throw NSError(domain: "ScanFiles", code: 1, userInfo: [NSLocalizedDescriptionKey: "That file name is not allowed."])
        }
        return try folder().appendingPathComponent(name)
    }

    // name, data (base64): written whole, replacing a file of that name
    @objc func save(_ call: CAPPluginCall) {
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let url = try self.file(call)
                guard let b64 = call.getString("data"), let data = Data(base64Encoded: b64) else { call.reject("No data to save."); return }
                try data.write(to: url, options: .atomic)
                call.resolve(["name": url.lastPathComponent, "bytes": data.count])
            } catch { call.reject(error.localizedDescription) }
        }
    }

    // every file, newest first: name, bytes, time (milliseconds since 1970)
    @objc func list(_ call: CAPPluginCall) {
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let urls = try FileManager.default.contentsOfDirectory(at: try self.folder(), includingPropertiesForKeys: [.fileSizeKey, .contentModificationDateKey])
                var out = [[String: Any]]()
                for u in urls {
                    let v = try u.resourceValues(forKeys: [.fileSizeKey, .contentModificationDateKey])
                    out.append(["name": u.lastPathComponent, "bytes": v.fileSize ?? 0, "time": (v.contentModificationDate ?? Date()).timeIntervalSince1970 * 1000])
                }
                out.sort { ($0["time"] as? Double ?? 0) > ($1["time"] as? Double ?? 0) }
                call.resolve(["files": out])
            } catch { call.reject(error.localizedDescription) }
        }
    }

    @objc func read(_ call: CAPPluginCall) {
        DispatchQueue.global(qos: .userInitiated).async {
            do { call.resolve(["data": try Data(contentsOf: try self.file(call)).base64EncodedString()]) } catch { call.reject(error.localizedDescription) }
        }
    }

    @objc func remove(_ call: CAPPluginCall) {
        DispatchQueue.global(qos: .userInitiated).async {
            do { try FileManager.default.removeItem(at: try self.file(call)); call.resolve() } catch { call.reject(error.localizedDescription) }
        }
    }

    // the share sheet for one file: AirDrop to a Mac or PC app, Mail, Save to Files, and so on
    @objc func share(_ call: CAPPluginCall) {
        let url: URL
        do { url = try file(call) } catch { call.reject(error.localizedDescription); return }
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else { call.reject("No screen to show the share sheet on."); return }
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = vc.view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.midY, width: 0, height: 0)
            sheet.completionWithItemsHandler = { _, done, _, _ in call.resolve(["shared": done]) }
            vc.present(sheet, animated: true)
        }
    }
}

// ---------- Apple's Object Capture: a rock from photos (app number 3) ----------
// Finer than the LiDAR's own shape: Apple's guided capture screen takes many photos (with the LiDAR's distances, for true
// size) as you walk round the rock, then builds a textured model on the phone (iOS 17 or newer, iPhones with LiDAR;
// on iOS Apple offers only its "reduced" detail level, the Mac's finer levels are not available on a phone). The model
// comes as a .usdz, which is kept, and is also turned into a .glb with its picture (texture) for the page and most 3D
// tools. Both go in Documents/Scans beside the other scans. The page writes the .json.
// Asked for by the page: available, capture { name }. capture answers once the files are written, or with an error
// ("cancelled" if the person backed out).
@objc(ObjectCapturePlugin)
public class ObjectCapturePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ObjectCapturePlugin"
    public let jsName = "ObjectCapture"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "capture", returnType: CAPPluginReturnPromise)
    ]
    private var screen: UIViewController?

    @objc func available(_ call: CAPPluginCall) {
        if #available(iOS 17.0, *) {
            Task { @MainActor in
                call.resolve(["capture": ObjectCaptureSession.isSupported, "build": PhotogrammetrySession.isSupported])
            }
        } else {
            call.resolve(["capture": false, "build": false, "why": "Object Capture needs iOS 17 or newer."])
        }
    }

    @objc func capture(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), !name.isEmpty, name.count <= 100,
              name.range(of: "^[A-Za-z0-9._-]+$", options: .regularExpression) != nil, !name.hasPrefix(".") else {
            call.reject("That file name is not allowed."); return
        }
        guard #available(iOS 17.0, *) else { call.reject("Object Capture needs iOS 17 or newer."); return }
        Task { @MainActor in
            guard ObjectCaptureSession.isSupported else { call.reject("This phone cannot run Object Capture (it needs LiDAR)."); return }
            guard let vc = self.bridge?.viewController else { call.reject("No screen to show the capture on."); return }
            let model = CaptureModel(name: name) { result in
                self.screen?.dismiss(animated: true)
                self.screen = nil
                switch result {
                case .success(let r): call.resolve(r)
                case .failure(let e): call.reject(e.localizedDescription)
                }
            }
            let host = UIHostingController(rootView: CaptureScreen(m: model))
            host.modalPresentationStyle = .fullScreen
            self.screen = host
            vc.present(host, animated: true)
            model.begin()
        }
    }
}

struct CaptureFailure: LocalizedError {
    let msg: String
    var errorDescription: String? { msg }
}

@available(iOS 17.0, *)
@MainActor
final class CaptureModel: ObservableObject {
    @Published var session: ObjectCaptureSession?
    @Published var phase = "capture" // capture, building
    @Published var label = "Starting the camera…"
    @Published var button = ""
    @Published var progress: Double = 0
    @Published var shots = 0
    let name: String
    private let done: (Result<[String: Any], Error>) -> Void
    private let work: URL
    private var finished = false

    init(name: String, done: @escaping (Result<[String: Any], Error>) -> Void) {
        self.name = name
        self.done = done
        self.work = FileManager.default.temporaryDirectory.appendingPathComponent("capture-" + UUID().uuidString, isDirectory: true)
    }

    private var images: URL { work.appendingPathComponent("Images", isDirectory: true) }
    private var checkpoints: URL { work.appendingPathComponent("Checkpoints", isDirectory: true) }

    func begin() {
        do {
            try FileManager.default.createDirectory(at: images, withIntermediateDirectories: true)
            try FileManager.default.createDirectory(at: checkpoints, withIntermediateDirectories: true)
        } catch { end(.failure(error)); return }
        let s = ObjectCaptureSession()
        var cfg = ObjectCaptureSession.Configuration()
        cfg.checkpointDirectory = checkpoints
        cfg.isOverCaptureEnabled = true
        session = s
        s.start(imagesDirectory: images, configuration: cfg)
        Task { for await st in s.stateUpdates { self.on(st) } }
        Task { for await n in s.numberOfShotsTakenUpdates { self.shots = n } }
        Task { for await passDone in s.userCompletedScanPassUpdates where passDone {
            self.label = "One full circle done. Press Finish, or go round again from higher up for the top."
        } }
    }

    private func on(_ st: ObjectCaptureSession.CaptureState) {
        switch st {
        case .initializing: label = "Starting the camera…"; button = ""
        case .ready: label = "Point at the rock, about 30 to 60 cm away, then press Continue."; button = "Continue"
        case .detecting: label = "Fit the box round the rock (drag its edges), then press Start."; button = "Start"
        case .capturing: label = "Walk slowly all the way round the rock, keeping it in the middle."; button = "Finish"
        case .finishing: label = "Finishing the photos…"; button = ""
        case .completed: build()
        case .failed(let e): end(.failure(CaptureFailure(msg: "The capture stopped: " + e.localizedDescription)))
        @unknown default: break
        }
    }

    func next() {
        guard let s = session else { return }
        switch s.state {
        case .ready: if !s.startDetecting() { label = "The rock was not found yet: point at it and press Continue again." }
        case .detecting: s.startCapturing()
        case .capturing: s.finish()
        default: break
        }
    }

    func cancel() {
        session?.cancel()
        end(.failure(CaptureFailure(msg: "cancelled")))
    }

    // the model, built on the phone from the photos, then kept as .usdz and .glb
    private func build() {
        guard phase == "capture" else { return }
        session = nil // (the capture screen goes, freeing its memory for the building)
        phase = "building"; label = "Building the rock from \(shots) photos, on this phone. This takes a few minutes; keep the app open."; button = ""
        guard PhotogrammetrySession.isSupported else { end(.failure(CaptureFailure(msg: "This phone cannot build models from photos."))); return }
        let images = self.images, checkpoints = self.checkpoints, name = self.name
        Task {
            do {
                let dir = try ObjectCaptureFiles.folder()
                let usdz = dir.appendingPathComponent(name + ".usdz"), glbURL = dir.appendingPathComponent(name + ".glb")
                var cfg = PhotogrammetrySession.Configuration()
                cfg.checkpointDirectory = checkpoints
                let ps = try PhotogrammetrySession(input: images, configuration: cfg)
                try ps.process(requests: [.modelFile(url: usdz, detail: .reduced)])
                var ok = false
                outputs: for try await out in ps.outputs {
                    switch out {
                    case .requestProgress(_, let f): self.progress = f
                    case .requestError(_, let e): throw e
                    case .processingCancelled: throw CaptureFailure(msg: "cancelled")
                    case .processingComplete: ok = true; break outputs
                    default: break
                    }
                }
                if !ok && !FileManager.default.fileExists(atPath: usdz.path) { throw CaptureFailure(msg: "No model was made.") }
                self.label = "Saving…"
                let g = try GlbFromUsdz.make(usdz)
                try g.glb.write(to: glbURL, options: .atomic)
                self.end(.success(["glb": glbURL.lastPathComponent, "usdz": usdz.lastPathComponent, "points": g.points, "triangles": g.triangles,
                                   "size": g.size, "textured": g.textured, "photos": self.shots, "bytes": g.glb.count]))
            } catch {
                self.end(.failure(error))
            }
        }
    }

    private func end(_ r: Result<[String: Any], Error>) {
        guard !finished else { return }
        finished = true
        try? FileManager.default.removeItem(at: work)
        done(r)
    }
}

@available(iOS 17.0, *)
struct CaptureScreen: View {
    @ObservedObject var m: CaptureModel
    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if let s = m.session, m.phase == "capture" {
                ObjectCaptureView(session: s).ignoresSafeArea()
            }
            VStack(spacing: 14) {
                Spacer()
                if m.phase == "building" {
                    ProgressView(value: m.progress).tint(.white).padding(.horizontal, 32)
                    Text("\(Int(m.progress * 100))%").font(.headline).foregroundColor(.white)
                }
                Text(m.label).font(.body).foregroundColor(.white).multilineTextAlignment(.center)
                    .padding(12).background(Color.black.opacity(0.55)).cornerRadius(14).padding(.horizontal, 16)
                if m.phase == "capture" && m.shots > 0 { Text("\(m.shots) photos").font(.footnote).foregroundColor(.white.opacity(0.8)) }
                HStack(spacing: 12) {
                    Button("Cancel") { m.cancel() }
                        .frame(maxWidth: .infinity, minHeight: 50).background(Color.white.opacity(0.18)).foregroundColor(.white).cornerRadius(25)
                    if !m.button.isEmpty {
                        Button(m.button) { m.next() }
                            .frame(maxWidth: .infinity, minHeight: 50).background(Color(red: 0.36, green: 0.72, blue: 0.88)).foregroundColor(.black).cornerRadius(25)
                    }
                }.padding(.horizontal, 16).padding(.bottom, 24)
            }
        }
    }
}

enum ObjectCaptureFiles {
    static func folder() throws -> URL {
        let docs = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        let dir = docs.appendingPathComponent("Scans", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }
}

// The .usdz Apple makes, as a glTF binary (.glb) with its picture: metres, y up, set on the ground at 0 and centred.
enum GlbFromUsdz {
    struct Out { let glb: Data; let points: Int; let triangles: Int; let size: [Double]; let textured: Bool }

    static func make(_ url: URL) throws -> Out {
        let asset = MDLAsset(url: url)
        asset.loadTextures()
        var pos = [Float](), uv = [Float](), idx = [UInt32]()
        var image: CGImage?
        for obj in asset.childObjects(of: MDLMesh.self) {
            guard let mesh = obj as? MDLMesh,
                  let pa = mesh.vertexAttributeData(forAttributeNamed: MDLVertexAttributePosition, as: .float3) else { continue }
            let T = MDLTransform.globalTransform(with: mesh, atTime: 0)
            let ta = mesh.vertexAttributeData(forAttributeNamed: MDLVertexAttributeTextureCoordinate, as: .float2)
            let base = UInt32(pos.count / 3), n = mesh.vertexCount
            for i in 0..<n {
                let p = pa.dataStart.advanced(by: i * pa.stride).assumingMemoryBound(to: Float.self)
                let w = T * SIMD4<Float>(p[0], p[1], p[2], 1)
                pos.append(w.x); pos.append(w.y); pos.append(w.z)
                if let ta = ta {
                    let t = ta.dataStart.advanced(by: i * ta.stride).assumingMemoryBound(to: Float.self)
                    uv.append(t[0]); uv.append(1 - t[1]) // (USD's pictures count up from the bottom, glTF's down from the top)
                } else { uv.append(0); uv.append(0) }
            }
            let subs = (mesh.submeshes as? [MDLSubmesh]) ?? []
            for sub in subs where sub.geometryType == .triangles {
                let ib = sub.indexBuffer(asIndexType: .uInt32), map = ib.map()
                let ip = map.bytes.assumingMemoryBound(to: UInt32.self)
                for k in 0..<sub.indexCount { idx.append(base + ip[k]) }
                if image == nil { image = picture(sub.material) }
            }
        }
        guard !pos.isEmpty, !idx.isEmpty else { throw CaptureFailure(msg: "The model had no shape in it.") }
        // centred, standing on y = 0
        var lo = [Float](repeating: .greatestFiniteMagnitude, count: 3), hi = [Float](repeating: -.greatestFiniteMagnitude, count: 3)
        for i in 0..<pos.count { let k = i % 3; lo[k] = min(lo[k], pos[i]); hi[k] = max(hi[k], pos[i]) }
        let sh = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]
        for i in 0..<pos.count { pos[i] -= sh[i % 3] }
        for k in 0..<3 { lo[k] -= sh[k]; hi[k] -= sh[k] }
        let jpeg = image.flatMap { UIImage(cgImage: $0).jpegData(compressionQuality: 0.88) }
        let glb = try write(pos: pos, uv: uv, idx: idx, jpeg: jpeg, lo: lo, hi: hi)
        return Out(glb: glb, points: pos.count / 3, triangles: idx.count / 3, size: (0..<3).map { Double(hi[$0] - lo[$0]) }, textured: jpeg != nil)
    }

    private static func picture(_ m: MDLMaterial?) -> CGImage? {
        guard let p = m?.property(with: .baseColor) else { return nil }
        if p.type == .texture, let t = p.textureSamplerValue?.texture, let img = t.imageFromTexture()?.takeUnretainedValue() { return img }
        var u: URL? = p.type == .URL ? p.urlValue : nil
        if u == nil, p.type == .string, let s = p.stringValue { u = URL(fileURLWithPath: s) }
        if let u = u, let src = CGImageSourceCreateWithURL(u as CFURL, nil) { return CGImageSourceCreateImageAtIndex(src, 0, nil) }
        return nil
    }

    private static func bytes<T>(_ a: [T]) -> Data { a.withUnsafeBytes { Data($0) } }
    private static func pad(_ d: inout Data, _ byte: UInt8) { while d.count % 4 != 0 { d.append(byte) } }

    private static func write(pos: [Float], uv: [Float], idx: [UInt32], jpeg: Data?, lo: [Float], hi: [Float]) throws -> Data {
        var bin = Data(); var views = [[String: Any]]()
        func add(_ d: Data, _ target: Int?) -> Int {
            var v: [String: Any] = ["buffer": 0, "byteOffset": bin.count, "byteLength": d.count]
            if let t = target { v["target"] = t }
            bin.append(d); pad(&bin, 0); views.append(v); return views.count - 1
        }
        let n = pos.count / 3
        let vp = add(bytes(pos), 34962), vt = add(bytes(uv), 34962), vi = add(bytes(idx), 34963)
        var json: [String: Any] = [
            "asset": ["version": "2.0", "generator": "GEO-VR (Apple Object Capture)"],
            "scene": 0, "scenes": [["nodes": [0]]], "nodes": [["mesh": 0, "name": "rock"]],
            "meshes": [["primitives": [["attributes": ["POSITION": 0, "TEXCOORD_0": 1], "indices": 2, "material": 0]]]],
            "accessors": [
                ["bufferView": vp, "componentType": 5126, "count": n, "type": "VEC3", "min": lo.map { Double($0) }, "max": hi.map { Double($0) }],
                ["bufferView": vt, "componentType": 5126, "count": n, "type": "VEC2"],
                ["bufferView": vi, "componentType": 5125, "count": idx.count, "type": "SCALAR"]
            ]
        ]
        var pbr: [String: Any] = ["baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0, "roughnessFactor": 1]
        if let j = jpeg {
            let vj = add(j, nil)
            json["images"] = [["bufferView": vj, "mimeType": "image/jpeg"]]
            json["samplers"] = [["magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071]]
            json["textures"] = [["source": 0, "sampler": 0]]
            pbr["baseColorTexture"] = ["index": 0]
        } else { pbr["baseColorFactor"] = [0.46, 0.45, 0.44, 1] }
        json["materials"] = [["pbrMetallicRoughness": pbr]]
        json["bufferViews"] = views
        json["buffers"] = [["byteLength": bin.count]]
        var jd = try JSONSerialization.data(withJSONObject: json)
        pad(&jd, 0x20)
        var out = Data()
        func u32(_ v: Int) { var x = UInt32(v).littleEndian; withUnsafeBytes(of: &x) { out.append(contentsOf: $0) } }
        u32(0x46546c67); u32(2); u32(12 + 8 + jd.count + 8 + bin.count)
        u32(jd.count); u32(0x4e4f534a); out.append(jd)
        u32(bin.count); u32(0x004e4942); out.append(bin)
        return out
    }
}

// ---------- the phone's heat and battery (app number 3) ----------
// Safari cannot read either. The page asks once a second ("read") and counts the seconds itself.
//  thermal: "nominal", "fair", "serious" or "critical" (iOS's own ProcessInfo.thermalState; iOS slows the phone at
//  serious and critical); battery: 0 to 1, or -1 when iOS does not say; charging: "unplugged", "charging", "full" or
//  "unknown"; lowPower: Low Power Mode is on.
@objc(DeviceStatePlugin)
public class DeviceStatePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "DeviceStatePlugin"
    public let jsName = "DeviceState"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
                                                   CAPPluginMethod(name: "lastClose", returnType: CAPPluginReturnPromise)]

    // (native part 4) whether iOS closed the page since the page last asked (PageWatch's note), and then forgets it
    @objc func lastClose(_ call: CAPPluginCall) {
        DispatchQueue.main.async { call.resolve(PageWatch.take()) }
    }

    @objc func read(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let dev = UIDevice.current
            dev.isBatteryMonitoringEnabled = true
            var thermal = "unknown"
            switch ProcessInfo.processInfo.thermalState {
            case .nominal: thermal = "nominal"
            case .fair: thermal = "fair"
            case .serious: thermal = "serious"
            case .critical: thermal = "critical"
            @unknown default: thermal = "unknown"
            }
            var charging = "unknown"
            switch dev.batteryState {
            case .unplugged: charging = "unplugged"
            case .charging: charging = "charging"
            case .full: charging = "full"
            default: charging = "unknown"
            }
            call.resolve(["thermal": thermal, "battery": Double(dev.batteryLevel), "charging": charging,
                          "lowPower": ProcessInfo.processInfo.isLowPowerModeEnabled])
        }
    }
}

// (native part 4) A note when iOS closes the page. iOS runs the web page in a process of its own, and closes it when
// the phone runs short of memory (or the page uses too much); Capacitor then opens the page again from the start, and
// the page itself is told nothing. So this sits in front of Capacitor's own navigation handler, writes down the time,
// whether the app was in view, and the phone's heat, and passes everything on. The page reads the note at its next
// start (DeviceState.lastClose), says so on the start page and counts it in the report.
final class PageWatch: NSObject, WKNavigationDelegate {
    private weak var inner: WKNavigationDelegate?
    static let key = "geoPageClosed"

    init(_ inner: WKNavigationDelegate?) { self.inner = inner }

    // everything this class does not answer itself goes straight to Capacitor's handler
    override func responds(to s: Selector!) -> Bool { super.responds(to: s) || (inner?.responds(to: s) ?? false) }
    override func forwardingTarget(for s: Selector!) -> Any? { (inner?.responds(to: s) ?? false) ? inner : nil }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        let d = UserDefaults.standard
        var note = d.dictionary(forKey: Self.key) ?? [:]
        var state = "in view"
        switch UIApplication.shared.applicationState {
        case .background: state = "in the background"
        case .inactive: state = "half away (a call, Control Centre)"
        default: break
        }
        var heat = "unknown"
        switch ProcessInfo.processInfo.thermalState {
        case .nominal: heat = "nominal"
        case .fair: heat = "fair"
        case .serious: heat = "serious"
        case .critical: heat = "critical"
        @unknown default: break
        }
        note["count"] = ((note["count"] as? Int) ?? 0) + 1
        note["at"] = Date().timeIntervalSince1970 * 1000
        note["state"] = state
        note["thermal"] = heat
        d.set(note, forKey: Self.key)
        inner?.webViewWebContentProcessDidTerminate?(webView)
    }

    // { closed, count, at (ms since 1970), state, thermal }, and the note is forgotten
    static func take() -> [String: Any] {
        let d = UserDefaults.standard
        guard var note = d.dictionary(forKey: key), (note["count"] as? Int ?? 0) > 0 else { return ["closed": false, "count": 0] }
        d.removeObject(forKey: key)
        note["closed"] = true
        return note
    }
}

// (native part 4) The LiDAR scan's pieces as bytes. A plugin's answer reaches the page as text, so bytes would have to
// be written out as base64 (a third bigger, and slow to make and to unpick). Instead each read's bytes are kept here
// under a one-time name, and the page fetches them from geoscan://blob/NAME as plain bytes. A block is forgotten as
// soon as it is sent, and at most 64 MB are kept (the oldest go first) so nothing piles up if the page stops asking.
// geoscan://probe answers "GEOSCAN1", so the page can check at a scan's start that this road works on this phone,
// and keeps to text if it does not.
final class ScanBlobs: NSObject, WKURLSchemeHandler {
    static let shared = ScanBlobs()
    static let scheme = "geoscan"
    private let lock = NSLock()
    private var blobs: [(String, Data)] = []
    private var bytes = 0
    private let cap = 64 << 20

    func put(_ d: Data) -> String {
        let name = UUID().uuidString
        lock.lock(); defer { lock.unlock() }
        blobs.append((name, d)); bytes += d.count
        while bytes > cap, blobs.count > 1 { bytes -= blobs.removeFirst().1.count }
        return Self.scheme + "://blob/" + name
    }

    private func take(_ name: String) -> Data? {
        lock.lock(); defer { lock.unlock() }
        guard let i = blobs.firstIndex(where: { $0.0 == name }) else { return nil }
        let d = blobs.remove(at: i).1; bytes -= d.count
        return d
    }

    func clear() { lock.lock(); blobs = []; bytes = 0; lock.unlock() }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        var body: Data? = nil
        if url.host == "probe" { body = Data("GEOSCAN1".utf8) }
        else if url.host == "blob" { body = take(url.lastPathComponent) }
        let head = ["Access-Control-Allow-Origin": "*", "Cache-Control": "no-store",
                    "Content-Type": "application/octet-stream", "Content-Length": String(body?.count ?? 0)]
        let res = HTTPURLResponse(url: url, statusCode: body == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: head)!
        task.didReceive(res)
        task.didReceive(body ?? Data())
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
