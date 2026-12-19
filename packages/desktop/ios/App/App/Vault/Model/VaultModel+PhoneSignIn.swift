import Foundation

/// Connects this iPhone to a protected browser with the Harness session on the primary Mac: no pairing
/// code and no typed address. The browser's address and signing key come with the app build.
@available(iOS 17.0, *)
extension VaultModel {
    /// The device name the protected browser expects for its one private entry phone.
    private static var protectedBrowserDevice: String { "harness-iphone" }

    /// Protected browsers this build trusts that this iPhone has no connection to yet.
    var browsersToConnect: [String] {
        // A legacy binding must sign in again to prove and pin both keys.
        let connected = Set(connections.compactMap { connection -> String? in
            if connection.configuration.deviceID == Self.protectedBrowserDevice,
               (try? keys.isDecisionKeyConfirmed(for: connection)) != true { return nil }
            return BrokerMachine.endpoint(of: connection.configuration.origin)
        })
        return trustedBrowserOrigins.filter { origin in
            BrokerMachine.endpoint(of: origin).map { !connected.contains($0) } ?? false
        }.sorted()
    }

    private var trustedBrowserOrigins: [String] {
        #if DEBUG && targetEnvironment(simulator)
        if ProcessInfo.processInfo.arguments.contains("--protected-browser-fixture") {
            return ["https://protected-browser.example"]
        }
        #endif
        return Array(PrivateBrowserExecutorPins.keys.keys)
    }

    /// `browse` shows Google's page and returns where it came back to, or nil when closed.
    func connectProtectedBrowser(_ origin: String, browse: (URL, String) async throws -> URL?) async {
        await perform {
            let configuration = BrokerConfiguration(origin: origin, deviceID: Self.protectedBrowserDevice)
            try configuration.validate()
            let title = URL(string: origin)?.host ?? origin
            let connection = BrokerConnection(
                machine: .paired(title: title, origin: origin), stored: .init(configuration: configuration)
            )
            #if targetEnvironment(simulator)
            ProtectedLive.trace("authenticate")
            #endif
            let context = try await authenticate("Connect Harness to \(title)")
            defer { context.invalidate() }
            #if targetEnvironment(simulator)
            ProtectedLive.trace("signing")
            #endif
            let key = try keys.signingKey(for: connection, create: true)
            #if targetEnvironment(simulator)
            ProtectedLive.trace("decision")
            #endif
            let decision = try keys.decisionSigningKey(for: connection, context: context, create: true)
            #if targetEnvironment(simulator)
            ProtectedLive.trace("nonce")
            #endif
            let signIn = try PhoneSignIn(
                origin: origin, deviceID: configuration.deviceID, publicKey: key.publicKey.x963Representation,
                decisionPublicKey: decision.publicKey.x963Representation
            )
            #if targetEnvironment(simulator)
            ProtectedLive.trace("assert")
            #endif
            let reply: Data
            if origin == PrimaryBrowserAccess.origin {
                let body = try JSONEncoder().encode(["nonce": signIn.nonce])
                reply = try await PrimaryBrowserAccess.post("assert", body: body)
            } else {
                let page = try signIn.authorizationURL()
                guard let returned = try await browse(page, PhoneSignIn.callbackScheme) else { return }
                reply = try await Self.googleReply(to: signIn.tokenRequest(returned: returned))
            }
            #if targetEnvironment(simulator)
            ProtectedLive.trace("binding")
            #endif
            let binding = try signIn.binding(
                tokenReply: reply, sign: { try key.signature(for: $0).rawRepresentation },
                decisionSign: { try decision.signature(for: $0).rawRepresentation }
            )
            #if targetEnvironment(simulator)
            ProtectedLive.trace("bind")
            #endif
            try await configuration.client().bindPhone(binding)
            #if targetEnvironment(simulator)
            ProtectedLive.trace("confirm")
            #endif
            try keys.confirmDecisionKey(for: connection)
            try storePairedConnection(connection)
            #if targetEnvironment(simulator)
            ProtectedLive.trace("paired")
            #endif
            connection.retryPoll()
        }
    }

    private static func googleReply(to request: URLRequest) async throws -> Data {
        let session = URLSession(configuration: .ephemeral)
        defer { session.finishTasksAndInvalidate() }
        let (data, response) = try await session.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200, data.count <= 64 * 1_024 else {
            throw PhoneSignInError.google
        }
        return data
    }
}
