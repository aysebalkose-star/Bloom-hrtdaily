import SwiftUI

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> UIViewController {
        TabsViewController()
    }

    public func updateUIViewController(_ vc: UIViewController, context: Context) {}
}
