// Builds the static site into dist/: copies the page, the MediaPipe engine from node_modules
// and the BlazeFace model, so the live site serves everything from its own domain.
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';
const DIST = 'dist';
const PKG = 'node_modules/@mediapipe/tasks-vision';

await rm(DIST, { recursive: true, force: true });
await cp('public', DIST, { recursive: true });

// Library: the site uses the same code that is published to npm.
// Browsers can't resolve the bare '@mediapipe/tasks-vision' import, so point it at the served copy.
await mkdir(join(DIST, 'lib'), { recursive: true });
for (const f of ['index.js', 'geometry.js', 'effects.js']) {
  const src = await readFile(join('lib', f), 'utf8');
  await writeFile(join(DIST, 'lib', f), src.replace("from '@mediapipe/tasks-vision'", "from '/vendor/vision_bundle.mjs'"));
}

// Engine
await mkdir(join(DIST, 'vendor/wasm'), { recursive: true });
await cp(join(PKG, 'vision_bundle.mjs'), join(DIST, 'vendor/vision_bundle.mjs'));
const wasmFiles = (await readdir(join(PKG, 'wasm'))).filter(f => /\.(js|wasm)$/.test(f));
for (const f of wasmFiles) await cp(join(PKG, 'wasm', f), join(DIST, 'vendor/wasm', f));

// Model
await mkdir(join(DIST, 'models'), { recursive: true });
const res = await fetch(MODEL_URL);
if (!res.ok) throw new Error(`Model download failed: HTTP ${res.status}`);
const model = Buffer.from(await res.arrayBuffer());
if (model.length < 100_000) throw new Error(`Model looks wrong: only ${model.length} bytes`);
await writeFile(join(DIST, 'models/blaze_face_short_range.tflite'), model);

// Offline cache list: use the real engine file names from this version
const swPath = join(DIST, 'sw.js');
let sw = await readFile(swPath, 'utf8');
const wasmList = wasmFiles.map(f => `'/vendor/wasm/${f}'`).join(', ');
sw = sw.replace(/  '\/vendor\/wasm\/vision_wasm_internal\.js'[^\n]*\n  '\/vendor\/wasm\/vision_wasm_nosimd[^\n]*\n/, `  ${wasmList},\n`);
const pkgVersion = JSON.parse(await readFile(join(PKG, 'package.json'), 'utf8')).version;
const hash = createHash('sha256').update(model).update(pkgVersion).digest('hex').slice(0, 10);
sw = sw.replace("const VERSION = 'v1';", `const VERSION = '${hash}';`);
await writeFile(swPath, sw);

const size = async p => ((await stat(p)).size / 1024).toFixed(0) + ' KB';
console.log(`tasks-vision ${pkgVersion}`);
console.log(`engine files: ${wasmFiles.join(', ')}`);
console.log(`model: ${await size(join(DIST, 'models/blaze_face_short_range.tflite'))}, sha256 ${createHash('sha256').update(model).digest('hex')}`);
console.log('build done');
