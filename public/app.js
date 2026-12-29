// Local Face Detector. Everything here runs in the browser; nothing is sent anywhere.
import { FilesetResolver, FaceDetector } from '/vendor/vision_bundle.mjs';

const $ = s => document.querySelector(s);
const canvas = $('#canvas'), ctx = canvas.getContext('2d', { willReadFrequently: false });
const video = $('#video'), drop = $('#drop'), fileInput = $('#file'), stageMsg = $('#stageMsg');
const countNum = $('#countNum'), countLabel = $('#countLabel'), facesList = $('#faces');
const saveBtn = $('#save'), anotherBtn = $('#another'), clickHelp = $('#clickHelp');
const strength = $('#strength'), strengthWrap = $('#strengthWrap'), minScore = $('#minScore');

const state = {
  mode: 'photo',          // 'photo' | 'camera'
  bitmap: null,           // the loaded photo
  faces: [],              // [{x,y,w,h,score,keypoints:[{x,y}],off}]
  rawFaces: [],           // before the sensitivity filter
  effect: 'box',
  stream: null,
  raf: 0,
};

let fileset, imageDetector, videoDetector;

/* ---------- model ---------- */

async function makeDetector(runningMode) {
  const opts = d => ({
    baseOptions: { modelAssetPath: '/models/blaze_face_short_range.tflite', delegate: d },
    runningMode,
    minDetectionConfidence: 0.3,   // we filter with the Sensitivity slider afterwards
    minSuppressionThreshold: 0.3,
  });
  try { return await FaceDetector.createFromOptions(fileset, opts('GPU')); }
  catch { return await FaceDetector.createFromOptions(fileset, opts('CPU')); }
}

async function init() {
  try {
    fileset = await FilesetResolver.forVisionTasks('/vendor/wasm');
    imageDetector = await makeDetector('IMAGE');
    setCount(null, 'Ready. Choose a photo or turn on the camera.');
  } catch (err) {
    console.error(err);
    setCount(null, 'The face model could not start in this browser. Try a recent Chrome, Edge, Safari or Firefox.');
    countLabel.classList.add('error');
  }
}

/* ---------- detection ---------- */

const iou = (a, b) => {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return inter / (a.w * a.h + b.w * b.h - inter || 1);
};
// Also treat a box mostly inside another as the same face.
const overlap = (a, b) => {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return inter / Math.min(a.w * a.h, b.w * b.h);
};
function mergeFaces(list) {
  list.sort((a, b) => b.score - a.score);
  const kept = [];
  for (const f of list) if (!kept.some(k => iou(k, f) > 0.3 || overlap(k, f) > 0.6)) kept.push(f);
  return kept;
}

function toFaces(result, ox, oy, sx, sy, tw, th) {
  return result.detections.map(d => {
    const b = d.boundingBox;
    return {
      x: ox + b.originX * sx, y: oy + b.originY * sy, w: b.width * sx, h: b.height * sy,
      score: d.categories[0]?.score ?? 0,
      keypoints: (d.keypoints || []).map(k => ({ x: ox + k.x * tw * sx, y: oy + k.y * th * sy })),
      off: false,
    };
  });
}

/* The model is tuned for faces that fill a good part of the frame, so for larger photos we
   also look at overlapping tiles, which lets it find smaller faces in group shots. */
function detectPhoto(bmp) {
  const W = bmp.width, H = bmp.height, found = [];
  found.push(...toFaces(imageDetector.detect(bmp), 0, 0, 1, 1, W, H));

  const tileCanvas = document.createElement('canvas'), tctx = tileCanvas.getContext('2d');
  const longest = Math.max(W, H);
  for (const n of [2, 3]) {
    if (longest < 500 * n / 1.5) break;
    const tile = Math.ceil(Math.max(W, H) / n * 1.35);
    const step = (len) => len <= tile ? [0] : Array.from({ length: n }, (_, i) => Math.round(i * (len - tile) / (n - 1)));
    const side = Math.min(tile, 768);
    for (const ty of step(H)) for (const tx of step(W)) {
      const tw = Math.min(tile, W - tx), th = Math.min(tile, H - ty);
      const scale = side / Math.max(tw, th);
      tileCanvas.width = Math.round(tw * scale); tileCanvas.height = Math.round(th * scale);
      tctx.drawImage(bmp, tx, ty, tw, th, 0, 0, tileCanvas.width, tileCanvas.height);
      found.push(...toFaces(imageDetector.detect(tileCanvas), tx, ty, 1 / scale, 1 / scale, tileCanvas.width, tileCanvas.height));
    }
  }
  return mergeFaces(found);
}

