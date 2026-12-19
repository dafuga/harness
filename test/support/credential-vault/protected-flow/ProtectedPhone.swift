import Foundation
import CryptoKit

// A private, synchronous pipe with the test runner. Never log either side of this pipe.
func exchange(_ path: String, _ data: Data = Data("{}".utf8)) throws -> Data {
    let frame = ["path": path, "body": data.base64EncodedString()]
    let bytes = try JSONEncoder().encode(frame)
    FileHandle.standardOutput.write(bytes + Data([10]))
    guard let line = readLine(), let reply = Data(base64Encoded: line), reply.count <= 524288 else {
        throw BrokerError.transport
    }
    return reply
}

private final class RelayTransport: URLProtocol, @unchecked Sendable {
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}
    private func payload() throws -> Data {
        if let body = request.httpBody { return body }
        guard let stream = request.httpBodyStream else { throw BrokerError.invalidRequest }
        stream.open()
        defer { stream.close() }
        var bytes = [UInt8](repeating: 0, count: 4096)
        var result = Data()
        while result.count <= 524288 {
            let size = stream.read(&bytes, maxLength: bytes.count)
            if size == 0 { return result }
            if size < 0 { break }
            result.append(contentsOf: bytes.prefix(size))
        }
        throw BrokerError.invalidRequest
    }

    override func startLoading() {
        do {
            guard let url = request.url, url.host == "pb-mac.novaylo.com", url.scheme == "https",
                  request.httpMethod == "POST",
                  let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil,
                                                headerFields: ["Content-Type": "application/json"])
            else { throw BrokerError.invalidRequest }
            let data = try TestAccount.shared.post(url.path, payload())
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
            client?.urlProtocolDidFinishLoading(self)
        } catch { client?.urlProtocol(self, didFailWithError: error) }
    }
}

@main @MainActor
private struct ProtectedPhone {
    let origin = "https://pb-mac.novaylo.com"
    let device = "harness-iphone"
    let key = P256.Signing.PrivateKey()
    let decision = P256.Signing.PrivateKey()
    var now: Int64 { Int64(Date().timeIntervalSince1970 * 1000) }

    static func main() async {
        do { try await ProtectedPhone().run() }
        catch { exit(1) }
    }

    func sign(_ bytes: Data) throws -> Data { try key.signature(for: bytes).rawRepresentation }
    func approve(_ bytes: Data) throws -> Data { try decision.signature(for: bytes).rawRepresentation }

    func run() async throws {
        let login = try PhoneSignIn(origin: origin, deviceID: device, publicKey: key.publicKey.x963Representation,
                                    decisionPublicKey: decision.publicKey.x963Representation)
        let encoder = JSONEncoder()
        let assertion = try TestAccount.shared.post("assert", encoder.encode(["nonce": login.nonce]))
        let binding = try login.binding(tokenReply: assertion, sign: sign, decisionSign: approve)
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [RelayTransport.self]
        let transport = URLSession(configuration: config)
        defer { transport.invalidateAndCancel() }
        let client = try BrokerClient(origin: origin, deviceID: device, transport: transport)
        try await client.bindPhone(binding)
        try await client.verifyEnrollment(sign: sign)
        _ = try await client.pending(sign: sign)
        try await browser(client)
        try await cloud()
        _ = try exchange("done")
    }

    func browser(_ client: BrokerClient) async throws {
        _ = try exchange("open")
        guard let offer = try await client.privateBrowserOffer(sign: sign)
        else { throw BrokerError.invalidRequest }
        try offer.checkProfile(now: now)
        _ = try exchange("browser-card")
        // The biometric step releases only a brand-new test profile key.
        let sealed = try offer.sealProfile(now: now) {
            SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }
        }
        guard try await client.submitSealedFields(sealed, challengeSign: sign, sign: approve)
        else { throw BrokerError.invalidRequest }
        _ = try exchange("check-and-lock")
    }

    // A newly enrolled TEST phone can reach the Worker before its verification keys propagate.
    func waitForPins(_ client: CloudGrants) async throws {
        let deadline = ContinuousClock.now.advanced(by: .seconds(90))
        while true {
            do {
                _ = try await client.list(now, sign: sign)
                return
            } catch is TestPinsPending {
                guard ContinuousClock.now < deadline else { throw TestPinsPending() }
                try await Task.sleep(for: .seconds(5))
            }
        }
    }

    func cloud() async throws {
        let client = CloudGrants { request in
            guard let path = request.url?.path, let body = request.httpBody else { throw BrokerError.invalidRequest }
            return try TestAccount.shared.post(path, body)
        }
        try await waitForPins(client)
        let target = try JSONDecoder().decode([String: String].self, from: exchange("cloud-request"))
        func find(_ status: CloudGrant.Status) async throws -> CloudGrant {
            let rows = try await client.list(now, sign: sign)
            guard let row = rows.first(where: { $0.id == target["id"] && $0.code == target["code"] }),
                  row.live(now), row.status == status else { throw BrokerError.invalidRequest }
            return row
        }
        let card = try await find(.pending)
        _ = try exchange("cloud-card")
        try await client.send(.approve, card, now, sign: approve)
        let approved = try await find(.approved)
        do { _ = try exchange("redeem") }
        catch {
            try await client.send(.revoke, approved, now, sign: approve)
            throw error
        }
        try await client.send(.revoke, approved, now, sign: approve)
        let remaining = try await client.list(now, sign: sign)
        guard !remaining.contains(where: { $0.id == card.id }) else { throw BrokerError.invalidRequest }
    }
}
