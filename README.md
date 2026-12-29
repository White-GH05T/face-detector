# Offline-face-detector

[![tests](https://github.com/White-GH05T/face-detector/actions/workflows/test.yml/badge.svg)](https://github.com/White-GH05T/face-detector/actions/workflows/test.yml)
[![npm](https://img.shields.io/npm/v/offline-face-detector.svg)](https://www.npmjs.com/package/offline-face-detector)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Find faces in the browser, then blur, pixelate or cover them. Detection runs on the user's device, so images are never uploaded.

**Live demo:** [face-detector-sand.vercel.app](https://face-detector-sand.vercel.app). It is built with this library.

- One call to blur every face in a photo, or full control with a detector
- Works with photos, canvases and live camera video
- Finds smaller faces in group photos by also scanning overlapping tiles
- Blur, pixelate or cover, with strength, padding and shape options
- Leave chosen faces out, for example everyone except the user
- TypeScript types included
- Can run fully offline with no requests to other servers

## Install

```bash
npm install offline-face-detector
```

## Quick start

Blur every face in a file the user picked:

```js
import { blurFaces } from 'offline-face-detector';

input.addEventListener('change', async () => {
  const { canvas, faces } = await blurFaces(input.files[0]);
  document.body.append(canvas);
  console.log(`${faces.length} faces hidden`);

  // Saving from a canvas drops EXIF data, including GPS location
  canvas.toBlob(blob => upload(blob), 'image/jpeg', 0.92);
});
```

`blurFaces` options: `effect` (`'blur'`, `'pixelate'` or `'cover'`), `strength` (1 to 10), `minScore` (0 to 1), `color`, `padding`, `shape` (`'ellipse'` or `'rect'`).

## Full control

```js
import { createFaceDetector, hideFaces, drawFaceBoxes } from 'offline-face-detector';

const detector = await createFaceDetector();          // load once, reuse
const faces = detector.detect(img, { minScore: 0.55 });
// [{ x, y, width, height, score, keypoints: [{ x, y }, ...] }]

faces[0].skip = true;                                  // keep the first face visible
ctx.drawImage(img, 0, 0);
hideFaces(canvas, faces, { effect: 'pixelate', strength: 7 });
```

To draw focus-style boxes instead of hiding faces:

```js
drawFaceBoxes(canvas, faces, { color: '#FFD23F', numbers: true });
```

### Camera

```js
const detector = await createFaceDetector({ mode: 'video' });

function frame() {
  ctx.drawImage(video, 0, 0);
  const faces = detector.detectVideoFrame(video);
  hideFaces(canvas, faces, { effect: 'blur' });
  requestAnimationFrame(frame);
}
frame();
```

## Fully local (self-host the engine and model)

By default the engine loads from jsDelivr and the 230 KB model loads from Google's model storage. Detection still runs on the device either way. To load nothing from other servers, copy both into your public folder:

```bash
npx offline-face-detector-assets public/face
```

Then point the detector at them:

```js
const detector = await createFaceDetector({
  wasmPath: '/face/wasm',
  modelPath: '/face/blaze_face_short_range.tflite',
});
```

The demo site does exactly this, and uses a `Content-Security-Policy` with `connect-src 'self'` to prove it.

## API

| Export | What it does |
| --- | --- |
| `blurFaces(source, options?)` | Finds and hides faces in a File, Blob, image, canvas or ImageBitmap. Returns `{ canvas, faces }`. |
| `createFaceDetector(options?)` | Loads the model. Options: `mode` (`'image'` or `'video'`), `wasmPath`, `modelPath`, `delegate` (`'GPU'` or `'CPU'`). |
| `detector.detect(source, { minScore, tiles })` | Finds faces in an image. `tiles` (default `true`) helps find small faces in large photos. |
| `detector.detectVideoFrame(video, { minScore, mirror, timestamp })` | Finds faces in the current video frame. |
| `detector.close()` | Frees the model. |
| `hideFaces(canvas, faces, options?)` | Blurs, pixelates or covers faces on a canvas. Skips faces with `skip: true`. |
| `drawFaceBoxes(canvas, faces, options?)` | Draws corner brackets, keypoints and numbers. |
| `mergeFaces`, `padFace`, `planTiles`, `mirrorFaces` | Helpers for building your own pipeline. |

## Notes

- It **detects** faces. It does not **recognise** who they are.
- It works best on reasonably clear faces turned towards the camera. Very small or side-on faces can be missed, so let users check before they share.
- It needs a browser with WebAssembly: current Chrome, Edge, Safari and Firefox.

## The demo site

The site in `public/` is built from this repo and deployed on Vercel.

```bash
npm install
npm run build      # outputs dist/
npx serve dist
npm test           # unit tests
```

## License

MIT © [Abdul Rahman M](https://www.abdrahman.in). BlazeFace and MediaPipe are © Google, Apache 2.0.
