export interface Point { x: number; y: number }

export interface Face {
  /** Left edge in source-image pixels. */
  x: number;
  /** Top edge in source-image pixels. */
  y: number;
  width: number;
  height: number;
  /** Confidence from 0 to 1. */
  score: number;
  /** Eyes, nose tip, mouth and ear points, in source-image pixels. */
  keypoints: Point[];
  /** Set to true to leave this face out of hideFaces() and draw it greyed in drawFaceBoxes(). */
  skip?: boolean;
}

export interface DetectorOptions {
  /** 'image' for photos (default), 'video' for camera or video frames. */
  mode?: 'image' | 'video';
  /** Folder with the MediaPipe wasm files. Defaults to jsDelivr. */
  wasmPath?: string;
  /** URL of blaze_face_short_range.tflite. Defaults to Google's model storage. */
  modelPath?: string;
  /** Defaults to 'GPU' and falls back to 'CPU' automatically. */
  delegate?: 'GPU' | 'CPU';
}

export interface DetectOptions {
  /** 0 to 1. Lower finds more faces, higher skips doubtful ones. Default 0.55. */
  minScore?: number;
  /** Also scan overlapping tiles to find small faces in large photos. Default true. */
  tiles?: boolean;
}

export interface VideoFrameOptions {
  timestamp?: number;
  minScore?: number;
  /** Flip results horizontally for a selfie-style preview. */
  mirror?: boolean;
}

export interface FaceDetector {
  readonly mode: 'image' | 'video';
  detect(source: CanvasImageSource, options?: DetectOptions): Face[];
  detectVideoFrame(video: HTMLVideoElement, options?: VideoFrameOptions): Face[];
  close(): void;
}

export interface HideOptions {
  effect?: 'blur' | 'pixelate' | 'cover';
  /** 1 to 10. Default 6. */
  strength?: number;
  /** Fill colour for 'cover'. */
  color?: string;
  /** How much to grow the box to cover hair and chin. 0 = none, 1 = default. */
  padding?: number;
  shape?: 'ellipse' | 'rect';
}

export interface BoxOptions {
  color?: string;
  skippedColor?: string;
  numbers?: boolean;
  keypoints?: boolean;
}

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

export const MEDIAPIPE_VERSION: string;
export const DEFAULT_WASM_PATH: string;
export const DEFAULT_MODEL_PATH: string;

export function createFaceDetector(options?: DetectorOptions): Promise<FaceDetector>;
export function blurFaces(
  source: Blob | CanvasImageSource,
  options?: HideOptions & DetectOptions & Omit<DetectorOptions, 'mode'>,
): Promise<{ canvas: AnyCanvas; faces: Face[] }>;
export function hideFaces<C extends AnyCanvas>(canvas: C, faces: Face[], options?: HideOptions): C;
export function drawFaceBoxes<C extends AnyCanvas>(canvas: C, faces: Face[], options?: BoxOptions): C;

export function mergeFaces(faces: Face[], options?: { iouThreshold?: number; containThreshold?: number }): Face[];
export function padFace(face: Face, imageWidth: number, imageHeight: number, amount?: number): { x: number; y: number; width: number; height: number };
export function planTiles(width: number, height: number, options?: { minTileSide?: number; maxGrid?: number; overlapFactor?: number }): { x: number; y: number; width: number; height: number }[];
export function mirrorFaces(faces: Face[], imageWidth: number): Face[];
