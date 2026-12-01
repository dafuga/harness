import Foundation

/// A computer linked by QR code keeps its keys under their own names, and everything shared moves as it is.
func verifyPairedComputer() {
    let origin = "https://studio.example"
    let machine = "paired-\(digest(origin))"
    let snapshot: [String: Data] = [
        "encrypted-vault": json(["entries": [Any](), "restorations": [String: Any]()]),
        "entry-agreement-key": bytes(1), "backup-generation": json([7]),
        "broker-paired-connections": json([paired("Studio", origin, "daniel-iphone-studio"),
                                           paired("No key", "https://nokey.example", "daniel-iphone-nokey")]),
        account("device-signing-key", machine, origin): bytes(3),
        account("backup-agreement-key", machine, origin): bytes(4),
        account("import-agreement-key", machine, origin): bytes(5),
        account("backup-agreement-key", "paired-\(digest("https://nokey.example"))", "https://nokey.example"): bytes(6),
    ]
    let made = plan(snapshot)
    var expected = snapshot
    expected["broker-paired-connections"] = made?.accounts["broker-paired-connections"]
    expected[account("backup-agreement-key", "paired-\(digest("https://nokey.example"))", "https://nokey.example")] = nil
    let list = moved(made)
    expect(made?.accounts == expected, "paired: the shared items and the three keys move under the same names")
    expect(shown(made) == ["Studio|\(origin)|daniel-iphone-studio"], "paired: only the computer with a signing key moves")
    expect(list.map(\.machine.rawValue) == [machine], "paired: the Harness Vault loads the same computer")
    expect(list.first?.machine.title == "Studio" && list.first?.stored.configuration.deviceID == "daniel-iphone-studio",
           "paired: title and device name are kept")
    expect(made?.connections.first?.signingKeyAccount == account("device-signing-key", machine, origin),
           "paired: the plan names the signing key it moved")
    expect(made?.writeOrder.suffix(2) == ["encrypted-vault", "broker-paired-connections"]
           && made?.writeOrder.count == expected.count, "paired: logins and computers are written last")
}

/// A built-in computer saved with plain key names gets its keys renamed after the computer.
func verifyStoredBuiltInComputer() {
    let snapshot: [String: Data] = [
        "broker-connection-mac": json(stored(macOrigin, "daniel-iphone-mac", plainKeys: true)),
        "device-signing-key": bytes(3), "backup-agreement-key": bytes(4), "import-agreement-key": bytes(5),
    ]
    let made = plan(snapshot)
    // With no first single connection recorded, the standalone app also opens its built-in Grok Box with the plain keys.
    expect(shown(made) == ["Grok Box|\(boxOrigin)|daniel-iphone", "Primary Mac|\(macOrigin)|daniel-iphone-mac"],
           "stored mac: both built-in computers that hold the plain signing key move")
    expect(moved(made).map(\.machine.rawValue) == ["box", "mac"], "stored mac: built-in names are kept")
    expect(moved(made).map(\.machine.origin) == [boxOrigin, macOrigin], "stored mac: built-in addresses are kept")
    expect(made?.accounts[account("device-signing-key", "mac", macOrigin)] == bytes(3), "stored mac: signing key renamed")
    expect(made?.accounts[account("backup-agreement-key", "mac", macOrigin)] == bytes(4), "stored mac: backup key renamed")
    expect(made?.accounts[account("import-agreement-key", "mac", macOrigin)] == bytes(5), "stored mac: import key renamed")
    expect(made?.accounts[account("device-signing-key", "box", boxOrigin)] == bytes(3), "stored mac: box signing key renamed")
    expect(made?.accounts.count == 7, "stored mac: six keys and the computers, nothing else")
    var separate = snapshot
    separate["broker-connection-mac"] = json(stored(macOrigin, "daniel-iphone-mac", plainKeys: false))
    separate["device-signing-key"] = nil
    separate[account("device-signing-key", "mac", macOrigin)] = bytes(8)
    expect(shown(plan(separate)) == ["Primary Mac|\(macOrigin)|daniel-iphone-mac"],
           "stored mac: with its own key name the plain keys are not taken")
}

/// A built-in computer that was never saved is opened with the standalone app's defaults.
func verifyBuiltInDefaults() {
    let box = plan(["device-signing-key": bytes(3)])
    expect(shown(box) == ["Grok Box|\(boxOrigin)|daniel-iphone"], "defaults: Grok Box uses the plain signing key")
    expect(moved(box).map(\.machine.rawValue) == ["box"], "defaults: Grok Box loads in the Harness Vault")
    expect(box?.accounts.keys.sorted() == ["broker-paired-connections", account("device-signing-key", "box", boxOrigin)],
           "defaults: the plain key is renamed after Grok Box")
    let mac = plan([account("device-signing-key", "mac", macOrigin): bytes(9)])
    expect(shown(mac) == ["Primary Mac|\(macOrigin)|daniel-iphone-mac"], "defaults: Primary Mac has its own device name")
    expect(mac?.accounts[account("device-signing-key", "mac", macOrigin)] == bytes(9), "defaults: Primary Mac key is kept")
}

/// The app's first, single connection decides which built-in computer holds the plain keys.
func verifyFirstSingleConnection() {
    let onMac = plan(["broker-settings": json(settings(macOrigin, "old-phone")), "device-signing-key": bytes(3)])
    expect(shown(onMac) == ["Primary Mac|\(macOrigin)|old-phone"], "first connection on the Mac: only the Mac has plain keys")
    expect(onMac?.accounts[account("device-signing-key", "mac", macOrigin)] == bytes(3), "first connection on the Mac: key renamed")
    let elsewhere = "https://other.example"
    let moved = plan([
        "broker-settings": json(settings(elsewhere, "daniel-iphone")), "device-signing-key": bytes(3),
        account("device-signing-key", "mac", macOrigin): bytes(4),
    ])
    expect(shown(moved) == ["Grok Box|\(elsewhere)|daniel-iphone", "Primary Mac|\(macOrigin)|daniel-iphone-mac"],
           "first connection elsewhere: it stays Grok Box at its own address")
    expect(moved?.accounts[account("device-signing-key", "box", elsewhere)] == bytes(3),
           "first connection elsewhere: key named after that address")
    let both = plan([
        "broker-settings": json(settings(macOrigin, "daniel-iphone")), "device-signing-key": bytes(3),
        account("device-signing-key", "box", boxOrigin): bytes(4),
    ])
    expect(shown(both) == ["Grok Box|\(boxOrigin)|daniel-iphone-box", "Primary Mac|\(macOrigin)|daniel-iphone"],
           "first connection on the Mac: Grok Box gets a different device name")
    let ignored = plan(["broker-settings": Data("not json".utf8), "device-signing-key": bytes(3)])
    expect(shown(ignored) == ["Grok Box|\(boxOrigin)|daniel-iphone"], "first connection unreadable: ignored like the app does")
}

func verifyRefusals() {
    expect(refusal([:]) == .nothingToMove, "refusal: nothing kept by the standalone app")
    expect(refusal(["encrypted-vault": json(["entries": [Any](), "restorations": [String: Any]()])]) == .noLinkedComputer,
           "refusal: logins but no computer with a signing key")
    expect(refusal(["broker-paired-connections": json([paired("Studio", "https://studio.example", "phone")])])
           == .noLinkedComputer, "refusal: a computer without a signing key")
    expect(refusal(["broker-paired-connections": Data("{".utf8), "device-signing-key": bytes(3)])
           == .unreadable(account: "broker-paired-connections"), "refusal: unreadable linked computers")
    expect(refusal(["broker-connection-mac": json(["configuration": settings(macOrigin, "phone")]), "device-signing-key": bytes(3)])
           == .unreadable(account: "broker-connection-mac"), "refusal: built-in computer saved in a shape the app cannot open")
    expect(refusal(["broker-connection-box": json(stored("http://plain.example", "phone", plainKeys: true)),
                    "device-signing-key": bytes(3)]) == .unreadable(account: "broker-connection-box"),
           "refusal: built-in computer with an address the app refuses")
    expect(refusal(["encrypted-vault": Data("[]".utf8), "device-signing-key": bytes(3)])
           == .unreadable(account: "encrypted-vault"), "refusal: unreadable saved logins")
}

/// Nothing but the known items is read or written, whatever else the standalone app keeps.
func verifyAllowlist() {
    let strangers = ["push-token", "broker-settings", "broker-connection-mac", "device-signing-key", "notes"]
    var snapshot: [String: Data] = ["device-signing-key": bytes(3), "push-token": bytes(8), "notes": bytes(9)]
    snapshot["broker-settings"] = json(settings(boxOrigin, "daniel-iphone"))
    snapshot["broker-connection-mac"] = json(stored(macOrigin, "daniel-iphone-mac", plainKeys: false))
    let made = plan(snapshot)
    expect(made != nil && strangers.allSatisfy { made?.accounts[$0] == nil }, "allowlist: unknown and old-only items are not written")
    expect(made?.accounts.keys.sorted() == ["broker-paired-connections", account("device-signing-key", "box", boxOrigin)],
           "allowlist: exactly the renamed key and the computers")
    expect(["encrypted-vault", "entry-agreement-key", "backup-generation", "broker-paired-connections", "broker-settings",
            "broker-connection-box", "device-signing-key", "import-agreement-key-mac-00", "backup-agreement-key"]
        .allSatisfy(CredentialVaultMove.reads), "allowlist: every item the move needs is read")
    expect(!["push-token", "notes", "", "vault", "signing-key"].contains(where: CredentialVaultMove.reads),
           "allowlist: other items are not read")
}
