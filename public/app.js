// Offline Face Detector website. It is built on the offline-face-detector library in /lib.
// Everything here runs in the browser; nothing is sent anywhere.
import { createFaceDetector, hideFaces, drawFaceBoxes, padFace } from '/lib/index.js';

const ASSETS = { wasmPath: '/vendor/wasm', modelPath: '/models/blaze_face_short_range.tflite' };

const $ = s => document.querySelector(s);
const canvas = $('#canvas'), ctx = canvas.getContext('2d');
const video = $('#video'), drop = $('#drop'), fileInput = $('#file'), stageMsg = $('#stageMsg');
const countNum = $('#countNum'), countLabel = $('#countLabel'), facesList = $('#faces');
const saveBtn = $('#save'), anotherBtn = $('#another'), clickHelp = $('#clickHelp');
const strength = $('#strength'), strengthWrap = $('#strengthWrap'), minScore = $('#minScore');

const state = { mode: 'photo', bitmap: null, allFaces: [], faces: [], effect: 'box', stream: null, raf: 0 };
let imageDetector, videoDetector;

const effectOptions = () => ({ effect: state.effect === 'pixel' ? 'pixelate' : state.effect === 'solid' ? 'cover' : 'blur', strength: +strength.value });

async function init() {
  try {
    imageDetector = await createFaceDetector({ mode: 'image', ...ASSETS });
    setCount(null, 'Ready. Choose a photo or turn on the camera.');
  } catch (err) {
    console.error(err);
    setCount(null, 'The face model could not start in this browser. Try a recent Chrome, Edge, Safari or Firefox.');
  }
}

/* ---------- drawing ---------- */

function render(source, mirror = false) {
  ctx.save();
  if (mirror) { ctx.translate(canvas.width, 0); ctx.scale(-1, 1); }
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  ctx.restore();
  if (state.effect === 'box') drawFaceBoxes(canvas, state.faces);
  else {
    hideFaces(canvas, state.faces, effectOptions());
    // show which faces were left out, on screen only
    if (state.mode === 'photo') drawFaceBoxes(canvas, state.faces.filter(f => f.skip), { keypoints: false, numbers: false });
  }
}

/* ---------- UI ---------- */

function setCount(n, label) {
  countNum.textContent = n == null ? '–' : n;
  countLabel.textContent = label;
}

function applySensitivity() {
  const min = +minScore.value / 100;
  state.faces = state.allFaces.filter(f => f.score >= min);
}

function updatePanel() {
  const n = state.faces.length, skipped = state.faces.filter(f => f.skip).length;
  if (state.mode === 'camera') setCount(n, n === 1 ? 'face in view' : 'faces in view');
  else if (!n) setCount(0, 'No faces found. Try moving Sensitivity to the left.');
  else setCount(n, skipped ? `faces found, ${skipped} left out` : (n === 1 ? 'face found' : 'faces found'));
  facesList.innerHTML = state.mode === 'photo' ? state.faces.map((f, i) =>
    `<li class="${f.skip ? 'off' : ''}"><b>Face ${i + 1}</b><span>${Math.round(f.score * 100)}% sure</span></li>`).join('') : '';
  clickHelp.hidden = !(state.mode === 'photo' && n && state.effect !== 'box');
  strengthWrap.hidden = state.effect === 'box' || state.effect === 'solid';
}

function showStage(which, msg) {
  drop.hidden = which !== 'drop';
  canvas.hidden = which !== 'canvas';
  stageMsg.hidden = which !== 'msg';
  if (msg) { stageMsg.textContent = msg; stageMsg.classList.toggle('error', /could not|blocked|no camera|not an image/i.test(msg)); }
}

function detectPhoto() {
  // detect with the lowest threshold once; the Sensitivity slider filters afterwards
  state.allFaces = imageDetector.detect(state.bitmap, { minScore: 0.3 });
  applySensitivity();
  render(state.bitmap);
  updatePanel();
  saveBtn.disabled = false; anotherBtn.hidden = false;
}

