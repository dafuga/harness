import Foundation

/// One Google sign-in made by this iPhone to bind itself to a protected browser. The nonce
/// carries the browser's address, this device and its signing key, so Google's ID token cannot
/// be moved to another phone key. Only the ID token is kept, and only until it is sent.
struct PhoneSignIn {
    /// The Harness iPhone app's Google OAuth client. It is public and has no secret.
    static let clientName = "631523920196-vo906etgulmmspreg6bfoun3jfmf8cle"
    static let clientID = "\(clientName).apps.googleusercontent.com"
    static let callbackScheme = "com.googleusercontent.apps.\(clientName)"
    static let redirect = "\(callbackScheme):/oauth2redirect"
    private static let label = "CB-PHONE-BIND-V2"

    let origin: String
    let deviceID: String
    let signingKey: String
    let decisionKey: String
    private let verifier: String
    private let state: String

    init(origin: String, deviceID: String, publicKey: Data, decisionPublicKey: Data) throws {
        _ = try BrokerProtocol.origin(origin)
        guard BrokerProtocol.validDeviceID(deviceID), publicKey.count == 65,
              decisionPublicKey.count == 65, decisionPublicKey != publicKey else {
            throw BrokerError.invalidDevice
        }
        self.origin = origin
        self.deviceID = deviceID
        signingKey = RemoteCoding.base64url(publicKey)
        decisionKey = RemoteCoding.base64url(decisionPublicKey)
        verifier = RemoteCoding.base64url(RemoteCoding.random(32))
        state = RemoteCoding.base64url(RemoteCoding.random(24))
    }

    private var bindingFields: [String] { [Self.label, origin, deviceID, signingKey, decisionKey] }

    private static func digest(_ value: String) -> String {
        RemoteCoding.base64url(RemoteCoding.sha256(Data(value.utf8)))
    }

    func authorizationURL() throws -> URL {
        var page = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")
        page?.queryItems = [
            .init(name: "client_id", value: Self.clientID),
            .init(name: "redirect_uri", value: Self.redirect),
            .init(name: "response_type", value: "code"),
            .init(name: "scope", value: origin == "https://pb-mac.novaylo.com" ? "openid email" : "openid"),
            .init(name: "code_challenge", value: Self.digest(verifier)),
            .init(name: "code_challenge_method", value: "S256"),
            .init(name: "nonce", value: Self.digest(bindingFields.joined(separator: "\n"))),
            .init(name: "state", value: state),
            .init(name: "prompt", value: "select_account")
        ]
        guard let url = page?.url else { throw BrokerError.invalidRequest }
        return url
    }

    /// The code exchange for the address the browser came back to. A return from another
    /// sign-in, another app or a refused consent is rejected.
    func tokenRequest(returned: URL) throws -> URLRequest {
        let parts = URLComponents(url: returned, resolvingAgainstBaseURL: false)
        var values: [String: String] = [:]
        for item in parts?.queryItems ?? [] { values[item.name] = item.value }
        guard parts?.scheme == Self.callbackScheme, parts?.path == "/oauth2redirect",
              values["state"] == state, values["error"] == nil,
              let code = values["code"], !code.isEmpty,
              let endpoint = URL(string: "https://oauth2.googleapis.com/token") else {
            throw BrokerError.invalidRequest
        }
        var request = URLRequest(url: endpoint, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        request.httpShouldHandleCookies = false
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.httpBody = Self.form([
            ("client_id", Self.clientID), ("redirect_uri", Self.redirect),
            ("grant_type", "authorization_code"), ("code", code), ("code_verifier", verifier)
        ])
        return request
    }

    private static func form(_ fields: [(String, String)]) -> Data {
        let plain = CharacterSet(charactersIn: "-._~").union(
            .init(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789")
        )
        let pairs = fields.map { name, value in
            "\(name)=\(value.addingPercentEncoding(withAllowedCharacters: plain) ?? "")"
        }
        return Data(pairs.joined(separator: "&").utf8)
    }

    /// What the protected browser receives: the ID token and proofs from both phone keys.
    /// Any other token in Google's reply is dropped here.
    func binding(
        tokenReply: Data, sign: (Data) throws -> Data, decisionSign: (Data) throws -> Data
    ) throws -> PhoneBinding {
        struct Reply: Decodable { let id_token: String }
        let token = try JSONDecoder().decode(Reply.self, from: tokenReply).id_token
        guard !token.isEmpty, token.utf8.count <= 8_192 else { throw BrokerError.malformedResponse }
        let fields = bindingFields + [Self.digest(token)]
        let message = Data(fields.joined(separator: "\n").utf8)
        let signature = try sign(message)
        let decisionSignature = try decisionSign(message)
        guard signature.count == 64, decisionSignature.count == 64 else { throw BrokerError.invalidDevice }
        return PhoneBinding(
            deviceId: deviceID, signingKey: signingKey, decisionKey: decisionKey, idToken: token,
            signature: RemoteCoding.base64url(signature), decisionSignature: RemoteCoding.base64url(decisionSignature)
        )
    }
}

struct PhoneBinding: Encodable, Equatable {
    let deviceId: String
    let signingKey: String
    let decisionKey: String
    let idToken: String
    let signature: String
    let decisionSignature: String
}
