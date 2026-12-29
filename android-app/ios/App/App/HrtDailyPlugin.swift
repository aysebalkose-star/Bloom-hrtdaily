import Capacitor
import StoreKit
import WidgetKit

/// What the iPhone app adds to the web app: the subscription through Apple, a second copy of the person's entries,
/// Apple's tab bar, the lock, the Home Screen widget, and saving and printing.
/// Called from web/native.js.
class HrtDailyPlugin: CAPPlugin, CAPBridgedPlugin {
    static let productID = "com.hrtdaily.app.unlimited.monthly"

    let identifier = "HrtDailyPlugin"
    let jsName = "HrtDaily"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "product", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "buy", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "manage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keepCopy", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keepWidget", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showTab", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "tapFeedback", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "askForReview", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takenDoses", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takenSaved", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "printPage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "lockInfo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setLock", returnType: CAPPluginReturnPromise)
    ]
    weak var tabs: TabsViewController?
    private var updates: Task<Void, Never>?
    private var printing: WKWebView? // kept until its page has loaded
    private var printCall: CAPPluginCall?
    private var saving: (call: CAPPluginCall, folder: URL)?

    override func load() {
        // Renewals, refunds, and purchases approved later or made on another device.
        updates = Task { [weak self] in
            for await update in Transaction.updates {
                if case .verified(let transaction) = update { await transaction.finish() }
                self?.notifyListeners("purchasesChanged", data: [:])
            }
        }
    }

    deinit { updates?.cancel() }

    // MARK: - Subscription

    private func findProduct() async throws -> Product {
        guard let product = try await Product.products(for: [Self.productID]).first else { throw StoreKitError.notAvailableInStorefront }
        return product
    }

    /// "ended" only when Apple has a record of an earlier subscription. No record isn't proof, for example when signed out.
    private func ownership() async -> String {
        for await entitlement in Transaction.currentEntitlements {
            if case .verified(let transaction) = entitlement, transaction.productID == Self.productID { return "owned" }
        }
        guard case .verified? = await Transaction.latest(for: Self.productID) else { return "none" }
        return "ended"
    }

    @objc func product(_ call: CAPPluginCall) {
        Task {
            do { call.resolve(["price": try await findProduct().displayPrice]) } catch { call.reject(error.localizedDescription) }
        }
    }

    @objc func buy(_ call: CAPPluginCall) {
        Task { @MainActor in
            do {
                switch try await findProduct().purchase() {
                case .success(.verified(let transaction)):
                    await transaction.finish()
                    call.resolve(["status": "owned"])
                case .success(.unverified(_, let error)): call.reject(error.localizedDescription)
                case .pending: call.resolve(["status": "pending"])
                case .userCancelled: call.resolve(["status": "cancelled"])
                @unknown default: call.reject("Unknown result")
                }
            } catch { call.reject(error.localizedDescription) }
        }
    }

    @objc func restore(_ call: CAPPluginCall) {
        Task {
            // Already known to this phone: no need to ask for the Apple account password.
            if await ownership() == "owned" { return call.resolve(["status": "owned"]) }
            do {
                try await AppStore.sync()
                call.resolve(["status": await ownership()])
            } catch StoreKitError.userCancelled { call.resolve(["status": "cancelled"]) } catch { call.reject(error.localizedDescription) }
        }
    }

    @objc func manage(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let scene = bridge?.viewController?.view.window?.windowScene else { return call.reject("No window") }
            do {
                try await AppStore.showManageSubscriptions(in: scene)
                call.resolve()
            } catch { call.reject(error.localizedDescription) }
        }
    }

    @objc func status(_ call: CAPPluginCall) {
        Task { call.resolve(["status": await ownership()]) }
    }

    // MARK: - Tab bar, lock and widget

    @objc func showTab(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [self] in
            tabs?.show(call.getString("tab") ?? "", hidden: call.getBool("hidden") ?? false)
            call.resolve()
        }
    }

    @objc func tapFeedback(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            UINotificationFeedbackGenerator().notificationOccurred(.success)
            call.resolve()
        }
    }

    /// Apple's own review prompt. Apple decides whether to show it, at most three times a year.
    @objc func askForReview(_ call: CAPPluginCall) {
        Task { @MainActor in
            if let scene = bridge?.viewController?.view.window?.windowScene { AppStore.requestReview(in: scene) }
            call.resolve()
        }
    }

    @objc func lockInfo(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let name = AppLock.shared.name else { return call.resolve([:]) }
            call.resolve(["name": name, "on": AppLock.shared.isOn])
        }
    }

    @objc func setLock(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        Task { @MainActor in
            await AppLock.shared.set(on)
            lockInfo(call)
        }
    }

    @objc func keepWidget(_ call: CAPPluginCall) {
        let locked = AppLock.isOn
        let list = (call.getArray("treatments") ?? []).compactMap { item -> NextTreatment? in
            guard let item = item as? JSObject, let date = item["date"] as? String else { return nil }
            let color = (item["color"] as? [Any] ?? []).compactMap { ($0 as? NSNumber)?.doubleValue }
            return NextTreatment(id: (item["id"] as? NSNumber)?.doubleValue, name: locked ? "" : item["name"] as? String ?? "",
                                 date: date, then: item["then"] as? String, color: color)
        }
        do {
            if list != NextTreatment.load() {
                try NextTreatment.save(list)
                WidgetCenter.shared.reloadAllTimelines()
            }
            call.resolve()
        } catch { call.reject(error.localizedDescription) }
    }

    // MARK: - Saving a file

    /// Apple's own "save to" screen, so the person picks the place. Gives {saved: false} if they back out.
    @objc func saveFile(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), let text = call.getString("text") else { return call.reject("Nothing to save") }
        DispatchQueue.main.async { [self] in
            guard saving == nil, let screen = bridge?.viewController else { return call.reject("Already saving") }
            do {
                let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString, directoryHint: .isDirectory)
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                let file = folder.appending(path: (name as NSString).lastPathComponent)
                try Data(text.utf8).write(to: file, options: .completeFileProtectionUnlessOpen)
                let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
                picker.delegate = self
                saving = (call, folder)
                screen.present(picker, animated: true)
            } catch { call.reject(error.localizedDescription) }
        }
    }

    private func finishSaving(_ saved: Bool) {
        guard let (call, folder) = saving else { return }
        saving = nil
        try? FileManager.default.removeItem(at: folder)
        call.resolve(["saved": saved])
    }

    // MARK: - Doses logged from a reminder

    @objc func takenDoses(_ call: CAPPluginCall) {
        DispatchQueue.main.async { call.resolve(["doses": ReminderActions.load().map { ["id": $0.id, "medId": $0.medId, "ts": $0.ts] }]) }
    }

    /// The page has added these doses to the person's entries.
    @objc func takenSaved(_ call: CAPPluginCall) {
        let ids = (call.getArray("ids") ?? []).compactMap { ($0 as? NSNumber)?.doubleValue }
        DispatchQueue.main.async {
            do {
                try ReminderActions.save(ReminderActions.load().filter { !ids.contains($0.id) })
                call.resolve()
            } catch { call.reject(error.localizedDescription) }
        }
    }

    // MARK: - Printing

    /// Apple's own print screen, which can also share the page as a PDF.
    @objc func printPage(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [self] in
            guard let html = call.getString("html"), printing == nil else { return call.reject("Nothing to print") }
            let web = WKWebView(frame: CGRect(x: 0, y: 0, width: 612, height: 792))
            web.navigationDelegate = self
            printing = web
            printCall = call
            web.loadHTMLString(html, baseURL: nil)
        }
    }

    // MARK: - Second copy of the entries

    static let folder = URL.applicationSupportDirectory.appending(path: "Entries", directoryHint: .isDirectory)
    private static let file = folder.appending(path: "hrt-daily-v1.json")

    /// Apple doesn't allow health information in iCloud, so entries stay out of phone backups.
    private static func leaveOutOfBackups(_ url: URL) throws {
        var url = url, values = URLResourceValues()
        values.isExcludedFromBackup = true
        try url.setResourceValues(values)
    }

    static func makeFolder() throws {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try leaveOutOfBackups(folder)
    }

    @objc func keepCopy(_ call: CAPPluginCall) {
        guard let data = call.getString("data"), !data.isEmpty else { return call.reject("Nothing to save") }
        do {
            try Self.makeFolder()
            try Data(data.utf8).write(to: Self.file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            let web = URL.libraryDirectory.appending(path: "WebKit", directoryHint: .isDirectory)
            if FileManager.default.fileExists(atPath: web.path) { try Self.leaveOutOfBackups(web) }
            call.resolve()
        } catch { call.reject(error.localizedDescription) }
    }

    /// Runs before the page's own code: puts the entries back if the web view has lost them.
    static func restoreScript() -> WKUserScript? {
        guard let saved = try? String(contentsOf: file, encoding: .utf8),
              let list = try? JSONEncoder().encode([saved]), let json = String(data: list, encoding: .utf8) else { return nil }
        let code = "if (localStorage.getItem('hrt-daily-v1') === null) localStorage.setItem('hrt-daily-v1', \(json)[0]);"
        return WKUserScript(source: code, injectionTime: .atDocumentStart, forMainFrameOnly: true)
    }
}

