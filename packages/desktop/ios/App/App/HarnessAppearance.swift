import UIKit
import WebKit

/// The phone follows the page's own theme through its `theme-color` meta, which the page sets
/// before its first paint and on every switch. The choice is kept in the app's settings, so the
/// next launch paints the status bar, the native screens and the colour behind the page in it.
final class HarnessAppearance {
    static let key = "harness.theme"
    private static let dark = UIColor(red: 13 / 255, green: 26 / 255, blue: 38 / 255, alpha: 1)
    private static let light = UIColor(red: 242 / 255, green: 241 / 255, blue: 235 / 255, alpha: 1)

    private let defaults: UserDefaults
    private var watched: NSKeyValueObservation?

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
    }

    /// Dark unless this phone chose light.
    var isLight: Bool { defaults.string(forKey: Self.key) == "light" }

    static func isLight(_ color: UIColor) -> Bool {
        var white: CGFloat = 0
        return color.getWhite(&white, alpha: nil) && white > 0.5
    }

    func follow(_ webView: WKWebView, in controller: UIViewController) {
        paint(webView, in: controller)
        guard #available(iOS 15.0, *) else { return }
        watched = webView.observe(\.themeColor, options: [.new]) { [weak self, weak controller] view, _ in
            guard let self, let controller, let color = view.themeColor else { return }
            self.defaults.set(Self.isLight(color) ? "light" : "dark", forKey: Self.key)
            self.paint(view, in: controller)
        }
    }

    private func paint(_ webView: WKWebView, in controller: UIViewController) {
        let canvas = isLight ? Self.light : Self.dark
        webView.isOpaque = false
        webView.backgroundColor = canvas
        webView.scrollView.backgroundColor = canvas
        controller.view.backgroundColor = canvas
        let style: UIUserInterfaceStyle = isLight ? .light : .dark
        controller.overrideUserInterfaceStyle = style
        controller.view.window?.overrideUserInterfaceStyle = style
        controller.setNeedsStatusBarAppearanceUpdate()
    }
}
