// offline-face-detector: find and hide faces in the browser. Images never leave the device.
import { FilesetResolver, FaceDetector } from '@mediapipe/tasks-vision';
import { fromMediaPipe, mergeFaces, mirrorFaces, planTiles } from './geometry.js';
import { hideFaces, drawFaceBoxes } from './effects.js';

export { hideFaces, drawFaceBoxes };
export { mergeFaces, padFace, planTiles, mirrorFaces } from './geometry.js';

export const MEDIAPIPE_VERSION = '0.10.14';
/** Default engine location. Self-host it with `npx offline-face-detector-assets` for fully offline use. */
export const DEFAULT_WASM_PATH = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
/** Default model location (BlazeFace short range, about 230 KB). */
export const DEFAULT_MODEL_PATH = 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';

const filesets = new Map();
const loadFileset = path => {
  if (!filesets.has(path)) filesets.set(path, FilesetResolver.forVisionTasks(path));
  return filesets.get(path);
};

const sizeOf = src => ({
  width: src.videoWidth || src.naturalWidth || src.displayWidth || src.width,
  height: src.videoHeight || src.naturalHeight || src.displayHeight || src.height,
});

/**
 * Creates a face detector. Detection runs locally with WebAssembly (and WebGL when available).
 *
 * @param {object} [options]
 * @param {'image'|'video'} [options.mode='image']  use 'video' for camera frames
 * @param {string} [options.wasmPath]   folder holding the MediaPipe wasm files
 * @param {string} [options.modelPath]  URL of blaze_face_short_range.tflite
 * @param {'GPU'|'CPU'} [options.delegate='GPU']  falls back to CPU automatically
 */
export async function createFaceDetector({ mode = 'image', wasmPath = DEFAULT_WASM_PATH, modelPath = DEFAULT_MODEL_PATH, delegate = 'GPU' } = {}) {
  const fileset = await loadFileset(wasmPath);
  const runningMode = mode === 'video' ? 'VIDEO' : 'IMAGE';
  const make = d => FaceDetector.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: modelPath, delegate: d },
    runningMode,
    minDetectionConfidence: 0.3,   // callers filter with minScore
    minSuppressionThreshold: 0.3,
  });
  let mp;
  try { mp = await make(delegate); } catch (err) { if (delegate === 'CPU') throw err; mp = await make('CPU'); }

  let tileCanvas;

  return {
    mode,

    /**
     * Finds faces in an image, canvas, ImageBitmap or video frame.
     * @param {CanvasImageSource} source
     * @param {{minScore?: number, tiles?: boolean}} [options]
     *   minScore: 0 to 1, default 0.55. tiles: also scan overlapping tiles to find small faces (default true).
     * @returns {Array<{x:number,y:number,width:number,height:number,score:number,keypoints:{x:number,y:number}[]}>}
     */
    detect(source, { minScore = 0.55, tiles = true } = {}) {
      if (mode !== 'image') throw new Error('This detector was created with mode "video". Use detectVideoFrame(), or create one with mode "image".');
      const { width, height } = sizeOf(source);
      const found = fromMediaPipe(mp.detect(source), { inputWidth: width, inputHeight: height });
      if (tiles) {
        tileCanvas ??= typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1) : document.createElement('canvas');
        const tctx = tileCanvas.getContext('2d');
        for (const t of planTiles(width, height)) {
          const scale = Math.min(1, 768 / Math.max(t.width, t.height));
          tileCanvas.width = Math.max(1, Math.round(t.width * scale));
          tileCanvas.height = Math.max(1, Math.round(t.height * scale));
          tctx.drawImage(source, t.x, t.y, t.width, t.height, 0, 0, tileCanvas.width, tileCanvas.height);
          found.push(...fromMediaPipe(mp.detect(tileCanvas), {
            offsetX: t.x, offsetY: t.y, scale: 1 / scale, inputWidth: tileCanvas.width, inputHeight: tileCanvas.height,
          }));
        }
      }
      return mergeFaces(found).filter(f => f.score >= minScore);
    },

    /**
     * Finds faces in the current frame of a playing video (for example a camera stream).
     * @param {HTMLVideoElement} video
     * @param {{timestamp?: number, minScore?: number, mirror?: boolean}} [options]
     */
    detectVideoFrame(video, { timestamp = performance.now(), minScore = 0.55, mirror = false } = {}) {
      if (mode !== 'video') throw new Error('This detector was created with mode "image". Use detect(), or create one with mode "video".');
      const { width, height } = sizeOf(video);
      let faces = fromMediaPipe(mp.detectForVideo(video, timestamp), { inputWidth: width, inputHeight: height }).filter(f => f.score >= minScore);
      if (mirror) faces = mirrorFaces(faces, width);
      return faces;
    },

    /** Frees the model and GPU memory. */
    close() { mp.close(); },
  };
}

let sharedDetector;

/**
 * One call: finds the faces in an image and returns a new canvas with them hidden.
 *
 * @param {Blob|CanvasImageSource} source  a File, Blob, <img>, canvas or ImageBitmap
 * @param {object} [options]  effect, strength, color, padding, shape (see hideFaces), minScore, tiles,
 *                            plus wasmPath, modelPath and delegate for the first call
 * @returns {Promise<{canvas: HTMLCanvasElement|OffscreenCanvas, faces: Array}>}
 *
 * @example
 * const { canvas, faces } = await blurFaces(file);
 * canvas.toBlob(blob => upload(blob), 'image/jpeg');   // saved images carry no EXIF or GPS data
 */
export async function blurFaces(source, options = {}) {
  const { minScore, tiles, wasmPath, modelPath, delegate, ...effectOptions } = options;
  sharedDetector ??= createFaceDetector({ mode: 'image', wasmPath, modelPath, delegate });
  const detector = await sharedDetector;
  const image = source instanceof Blob ? await createImageBitmap(source, { imageOrientation: 'from-image' }) : source;
  const { width, height } = sizeOf(image);
  const canvas = typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width, height }) : new OffscreenCanvas(width, height);
  canvas.getContext('2d').drawImage(image, 0, 0, width, height);
  const faces = detector.detect(image, { minScore, tiles });
  hideFaces(canvas, faces, effectOptions);
  return { canvas, faces };
}
