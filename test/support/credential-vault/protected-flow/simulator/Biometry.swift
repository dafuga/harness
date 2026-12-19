// Foreground check of the Simulator's biometric service. This app never opens the broker.
import UIKit
import LocalAuthentication
import CryptoKit

@main
final class Biometry: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    private let label = UILabel()
    private let context = LAContext()
    private var started = false

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let screen = UIViewController()
        label.text = "Starting"
        screen.view = label
        window = UIWindow(frame: UIScreen.main.bounds)
        window?.rootViewController = screen
        window?.makeKeyAndVisible()
        return true
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        guard !started else { return }
        started = true
        context.localizedFallbackTitle = ""
        guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil),
              context.biometryType == .faceID, SecureEnclave.isAvailable else {
            label.text = "Unavailable"
            return
        }
        label.text = "Enrolled"
        context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics,
                               localizedReason: "Verify Simulator Face ID") { ok, _ in
            DispatchQueue.main.async { self.label.text = ok ? "Matched" : "Rejected" }
        }
    }
}
