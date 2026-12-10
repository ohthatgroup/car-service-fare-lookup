#!/usr/bin/env bash
# Copies Liquid Glass UI's engine and glass components (MIT, github.com/bilalgursen/liquid-glass) into
# src/ui/liquid-glass/, byte for byte, as the kit asks. One line is added on top of each file, `// @ts-nocheck`,
# because the kit isn't written for this repo's noUncheckedIndexedAccess. Its exports keep their types.
# Usage: scripts/sync-liquid-glass.sh <path to a clone of bilalgursen/liquid-glass>
set -euo pipefail
src="$1/src/components/liquid-glass"
out="$(cd "$(dirname "$0")/.." && pwd)/src/ui/liquid-glass"
files=(engine.ts dom-snapshot.ts glass-layer.tsx glass-lens.tsx glass-card.tsx)
mkdir -p "$out"
for f in "${files[@]}"; do
  { echo "// @ts-nocheck"; cat "$src/$f"; } > "$out/$f"
done
cp "$1/LICENSE" "$out/LICENSE"
echo "$(git -C "$1" rev-parse HEAD)" > "$out/UPSTREAM"
