import AVFoundation
import AudioToolbox
import CoreHaptics
import CoreMotion
import MediaPlayer
import Photos
import UIKit
import WebKit

/// The few things a web page can't do. Called from src/native.ts, like HalPlugin.java on Android.
final class Hal: NSObject, WKScriptMessageHandlerWithReply {
    private unowned let controller: CameraController
    private let motion = CMMotionManager()
    private let volume = VolumeKeys()
    private let buzzer = Buzzer()

    init(controller: CameraController) { self.controller = controller }

    private struct Problem: LocalizedError {
        let errorDescription: String?
        init(_ text: String) { errorDescription = text }
    }

    // MARK: - messages from the page

    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard let body = message.body as? [String: Any], let name = body["name"] as? String else { return replyHandler(nil, "Bad message") }
        let args = body["args"] as? [String: Any] ?? [:]
        Task { @MainActor in
            do { replyHandler(try await self.run(name, args), nil) } catch { replyHandler(nil, error.localizedDescription) }
        }
    }

    @MainActor
    private func run(_ name: String, _ args: [String: Any]) async throws -> Any? {
        switch name {
        case "save":
            let photo = try data(args)
            let id = await keep { request, options in
                options.originalFilename = args["name"] as? String
                request.addResource(with: .photo, data: photo, options: options)
            }
            return ["uri": id ?? ""]
        case "remove":
            let things = (args["things"] as? [[String: Any]] ?? []).map { Gallery.Thing(uri: $0["uri"] as? String ?? "", at: ($0["at"] as? NSNumber)?.doubleValue ?? 0) }
            let done = await Gallery.remove(things)
            // HalCam's own copy of a video goes as well, unless they changed their mind
            if !done.kept { for thing in things { if let file = Files.clip(thing.uri) { try? FileManager.default.removeItem(at: file) } } }
            return ["kept": done.kept ? things.map(\.uri) : [], "locked": done.locked]
        case "share":
            guard let file = Files.clip(args["uri"] as? String ?? ""), FileManager.default.fileExists(atPath: file.path) else { throw Problem("That video is gone") }
            await share(file)
        case "shareData":
            let file = FileManager.default.temporaryDirectory.appendingPathComponent(((args["name"] as? String ?? "HalCam.jpg") as NSString).lastPathComponent)
            try data(args).write(to: file)
            await share(file)
            try? FileManager.default.removeItem(at: file)
        case "clipOpen": try openClip()
        case "clipAppend":
            guard let clip else { throw Problem("No video is open") }
            try clip.write(contentsOf: data(args))
        case "clipFinish": return ["uri": try await finishClip(name: args["name"] as? String ?? "HalCam.mp4", turn: args["turn"] as? Int ?? 0)]
        case "clipCancel": dropClip()
        case "phone": return ["torch": lamp != nil, "battery": Double(UIDevice.current.batteryLevel)]
        case "torch": try light(args["on"] as? Bool ?? false)
        case "focus": focus(at: CGPoint(x: args["x"] as? Double ?? 0.5, y: args["y"] as? Double ?? 0.5))
        case "paste": return ["text": UIPasteboard.general.string ?? ""]
        case "shareText": await share(args["text"] as? String ?? "")
        case "screenLight": brighten(args["on"] as? Bool ?? false)
        case "buzz": buzzer.play(times: numbers(args["times"]), force: numbers(args["force"]))
        case "log": NSLog("HalCam: %@", args["text"] as? String ?? "")
        case "openUrl":
            if let url = URL(string: args["url"] as? String ?? ""), url.scheme == "https" { await UIApplication.shared.open(url) }
        default: throw Problem("Unknown: \(name)")
        }
        return nil
    }

    private func data(_ args: [String: Any]) throws -> Data {
        guard let text = args["data"] as? String, let d = Data(base64Encoded: text) else { throw Problem("No data came through") }
        return d
    }

    private func numbers(_ list: Any?) -> [Double] { (list as? [NSNumber] ?? []).map(\.doubleValue) }

    // MARK: - messages to the page

    /// `json` must already be JSON.
    private func tell(_ event: String, _ json: String = "null") {
        controller.web.evaluateJavaScript("dispatchEvent(new CustomEvent('hal:\(event)',{detail:\(json)}))")
    }

    func start() {
        UIDevice.current.isBatteryMonitoringEnabled = true
        NotificationCenter.default.addObserver(forName: UIDevice.batteryLevelDidChangeNotification, object: nil, queue: .main) { [weak self] _ in
            self?.tell("battery", String(UIDevice.current.batteryLevel))
        }
        volume.start(in: controller.view) { [weak self] in self?.tell("shutter") }
        motion.deviceMotionUpdateInterval = 1 / 30
        motion.startDeviceMotionUpdates(to: .main) { [weak self] m, _ in
            guard let self, let g = m?.gravity else { return }
            // Flipped to match Android, where the numbers point up instead of down.
            let x = -g.x * 9.81, y = -g.y * 9.81, z = -g.z * 9.81
            let notchLeft = self.controller.view.window?.windowScene?.interfaceOrientation != .landscapeLeft
            self.tell("gravity", String(format: "{right:%.2f,up:%.2f,out:%.2f}", notchLeft ? -y : y, notchLeft ? x : -x, z))
        }
    }

    // MARK: - Photos

    private final class Made: @unchecked Sendable { var id: String? }

    /// Adds to the Photos app, and gives back its id there, to delete it by. Only asks for permission to add. Nil if that was refused.
    private func keep(_ fill: @escaping (PHAssetCreationRequest, PHAssetResourceCreationOptions) -> Void) async -> String? {
        guard await PHPhotoLibrary.requestAuthorization(for: .addOnly) == .authorized else { return nil }
        let made = Made()
        do {
            try await PHPhotoLibrary.shared().performChanges {
                let request = PHAssetCreationRequest.forAsset()
                fill(request, PHAssetResourceCreationOptions())
                made.id = request.placeholderForCreatedAsset?.localIdentifier
            }
            return made.id ?? "photos"
        } catch { return nil }
    }

    @MainActor
    private func share(_ thing: Any) async {
        await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
            let sheet = UIActivityViewController(activityItems: [thing], applicationActivities: nil)
            sheet.completionWithItemsHandler = { [unowned sheet] app, finished, _, _ in
                // Backing out of one app returns to the sheet, so that is not the end yet.
                guard finished || app == nil else { return }
                sheet.completionWithItemsHandler = nil
                done.resume()
            }
            sheet.popoverPresentationController?.sourceView = controller.view
            controller.present(sheet, animated: true)
        }
    }

    // MARK: - video

    private let raw = FileManager.default.temporaryDirectory.appendingPathComponent("clip.mp4")
    private var clip: FileHandle?

    private func openClip() throws {
        dropClip()
        guard FileManager.default.createFile(atPath: raw.path, contents: nil) else { throw Problem("The phone is full") }
        clip = try FileHandle(forWritingTo: raw)
    }

    private func dropClip() {
        try? clip?.close()
        clip = nil
        try? FileManager.default.removeItem(at: raw)
    }

    /// The browser's file is in pieces and always lies on its side. This writes an ordinary MP4 with the right way up noted in it, without re-encoding.
    @MainActor
    private func finishClip(name: String, turn: Int) async throws -> String {
        guard clip != nil else { throw Problem("No video is open") }
        try clip?.close()
        clip = nil
        defer { dropClip() }

        let source = AVURLAsset(url: raw, options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
        guard let picture = try await source.loadTracks(withMediaType: .video).first else { throw Problem("No picture was recorded") }
        let tidy = AVMutableComposition()
        let whole = try await picture.load(.timeRange), size = try await picture.load(.naturalSize)
        guard let video = tidy.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw Problem("The video could not be saved") }
        try video.insertTimeRange(whole, of: picture, at: .zero)
        video.preferredTransform = Hal.upright(turn, size)
        if let sound = try await source.loadTracks(withMediaType: .audio).first, let track = tidy.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) {
            let heard = try await sound.load(.timeRange).intersection(whole)
            if heard.duration > .zero { try track.insertTimeRange(heard, of: sound, at: heard.start - whole.start) }
        }

        let file = Files.clips.appendingPathComponent((name as NSString).lastPathComponent)
        guard let writer = AVAssetExportSession(asset: tidy, presetName: AVAssetExportPresetPassthrough) else { throw Problem("The video could not be saved") }
        writer.outputURL = file
        writer.outputFileType = .mp4
        await withCheckedContinuation { done in writer.exportAsynchronously { done.resume() } }
        guard writer.status == .completed else { throw writer.error ?? Problem("The video could not be saved") }

        // HalCam plays its own copy, so it doesn't need permission to look through Photos for that.
        let id = await keep { request, options in
            options.originalFilename = file.lastPathComponent
            request.addResource(with: .video, fileURL: file, options: options)
        }
        return "\(Files.scheme)://app/clips/\(file.lastPathComponent)" + (id.map { "#" + $0 } ?? "")
    }

    /// Clockwise by `turn`, then moved back into view.
    private static func upright(_ turn: Int, _ size: CGSize) -> CGAffineTransform {
        switch turn {
        case 90: return CGAffineTransform(a: 0, b: 1, c: -1, d: 0, tx: size.height, ty: 0)
        case 270: return CGAffineTransform(a: 0, b: -1, c: 1, d: 0, tx: 0, ty: size.width)
        default: return .identity
        }
    }

    // MARK: - light

    private var lamp: AVCaptureDevice? {
        AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back).flatMap { $0.hasTorch ? $0 : nil }
    }

    private func light(_ on: Bool) throws {
        guard let lamp else { throw Problem("This iPhone has no light") }
        try lamp.lockForConfiguration()
        defer { lamp.unlockForConfiguration() }
        if on { try lamp.setTorchModeOn(level: AVCaptureDevice.maxAvailableTorchLevel) } else { lamp.torchMode = .off }
    }

    /// Points count from the sensor's own corner, which is the opposite one when the phone is the other way round.
    private func focus(at p: CGPoint) {
        guard let camera = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back), camera.isFocusPointOfInterestSupported,
              camera.isFocusModeSupported(.continuousAutoFocus), (try? camera.lockForConfiguration()) != nil else { return }
        defer { camera.unlockForConfiguration() }
        let flip = controller.view.window?.windowScene?.interfaceOrientation == .landscapeLeft
        camera.focusPointOfInterest = flip ? CGPoint(x: 1 - p.x, y: 1 - p.y) : p
        camera.focusMode = .continuousAutoFocus
        NSLog("HalCam: focus at %.2f %.2f, adjusting %d", p.x, p.y, camera.isAdjustingFocus ? 1 : 0)
    }

    /// Full brightness while the white screen acts as the selfie flash.
    private var dimmed: CGFloat?
    private func brighten(_ on: Bool) {
        guard let screen = controller.view.window?.windowScene?.screen else { return }
        if on { dimmed = dimmed ?? screen.brightness; screen.brightness = 1 } else if let was = dimmed { screen.brightness = was; dimmed = nil }
    }
}

