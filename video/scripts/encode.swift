// Encoder MP4 (H.264 + AAC) memakai AVFoundation bawaan macOS.
// Dipakai karena FFmpeg bawaan Remotion dibangun untuk macOS 15 dan tidak jalan di macOS yang lebih lama.
// Pakai: swiftc -O scripts/encode.swift -o out/encode && out/encode <folder-frame> <audio.wav | -> <keluaran.mp4> <fps> [bitrate]
// Audio "-" = segmen video saja (dipakai scripts/render-chunked.sh).
import AVFoundation
import CoreGraphics
import Foundation
import ImageIO

let args = CommandLine.arguments
guard args.count >= 5, let fps = Int32(args[4]) else {
  print("pakai: encode <folder-frame> <audio.wav> <keluaran.mp4> <fps>")
  exit(1)
}
let framesDir = URL(fileURLWithPath: args[1])
let audioURL = URL(fileURLWithPath: args[2])
let outURL = URL(fileURLWithPath: args[3])

// Frame bernama element-<n>.jpeg; urutkan menurut angka.
let files = try FileManager.default.contentsOfDirectory(at: framesDir, includingPropertiesForKeys: nil)
  .filter { ["jpeg", "jpg", "png"].contains($0.pathExtension.lowercased()) }
  .sorted {
    let n = { (u: URL) in Int(u.deletingPathExtension().lastPathComponent.components(separatedBy: CharacterSet.decimalDigits.inverted).joined()) ?? 0 }
    return n($0) < n($1)
  }
guard let first = files.first,
  let src0 = CGImageSourceCreateWithURL(first as CFURL, nil),
  let img0 = CGImageSourceCreateImageAtIndex(src0, 0, nil)
else {
  print("tidak ada frame di \(framesDir.path)")
  exit(1)
}
let width = img0.width
let height = img0.height

try? FileManager.default.removeItem(at: outURL)
let writer = try AVAssetWriter(outputURL: outURL, fileType: .mp4)

let videoInput = AVAssetWriterInput(mediaType: .video, outputSettings: [
  AVVideoCodecKey: AVVideoCodecType.h264,
  AVVideoWidthKey: width,
  AVVideoHeightKey: height,
  AVVideoCompressionPropertiesKey: [
    AVVideoAverageBitRateKey: args.count > 5 ? Int(args[5]) ?? 4_000_000 : 4_000_000,
    AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
    AVVideoMaxKeyFrameIntervalKey: Int(fps) * 2,
  ],
])
videoInput.expectsMediaDataInRealTime = false
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: videoInput, sourcePixelBufferAttributes: [
  kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
  kCVPixelBufferWidthKey as String: width,
  kCVPixelBufferHeightKey as String: height,
])
writer.add(videoInput)

let asset = AVURLAsset(url: audioURL)
let audioTrack = asset.tracks(withMediaType: .audio).first
var reader: AVAssetReader?
var readerOutput: AVAssetReaderTrackOutput?
var audioInput: AVAssetWriterInput?
if let track = audioTrack {
  let r = try AVAssetReader(asset: asset)
  let o = AVAssetReaderTrackOutput(track: track, outputSettings: [AVFormatIDKey: kAudioFormatLinearPCM])
  r.add(o)
  let ai = AVAssetWriterInput(mediaType: .audio, outputSettings: [
    AVFormatIDKey: kAudioFormatMPEG4AAC,
    AVSampleRateKey: 44100,
    AVNumberOfChannelsKey: 1,
    AVEncoderBitRateKey: 160_000,
  ])
  ai.expectsMediaDataInRealTime = false
  writer.add(ai)
  reader = r
  readerOutput = o
  audioInput = ai
}

guard writer.startWriting() else {
  print("gagal mulai menulis: \(writer.error?.localizedDescription ?? "?")")
  exit(1)
}
reader?.startReading()
writer.startSession(atSourceTime: .zero)

func pixelBuffer(_ image: CGImage) -> CVPixelBuffer? {
  guard let pool = adaptor.pixelBufferPool else { return nil }
  var pb: CVPixelBuffer?
  CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pb)
  guard let buf = pb else { return nil }
  CVPixelBufferLockBaseAddress(buf, [])
  defer { CVPixelBufferUnlockBaseAddress(buf, []) }
  let ctx = CGContext(
    data: CVPixelBufferGetBaseAddress(buf), width: width, height: height, bitsPerComponent: 8,
    bytesPerRow: CVPixelBufferGetBytesPerRow(buf), space: CGColorSpaceCreateDeviceRGB(),
    bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)
  ctx?.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
  return buf
}

let group = DispatchGroup()
var frameIndex = 0
group.enter()
videoInput.requestMediaDataWhenReady(on: DispatchQueue(label: "video")) {
  while videoInput.isReadyForMoreMediaData {
    if frameIndex >= files.count {
      videoInput.markAsFinished()
      group.leave()
      return
    }
    autoreleasepool {
      if let s = CGImageSourceCreateWithURL(files[frameIndex] as CFURL, nil),
        let img = CGImageSourceCreateImageAtIndex(s, 0, nil),
        let pb = pixelBuffer(img)
      {
        adaptor.append(pb, withPresentationTime: CMTime(value: CMTimeValue(frameIndex), timescale: fps))
      }
    }
    frameIndex += 1
    if frameIndex % 600 == 0 { print("  video \(frameIndex)/\(files.count) frame") }
  }
}
if let ai = audioInput, let o = readerOutput {
  group.enter()
  ai.requestMediaDataWhenReady(on: DispatchQueue(label: "audio")) {
    while ai.isReadyForMoreMediaData {
      if let sample = o.copyNextSampleBuffer() {
        ai.append(sample)
      } else {
        ai.markAsFinished()
        group.leave()
        return
      }
    }
  }
}
group.wait()
let done = DispatchSemaphore(value: 0)
writer.finishWriting { done.signal() }
done.wait()
if writer.status == .completed {
  print("selesai: \(outURL.path) · \(files.count) frame · \(String(format: "%.1f", Double(files.count) / Double(fps))) s · audio: \(audioTrack != nil ? "ya" : "tidak")")
} else {
  print("gagal: \(writer.error?.localizedDescription ?? "?")")
  exit(1)
}
