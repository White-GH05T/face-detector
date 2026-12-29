// Canvas effects: hide faces or mark them. Works with HTMLCanvasElement and OffscreenCanvas.
import { padFace } from './geometry.js';

const scratch = () => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1) : document.createElement('canvas'));
let work;

/**
 * Hides faces on a canvas that already holds the image.
 * @param {HTMLCanvasElement|OffscreenCanvas} canvas
 * @param {Array} faces from detector.detect()
 * @param {{effect?: 'blur'|'pixelate'|'cover', strength?: number, color?: string, padding?: number, shape?: 'ellipse'|'rect'}} options
 */
export function hideFaces(canvas, faces, { effect = 'blur', strength = 6, color = '#1A1D24', padding = 1, shape = 'ellipse' } = {}) {
  const ctx = canvas.getContext('2d');
  const s = Math.min(10, Math.max(1, strength));
  work ??= scratch();
  const wctx = work.getContext('2d');

  for (const face of faces) {
    if (face.skip) continue;
    const b = padFace(face, canvas.width, canvas.height, padding);
    if (b.width < 2 || b.height < 2) continue;
    ctx.save();
    ctx.beginPath();
    if (shape === 'rect') ctx.rect(b.x, b.y, b.width, b.height);
    else ctx.ellipse(b.x + b.width / 2, b.y + b.height / 2, b.width / 2, b.height / 2, 0, 0, Math.PI * 2);
    ctx.clip();

    if (effect === 'cover') {
      ctx.fillStyle = color;
      ctx.fillRect(b.x, b.y, b.width, b.height);
    } else {
      // Shrink the area and scale it back up: smooth for blur, blocky for pixelate.
      // This works in every browser, unlike ctx.filter.
      const divisor = effect === 'pixelate' ? 4 + s * 2.6 : 4 + s * 3;
      const sw = Math.max(1, Math.round(b.width / divisor)), sh = Math.max(1, Math.round(b.height / divisor));
      work.width = sw; work.height = sh;
      wctx.imageSmoothingEnabled = true;
      wctx.drawImage(canvas, b.x, b.y, b.width, b.height, 0, 0, sw, sh);
      if (effect === 'pixelate') {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(work, 0, 0, sw, sh, b.x, b.y, b.width, b.height);
      } else {
        const w2 = Math.max(1, Math.round(sw / 2)), h2 = Math.max(1, Math.round(sh / 2));
        wctx.drawImage(work, 0, 0, sw, sh, 0, 0, w2, h2);   // a second pass keeps the blur smooth
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(work, 0, 0, w2, h2, b.x, b.y, b.width, b.height);
      }
    }
    ctx.restore();
  }
  return canvas;
}

/**
 * Draws focus-style corner brackets, keypoints and numbers around faces.
 * @param {HTMLCanvasElement|OffscreenCanvas} canvas
 * @param {Array} faces
 * @param {{color?: string, skippedColor?: string, numbers?: boolean, keypoints?: boolean}} options
 */
export function drawFaceBoxes(canvas, faces, { color = '#FFD23F', skippedColor = 'rgba(255,255,255,.55)', numbers = true, keypoints = true } = {}) {
  const ctx = canvas.getContext('2d');
  const longest = Math.max(canvas.width, canvas.height);
  const lw = Math.max(2, Math.round(longest / 320));
  const fs = Math.max(12, Math.round(longest / 70));

  faces.forEach((f, i) => {
    const c = f.skip ? skippedColor : color;
    const arm = Math.min(f.width, f.height) * 0.28;
    ctx.save();
    ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.lineCap = 'square';
    ctx.beginPath();
    for (const [x, y, dx, dy] of [[f.x, f.y, 1, 1], [f.x + f.width, f.y, -1, 1], [f.x, f.y + f.height, 1, -1], [f.x + f.width, f.y + f.height, -1, -1]]) {
      ctx.moveTo(x + dx * arm, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * arm);
    }
    ctx.stroke();
    if (keypoints && !f.skip) {
      ctx.fillStyle = c;
      for (const k of f.keypoints || []) { ctx.beginPath(); ctx.arc(k.x, k.y, lw * 0.9, 0, Math.PI * 2); ctx.fill(); }
    }
    if (numbers) {
      ctx.font = `700 ${fs}px system-ui, sans-serif`;
      const label = String(i + 1), pad = fs * 0.35, tw = ctx.measureText(label).width;
      const above = f.y - fs - pad * 2 > 0;
      const top = above ? f.y - fs - pad * 2 : f.y;
      ctx.fillStyle = c;
      ctx.fillRect(f.x, top, tw + pad * 2, fs + pad * 2);
      ctx.fillStyle = '#1A1D24';
      ctx.fillText(label, f.x + pad, top + pad + fs * 0.85);
    }
    ctx.restore();
  });
  return canvas;
}