extension HrtDailyPlugin: UIDocumentPickerDelegate {
    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { finishSaving(!urls.isEmpty) }
    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { finishSaving(false) }
}

extension HrtDailyPlugin: WKNavigationDelegate {
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard webView === printing, let call = printCall else { return }
        let info = UIPrintInfo(dictionary: nil)
        info.jobName = call.getString("name") ?? "HRT Daily"
        info.outputType = .grayscale
        let printer = UIPrintInteractionController.shared
        printer.printInfo = info
        let formatter = webView.viewPrintFormatter()
        formatter.perPageContentInsets = UIEdgeInsets(top: 36, left: 36, bottom: 36, right: 36)
        printer.printFormatter = formatter
        let finish: UIPrintInteractionController.CompletionHandler = { [weak self] _, _, _ in
            self?.printing = nil
            self?.printCall = nil
        }
        // An iPad shows it as a bubble, which needs a place to point at.
        if UIDevice.current.userInterfaceIdiom == .pad, let page = bridge?.viewController?.view {
            printer.present(from: CGRect(x: page.bounds.midX, y: page.bounds.midY, width: 1, height: 1), in: page, animated: true, completionHandler: finish)
        } else {
            printer.present(animated: true, completionHandler: finish)
        }
        call.resolve()
    }
}

class HrtDailyViewController: CAPBridgeViewController {
    let plugin = HrtDailyPlugin()

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(plugin)
        ReminderActions.shared.listen(for: plugin)
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-remindSoon") {
            DispatchQueue.main.asyncAfter(deadline: .now() + 8) { ReminderActions.shared.remindSoon() }
        }
        // Used by the automatic test: pretend iOS cleared the web view's storage.
        if ProcessInfo.processInfo.arguments.contains("-clearWebStorage") {
            webView?.configuration.userContentController.addUserScript(
                WKUserScript(source: "localStorage.clear();", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        #endif
        if let script = HrtDailyPlugin.restoreScript() { webView?.configuration.userContentController.addUserScript(script) }
    }
}
