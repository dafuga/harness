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
