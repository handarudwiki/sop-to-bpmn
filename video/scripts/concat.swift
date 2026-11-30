// Menyambung segmen MP4 (video saja) tanpa encode ulang, lalu menambahkan track audio AAC. AVFoundation bawaan macOS.
// Pakai: swiftc -O scripts/concat.swift -o out/concat && out/concat <keluaran.mp4> <audio.m4a> <seg1.mp4> <seg2.mp4> ...
import AVFoundation
import Foundation

let args = CommandLine.arguments
guard args.count >= 4 else {
  print("pakai: concat <keluaran.mp4> <audio.m4a> <segmen...>")
  exit(1)
}
let outURL = URL(fileURLWithPath: args[1])
let audioURL = URL(fileURLWithPath: args[2])
let segments = args.dropFirst(3).map { URL(fileURLWithPath: $0) }

let comp = AVMutableComposition()
guard let vTrack = comp.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else { exit(1) }
var cursor = CMTime.zero
for seg in segments {
  let asset = AVURLAsset(url: seg)
  guard let t = asset.tracks(withMediaType: .video).first else {
    print("segmen tanpa video: \(seg.path)")
    exit(1)
  }
  let range = CMTimeRange(start: .zero, duration: t.timeRange.duration)
  try vTrack.insertTimeRange(range, of: t, at: cursor)
  cursor = cursor + range.duration
}
let audio = AVURLAsset(url: audioURL)
if let a = audio.tracks(withMediaType: .audio).first, let aTrack = comp.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) {
  let dur = CMTimeMinimum(a.timeRange.duration, cursor)
  try aTrack.insertTimeRange(CMTimeRange(start: .zero, duration: dur), of: a, at: .zero)
}

try? FileManager.default.removeItem(at: outURL)
guard let export = AVAssetExportSession(asset: comp, presetName: AVAssetExportPresetPassthrough) else { exit(1) }
export.outputURL = outURL
export.outputFileType = .mp4
let done = DispatchSemaphore(value: 0)
export.exportAsynchronously { done.signal() }
done.wait()
if export.status == .completed {
  print("selesai: \(outURL.path) · \(String(format: "%.1f", cursor.seconds)) s · \(segments.count) segmen")
} else {
  print("gagal: \(export.error?.localizedDescription ?? "?")")
  exit(1)
}
