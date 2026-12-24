import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ app: UIApplication, configurationForConnecting session: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let scene = UISceneConfiguration(name: "Main", sessionRole: session.role)
        scene.delegateClass = SceneDelegate.self
        return scene
    }

    // HalCam itself is always sideways. The photo picker can only stand upright on some iPhones, and crashes if that is not allowed here.
    func application(_ app: UIApplication, supportedInterfaceOrientationsFor window: UIWindow?) -> UIInterfaceOrientationMask { .allButUpsideDown }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        window = UIWindow(windowScene: scene)
        window?.rootViewController = CameraController()
        window?.makeKeyAndVisible()
    }
}

/// One full-screen web view. The camera is the same web code as on Android, and Hal does what a page can't.
final class CameraController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private let steel = UIColor(red: 198 / 255, green: 200 / 255, blue: 203 / 255, alpha: 1)
    private lazy var hal = Hal(controller: self)
    private(set) var web: WKWebView!

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }
    override var preferredInterfaceOrientationForPresentation: UIInterfaceOrientation { .landscapeRight }
    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    // So a thumb near the edge presses a button instead of leaving the app. A second swipe still leaves.
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }

    override func loadView() {
        let setup = WKWebViewConfiguration()
        setup.allowsInlineMediaPlayback = true
        setup.mediaTypesRequiringUserActionForPlayback = []
        setup.setURLSchemeHandler(Files(), forURLScheme: Files.scheme)
        setup.userContentController.addScriptMessageHandler(hal, contentWorld: .page, name: "hal")
        web = WKWebView(frame: .zero, configuration: setup)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = steel
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.isScrollEnabled = false
        web.allowsLinkPreview = false
        #if DEBUG
        if #available(iOS 16.4, *) { web.isInspectable = true }
        #endif
        view = web
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        hal.start()
        web.load(URLRequest(url: Files.home))
    }

    // An old iPhone short of memory can stop the page. Start it again instead of leaving a blank screen.
    func webViewWebContentProcessDidTerminate(_ web: WKWebView) { web.load(URLRequest(url: Files.home)) }

    func webView(_ web: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url?.scheme == Files.scheme ? .allow : .cancel)
    }

    // iOS asks for the camera and microphone itself. Without this the page would ask a second time.
    // No check on who is asking: only HalCam's own page can load here, and iOS 15 does not name it the way newer ones do.
    func webView(_ web: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        NSLog("HalCam: capture %ld asked by '%@' '%@'", type.rawValue, origin.protocol, origin.host)
        decisionHandler(.grant)
    }
}
