import AppKit

// English and Chinese are both recognized, so reused menus can switch back.
// Dynamic selected text stays unchanged inside Look Up / Translate labels.
func localizedNoteMenuTitle(_ title: String, locale: String, chinese: [String: String]) -> String {
    let english = chinese[title] != nil ? title : chinese.first(where: { $0.value == title })?.key
    if let english = english { return locale == "zh-CN" ? chinese[english]! : english }
    for (key, placeholder) in [("Look Up “{text}”", "{text}"), ("Translate “{text}”", "{text}"), ("Search with {provider}", "{provider}"), ("Search With {provider}", "{provider}")] {
        guard let translated = chinese[key] else { continue }
        for template in [key, translated] {
            let parts = template.components(separatedBy: placeholder)
            guard parts.count == 2, title.hasPrefix(parts[0]), title.hasSuffix(parts[1]),
                  title.count >= parts[0].count + parts[1].count else { continue }
            let text = String(title.dropFirst(parts[0].count).dropLast(parts[1].count))
            return (locale == "zh-CN" ? translated : key).replacingOccurrences(of: placeholder, with: text)
        }
    }
    return title
}

final class NoteMenuLocalization {
    weak var root: NSMenu?
    var locale = "en"
    var chinese: [String: String] = [:]
    private var observer: NSObjectProtocol?
    init() {
        observer = NotificationCenter.default.addObserver(forName: NSMenu.didAddItemNotification, object: nil, queue: .main) { [weak self] notification in
            guard let self = self, let menu = notification.object as? NSMenu else { return }
            var ancestor = menu
            while let parent = ancestor.supermenu { ancestor = parent }
            if ancestor === self.root { self.apply(menu) }
        }
    }
    deinit { if let observer = observer { NotificationCenter.default.removeObserver(observer) } }
    private func isProviderMenu(_ menu: NSMenu) -> Bool {
        var current = menu
        while let parent = current.supermenu {
            let title = parent.items.first(where: { $0.submenu === current })?.title ?? ""
            if title == "Services" || title == chinese["Services"] { return true }
            current = parent
        }
        return false
    }
    func apply(_ menu: NSMenu) {
        guard !isProviderMenu(menu) else { return }
        for item in menu.items {
            let identifier = item.identifier?.rawValue ?? ""
            if !identifier.hasPrefix("revision-note-link-") && !identifier.contains("SpellingGuess") {
                let title = localizedNoteMenuTitle(item.title, locale: locale, chinese: chinese)
                if item.title != title { item.title = title }
            }
            if let submenu = item.submenu { apply(submenu) }
        }
    }
}