/// Plays the patterns in src/haptics.ts: waits and buzzes in turn, in milliseconds, each with a force up to 255.
private final class Buzzer {
    private var engine: CHHapticEngine?
    private let bump = UIImpactFeedbackGenerator(style: .medium)
    /// iPhone 7 has the small motor but not the patterns. Anything older, like the first SE, has only one long buzz.
    private let small: Bool = {
        var info = utsname()
        uname(&info)
        let model = withUnsafeBytes(of: &info.machine) { String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self) }
        return model.hasPrefix("iPhone9,")
    }()

    func play(times: [Double], force: [Double]) {
        guard times.count == force.count else { return }
        guard CHHapticEngine.capabilitiesForHardware().supportsHaptics else {
            if small { bump.impactOccurred(intensity: min(1, (force.max() ?? 0) / 255)) }
            // On every button this would be far too much, so keep it for the big moments: a photo, a recording, the bin and errors.
            else if zip(times, force).contains(where: { $0 >= 60 && $1 > 0 }) { AudioServicesPlaySystemSound(kSystemSoundID_Vibrate) }
            return
        }
        var at = 0.0, events: [CHHapticEvent] = []
        for (ms, f) in zip(times, force) {
            let seconds = ms / 1000
            if f > 0 {
                let feel = [CHHapticEventParameter(parameterID: .hapticIntensity, value: Float(f / 255)), CHHapticEventParameter(parameterID: .hapticSharpness, value: 0.6)]
                events.append(ms < 30
                    ? CHHapticEvent(eventType: .hapticTransient, parameters: feel, relativeTime: at)
                    : CHHapticEvent(eventType: .hapticContinuous, parameters: feel, relativeTime: at, duration: seconds))
            }
            at += seconds
        }
        do {
            if engine == nil {
                engine = try CHHapticEngine()
                engine?.playsHapticsOnly = true
                engine?.isAutoShutdownEnabled = true
                engine?.resetHandler = { [weak self] in DispatchQueue.main.async { self?.engine = nil } }
            }
            try engine?.start()
            try engine?.makePlayer(with: CHHapticPattern(events: events, parameters: [])).start(atTime: CHHapticTimeImmediate)
        } catch { engine = nil }
    }
}

