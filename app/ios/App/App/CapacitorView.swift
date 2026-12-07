import SwiftUI
import UIKit
import CoreMotion
import Capacitor

// GEO-VR's iPhone app. The web page (copied in from the repository by app/copy-web.cjs) runs in Capacitor's web view
// unchanged. Two things are added here, both kept in this one file so the Xcode project needs no new entries:
//  - GeoViewController: hides the status bar and home bar for the Cardboard viewer, keeps the screen awake, and
//    registers the barometer part below.
//  - AltimeterPlugin: reads the barometer with Apple's altimeter (CMAltimeter), which Safari cannot do, and hands the
//    readings to the page (src/barometer.js asks for them once a second).

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        GeoViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

class GeoViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(AltimeterPlugin())
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        UIApplication.shared.isIdleTimerDisabled = true // the phone sits in a viewer: no screen lock mid-look
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        UIApplication.shared.isIdleTimerDisabled = false
    }

    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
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
