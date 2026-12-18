import Foundation
import CryptoKit

@main
struct CloudGrantTests {
    @MainActor static func main() async throws {
        let testHost = "harness-tracker-hub-duet-test.example.workers.dev"
        let testURL = try CloudGrants.endpoint(testHost)
        precondition(testURL.absoluteString == "https://\(testHost)/api/cloud-grants/")
        for host in ["example.org", testHost + ".example.org", "harness-tracker-hub-duet-test.x@evil.workers.dev"] {
            do { _ = try CloudGrants.endpoint(host); fatalError() }
            catch BrokerError.invalidOrigin {}
        }
        let now: Int64 = 1700000000000
        let id = "12345678-1234-4234-8234-123456789abc"
        let row = """
        {"id":"\(id)","node":"claude-cloud","code":"012345","pairUntil":1700000300000,"expiresAt":1700086400000,"status":"pending"}
        """
        let key = P256.Signing.PrivateKey()
        var signed = [String]()
        func sign(_ data: Data) throws -> Data {
            signed.append(String(decoding: data, as: UTF8.self))
            return try key.signature(for: data).rawRepresentation
        }
        let client = CloudGrants { request in
            let body = try JSONSerialization.jsonObject(with: request.httpBody!) as! [String: Any]
            let signature = try BrokerProtocol.decode(body["signature"] as! String, size: 64)
            let valid = key.publicKey.isValidSignature(try .init(rawRepresentation: signature), for: Data(signed.last!.utf8))
            precondition(valid && request.httpMethod == "POST")
            let action = request.url!.lastPathComponent
            precondition(request.url!.absoluteString == "https://dafuga-harness.pages.dev/api/cloud-grants/\(action)")
            if action == "list" { return Data("{\"requests\":[\(row)]}".utf8) }
            precondition(body["id"] as? String == id)
            precondition(action == "revoke" ? body.count == 2 : body["code"] as? String == "012345")
            return Data("{\"ok\":true}".utf8)
        }
        let rows = try await client.list(now, sign: sign)
        let item = rows[0]
        try await client.send(.approve, item, now, sign: sign)
        try await client.send(.deny, item, now, sign: sign)
        let approved = try JSONDecoder().decode(CloudGrant.self, from: Data(row.replacingOccurrences(of: "pending", with: "approved").utf8))
        try await client.send(.revoke, approved, now, sign: sign)
        precondition(signed == [
            #"["cloud-grants-v1","list",1700000000000]"#,
            #"["cloud-grants-v1","approve","\#(id)","012345",1700086400000]"#,
            #"["cloud-grants-v1","deny","\#(id)","012345",1700086400000]"#,
            #"["cloud-grants-v1","revoke","\#(id)"]"#
        ])
        for (request, time) in [(approved, now), (item, item.pairUntil)] {
            do { try await client.send(.approve, request, time, sign: sign); fatalError() }
            catch BrokerError.expired {}
        }
        precondition(signed.count == 4)
        print("MOCK cloud grants passed without network")
    }
}
