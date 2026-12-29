import Capacitor
import UserNotifications
import WidgetKit

/// "Taken" on a reminder. iOS can run this with the app closed, before the web page exists, so the dose is written down here
/// and web/native.js adds it to the person's entries as soon as the page is running. Everything else goes on to Capacitor.
final class ReminderActions: NSObject, UNUserNotificationCenterDelegate {
    struct Dose: Codable {
        let id: Double, medId: Double, ts: Double
    }

    static let shared = ReminderActions()
    private static let file = HrtDailyPlugin.folder.appending(path: "taken.json")
    private weak var next: UNUserNotificationCenterDelegate?
    weak var plugin: HrtDailyPlugin?

    /// Called when the app starts, and again once Capacitor has put itself in charge of notifications.
    func listen(for plugin: HrtDailyPlugin? = nil) {
        let center = UNUserNotificationCenter.current()
        if let current = center.delegate, current !== self { next = current }
        if let plugin { self.plugin = plugin }
        center.delegate = self
    }

    #if DEBUG
    /// Used by the automatic test: the next planned reminder comes in a few seconds instead of on its day.
    func remindSoon() {
        let center = UNUserNotificationCenter.current()
        center.getPendingNotificationRequests { all in
            guard let first = all.min(by: { $0.identifier < $1.identifier }) else { return CAPLog.print("No reminder to bring forward") }
            center.add(UNNotificationRequest(identifier: "soon", content: first.content, trigger: UNTimeIntervalNotificationTrigger(timeInterval: 10, repeats: false)))
        }
    }
    #endif

    static func load() -> [Dose] {
        guard let data = try? Data(contentsOf: file) else { return [] }
        return (try? JSONDecoder().decode([Dose].self, from: data)) ?? []
    }

    static func save(_ doses: [Dose]) throws {
        try HrtDailyPlugin.makeFolder()
        try JSONEncoder().encode(doses).write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler done: @escaping () -> Void) {
        guard response.actionIdentifier == "taken" else {
            if next?.userNotificationCenter?(center, didReceive: response, withCompletionHandler: done) == nil { done() }
            return
        }
        let extra = response.notification.request.content.userInfo["cap_extra"] as? [String: Any]
        let meds = (extra?["meds"] as? [Any] ?? []).compactMap { ($0 as? NSNumber)?.doubleValue }
        let now = (Date().timeIntervalSince1970 * 1000).rounded()
        do {
            try Self.save(Self.load() + meds.enumerated().map { Dose(id: now + Double($0.offset), medId: $0.element, ts: now) })
            try NextTreatment.logged(meds)
            WidgetCenter.shared.reloadAllTimelines()
        } catch { CAPLog.print("Taken:", error) }
        plugin?.notifyListeners("taken", data: [:])
        done()
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler show: @escaping (UNNotificationPresentationOptions) -> Void) {
        if next?.userNotificationCenter?(center, willPresent: notification, withCompletionHandler: show) == nil { show([.banner, .list, .sound]) }
    }
}
