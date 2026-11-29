// Face boxes with Apple Vision (local, no model download). Used by apps/cli/src/dev/taste-swaps.ts to build the
// face-swap probes for the thumbnail taste (does who is pictured move the score?).
//   swiftc -O tools/taste/faces.swift -o <bin>; <bin> img… → one JSON line per image:
//   {"file":…, "w":…, "h":…, "faces":[[x, y, w, h], …]} in pixels, top-left origin
import Foundation
import Vision
import AppKit
for p in CommandLine.arguments.dropFirst() {
  let q = p.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"")
  guard let im = NSImage(contentsOfFile: p), let cg = im.cgImage(forProposedRect: nil, context: nil, hints: nil) else { print("{\"file\":\"\(q)\",\"faces\":[]}"); continue }
  let req = VNDetectFaceRectanglesRequest()
  try? VNImageRequestHandler(cgImage: cg, options: [:]).perform([req])
  let W = Double(cg.width), H = Double(cg.height)
  let f = (req.results ?? []).map { r -> String in
    let b = r.boundingBox
    return "[\(Int(b.minX*W)),\(Int((1-b.maxY)*H)),\(Int(b.width*W)),\(Int(b.height*H))]"
  }
  print("{\"file\":\"\(q)\",\"w\":\(Int(W)),\"h\":\(Int(H)),\"faces\":[\(f.joined(separator: ","))]}")
}
