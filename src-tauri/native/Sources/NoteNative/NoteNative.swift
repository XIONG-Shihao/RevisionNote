import AppKit
import WebKit
import PhotosUI
import SwiftUI
import CoreTransferable
import UniformTypeIdentifiers
import AVFoundation

private var audioRecorders: [String: AVAudioRecorder] = [:]
private var pendingAudio: Set<String> = []
private var jobs: [UUID: AnyObject] = [:]
private typealias Callback = @convention(c) (UnsafePointer<CChar>?, UnsafeMutableRawPointer?) -> Void
private final class Reply {
    let id = UUID()
    let callback: Callback
    let context: UnsafeMutableRawPointer?
    var finished = false
    init(_ callback: @escaping Callback, _ context: UnsafeMutableRawPointer?) { self.callback = callback; self.context = context }
    func send(_ result: [String: Any]) {
        guard !finished else { return }; finished = true
        let data = (try? JSONSerialization.data(withJSONObject: result)) ?? Data("{}".utf8)
        String(decoding: data, as: UTF8.self).withCString { callback($0, context) }
        jobs.removeValue(forKey: id)
    }
}
private struct ImportedMedia: Transferable {
    let url: URL
    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(importedContentType: .movie) { try copy($0.file) }
        FileRepresentation(importedContentType: .image) { try copy($0.file) }
    }
    static func copy(_ original: URL) throws -> ImportedMedia {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent("revision-media-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let output = directory.appendingPathComponent(original.lastPathComponent)
        try FileManager.default.copyItem(at: original, to: output)
        return ImportedMedia(url: output)
    }
}
private struct LibraryPicker: View {
    @State var presented = false
    @State var items: [PhotosPickerItem] = []
    let finished: ([PhotosPickerItem]) -> Void
    var body: some View {
        Color.clear.frame(width: 1, height: 1)
            .photosPicker(isPresented: $presented, selection: $items, maxSelectionCount: 20, matching: .any(of: [.images, .videos]), preferredItemEncoding: .compatible)
            .onAppear { presented = true }
            .onChange(of: presented) { open in if !open { DispatchQueue.main.async { finished(items) } } }
    }
}
private final class PhotoJob {
    let reply: Reply
    var host: NSView?
    let output: URL
    init(_ reply: Reply, output: URL) { self.reply = reply; self.output = output }
    func start(_ window: NSWindow, locale: String) {
        let view = NSHostingView(rootView: LibraryPicker(finished: { [weak self] items in self?.load(items) }).environment(\.locale, Locale(identifier: locale)))
        view.frame = NSRect(x: 0, y: 0, width: 1, height: 1)
        window.contentView?.addSubview(view); host = view
    }
    func load(_ items: [PhotosPickerItem]) {
        host?.removeFromSuperview(); host = nil
        Task { @MainActor in
            var paths: [String] = [], errors: [String] = []
            for item in items {
                do {
                    guard let media = try await item.loadTransferable(type: ImportedMedia.self) else { throw CocoaError(.fileReadUnknown) }
                    defer { try? FileManager.default.removeItem(at: media.url.deletingLastPathComponent()) }
                    let size = try media.url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
                    guard size <= 20 * 1024 * 1024 else { errors.append("Selected photo or video is larger than 20 MB."); continue }
                    var name = media.url.lastPathComponent
                    var data = try Data(contentsOf: media.url)
                    if ["heic", "heif", "tiff", "tif"].contains(media.url.pathExtension.lowercased()), let image = NSImage(data: data), let tiff = image.tiffRepresentation, let bitmap = NSBitmapImageRep(data: tiff), let jpeg = bitmap.representation(using: .jpeg, properties: [.compressionFactor: 0.9]) {
                        name = media.url.deletingPathExtension().lastPathComponent + ".jpg"; data = jpeg
                    }
                    let directory = output.appendingPathComponent(UUID().uuidString)
                    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
                    let destination = directory.appendingPathComponent(name)
                    try data.write(to: destination); paths.append(destination.path)
                } catch { errors.append("Could not load selected photo or video.") }
            }
            reply.send(["paths": paths, "errors": errors])
        }
    }
}
private final class PDFJob: NSObject, WKNavigationDelegate {
    let reply: Reply, output: URL, parent: NSWindow
    let webview: WKWebView
    init(_ reply: Reply, output: URL, parent: NSWindow, width: Double) {
        self.reply = reply; self.output = output; self.parent = parent
        webview = WKWebView(frame: NSRect(x: -10000, y: 0, width: width, height: 800))
        super.init(); webview.navigationDelegate = self
    }
    func start(_ html: String) {
        parent.contentView?.addSubview(webview)
        webview.loadHTMLString(html, baseURL: nil)
    }
    func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) {
        Task { @MainActor in
            do {
                _ = try await view.callAsyncJavaScript("await document.fonts.ready; await Promise.all(Array.from(document.images).map(img => img.complete ? Promise.resolve() : new Promise(resolve => { img.onload = resolve; img.onerror = resolve; }))); return true;", arguments: [:], in: nil, contentWorld: .page)
                let info = NSPrintInfo(dictionary: [.jobDisposition: NSPrintInfo.JobDisposition.save, .jobSavingURL: output])
                info.paperSize = NSSize(width: 595.28, height: 841.89)
                info.leftMargin = 28; info.rightMargin = 28; info.topMargin = 28; info.bottomMargin = 28
                info.horizontalPagination = .fit; info.verticalPagination = .automatic
                info.isHorizontallyCentered = false; info.isVerticallyCentered = false
                let operation = view.printOperation(with: info)
                operation.showsPrintPanel = false; operation.showsProgressPanel = false
                operation.runModal(for: parent, delegate: self, didRun: #selector(printFinished(_:success:context:)), contextInfo: nil)
            } catch { finish(false) }
        }
    }
    @objc func printFinished(_ operation: NSPrintOperation, success: Bool, context: UnsafeMutableRawPointer?) {
        // AppKit completes print jobs on a worker thread; WebKit views must be removed on the main thread.
        DispatchQueue.main.async { self.finish(success) }
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { finish(false) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { finish(false) }
    func finish(_ success: Bool) {
        webview.removeFromSuperview()
        reply.send(success ? ["status": "saved"] : ["error": "Could not export this note."])
    }
}

@_cdecl("native_notes_request")
public func nativeNotesRequest(_ json: UnsafePointer<CChar>, _ callback: @escaping @convention(c) (UnsafePointer<CChar>?, UnsafeMutableRawPointer?) -> Void, _ context: UnsafeMutableRawPointer?) {
    let source = String(cString: json)
    DispatchQueue.main.async {
        let reply = Reply(callback, context)
        guard let data = source.data(using: .utf8), let payload = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { reply.send(["error": "Invalid export request"]); return }
        if let kind = payload["kind"] as? String, kind.hasPrefix("audio-"), let id = payload["id"] as? String {
            if kind == "audio-start", let path = payload["path"] as? String {
                pendingAudio.insert(id)
                Task { @MainActor in
                    let allowed = await AVCaptureDevice.requestAccess(for: .audio)
                    guard pendingAudio.remove(id) != nil else { reply.send(["status": "cancelled"]); return }
                    guard allowed else { reply.send(["error": "Microphone access was denied. Enable it in System Settings to record audio."]); return }
                    do {
                        let recorder = try AVAudioRecorder(url: URL(fileURLWithPath: path), settings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 1, AVEncoderBitRateKey: 128000])
                        guard recorder.prepareToRecord(), recorder.record(forDuration: 1300) else { throw CocoaError(.fileWriteUnknown) }
                        audioRecorders[id] = recorder; reply.send(["status": "recording"])
                    } catch { reply.send(["error": "Could not record audio. Please try again."]) }
                }
            } else {
                pendingAudio.remove(id)
                guard let recorder = audioRecorders.removeValue(forKey: id) else { reply.send(["status": "cancelled"]); return }
                recorder.stop(); reply.send(["status": kind == "audio-stop" ? "recorded" : "cancelled"])
            }
            return
        }
        if payload["kind"] as? String == "wechat" {
            guard let path = payload["path"] as? String else { reply.send(["error": "Invalid export request"]); return }
            let url = URL(fileURLWithPath: path)
            guard let application = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.tencent.xinWeChat") else { reply.send(["error": "WeChat is not installed. Save the PDF and share it manually."]); return }
            // Hand the file to a compose flow; never choose a recipient or send automatically.
            if let service = NSSharingService.sharingServices(forItems: [url]).first(where: { $0.title.lowercased().contains("wechat") || $0.title.contains("微信") }) {
                service.perform(withItems: [url]); reply.send(["status": "compose"])
            } else {
                NSPasteboard.general.clearContents(); NSPasteboard.general.writeObjects([url as NSURL])
                NSWorkspace.shared.openApplication(at: application, configuration: NSWorkspace.OpenConfiguration()) { _, error in
                    DispatchQueue.main.async { reply.send(error == nil ? ["status": "clipboard"] : ["error": "Could not open WeChat."]) }
                }
            }
            return
        }
        guard let address = payload["window"] as? UInt, let pointer = UnsafeRawPointer(bitPattern: address) else { reply.send(["error": "Notes window not found"]); return }
        let window = Unmanaged<NSWindow>.fromOpaque(pointer).takeUnretainedValue()
        if payload["kind"] as? String == "context-menu-install" {
            reply.send(installNoteContextMenus(window) ? ["status": "installed"] : ["error": "Could not extend the text menu."]); return
        }
        if payload["kind"] as? String == "photos", let path = payload["directory"] as? String {
            let job = PhotoJob(reply, output: URL(fileURLWithPath: path)); jobs[reply.id] = job
            job.start(window, locale: payload["locale"] as? String ?? "zh-CN")
        } else if payload["kind"] as? String == "pdf", let path = payload["path"] as? String, let html = payload["html"] as? String {
            let job = PDFJob(reply, output: URL(fileURLWithPath: path), parent: window, width: payload["width"] as? Double ?? 760)
            jobs[reply.id] = job; job.start(html)
        } else { reply.send(["error": "Invalid export request"]) }
    }
}