/// Volume buttons are the shutter while HalCam is open. iOS only tells apps that the volume changed, so notice that and put it back.
private final class VolumeKeys {
    private let slider = MPVolumeView(frame: CGRect(x: -2000, y: -2000, width: 1, height: 1)) // having one on screen also hides the volume pop-up
    private var watch: NSKeyValueObservation?
    private var level: Float = 0.5
    private var press: () -> Void = {}

    func start(in view: UIView, press: @escaping () -> Void) {
        self.press = press
        slider.alpha = 0.01
        view.addSubview(slider)
        listen()
        // iOS switches this off for calls and other apps
        NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in self?.listen() }
        NotificationCenter.default.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in self?.watch = nil }
    }

    private func listen() {
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.ambient, options: .mixWithOthers)
        try? session.setActive(true)
        // At the very top or bottom, one of the buttons would change nothing and go unnoticed.
        level = min(0.95, max(0.05, session.outputVolume))
        if level != session.outputVolume { set(level) }
        watch = session.observe(\.outputVolume, options: .new) { [weak self] _, change in
            guard let now = change.newValue else { return }
            DispatchQueue.main.async { self?.changed(now) }
        }
    }

    private func changed(_ now: Float) {
        guard UIApplication.shared.applicationState == .active, abs(now - level) > 0.01 else { return }
        set(level)
        press()
    }

    private func set(_ v: Float) {
        DispatchQueue.main.async { self.slider.subviews.lazy.compactMap { $0 as? UISlider }.first?.value = v }
    }
}
