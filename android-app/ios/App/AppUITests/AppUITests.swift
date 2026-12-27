import StoreKitTest
import XCTest

/// Uses the app the way a person would, on a simulated iPhone, with a pretend App Store.
final class AppUITests: XCTestCase {
    let app = XCUIApplication()
    let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    override func setUpWithError() throws { continueAfterFailure = false }

    func shot(_ name: String) {
        let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        picture.name = name
        picture.lifetime = .keepAlways
        add(picture)
    }

    func find(_ label: String, in type: XCUIElement.ElementType = .any) -> XCUIElement {
        app.webViews.descendants(matching: type).matching(NSPredicate(format: "label CONTAINS %@", label)).firstMatch
    }

    @discardableResult
    func see(_ label: String, _ why: String = "", timeout: TimeInterval = 20) -> XCUIElement {
        let element = find(label)
        if !element.waitForExistence(timeout: timeout) { shot("failed"); XCTFail("Never saw \"\(label)\" \(why)") }
        return element
    }

    func tap(_ label: String) {
        let element = find(label, in: .button)
        if !element.waitForExistence(timeout: 20) { shot("failed"); XCTFail("No button \"\(label)\"") }
        for _ in 0..<6 where !element.isHittable { app.swipeUp() }
        element.tap()
    }

    func testEverydayUse() throws {
        let store = try SKTestSession(configurationFileNamed: "Purchases")
        store.resetToDefaultState()
        store.clearTransactions()
        store.disableDialogs = true

        app.launch()
        see("Estradiol patch", "on first open", timeout: 60)
        shot("1-first-open")
        tap("Estradiol patch")
        tap("New patch")
        see("Recent doses")
        shot("2-today")

        // Reminders
        tap("Want a reminder")
        find("Treatment reminders", in: .switch).tap()
        let allow = springboard.buttons["Allow"]
        XCTAssert(allow.waitForExistence(timeout: 20), "iPhone never asked to allow notifications")
        allow.tap()
        see("Next: ", "after turning reminders on")
        shot("3-reminders")
        XCTAssertFalse(find("Read the blog").exists, "Website links must stay out of the iPhone app")

        // Buying
        tap("Unlock more treatments")
        see("Get lifetime access · $39", "from the App Store")
        XCTAssertFalse(find("Enter your code").exists, "Apple doesn't allow unlock codes")
        shot("4-unlock")
        tap("Get lifetime access")
        let gone = expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: find("Restore purchase"))
        wait(for: [gone], timeout: 30)
        see("Recent doses", "after buying")
        XCTAssertFalse(find("Unlock", in: .button).exists, "Still locked after buying")
        shot("5-bought")

        tap("Calendar"); sleep(1); shot("6-calendar")
        tap("Journal"); sleep(1); shot("7-journal")
        tap("Symptoms"); sleep(1); shot("8-symptoms")

        // iOS clears the web view's storage: entries come back from the second copy, the purchase from Apple.
        app.terminate()
        app.launchArguments = ["-clearWebStorage"]
        app.launch()
        see("Recent doses", "after the web storage was cleared", timeout: 60)
        tap("More")
        see("How it works")
        XCTAssertFalse(find("Unlock more treatments").exists, "The purchase was lost")
        shot("9-after-storage-cleared")
    }
}