/* ---------- drawing ---------- */

const work = document.createElement('canvas'), wctx = work.getContext('2d');

function padBox(f, src) {
  const pw = f.w * 0.18, ph = f.h * 0.28;   // faces boxes are tight; cover hair and chin too
  const x = Math.max(0, f.x - pw), y = Math.max(0, f.y - ph * 1.1);
  return { x, y, w: Math.min(src.w - x, f.w + pw * 2), h: Math.min(src.h - y, f.h + ph * 1.9) };
}

function hideFace(f, src) {
  const b = padBox(f, src), s = +strength.value;
  if (b.w < 2 || b.h < 2) return;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, Math.PI * 2);
  ctx.clip();
  if (state.effect === 'solid') {
    ctx.fillStyle = '#1A1D24'; ctx.fillRect(b.x, b.y, b.w, b.h);
  } else {
    // Shrink the face area and scale it back up: smooth for blur, blocky for pixelate.
    const divisor = state.effect === 'pixel' ? 4 + s * 2.6 : 4 + s * 3;
    const sw = Math.max(1, Math.round(b.w / divisor)), sh = Math.max(1, Math.round(b.h / divisor));
    work.width = sw; work.height = sh;
    wctx.imageSmoothingEnabled = true;
    wctx.drawImage(canvas, b.x, b.y, b.w, b.h, 0, 0, sw, sh);
    if (state.effect === 'blur') {   // a second pass makes the blur smooth instead of blocky
      const w2 = Math.max(1, Math.round(sw / 2)), h2 = Math.max(1, Math.round(sh / 2));
      wctx.drawImage(work, 0, 0, sw, sh, 0, 0, w2, h2);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(work, 0, 0, w2, h2, b.x, b.y, b.w, b.h);
    } else {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(work, 0, 0, sw, sh, b.x, b.y, b.w, b.h);
    }
  }
  ctx.restore();
}

function bracket(f, color, lw) {
  const c = Math.min(f.w, f.h) * 0.28;
  ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'square';
  ctx.beginPath();
  for (const [x, y, dx, dy] of [[f.x, f.y, 1, 1], [f.x + f.w, f.y, -1, 1], [f.x, f.y + f.h, 1, -1], [f.x + f.w, f.y + f.h, -1, -1]]) {
    ctx.moveTo(x + dx * c, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * c);
  }
  ctx.stroke();
}

function markFace(f, i, src) {
  const lw = Math.max(2, Math.round(Math.max(src.w, src.h) / 320));
  bracket(f, f.off ? 'rgba(255,255,255,.55)' : '#FFD23F', lw);
  if (!f.off) {
    ctx.fillStyle = '#FFD23F';
    for (const k of f.keypoints) { ctx.beginPath(); ctx.arc(k.x, k.y, lw * 0.9, 0, Math.PI * 2); ctx.fill(); }
  }
  const fs = Math.max(12, Math.round(Math.max(src.w, src.h) / 70));
  ctx.font = `700 ${fs}px system-ui, sans-serif`;
  const label = String(i + 1), pad = fs * 0.35, tw = ctx.measureText(label).width;
  ctx.fillStyle = f.off ? 'rgba(255,255,255,.55)' : '#FFD23F';
  ctx.fillRect(f.x, f.y - fs - pad * 2 > 0 ? f.y - fs - pad * 2 : f.y, tw + pad * 2, fs + pad * 2);
  ctx.fillStyle = '#1A1D24';
  ctx.fillText(label, f.x + pad, (f.y - fs - pad * 2 > 0 ? f.y - pad : f.y + fs + pad) - fs * 0.12);
}

