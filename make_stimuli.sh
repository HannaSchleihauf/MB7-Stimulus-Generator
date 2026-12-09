#!/bin/bash
# Render a spec file into finished stimuli.
#
#   ./make_stimuli.sh specs/pool.json output/pool [workers] [postprocess options...]
#
# Example:
#   python3 design.py pool --n-simple 100 --n-complex 100 --seed 1 --out specs/pool.json
#   ./make_stimuli.sh specs/pool.json output/pool 4 --bg 0 0 0
#
# Re-running skips objects that are already rendered (delete output/<name>/raw to redo).
set -euo pipefail
cd "$(dirname "$0")"
SPEC="$1"; OUT="$2"; N="${3:-4}"; shift $(( $# < 3 ? $# : 3 ))
BLENDER="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"

mkdir -p "$OUT/logs"
cp "$SPEC" "$OUT/spec.json"
for f in "${SPEC%.json}"_features.csv "${SPEC%.json}"_distances.csv; do [ -f "$f" ] && cp "$f" "$OUT/"; done

echo "Rendering with $N parallel Blender processes..."
for ((k=0; k<N; k++)); do
  "$BLENDER" -b --factory-startup -P render_blender.py -- "$OUT/spec.json" "$OUT" --split "$k/$N" \
      > "$OUT/logs/render_$k.log" 2>&1 &
done
wait
grep -h "^FAILED" "$OUT"/logs/render_*.log || true
echo "Rendered: $(grep -h '^RENDERED' "$OUT"/logs/render_*.log | wc -l | tr -d ' ') objects"

python3 postprocess.py "$OUT" "$@"