async function loadPhoto(file) {
  if (!file || !file.type.startsWith('image/')) { showStage('msg', 'That file is not an image. Choose a JPG, PNG, WebP or HEIC photo.'); return; }
  if (!imageDetector) { showStage('msg', 'The face model is still loading. Try again in a moment.'); return; }
  if (state.mode !== 'photo') setMode('photo');
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { showStage('msg', 'This browser could not open that photo. Try saving it as JPG or PNG first.'); return; }
  const scale = Math.min(1, 4096 / Math.max(bmp.width, bmp.height));   // keep very large photos fast
  if (scale < 1) bmp = await createImageBitmap(bmp, { resizeWidth: Math.round(bmp.width * scale), resizeHeight: Math.round(bmp.height * scale), resizeQuality: 'high' });
  state.bitmap = bmp;
  canvas.width = bmp.width; canvas.height = bmp.height;
  showStage('canvas');
  $('.studio').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  setCount(null, 'Looking for faces…');
  await new Promise(r => requestAnimationFrame(() => setTimeout(r)));
  detectPhoto();
}

function redraw() {
  if (state.mode === 'photo' && state.bitmap) { applySensitivity(); render(state.bitmap); }
  updatePanel();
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
  if (state.mode !== 'camera') { stopCamera(); return; }
  video.srcObject = state.stream;
  await video.play();
  try { videoDetector ??= await createFaceDetector({ mode: 'video', ...ASSETS }); }
  catch (err) { console.error(err); showStage('msg', 'The face model could not start for the camera in this browser.'); return; }
  canvas.width = video.videoWidth; canvas.height = video.videoHeight;
  showStage('canvas');
  saveBtn.disabled = false; anotherBtn.hidden = true;
  let last = -1;
  const loop = () => {
    if (state.mode !== 'camera') return;
    if (video.currentTime !== last) {
      last = video.currentTime;
      state.faces = videoDetector.detectVideoFrame(video, { minScore: +minScore.value / 100, mirror: true });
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
  state.faces = []; state.allFaces = [];
  if (mode === 'camera') { startCamera(); return; }
  stopCamera();
  if (state.bitmap) { canvas.width = state.bitmap.width; canvas.height = state.bitmap.height; showStage('canvas'); detectPhoto(); }
  else { showStage('drop'); saveBtn.disabled = true; facesList.innerHTML = ''; setCount(null, 'Ready. Choose a photo or turn on the camera.'); }
}

/* events */
$('#tabPhoto').addEventListener('click', () => setMode('photo'));
$('#tabCamera').addEventListener('click', () => setMode('camera'));
fileInput.addEventListener('change', () => { loadPhoto(fileInput.files[0]); fileInput.value = ''; });
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => loadPhoto(e.dataTransfer.files[0]));
document.addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/')); if (f) loadPhoto(f); });
anotherBtn.addEventListener('click', () => fileInput.click());
document.querySelectorAll('input[name="effect"]').forEach(r => r.addEventListener('change', () => { state.effect = r.value; redraw(); }));
strength.addEventListener('input', redraw);
minScore.addEventListener('input', redraw);

canvas.addEventListener('click', e => {
  if (state.mode !== 'photo' || !state.faces.length) return;
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left) * canvas.width / r.width, y = (e.clientY - r.top) * canvas.height / r.height;
  const hit = state.faces.find(f => { const b = padFace(f, canvas.width, canvas.height); return x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height; });
  if (hit) { hit.skip = !hit.skip; render(state.bitmap); updatePanel(); }
});

saveBtn.addEventListener('click', () => {
  // Exporting from a canvas drops all EXIF data, including GPS location.
  if (state.mode === 'photo' && state.effect !== 'box') {   // leave the on-screen "left out" markers out of the file
    ctx.drawImage(state.bitmap, 0, 0);
    hideFaces(canvas, state.faces, effectOptions());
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
