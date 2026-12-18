import AuthenticationServices
import UIKit

/// Shows Google's sign-in page in the system authentication sheet.
@available(iOS 17.0, *)
@MainActor
final class PhoneSignInBrowser: NSObject, ASWebAuthenticationPresentationContextProviding {
    private var session: ASWebAuthenticationSession?

    /// The address Google returned to, or nil when the person closed the sheet.
    func open(_ page: URL, scheme: String) async throws -> URL? {
        defer { session = nil }
        return try await withCheckedThrowingContinuation { continuation in
            let flow = ASWebAuthenticationSession(url: page, callbackURLScheme: scheme) { url, error in
                if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin {
                    continuation.resume(returning: nil)
                } else if let url {
                    continuation.resume(returning: url)
                } else {
                    continuation.resume(throwing: PhoneSignInError.google)
                }
            }
            flow.presentationContextProvider = self
            session = flow
            if !flow.start() { continuation.resume(throwing: PhoneSignInError.google) }
        }
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        return scenes.flatMap(\.windows).first(where: \.isKeyWindow) ?? ASPresentationAnchor()
    }
}

import WebKit

/// Keep the Access session in memory. Only the native broker may receive its host cookie.
@available(iOS 17.0, *)
@MainActor
final class PrimaryBrowserAccess: NSObject, WKNavigationDelegate {
    static let shared = PrimaryBrowserAccess()
    static let origin = "https://pb-mac.novaylo.com"
    private let store = WKWebsiteDataStore.nonPersistent()
    private var pending: CheckedContinuation<Bool, Never>?
    private weak var sheet: UIViewController?

    private var presenter: UIViewController? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        var top = scenes.filter { $0.activationState == .foregroundActive }
            .flatMap(\.windows).first(where: \.isKeyWindow)?.rootViewController
        while let next = top?.presentedViewController { top = next }
        return top
    }

    func header() async -> String? {
        let cookies = await store.httpCookieStore.allCookies()
        let matches = cookies.filter {
            $0.name == "CF_Authorization" && $0.domain == "pb-mac.novaylo.com" &&
            $0.isSecure && $0.isHTTPOnly && $0.path == "/" &&
            ($0.expiresDate ?? .distantFuture) > Date()
        }
        guard matches.count == 1 else { return nil }
        return HTTPCookie.requestHeaderFields(with: matches)["Cookie"]
    }

    func authorize() async -> Bool {
        guard let top = presenter, pending == nil, let url = URL(string: Self.origin + "/") else { return false }
        let config = WKWebViewConfiguration()
        config.websiteDataStore = store
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = self
        let page = UIViewController()
        page.view = view
        page.title = "Private browser access"
        page.navigationItem.leftBarButtonItem = UIBarButtonItem(
            barButtonSystemItem: .cancel, target: self, action: #selector(cancel)
        )
        let navigation = UINavigationController(rootViewController: page)
        navigation.isModalInPresentation = true
        sheet = navigation
        return await withCheckedContinuation { continuation in
            pending = continuation
            top.present(navigation, animated: true) { view.load(URLRequest(url: url)) }
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, url.scheme == "https", let host = url.host,
              url.port == nil, host == "pb-mac.novaylo.com" || host.hasSuffix(".cloudflareaccess.com")
        else { decisionHandler(.cancel); return }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard webView.url?.host == "pb-mac.novaylo.com" else { return }
        Task {
            if await header() != nil, webView.window != nil { finish(true) }
        }
    }

    @objc private func cancel() { finish(false) }

    private func finish(_ accepted: Bool) {
        guard let continuation = pending else { return }
        pending = nil
        sheet?.dismiss(animated: true) { continuation.resume(returning: accepted) }
    }

    /// Display only. The broker independently verifies the signed token before recording anything.
    func confirm(_ binding: PhoneBinding) async throws -> Bool {
        struct Account: Decodable { let email: String; let sub: String }
        let parts = binding.idToken.split(separator: ".")
        guard parts.count == 3, let top = presenter else { throw BrokerError.invalidRequest }
        let data = try BrokerProtocol.decode(String(parts[1]))
        let account = try JSONDecoder().decode(Account.self, from: data)
        let alert = UIAlertController(title: "Connect this Google account?",
            message: "\(account.email)\nGoogle ID \(account.sub)\nOnly this iPhone will be able to approve access.",
            preferredStyle: .alert)
        return await withCheckedContinuation { done in
            alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in done.resume(returning: false) })
            alert.addAction(UIAlertAction(title: "Connect", style: .default) { _ in done.resume(returning: true) })
            top.present(alert, animated: true)
        }
    }
}
