#!/bin/sh
set -e
cd "$(dirname "$0")"
rm -rf dist && mkdir -p dist/ort dist/models
npx esbuild src/app.js --bundle --minify --format=esm --platform=browser --external:fs --external:path --alias:onnxruntime-web=onnxruntime-web/wasm --outfile=dist/app.js
cp public/index.html public/sw.js public/manifest.webmanifest public/icon-180.png public/icon-512.png dist/
cp public/models/*.tar dist/models/
cp node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm dist/ort/
du -sh dist; ls -la dist dist/ort
