import CryptoKit
import Foundation

/// Mailbox contents are untrusted until bound to a verified chain and comparison transcript.
struct EnrollMailbox {
    struct Step {
        let by: String
        let fields: SealedJson

        init(_ json: SealedJson, position: Int) throws {
            guard let by = json["by"]?.text, let body = json["body"]?.text,
                json["n"]?.number == Int64(position)
            else { throw HubAccountFailure.failed }
            self.by = by
            fields = try SealedJson.parse(Data(body.utf8))
        }

        func bytes(_ field: String) throws -> Data {
            guard let value = fields[field]?.text, let bytes = RemoteCoding.data(base64url: value),
                RemoteCoding.base64url(bytes) == value else { throw HubAccountFailure.failed }
            return bytes
        }
    }

    let id: String
    private let steps: [Step]
    private let publication: SealedJson?

    init(_ json: SealedJson) throws {
        guard let id = json["id"]?.text, HubAccountPolicy.matches(id, "\\A[0-9a-f]{32}\\z"),
            let values = json["steps"]?.items, (1...8).contains(values.count)
        else { throw HubAccountFailure.failed }
        self.id = id
        steps = try values.enumerated().map { try Step($0.element, position: $0.offset) }
        publication = json["publication"]
    }

    func opening() throws -> EnrollOpening {
        let first = steps[0]
        guard let commit = first.fields["commit"]?.text else { throw HubAccountFailure.failed }
        let keys = try SealedEnrollKeys(kemPublic: first.bytes("kemPublic"),
                                       signingPublic: first.bytes("signingPublic"))
        return EnrollOpening(deviceId: first.by, keys: keys, commit: commit)
    }

    func claim() throws -> EnrollClaim? {
        guard steps.count > 1 else { return nil }
        let second = steps[1]
        guard second.by != steps[0].by, second.fields["approver"]?.text == second.by
        else { throw HubAccountFailure.failed }
        return try EnrollClaim(approver: second.by, nonce: second.bytes("nonce"))
    }

    func reveal() throws -> Data? {
        guard steps.count > 2 else { return nil }
        guard steps[2].by == steps[0].by else { throw HubAccountFailure.failed }
        return try steps[2].bytes("nonce")
    }

    func verifyPublication(_ approval: HubLoginApproval) throws -> [SealedGrant] {
        let proof = approval.receipt
        guard id == approval.pin.mailbox, try opening() == approval.request.opening,
            try claim() == proof.claim, try reveal() == approval.request.nonce,
            steps.count == 4, let last = steps.last, last.by == proof.claim.approver,
            last.fields["entryHash"]?.text == proof.entryHash,
            let raw = publication?["signature"]?.text.flatMap(RemoteCoding.data(base64url:)),
            let grants = publication?["grants"]?.items, !grants.isEmpty
        else { throw HubAccountFailure.refused }
        let fields = HubApprovalPublication.fields(id: id, entry: approval.entry, grants: grants)
        let signed = HubApprovalPublication.signedBytes(account: proof.account, fields: fields)
        let key = try P256.Signing.PublicKey(x963Representation: proof.approverSigningPublic)
        let signature = try P256.Signing.ECDSASignature(rawRepresentation: raw)
        guard key.isValidSignature(signature, for: signed) else { throw HubAccountFailure.refused }
        return try grants.map(SealedGrant.init(enrollmentJson:))
    }
}
