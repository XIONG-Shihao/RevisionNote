import AppKit
import WebKit
import ObjectiveC.runtime

// Extend AppKit's actual WebKit menu. Its items and delegates stay intact, so
// spelling suggestions, Writing Tools, Look Up, translation and Services survive.
private var installedClasses: Set<ObjectIdentifier> = []
private var bridge: NoteContextMenuBridge?

private final class NoteContextMenuBridge: NSObject {
    weak var webview: WKWebView?
    let localization = NoteMenuLocalization()
    init(_ webview: WKWebView) { self.webview = webview }
    func extend(_ menu: NSMenu) {
        guard let webview = webview else { return }
        localization.root = menu
        webview.evaluateJavaScript("({context:window.__revisionNoteLinkContext ?? null, locale:document.documentElement.lang, chinese:window.__revisionNoteMenuChinese ?? {}})") { [weak self, weak menu] value, error in
            guard let self = self, let menu = menu, error == nil,
                  let data = value as? [String: Any] else { return }
            self.localization.locale = data["locale"] as? String ?? "en"
            self.localization.chinese = data["chinese"] as? [String: String] ?? [:]
            self.localization.apply(menu)
            // A menu instance may be reused, including for a search field.
            // Remove our old additions even when this click has no link context.
            for item in menu.items where item.identifier?.rawValue.hasPrefix("revision-note-link-") == true { menu.removeItem(item) }
            guard let context = data["context"] as? [String: Any], let token = context["token"] as? String,
                  let labels = context["labels"] as? [String: String] else { menu.update(); self.localization.apply(menu); return }
            let separator = NSMenuItem.separator(); separator.identifier = NSUserInterfaceItemIdentifier("revision-note-link-separator"); menu.addItem(separator)
            for action in ["edit", "open"] {
                guard let title = labels[action] else { continue }
                let item = NSMenuItem(title: title, action: #selector(self.performLinkAction(_:)), keyEquivalent: "")
                item.target = self; item.representedObject = ["action": action, "token": token]
                item.identifier = NSUserInterfaceItemIdentifier("revision-note-link-\(action)"); menu.addItem(item)
            }
            menu.update()
            self.localization.apply(menu)
        }
    }
    @objc func performLinkAction(_ item: NSMenuItem) {
        guard let payload = item.representedObject as? [String: String],
              let data = try? JSONSerialization.data(withJSONObject: payload) else { return }
        let json = String(decoding: data, as: UTF8.self)
        // WebKit may finish its DOM context-menu event after the menu snapshot.
        // Resolve the active token when the user chooses an item.
        webview?.evaluateJavaScript("""
        (() => {
          const context = window.__revisionNoteLinkContext;
          if (!context) return 'missing';
          window.dispatchEvent(new CustomEvent('revision-note-link-action', {detail:{...\(json), token:context.token}}));
          return 'sent';
        })()
        """, completionHandler: nil)
    }
}

func installNoteContextMenus(_ window: NSWindow) -> Bool {
    func find(_ view: NSView) -> WKWebView? {
        if let webview = view as? WKWebView { return webview }
        for child in view.subviews { if let webview = find(child) { return webview } }
        return nil
    }
    guard let content = window.contentView, let webview = find(content), let cls = object_getClass(webview) else { return false }
    bridge = NoteContextMenuBridge(webview)
    let identity = ObjectIdentifier(cls)
    guard !installedClasses.contains(identity) else { return true }
    let selector = #selector(NSView.willOpenMenu(_:with:))
    guard let method = class_getInstanceMethod(cls, selector) else { return false }
    let original = unsafeBitCast(method_getImplementation(method), to: (@convention(c) (AnyObject, Selector, NSMenu, NSEvent) -> Void).self)
    let block: @convention(block) (NSView, NSMenu, NSEvent) -> Void = { view, menu, event in
        original(view, selector, menu, event)
        if view === bridge?.webview { bridge?.extend(menu) }
    }
    let implementation = imp_implementationWithBlock(block)
    // Add the override to this app's concrete WebView class, not NSView or all
    // WKWebViews (PDF exports also create WebViews). Preserve the inherited IMP.
    if class_addMethod(cls, selector, implementation, method_getTypeEncoding(method)) {
        installedClasses.insert(identity); return true
    }
    imp_removeBlock(implementation)
    return false
}
