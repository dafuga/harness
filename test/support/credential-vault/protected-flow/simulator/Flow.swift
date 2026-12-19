import XCTest

final class Flow: XCTestCase {
    private func step(_ name: String) { print("PHONE_STEP " + name) }

    @MainActor
    func testBiometry() {
        continueAfterFailure = false
        let probe = XCUIApplication(bundleIdentifier: "com.harness.SimBiometry")
        probe.launch()
        defer { probe.terminate() }
        let prompt = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.buttons["OK"]
        if prompt.waitForExistence(timeout: 4) { prompt.tap() }
        if probe.alerts.buttons["OK"].exists { probe.alerts.buttons["OK"].tap() }
        XCTAssertTrue(probe.staticTexts["Enrolled"].waitForExistence(timeout: 5))
        step("face-id-enrolled")
        XCTAssertTrue(probe.staticTexts["Matched"].waitForExistence(timeout: 10))
        step("face-id-matched")
    }

    @MainActor
    func testLiveApp() throws {
        continueAfterFailure = false
        let app = XCUIApplication(bundleIdentifier: "com.dafuga.harness")
        app.launchEnvironment["PROFILE_RUN"] = "PROFILE_ID"
        app.launch()
        step("app-launched")
        func tap(_ name: String, _ marker: String, _ timeout: Double = 16) {
            let button = app.buttons[name]
            XCTAssertTrue(button.waitForExistence(timeout: timeout))
            button.tap()
            step(marker)
        }
        tap("Sign in to Harness TEST", "login", 45)
        tap("connect-protected-browser", "connect")
        let spring = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for owner in [spring,app] {
            for choice in ["OK", "Don’t Allow"] {
                let button = owner.alerts.buttons[choice]
                if button.waitForExistence(timeout: 1) { button.tap() }
            }
        }
        tap("Request browser access", "requested", 25)
        let row = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Private browser entry")).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 20))
        row.tap()
        tap("Unlock with Face ID", "approve-profile")
        XCTAssertTrue(app.staticTexts["Private entry completed"].waitForExistence(timeout: 25))
        app.navigationBars["Private entry"].buttons["Done"].tap()
        step("unlocked")
        tap("Live view", "view")
        XCTAssertTrue(app.images["Chrome frame"].waitForExistence(timeout: 15))
        tap("Take over", "takeover")
        tap("Open test page", "navigate")
        tap("Control page", "click")
        tap("Lock browser", "lock")
        XCTAssertTrue(app.staticTexts["Browser locked"].waitForExistence(timeout: 15))
        step("locked")
        let approve = app.buttons["Approve"]
        XCTAssertTrue(approve.waitForExistence(timeout: 25))
        step("cloud-visible")
        let code = app.descendants(matching: .any).matching(NSPredicate(format: "label MATCHES %@", "(?s).*(?<![0-9])[0-9]{6}(?![0-9]).*")).firstMatch
        XCTAssertTrue(code.waitForExistence(timeout: 5))
        tap("Approve", "cloud-request")
        XCTAssertTrue(app.buttons["Revoke"].waitForExistence(timeout: 15))
        step("cloud-approved")
        sleep(4)
    }
}
