import UIKit

// SwiftUI owns the window. Don't implement scene(_:openURLContexts:) here: it would take
// URL delivery away from App.swift's .onOpenURL.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        if let scene = scene as? UIWindowScene { AppLock.shared.start(in: scene) } // before anything is on screen
    }
}
