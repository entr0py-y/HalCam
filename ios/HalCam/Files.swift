import UniformTypeIdentifiers
import WebKit

/// Serves the app's pages, and its saved videos under /clips/.
final class Files: NSObject, WKURLSchemeHandler {
    static let scheme = "halcam"
    static let home = URL(string: "halcam://app/index.html")!
    static let clips: URL = {
        let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("clips", isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder
    }()
    private static let pages = Bundle.main.resourceURL!.appendingPathComponent("web", isDirectory: true)

    /// The saved video behind an address the page was given, or nil if it is anything else.
    static func clip(_ address: String) -> URL? {
        guard let url = URL(string: address), url.scheme == scheme, url.path.hasPrefix("/clips/") else { return nil }
        return clips.appendingPathComponent(url.lastPathComponent)
    }

    func webView(_ web: WKWebView, start task: WKURLSchemeTask) {
        let url = task.request.url!
        let file = Files.clip(url.absoluteString) ?? Files.pages.appendingPathComponent(url.path)
        guard !url.path.contains(".."), let handle = try? FileHandle(forReadingFrom: file),
              let size = try? handle.seekToEnd() else { return answer(task, url, 404, [:], Data()) }
        defer { try? handle.close() }
        var head = ["Content-Type": UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream", "Accept-Ranges": "bytes"]
        // Video is asked for a piece at a time.
        let asked = task.request.value(forHTTPHeaderField: "Range").flatMap { Files.range($0, size: size) }
        let from = asked?.lowerBound ?? 0, to = asked?.upperBound ?? size
        do {
            try handle.seek(toOffset: from)
            let data = try handle.read(upToCount: Int(to - from)) ?? Data()
            if asked != nil { head["Content-Range"] = "bytes \(from)-\(to - 1)/\(size)" }
            head["Content-Length"] = String(data.count)
            answer(task, url, asked == nil ? 200 : 206, head, data)
        } catch { task.didFailWithError(error) }
    }

    func webView(_ web: WKWebView, stop task: WKURLSchemeTask) {}

    private func answer(_ task: WKURLSchemeTask, _ url: URL, _ status: Int, _ head: [String: String], _ data: Data) {
        task.didReceive(HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: head)!)
        task.didReceive(data)
        task.didFinish()
    }

    /// "bytes=0-1", "bytes=500-" or "bytes=-500". At most 4 MB at once, so a long video isn't read into memory whole.
    static func range(_ header: String, size: UInt64) -> Range<UInt64>? {
        guard header.hasPrefix("bytes="), size > 0 else { return nil }
        let parts = header.dropFirst(6).split(separator: "-", omittingEmptySubsequences: false)
        guard parts.count == 2 else { return nil }
        let most: UInt64 = 4 << 20
        guard let from = UInt64(parts[0]) else {
            guard let last = UInt64(parts[1]), last > 0 else { return nil }
            return (size - min(last, size))..<size
        }
        guard from < size else { return nil }
        let end = min(UInt64(parts[1]).map { $0 + 1 } ?? size, size, from + most)
        return end > from ? from..<end : nil
    }
}
