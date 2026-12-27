import LocalAuthentication
import SwiftUI

/// Optional: asks for Face ID (or Touch ID, or the phone's passcode) before showing anyone's entries.
/// Covers the app whenever it leaves the screen, so the app switcher doesn't show entries either.
@MainActor final class AppLock {
    static let shared = AppLock()

    nonisolated static var isOn: Bool { UserDefaults.standard.bool(forKey: "lockOn") }
    private(set) var isOn: Bool {
        get { Self.isOn }
        set { UserDefaults.standard.set(newValue, forKey: "lockOn") }
    }
    private weak var scene: UIWindowScene?
    private var cover: UIWindow?
    private var unlocked = false
    private var asking = false
    private var declined = false // don't ask again by itself after a cancel; the button does

    /// "Face ID", "Touch ID" or "passcode". Nil when the phone has none of them, so there is nothing to lock with.
    var name: String? {
        let context = LAContext()
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) else { return nil }
        switch context.biometryType {
        case .faceID: return "Face ID"
        case .touchID: return "Touch ID"
        default: return "passcode"
        }
    }

    func start(in scene: UIWindowScene) {
        guard self.scene == nil else { return }
        self.scene = scene
        on(UIApplication.willResignActiveNotification) { [self] in
            if isOn && !asking { showCover() }
        }
        on(UIApplication.didEnterBackgroundNotification) { [self] in
            unlocked = false
            declined = false
            if isOn { showCover() }
        }
        on(UIApplication.didBecomeActiveNotification) { [self] in
            if !isOn || unlocked { hideCover() } else if !asking && !declined { unlock() }
        }
        if isOn { showCover() }
    }

    private func on(_ name: Notification.Name, run: @escaping @MainActor () -> Void) {
        NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { _ in MainActor.assumeIsolated { run() } }
    }

    /// Turning the lock on or off needs the same check as opening the app.
    func set(_ on: Bool) async {
        guard on != isOn, await check("Change the lock on HRT Daily") else { return }
        isOn = on
        unlocked = true
    }

    private func unlock() {
        Task {
            // If the phone's passcode has been switched off since, there is nothing left to ask for.
            if name == nil { isOn = false }
            if !isOn { return hideCover() }
            if await check("Open HRT Daily") {
                unlocked = true
                hideCover()
            } else {
                declined = true
            }
        }
    }

    private func check(_ reason: String) async -> Bool {
        #if DEBUG
        // Used by the automatic test, to look at the locked screen.
        if ProcessInfo.processInfo.arguments.contains("-faceIDFails") { return false }
        #endif
        asking = true
        defer { asking = false }
        return (try? await LAContext().evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason)) ?? false
    }

    private func showCover() {
        guard cover == nil, let scene else { return }
        for window in scene.windows {
            window.endEditing(true)
            window.accessibilityElementsHidden = true
        }
        let window = UIWindow(windowScene: scene)
        window.windowLevel = .alert + 1
        window.rootViewController = UIHostingController(rootView: LockedView(unlock: { [self] in unlock() }))
        window.isHidden = false
        cover = window
    }

    private func hideCover() {
        guard cover != nil else { return }
        cover?.isHidden = true
        cover = nil
        scene?.windows.forEach { $0.accessibilityElementsHidden = false }
    }
}

private struct LockedView: View {
    let unlock: @MainActor () -> Void

    var body: some View {
        VStack(spacing: 20) {
            Image(systemName: "lock.fill").font(.system(size: 40)).foregroundStyle(Color(uiColor: .brand))
            Text("HRT Daily is locked").font(.system(.title2, design: .serif).bold())
            Button("Unlock", action: unlock).buttonStyle(.borderedProminent).controlSize(.large).tint(Color(uiColor: .brand))
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(red: 0.965, green: 0.976, blue: 0.988).ignoresSafeArea())
    }
}

extension UIColor {
    static let brand = UIColor(red: 0, green: 0.376, blue: 0.608, alpha: 1)
}