function render(source, mirror = false) {
  const src = { w: canvas.width, h: canvas.height };
  ctx.save();
  if (mirror) { ctx.translate(src.w, 0); ctx.scale(-1, 1); }
  ctx.drawImage(source, 0, 0, src.w, src.h);
  ctx.restore();
  if (state.effect === 'box') state.faces.forEach((f, i) => markFace(f, i, src));
  else {
    state.faces.forEach(f => { if (!f.off) hideFace(f, src); });
    if (state.mode === 'photo') state.faces.forEach((f, i) => { if (f.off) markFace(f, i, src); });
  }
}

/* ---------- UI ---------- */

function setCount(n, label) {
  countNum.textContent = n == null ? '–' : n;
  countLabel.textContent = label;
  countLabel.classList.remove('error');
}

function applySensitivity() {
  const min = +minScore.value / 100;
  state.faces = state.rawFaces.filter(f => f.score >= min);
}

function updatePanel() {
  const n = state.faces.length, active = state.faces.filter(f => !f.off).length;
  if (state.mode === 'camera') setCount(n, n === 1 ? 'face in view' : 'faces in view');
  else if (!n) setCount(0, 'No faces found. Try moving Sensitivity to the left.');
  else setCount(n, n === active ? (n === 1 ? 'face found' : 'faces found') : `faces found, ${n - active} left out`);
  facesList.innerHTML = state.mode === 'photo' ? state.faces.map((f, i) =>
    `<li class="${f.off ? 'off' : ''}"><b>Face ${i + 1}</b><span>${Math.round(f.score * 100)}% sure</span></li>`).join('') : '';
  clickHelp.hidden = !(state.mode === 'photo' && n && state.effect !== 'box');
  strengthWrap.hidden = state.effect === 'box' || state.effect === 'solid';
}

function showStage(which, msg) {
  drop.hidden = which !== 'drop';
  canvas.hidden = which !== 'canvas';
  stageMsg.hidden = which !== 'msg';
  if (msg) { stageMsg.textContent = msg; stageMsg.classList.toggle('error', /could not|blocked|denied|no camera/i.test(msg)); }
}

async function loadPhoto(file) {
  if (!file || !file.type.startsWith('image/')) { showStage('msg', 'That file is not an image. Choose a JPG, PNG, WebP or HEIC photo.'); return; }
  if (!imageDetector) { showStage('msg', 'The face model is still loading. Try again in a moment.'); return; }
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { showStage('msg', 'This browser could not open that photo. Try saving it as JPG or PNG first.'); return; }
  // Keep the working size sensible for speed; very large photos are scaled to 4096px.
  const scale = Math.min(1, 4096 / Math.max(bmp.width, bmp.height));
  if (scale < 1) bmp = await createImageBitmap(bmp, { resizeWidth: Math.round(bmp.width * scale), resizeHeight: Math.round(bmp.height * scale), resizeQuality: 'high' });
  state.bitmap = bmp;
  canvas.width = bmp.width; canvas.height = bmp.height;
  showStage('canvas');
  $('.studio').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  setCount(null, 'Looking for faces…');
  await new Promise(r => requestAnimationFrame(() => setTimeout(r)));
  state.rawFaces = detectPhoto(bmp);
  applySensitivity();
  render(bmp);
  updatePanel();
  saveBtn.disabled = false; anotherBtn.hidden = false;
}

function redraw() {
  if (state.mode === 'photo' && state.bitmap) { applySensitivity(); render(state.bitmap); updatePanel(); }
  else updatePanel();
}

