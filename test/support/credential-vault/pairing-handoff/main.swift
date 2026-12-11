import Foundation

/// Checks the intake of the invite file a trusted Mac copies into the app container. Synthetic offers only.
let now = PairingOffer.timestamp
let files = FileManager.default
let root = files.temporaryDirectory.appendingPathComponent("vault-invite-check-\(UUID().uuidString)")
let invite = root.appendingPathComponent(VaultInvite.fileName)

func payload(_ origin: String, expiresAt: Int64 = now + 60_000) -> String {
    let fields: [String: Any] = [
        "origin": origin, "nonce": BrokerProtocol.base64url(Data(repeating: 7, count: 32)),
        "expiresAt": expiresAt, "computerPublicKey": BrokerProtocol.base64url(Data(repeating: 9, count: 32)),
    ]
    return "vault-pair:v2:" + BrokerProtocol.base64url(try! JSONSerialization.data(withJSONObject: fields))
}

var failures = 0
func check(_ name: String, _ passed: Bool) {
    if !passed { print("FAIL: \(name)"); failures += 1 }
}

/// Places the content, takes it once, and requires the file to be gone whatever the outcome.
func take(_ name: String, _ content: String?) -> PairingOffer? {
    if let content { try! Data(content.utf8).write(to: invite) }
    let offer = VaultInvite.take(from: root, now: now)
    check("\(name): file removed", !files.fileExists(atPath: invite.path))
    return offer
}

try! files.createDirectory(at: root, withIntermediateDirectories: true)
check("file name matches the sender", VaultInvite.fileName == "vault-invite.txt")
check("only the built-in brokers", Set(VaultInvite.origins) == ["https://cb-mac.novaylo.com", "https://cb.novaylo.com"])
for origin in ["https://cb-mac.novaylo.com", "https://cb.novaylo.com"] {
    check("accepts \(origin)", take(origin, payload(origin))?.origin == origin)
}
check("accepts a trailing newline", take("newline", payload("https://cb.novaylo.com") + "\n") != nil)
check("takes an invite only once", VaultInvite.take(from: root, now: now) == nil)
check("a missing file pairs nothing", take("missing", nil) == nil)
check("refuses an expired offer", take("expired", payload("https://cb.novaylo.com", expiresAt: now)) == nil)
check("refuses a long-lived offer",
      take("long-lived", payload("https://cb.novaylo.com", expiresAt: now + 600_000)) == nil)
check("refuses a malformed offer", take("malformed", "vault-pair:v2:abc") == nil)
check("refuses non-text content", take("binary", "\u{0}\u{1}") == nil)
check("refuses an oversized file",
      take("oversized", payload("https://cb.novaylo.com") + String(repeating: " ", count: 8_192)) == nil)
for origin in ["https://pairing.example", "https://cb.novaylo.com.evil.example", "https://cb.novaylo.com:8443",
               "https://sub.cb-mac.novaylo.com", "http://cb.novaylo.com"] {
    check("refuses \(origin)", take(origin, payload(origin)) == nil)
}

// A link is never followed: the target stays untouched and the link is removed.
let target = root.appendingPathComponent("elsewhere.txt")
try! Data(payload("https://cb.novaylo.com").utf8).write(to: target)
try! files.createSymbolicLink(at: invite, withDestinationURL: target)
check("refuses a link", VaultInvite.take(from: root, now: now) == nil)
check("removes the link", (try? files.destinationOfSymbolicLink(atPath: invite.path)) == nil)
check("keeps the link target", files.fileExists(atPath: target.path))

// An invite that cannot be removed is not used.
try! Data(payload("https://cb.novaylo.com").utf8).write(to: invite)
try! files.setAttributes([.posixPermissions: 0o500], ofItemAtPath: root.path)
check("pairs nothing when the file cannot be removed", VaultInvite.take(from: root, now: now) == nil)
try! files.setAttributes([.posixPermissions: 0o700], ofItemAtPath: root.path)

try? files.removeItem(at: root)
exit(failures == 0 ? 0 : 2)
