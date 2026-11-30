#!/bin/sh
# Render hemat disk untuk macOS < 15 (FFmpeg bawaan Remotion tidak jalan di sana):
# bundel sekali → render per potongan frame (tanpa audio) → encode segmen dengan AVFoundation → hapus frame →
# sambung segmen tanpa encode ulang + narasi AAC. Puncak pemakaian disk ±100 MB di luar hasil akhir.
# Pakai (dari folder video/): sh scripts/render-chunked.sh
set -e
CHUNK=${CHUNK:-450}
BITRATE=${BITRATE:-3000000}
MIN_FREE_MB=${MIN_FREE_MB:-150}
OUT=out/flowforge-demo.mp4

free_mb() { df -m . | awk 'NR==2 {print $4}'; }
check_space() {
  if [ "$(free_mb)" -lt "$MIN_FREE_MB" ]; then
    echo "Berhenti: sisa disk $(free_mb) MB (< ${MIN_FREE_MB} MB)." >&2
    exit 2
  fi
}

mkdir -p out/segments
check_space
swiftc -O scripts/encode.swift -o out/encode
swiftc -O scripts/concat.swift -o out/concat
npx tsx scripts/mix-audio.mts
afconvert -f m4af -d aac -b 160000 out/narration.wav out/narration.m4a
rm -f out/narration.wav
npx remotion bundle src/index.ts --out-dir=out/bundle --log=error

TOTAL=${MAX_FRAMES:-$(cat out/total-frames.txt)}
echo "Total $TOTAL frame, potongan $CHUNK frame"

start=0
i=0
SEGS=""
while [ "$start" -lt "$TOTAL" ]; do
  end=$((start + CHUNK - 1))
  [ "$end" -ge "$TOTAL" ] && end=$((TOTAL - 1))
  check_space
  rm -rf out/frames
  npx remotion render out/bundle FlowForgeDemo out/frames --sequence --image-format=jpeg --jpeg-quality=90 --frames="$start-$end" --props='{"silent":true}' --log=error
  seg=$(printf "out/segments/seg-%03d.mp4" "$i")
  out/encode out/frames - "$seg" 30 "$BITRATE" | tail -1
  rm -rf out/frames
  SEGS="$SEGS $seg"
  echo "  potongan $i: frame $start-$end · sisa disk $(free_mb) MB"
  start=$((end + 1))
  i=$((i + 1))
done

check_space
# shellcheck disable=SC2086
out/concat "$OUT" out/narration.m4a $SEGS
rm -rf out/segments out/bundle
ls -lh "$OUT"
