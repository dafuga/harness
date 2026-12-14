import Foundation

enum PhoneSignInError: LocalizedError, Equatable {
    case google
    case refused
    case anotherPhone

    var errorDescription: String? {
        switch self {
        case .google: "Google sign-in didn’t finish. Try again."
        case .refused: "The protected browser didn’t accept this sign-in. Use the Google account it was set up with."
        case .anotherPhone: "Another phone is already connected to this browser. An administrator has to remove it first."
        }
    }
}

extension BrokerClient {
    /// Sends the one request the browser accepts from a phone it does not know yet. Sending the
    /// same phone key again succeeds, so a lost reply is repaired by signing in once more.
    func bindPhone(_ binding: PhoneBinding) async throws {
        struct Reply: Decodable { let deviceId: String; let status: String }
        let reply: Reply
        do {
            reply = try await post("/v1/device/bind", body: binding)
        } catch BrokerError.http(401) {
            throw PhoneSignInError.refused
        } catch BrokerError.http(409) {
            throw PhoneSignInError.anotherPhone
        }
        guard reply.deviceId == binding.deviceId, reply.status == "bound" else {
            throw BrokerError.malformedResponse
        }
    }
}
