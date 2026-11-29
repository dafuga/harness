import Capacitor
import UIKit

/// The one web view of the app: the same bundled renderer as the desktop, with the plugin that
/// connects this phone to a computer, the one that holds its own Hub account, and the native Vault.
class HarnessViewController: CAPBridgeViewController {
    private let appearance = HarnessAppearance()

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(HarnessRemotePlugin())
        bridge?.registerPluginInstance(HarnessAccountPlugin())
        bridge?.registerPluginInstance(HarnessVaultPlugin())
        bridge?.registerPluginInstance(HarnessDictationPlugin())
        if let webView { appearance.follow(webView, in: self) }
    }

    /// Dark text on a light page, light text on a dark one.
    override open var preferredStatusBarStyle: UIStatusBarStyle {
        appearance.isLight ? .darkContent : .lightContent
    }

    override open func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        view.window?.overrideUserInterfaceStyle = appearance.isLight ? .light : .dark
    }

    #if DEBUG && targetEnvironment(simulator)
    override open func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        // UI checks open the Vault over synthetic requests without driving the web view.
        guard #available(iOS 17.0, *), presentedViewController == nil,
              ProcessInfo.processInfo.arguments.contains("--vault-ui-test") else { return }
        HarnessVaultPlugin.present(on: self)
    }
    #endif
}
