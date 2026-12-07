import SwiftUI
import UIKit
import CoreMotion
import WebKit
import Capacitor

// GEO-VR's iPhone app. The web page runs in Capacitor's web view: the site's page when online, or the copy built into
// the app (made by app/copy-web.cjs) when not. Two things are added here, kept in this one file so the Xcode project
// needs no new entries:
//  - GeoViewController: keeps the screen awake, drops the site's cached files when the app is put away, and
//    registers the barometer part below. (The status bar and home bar are hidden for the Cardboard viewer by
//    Capacitor's SystemBars setting in app/capacitor.config.json.)
// The native part's number is GEO-VR-app/N in app/capacitor.config.json: raise it, and APP_NEEDS in src/barometer.js,
// when the page starts to use something new from here.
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
