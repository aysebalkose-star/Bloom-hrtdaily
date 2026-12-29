import Capacitor
import UIKit

/// Apple's own tab bar. There is one web view, and it moves into whichever tab is chosen.
class TabsViewController: UITabBarController, UITabBarControllerDelegate {
    private static let all: [(id: String, title: String, icon: String)] = [
        ("today", "Today", "checkmark.circle"),
        ("calendar", "Calendar", "calendar"),
        ("journal", "Journal", "book"),
        ("symptoms", "Symptoms", "heart.text.square"),
        ("more", "More", "ellipsis.circle")
    ]
    private let web = HrtDailyViewController()

    override func viewDidLoad() {
        super.viewDidLoad()
        delegate = self
        view.backgroundColor = UIColor(red: 0.965, green: 0.976, blue: 0.988, alpha: 1)
        tabBar.tintColor = .brand
        web.plugin.tabs = self
        viewControllers = Self.all.map { tab in
            let page = UIViewController()
            page.tabBarItem = UITabBarItem(title: tab.title, image: UIImage(systemName: tab.icon), selectedImage: UIImage(systemName: tab.icon + ".fill"))
            return page
        }
        moveWeb()
    }

    private func moveWeb() {
        guard let page = selectedViewController, web.parent !== page else { return }
        web.willMove(toParent: nil)
        web.view.removeFromSuperview()
        web.removeFromParent()
        page.addChild(web)
        web.view.frame = page.view.bounds
        web.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        page.view.addSubview(web.view)
        web.didMove(toParent: page)
    }

    /// The page changed by itself, for example through a link on Today.
    func show(_ id: String, hidden: Bool) {
        if let index = Self.all.firstIndex(where: { $0.id == id }), index != selectedIndex {
            selectedIndex = index
            moveWeb()
        }
        if #available(iOS 18.0, *) { setTabBarHidden(hidden, animated: false) } else { tabBar.isHidden = hidden }
    }

    func tabBarController(_ tabBarController: UITabBarController, didSelect viewController: UIViewController) {
        moveWeb()
        web.plugin.notifyListeners("tab", data: ["tab": Self.all[selectedIndex].id])
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { web.preferredStatusBarStyle }
}
