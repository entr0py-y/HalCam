import Foundation
import Photos

/// Takes HalCam's own pictures out of the Photos app again. iOS checks with the person every time, and there is no way round that.
enum Gallery {
    struct Thing {
        /// Photos: every copy's id with spaces between, since an edited photo is added again. Videos: the address of HalCam's copy, then # and the id.
        /// Before 1.4 there were no ids. Photos just said "photos".
        let uri: String
        /// When it was taken, in milliseconds
        let at: Double
    }
    struct Outcome {
        /// They said no, so it should stay in HalCam too
        var kept = false
        /// HalCam is not allowed to look in Photos, so it is still there
        var locked = false
    }

    static func remove(_ things: [Thing]) async -> Outcome {
        guard !things.isEmpty else { return Outcome() }
        let access = await PHPhotoLibrary.requestAuthorization(for: .readWrite)
        guard access == .authorized || access == .limited else { return Outcome(locked: true) }
        var found: [String: PHAsset] = [:], missing = false
        for thing in things {
            let these = assets(of: thing)
            if these.isEmpty { missing = true }
            for a in these { found[a.localIdentifier] = a }
        }
        // With full access, whatever can't be found was already deleted there.
        let hidden = missing && access == .limited
        guard !found.isEmpty else { return Outcome(locked: hidden) }
        let doomed = Array(found.values)
        do {
            try await PHPhotoLibrary.shared().performChanges { PHAssetChangeRequest.deleteAssets(doomed as NSArray) }
            return Outcome(locked: hidden)
        } catch { return Outcome(kept: true) }
    }

    private static func assets(of thing: Thing) -> [PHAsset] {
        let video = thing.uri.hasPrefix("halcam:"), parts = thing.uri.components(separatedBy: video ? "#" : " ")
        let ids = parts.dropFirst(video ? 1 : 0).filter { $0.contains("/") }
        var list = all(PHAsset.fetchAssets(withLocalIdentifiers: Array(ids), options: nil))
        // From before 1.4: it was added moments before HalCam noted the time, under a name that starts with HAL_.
        if video ? ids.isEmpty : parts.contains("photos") {
            let options = PHFetchOptions(), taken = Date(timeIntervalSince1970: thing.at / 1000)
            options.predicate = NSPredicate(format: "creationDate >= %@ AND creationDate <= %@", taken.addingTimeInterval(video ? -900 : -4) as NSDate, taken.addingTimeInterval(1) as NSDate)
            options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
            let name = video ? (parts[0] as NSString).lastPathComponent : nil
            if let old = all(PHAsset.fetchAssets(with: video ? .video : .image, options: options)).first(where: { a in
                PHAssetResource.assetResources(for: a).contains { name == nil ? $0.originalFilename.hasPrefix("HAL_") : $0.originalFilename == name }
            }) { list.append(old) }
        }
        return list
    }

    private static func all(_ found: PHFetchResult<PHAsset>) -> [PHAsset] { (0..<found.count).map { found.object(at: $0) } }
}