/* camera */
async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) { showStage('msg', 'This browser has no camera access. Try a recent Chrome, Edge, Safari or Firefox.'); return; }
  showStage('msg', 'Waiting for camera permission…');
  try {
    state.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  } catch (err) {
    showStage('msg', err.name === 'NotAllowedError' ? 'Camera access was blocked. Allow the camera for this site in your browser settings, then choose Camera again.' : 'No camera was found on this device.');
    return;
  }
  video.srcObject = state.stream;
  await video.play();
  if (!videoDetector) videoDetector = await makeDetector('VIDEO');
  canvas.width = video.videoWidth; canvas.height = video.videoHeight;
  showStage('canvas');
  saveBtn.disabled = false; anotherBtn.hidden = true;
  let last = -1;
  const loop = () => {
    if (state.mode !== 'camera') return;
    if (video.currentTime !== last) {
      last = video.currentTime;
      const res = videoDetector.detectForVideo(video, performance.now());
      const W = video.videoWidth;
      state.rawFaces = toFaces(res, 0, 0, 1, 1, W, video.videoHeight).map(f => ({   // mirror like a selfie
        ...f, x: W - f.x - f.w, keypoints: f.keypoints.map(k => ({ x: W - k.x, y: k.y })),
      }));
      applySensitivity();
      render(video, true);
      updatePanel();
    }
    state.raf = requestAnimationFrame(loop);
  };
  loop();
}
function stopCamera() {
  cancelAnimationFrame(state.raf);
  state.stream?.getTracks().forEach(t => t.stop());
  state.stream = null; video.srcObject = null;
}

function setMode(mode) {
  if (state.mode === mode) return;
  state.mode = mode;
  $('#tabPhoto').setAttribute('aria-selected', mode === 'photo');
  $('#tabCamera').setAttribute('aria-selected', mode === 'camera');
  state.faces = []; state.rawFaces = [];
  if (mode === 'camera') { startCamera(); }
  else {
    stopCamera();
    if (state.bitmap) { canvas.width = state.bitmap.width; canvas.height = state.bitmap.height; showStage('canvas'); loadAgain(); }
    else { showStage('drop'); saveBtn.disabled = true; setCount(null, 'Ready. Choose a photo or turn on the camera.'); facesList.innerHTML = ''; }
  }
}
function loadAgain() { state.rawFaces = detectPhoto(state.bitmap); redraw(); saveBtn.disabled = false; anotherBtn.hidden = false; }

/* events */
$('#tabPhoto').addEventListener('click', () => setMode('photo'));
$('#tabCamera').addEventListener('click', () => setMode('camera'));
fileInput.addEventListener('change', () => { loadPhoto(fileInput.files[0]); fileInput.value = ''; });
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => loadPhoto(e.dataTransfer.files[0]));
document.addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/')); if (f) { setMode('photo'); loadPhoto(f); } });
anotherBtn.addEventListener('click', () => fileInput.click());
document.querySelectorAll('input[name="effect"]').forEach(r => r.addEventListener('change', () => { state.effect = r.value; redraw(); }));
strength.addEventListener('input', redraw);
minScore.addEventListener('input', redraw);

canvas.addEventListener('click', e => {
  if (state.mode !== 'photo' || !state.faces.length) return;
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left) * canvas.width / r.width, y = (e.clientY - r.top) * canvas.height / r.height;
  const hit = state.faces.find(f => { const b = padBox(f, { w: canvas.width, h: canvas.height }); return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h; });
  if (hit) {
    hit.off = !hit.off;
    // keep the choice when the sensitivity changes
    const raw = state.rawFaces.find(f => f.x === hit.x && f.y === hit.y); if (raw) raw.off = hit.off;
    render(state.bitmap); updatePanel();
  }
});

saveBtn.addEventListener('click', () => {
  // Exporting from a canvas drops all EXIF data, including GPS location.
  const wasBox = state.effect === 'box';
  if (state.mode === 'photo' && !wasBox) {   // don't burn the "left out" markers into the saved image
    ctx.drawImage(state.bitmap, 0, 0);
    state.faces.forEach(f => { if (!f.off) hideFace(f, { w: canvas.width, h: canvas.height }); });
  }
  canvas.toBlob(blob => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `faces-${state.effect === 'box' ? 'marked' : 'hidden'}-${Date.now()}.jpg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    if (state.mode === 'photo') render(state.bitmap);
  }, 'image/jpeg', 0.92);
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
init();
