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

    /// The words on screen, for the log, because the pictures can't always be opened.
    var onScreen: String { words(on: app) }

    func words(on app: XCUIApplication) -> String {
        let text = app.debugDescription as NSString
        let labels = try? NSRegularExpression(pattern: "label: '([^']+)'")
        let found = labels?.matches(in: text as String, range: NSRange(location: 0, length: text.length)) ?? []
        let words = found.map { text.substring(with: $0.range(at: 1)) }.joined(separator: " | ")
        return "On screen: \(words.suffix(3000))" // the end, because sheets come last
    }

    func find(_ label: String, in type: XCUIElement.ElementType = .any) -> XCUIElement {
        app.webViews.descendants(matching: type).matching(NSPredicate(format: "label CONTAINS %@", label)).firstMatch
    }

    @discardableResult
    func see(_ label: String, _ why: String = "", timeout: TimeInterval = 20) -> XCUIElement {
        let element = find(label)
        if !element.waitForExistence(timeout: timeout) { shot("failed"); XCTFail("Never saw \"\(label)\" \(why). \(onScreen)") }
        return element
    }

    /// Apple's tab bar at the bottom.
    func openTab(_ name: String) {
        let button = app.tabBars.buttons[name]
        if !button.waitForExistence(timeout: 20) { shot("failed"); XCTFail("No tab \"\(name)\". \(onScreen)") }
        button.tap()
        sleep(1)
    }

    func tap(_ label: String, in type: XCUIElement.ElementType = .button) {
        let element = find(label, in: type)
        if !element.waitForExistence(timeout: 20) { shot("failed"); XCTFail("No button \"\(label)\". \(onScreen)") }
        // The page scrolls behind the tab bar, so bring the button out from under it first.
        let bar = app.tabBars.firstMatch
        // On an iPad the app sits in a smaller window, so drag on the page itself, in short steps.
        let page = app.webViews.firstMatch
        for _ in 0..<10 where !element.isHittable || (bar.exists && bar.isHittable && element.frame.maxY > bar.frame.minY) {
            page.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6))
                .press(forDuration: 0.05, thenDragTo: page.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.35)),
                       withVelocity: .default, thenHoldForDuration: 0.3) // the hold stops the page gliding under the tap
        }
        element.tap()
    }

    /// Taps the lock switch, then answers the Face ID permission question whenever it comes. Slow machines can take a while.
    func turnLock(on: Bool) {
        tap("Lock with", in: .switch)
        let allow = springboard.buttons.matching(NSPredicate(format: "label IN {'Allow', 'OK'}")).firstMatch
        let deadline = Date().addingTimeInterval(90)
        while Date() < deadline {
            if find("Lock with", in: .switch).value as? String == (on ? "1" : "0") { return }
            if allow.exists { allow.tap() }
            sleep(1)
        }
        shot("failed")
        XCTFail("The lock never turned \(on ? "on" : "off"). On screen: \(springboard.alerts.firstMatch.exists ? springboard.alerts.firstMatch.label : "no alert")")
    }

    /// The first treatment, with one patch logged.
    func addTreatment() {
        tap("Estradiol patch")
        // On the very first open a slow simulator can lose a tap. People tap again, so do that once, and say so in the log.
        if !find("New patch", in: .button).waitForExistence(timeout: 10) {
            print("NOTE: the first tap did nothing. \(onScreen)")
            tap("Estradiol patch")
        }
        tap("New patch")
        see("Recent doses")
    }

    func testEverydayUse() throws {
        let store = try SKTestSession(configurationFileNamed: "Purchases")
        store.resetToDefaultState()
        store.clearTransactions()
        store.disableDialogs = true

        app.launch()
        see("Estradiol patch", "on first open", timeout: 120)
        sleep(2)
        shot("1-first-open")
        addTreatment()
        shot("2-today")

        // Reminders
        tap("Want a reminder")
        tap("Treatment reminders", in: .switch)
        let allow = springboard.buttons["Allow"]
        XCTAssert(allow.waitForExistence(timeout: 20), "iPhone never asked to allow notifications")
        allow.tap()
        see("Next: ", "after turning reminders on")
        shot("3-reminders")
        XCTAssertFalse(find("Read the blog").exists, "Website links must stay out of the iPhone app")

        // Buying
        tap("Unlock more treatments")
        see("Subscribe · $7.00 a month", "from the App Store", timeout: 60)
        XCTAssertFalse(find("Enter your code").exists, "Apple doesn't allow unlock codes")
        shot("4-unlock")
        tap("Subscribe · ")
        let gone = expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: find("Restore subscription"))
        wait(for: [gone], timeout: 30)
        see("Recent doses", "after subscribing")
        XCTAssertFalse(find("Unlock", in: .button).exists, "Still locked after subscribing")
        shot("5-subscribed")

        openTab("Calendar"); see("Coming up"); shot("6-calendar")
        openTab("Journal"); see("Save entry"); shot("7-journal")
        openTab("Symptoms"); see("Hot flushes"); shot("8-symptoms")

        // A sheet takes the tab bar's place
        openTab("Today")
        tap("+ Add")
        see("Back to Today")
        XCTAssertFalse(app.tabBars.buttons["Journal"].isHittable, "The tab bar covers the sheet")
        shot("8b-sheet")
        tap("Back to Today")
        openTab("Today")

        // The lock. The computer running the test keeps showing the simulated phone a matching face.
        openTab("More")
        turnLock(on: true)
        shot("8c-lock-on")
        app.terminate()
        app.launchArguments = ["-faceIDFails"]
        app.launch()
        XCTAssert(app.staticTexts["HRT Daily is locked"].waitForExistence(timeout: 30), "Opened without asking")
        sleep(3)
        XCTAssertFalse(find("Recent doses").exists, "Entries can be reached behind the lock")
        shot("8d-locked")

        // iOS clears the web view's storage: entries come back from the second copy, the subscription from Apple.
        app.terminate()
        app.launchArguments = ["-clearWebStorage"]
        app.launch()
        see("Recent doses", "after the web storage was cleared", timeout: 60)
        openTab("More")
        see("How it works")
        see("hello@hrtdaily.com", "so people can reach us")
        see("Check with your doctor")
        see("Manage your subscription", "after the web storage was cleared")
        XCTAssertFalse(find("Unlock more treatments").exists, "The subscription was lost")
        shot("9-after-storage-cleared")

        // The subscription ends: entries stay, and the app offers to subscribe again.
        app.terminate()
        app.launchArguments = []
        try store.expireSubscription(productIdentifier: "com.hrtdaily.app.unlimited.monthly")
        app.launch()
        see("Recent doses", "after the subscription ended", timeout: 60)
        openTab("More")
        see("Unlock more treatments", "after the subscription ended")
        shot("10-subscription-ended")

        turnLock(on: false)
    }

    /// Saves a backup with Apple's own screen, then opens it again.
    func testKeepsABackup() throws {
        app.launch()
        openTab("Today")
        if find("Set up your treatments").waitForExistence(timeout: 5) { addTreatment() } // so this test doesn't need the first one
        openTab("More")
        tap("Save a backup")
        let save = app.buttons["Save"].firstMatch
        if !save.waitForExistence(timeout: 30) { shot("failed"); XCTFail("No place to save. \(onScreen)") }
        shot("11-save-backup")
        save.tap()
        see("Backup saved.")
        tap("Open a backup")
        XCTAssertFalse(app.buttons["Photo Library"].waitForExistence(timeout: 3), "A backup isn't a photo")
        let file = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'HRT-Daily-backup'")).firstMatch
        // The list of recent files can be empty for a while, so look in the folder it was saved to, the way a person would.
        if !file.waitForExistence(timeout: 10) {
            for place in ["Browse", "Browse", "On My iPhone", "On My iPad"] {
                let button = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", place)).firstMatch
                if !file.exists && button.waitForExistence(timeout: 5) && button.isHittable { button.tap(); sleep(2) }
            }
        }
        if !file.waitForExistence(timeout: 20) { shot("failed"); XCTFail("No backup to open. \(onScreen)") }
        sleep(2)
        file.tap()
        // Apple's list can still be settling when it is tapped. Tap the file's picture then, and say so in the log.
        for _ in 0..<2 where !find("Backup from").waitForExistence(timeout: 8) && file.exists {
            print("NOTE: tapping the file did nothing. Enabled: \(file.isEnabled), at \(file.frame)")
            file.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3)).tap()
        }
        see("Backup from")
        shot("12-open-backup")
        tap("Use this backup")
        see("Your entries are back")
        openTab("Today")
        see("Recent doses")
    }

    /// Taps "Taken" on a reminder while the app is closed. Runs after testEverydayUse, which turns reminders on.
    func testLogsFromAReminder() throws {
        app.launchArguments = ["-remindSoon"]
        app.launch()
        openTab("Today")
        see("Recent doses")
        let doses = app.webViews.buttons.matching(NSPredicate(format: "label == '✕'"))
        let before = doses.count
        sleep(8) // the reminder is set 8 seconds after opening, for 10 seconds later
        app.terminate()
        let reminder = springboard.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'something due today'")).firstMatch
        XCTAssert(reminder.waitForExistence(timeout: 40), "The reminder never came")
        shot("13-reminder")
        reminder.press(forDuration: 1.5)
        let taken = springboard.buttons["Taken"].firstMatch
        if !taken.waitForExistence(timeout: 5) {
            // The banner only stays a few seconds. After that the reminder waits in Notification Center, so open it from there.
            print("NOTE: the banner didn't open. \(words(on: springboard))")
            let top = springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.002))
            top.press(forDuration: 0.1, thenDragTo: springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.8)))
            if reminder.waitForExistence(timeout: 10) { shot("13b-notification-center"); reminder.press(forDuration: 2) }
        }
        if !taken.waitForExistence(timeout: 15) { shot("failed"); XCTFail("No Taken button. \(words(on: springboard))") }
        shot("14-taken-button")
        taken.tap()
        sleep(5)
        app.launchArguments = []
        app.launch()
        openTab("Today")
        see("Recent doses")
        sleep(3)
        XCTAssertEqual(doses.count, before + 1, "The dose wasn't logged once. \(onScreen)")
        shot("15-after-taken")
    }

    /// The summary for an appointment, on Apple's print screen.
    func testMakesASummary() throws {
        app.launch()
        openTab("More")
        tap("Make my summary")
        let printing = app.descendants(matching: .any).matching(NSPredicate(format: "label IN {'Print', 'Print Options', 'Printer', 'Options'}")).firstMatch
        if !printing.waitForExistence(timeout: 30) { shot("failed"); XCTFail("No print screen. \(onScreen)") }
        sleep(4)
        shot("16-summary")
    }

    /// Adds the widget the way a person does, and looks at it. Runs after testEverydayUse, which leaves a dose logged.
    func testWidget() throws {
        app.launch()
        openTab("Today")
        if !find("Recent doses").waitForExistence(timeout: 5) {
            tap("Estradiol patch")
            tap("New patch")
            see("Recent doses")
        }
        sleep(2)
        XCUIDevice.shared.press(.home)
        sleep(2)
        springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6)).press(forDuration: 2.5)
        sleep(2)
        shot("widget-1-edit-home")
        press("Edit")
        press("Add Widget")
        let search = springboard.searchFields.firstMatch
        XCTAssert(search.waitForExistence(timeout: 20), "No widget list")
        search.tap()
        search.typeText("HRT")
        sleep(2)
        shot("widget-2-list")
        springboard.cells.matching(NSPredicate(format: "label CONTAINS 'HRT Daily'")).firstMatch.tap()
        sleep(3)
        shot("widget-3-preview")
        springboard.buttons.matching(NSPredicate(format: "label CONTAINS 'Add Widget'")).firstMatch.tap()
        sleep(3)
        press("Done")
        sleep(3)
        shot("widget-4-home")
        let widget = springboard.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Next treatment'")).firstMatch
        XCTAssert(widget.waitForExistence(timeout: 20), "The widget isn't on the Home Screen")
    }

    private func press(_ label: String) {
        let button = springboard.buttons[label].firstMatch
        if !button.waitForExistence(timeout: 15) { shot("failed"); XCTFail("Home Screen has no \"\(label)\""); return }
        button.tap()
        sleep(1)
    }
}
