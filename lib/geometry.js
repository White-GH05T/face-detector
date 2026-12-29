// Pure helpers with no browser or MediaPipe dependency, so they can be unit tested in Node.

/** Intersection over union of two boxes. */
export function iou(a, b) {
  const inter = intersection(a, b);
  return inter / (a.width * a.height + b.width * b.height - inter || 1);
}

/** Share of the smaller box that lies inside the other one. */
export function overlap(a, b) {
  return intersection(a, b) / (Math.min(a.width * a.height, b.width * b.height) || 1);
}

function intersection(a, b) {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width), y2 = Math.min(a.y + a.height, b.y + b.height);
  return Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
}

/**
 * Removes duplicate detections of the same face, keeping the most confident one.
 * Two boxes count as the same face when they overlap a lot, or when one sits mostly inside the other.
 */
export function mergeFaces(faces, { iouThreshold = 0.3, containThreshold = 0.6 } = {}) {
  const sorted = [...faces].sort((a, b) => b.score - a.score);
  const kept = [];
  for (const f of sorted) {
    if (!kept.some(k => iou(k, f) > iouThreshold || overlap(k, f) > containThreshold)) kept.push(f);
  }
  return kept;
}

/**
 * Plans the overlapping square-ish tiles used to find small faces in large images.
 * Returns [] for small images, where one full-image pass is enough.
 */
export function planTiles(width, height, { minTileSide = 500, maxGrid = 3, overlapFactor = 1.35 } = {}) {
  const tiles = [];
  const longest = Math.max(width, height);
  for (let n = 2; n <= maxGrid; n++) {
    if (longest < (minTileSide * n) / 1.5) break;
    const tile = Math.ceil((longest / n) * overlapFactor);
    const starts = len => (len <= tile ? [0] : Array.from({ length: n }, (_, i) => Math.round((i * (len - tile)) / (n - 1))));
    for (const y of starts(height)) for (const x of starts(width)) {
      tiles.push({ x, y, width: Math.min(tile, width - x), height: Math.min(tile, height - y) });
    }
  }
  return tiles;
}

/**
 * Grows a tight face box so an effect also covers hair, ears and chin, clamped to the image.
 * `amount` 0 returns the box unchanged; 1 is the default growth.
 */
export function padFace(face, imageWidth, imageHeight, amount = 1) {
  const pw = face.width * 0.18 * amount, ph = face.height * 0.28 * amount;
  const x = Math.max(0, face.x - pw), y = Math.max(0, face.y - ph * 1.1);
  return {
    x, y,
    width: Math.min(imageWidth - x, face.width + pw * 2),
    height: Math.min(imageHeight - y, face.height + ph * 1.9),
  };
}

/** Mirrors faces horizontally, for selfie-style camera previews. */
export function mirrorFaces(faces, imageWidth) {
  return faces.map(f => ({
    ...f,
    x: imageWidth - f.x - f.width,
    keypoints: f.keypoints.map(k => ({ x: imageWidth - k.x, y: k.y })),
  }));
}

/** Converts a MediaPipe result into plain face objects in source-image pixels. */
export function fromMediaPipe(result, { offsetX = 0, offsetY = 0, scale = 1, inputWidth, inputHeight }) {
  return (result?.detections || []).map(d => {
    const b = d.boundingBox;
    return {
      x: offsetX + b.originX * scale,
      y: offsetY + b.originY * scale,
      width: b.width * scale,
      height: b.height * scale,
      score: d.categories?.[0]?.score ?? 0,
      keypoints: (d.keypoints || []).map(k => ({ x: offsetX + k.x * inputWidth * scale, y: offsetY + k.y * inputHeight * scale })),
    };
  });
}
