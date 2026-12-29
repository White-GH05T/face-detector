#!/usr/bin/env node
// Copies the MediaPipe engine and downloads the BlazeFace model into a folder you serve,
// so your app loads nothing from other servers.
//
//   npx offline-face-detector-assets public/face
//
// Then: createFaceDetector({ wasmPath: '/face/wasm', modelPath: '/face/blaze_face_short_range.tflite' })
import { cp, mkdir, readdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';

const out = resolve(process.argv[2] || 'public/face');
if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('Usage: offline-face-detector-assets [folder]   (default: public/face)');
  process.exit(0);
}

const require = createRequire(import.meta.url);
let pkgDir;
try { pkgDir = dirname(require.resolve('@mediapipe/tasks-vision/package.json')); }
catch { console.error('Could not find @mediapipe/tasks-vision. Run npm install first.'); process.exit(1); }

await mkdir(join(out, 'wasm'), { recursive: true });
const files = (await readdir(join(pkgDir, 'wasm'))).filter(f => /\.(js|wasm)$/.test(f));
for (const f of files) await cp(join(pkgDir, 'wasm', f), join(out, 'wasm', f));

const res = await fetch(MODEL_URL);
if (!res.ok) { console.error(`Model download failed: HTTP ${res.status}`); process.exit(1); }
const model = Buffer.from(await res.arrayBuffer());
await writeFile(join(out, 'blaze_face_short_range.tflite'), model);

const rel = p => '/' + p.replace(/\\/g, '/');
console.log(`Copied ${files.length} engine files and the model (${Math.round(model.length / 1024)} KB) to ${out}`);
console.log(`\ncreateFaceDetector({\n  wasmPath: '${rel(join(process.argv[2] || 'public/face', 'wasm')).replace(/^\/public/, '')}',\n  modelPath: '${rel(join(process.argv[2] || 'public/face', 'blaze_face_short_range.tflite')).replace(/^\/public/, '')}',\n})`);
