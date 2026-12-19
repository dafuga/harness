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

/// Native-only relay. The account session stays at its own Hub.
@available(iOS 17.0, *)
enum PrimaryBrowserAccess {
    static let origin = "https://pb-mac.novaylo.com"

    static func post(_ path: String, body: Data) async throws -> Data {
        #if targetEnvironment(simulator)
        let session = await MainActor.run { ProtectedLive.enabled ? ProtectedLive.session : HarnessAccountPlugin.sharedSession }
        let path = ProtectedLive.enabled ? ProtectedLive.prefix + path : path
        #else
        let session = await MainActor.run { HarnessAccountPlugin.sharedSession }
        #endif
        let reply: HubAccountReply = try await withCheckedThrowingContinuation { continuation in
            session.protectedRequest(path, body: body) { continuation.resume(with: $0) }
        }
        #if targetEnvironment(simulator)
        if path.hasSuffix("/cloud-grants/list") { ProtectedLive.cloud(reply.status, reply.data) }
        if reply.status != 200 { ProtectedLive.trace((path.contains("cloud-grants") ? "cloud-" : "broker-") + "http-\(reply.status)") }
        #endif
        guard reply.status == 200 else { throw BrokerError(httpStatus: reply.status) }
        guard reply.contentType.split(separator: ";").first == "application/json",
              reply.data.count <= 512 * 1024 else { throw BrokerError.malformedResponse }
        return reply.data
    }
}
