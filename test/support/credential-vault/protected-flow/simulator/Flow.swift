import XCTest
import LocalAuthentication
import CryptoKit

final class Flow: XCTestCase {
    private func step(_ name: String) { print("PHONE_STEP " + name) }

    @MainActor
    func testBiometry() async throws {
        let auth = LAContext()
        auth.localizedFallbackTitle = ""
        guard auth.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil),
              auth.biometryType == .faceID else {
            step("face-id-unavailable")
            return XCTFail("Face ID enrollment was not observed")
        }
        step("face-id-enrolled")
        step(SecureEnclave.isAvailable ? "enclave-available" : "enclave-unavailable")
        let matched = try await auth.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics,
                                                   localizedReason: "Verify Simulator Face ID")
        XCTAssertTrue(matched)
        if matched { step("face-id-matched") }
    }

    @MainActor
    func testLiveApp() throws {
        continueAfterFailure = false
        let app = XCUIApplication(bundleIdentifier: "com.dafuga.harness")
        app.launch()
        step("app-launched")
        let signIn = app.buttons["Sign in with Google"]
        if signIn.waitForExistence(timeout: 15) {
            step("harness-login")
            signIn.tap()
            let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.buttons["Continue"]
            if allow.waitForExistence(timeout: 4) { allow.tap() }
        }
        // Only an independently authenticated TEST account may proceed. Never type credentials
        // or authorize a new device on behalf of an existing owner.
        let vault = app.buttons["Vault"]
        guard vault.waitForExistence(timeout: 15) else {
            step("test-account-required")
            return XCTFail("Harness TEST sign-in did not reach Vault")
        }
        vault.tap()
        XCTAssertTrue(app.navigationBars["Requests"].waitForExistence(timeout: 10))
        step("requests")
        if app.buttons["connect-protected-browser"].exists {
            step("isolated-enrollment-required")
            return XCTFail("Do not occupy the personal broker's phone slot")
        }
        try exercise(app)
    }

    @MainActor
    private func exercise(_ app: XCUIApplication) throws {
        let request = app.buttons["Request browser access"]
        XCTAssertTrue(request.waitForExistence(timeout: 5))
        request.tap()
        let row = app.staticTexts["Private browser entry"]
        XCTAssertTrue(row.waitForExistence(timeout: 15))
        row.tap()
        let unlock = app.buttons["Unlock with Face ID"]
        XCTAssertTrue(unlock.waitForExistence(timeout: 5))
        step("approve-profile")
        unlock.tap()
        XCTAssertTrue(app.staticTexts["Private entry completed"].waitForExistence(timeout: 12))
        app.buttons["Done"].tap()
        let live = app.buttons["Live view"]
        XCTAssertTrue(live.waitForExistence(timeout: 10))
        live.tap()
        let takeover = app.buttons["Take over"]
        XCTAssertTrue(takeover.waitForExistence(timeout: 10))
        takeover.tap()
        let address = app.textFields["Browser address"]
        XCTAssertTrue(address.waitForExistence(timeout: 10))
        address.tap()
        address.typeText("https://example.com/\n")
        XCTAssertTrue(app.staticTexts["Example Domain"].waitForExistence(timeout: 15))
        app.buttons["Lock browser"].tap()
        XCTAssertTrue(app.staticTexts["Browser locked"].waitForExistence(timeout: 10))
        step("locked")
    }
}
