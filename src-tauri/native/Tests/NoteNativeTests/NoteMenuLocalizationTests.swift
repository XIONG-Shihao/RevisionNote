import XCTest
import AppKit
@testable import NoteNative

final class NoteMenuLocalizationTests: XCTestCase {
    let chinese = ["Copy": "复制", "Paste": "粘贴", "Services": "服务", "Spelling and Grammar": "拼写和语法", "Look Up “{text}”": "查询“{text}”", "Translate “{text}”": "翻译“{text}”", "Search with {provider}": "使用 {provider} 搜索"]
    func testCommandTitlesSwitchBothWaysAndUnknownTitlesStayIntact() {
        XCTAssertEqual(localizedNoteMenuTitle("Copy", locale: "zh-CN", chinese: chinese), "复制")
        XCTAssertEqual(localizedNoteMenuTitle("复制", locale: "en", chinese: chinese), "Copy")
        XCTAssertEqual(localizedNoteMenuTitle("Provider service", locale: "zh-CN", chinese: chinese), "Provider service")
        XCTAssertEqual(localizedNoteMenuTitle("My document.pdf", locale: "zh-CN", chinese: chinese), "My document.pdf")
    }
    func testSelectionTextIsPreservedInsideLocalizedCommands() {
        XCTAssertEqual(localizedNoteMenuTitle("Look Up “细胞结构”", locale: "zh-CN", chinese: chinese), "查询“细胞结构”")
        XCTAssertEqual(localizedNoteMenuTitle("翻译“Mixed English 中文”", locale: "en", chinese: chinese), "Translate “Mixed English 中文”")
    }
    func testSearchEngineNameStaysUnchanged() {
        XCTAssertEqual(localizedNoteMenuTitle("Search with Bing", locale: "zh-CN", chinese: chinese), "使用 Bing 搜索")
        XCTAssertEqual(localizedNoteMenuTitle("使用 Bing 搜索", locale: "en", chinese: chinese), "Search with Bing")
    }
    func testMenusKeepOriginalActionsAndServiceProviderNames() {
        let root = NSMenu(), submenu = NSMenu(), provider = NSMenu()
        let owner = NSObject(), copy = NSMenuItem(title: "Copy", action: Selector(("copy:")), keyEquivalent: "c")
        copy.target = owner; copy.tag = 42; copy.isEnabled = false
        copy.identifier = NSUserInterfaceItemIdentifier("WKMenuItemIdentifierCopy")
        root.addItem(copy)
        let spelling = NSMenuItem(title: "Spelling and Grammar", action: nil, keyEquivalent: "")
        spelling.submenu = submenu; root.addItem(spelling)
        let services = NSMenuItem(title: "Services", action: nil, keyEquivalent: "")
        services.submenu = provider; root.addItem(services)
        provider.addItem(NSMenuItem(title: "Copy", action: nil, keyEquivalent: ""))
        let guess = NSMenuItem(title: "Copy", action: nil, keyEquivalent: "")
        guess.identifier = NSUserInterfaceItemIdentifier("WKMenuItemIdentifierSpellingGuess"); submenu.addItem(guess)
        let localization = NoteMenuLocalization(); localization.root = root; localization.locale = "zh-CN"; localization.chinese = chinese
        localization.apply(root)
        XCTAssertEqual(copy.title, "复制"); XCTAssertTrue(copy.target === owner); XCTAssertEqual(copy.action, Selector(("copy:")))
        XCTAssertEqual(copy.tag, 42); XCTAssertFalse(copy.isEnabled); XCTAssertEqual(copy.keyEquivalent, "c")
        XCTAssertEqual(spelling.title, "拼写和语法"); XCTAssertEqual(services.title, "服务")
        XCTAssertEqual(provider.items[0].title, "Copy"); XCTAssertEqual(guess.title, "Copy")
        let late = NSMenuItem(title: "Paste", action: nil, keyEquivalent: ""); submenu.addItem(late)
        XCTAssertEqual(late.title, "粘贴")
        localization.locale = "en"; localization.apply(root)
        XCTAssertEqual(copy.title, "Copy"); XCTAssertEqual(late.title, "Paste"); XCTAssertEqual(services.title, "Services")
    }
}
