import { test } from 'node:test';
import assert from 'node:assert/strict';
import { iou, overlap, mergeFaces, planTiles, padFace, mirrorFaces, fromMediaPipe } from '../lib/geometry.js';

const face = (x, y, width, height, score = 0.9) => ({ x, y, width, height, score, keypoints: [] });

test('iou of identical and separate boxes', () => {
  assert.equal(iou(face(0, 0, 10, 10), face(0, 0, 10, 10)), 1);
  assert.equal(iou(face(0, 0, 10, 10), face(20, 20, 10, 10)), 0);
  assert.ok(Math.abs(iou(face(0, 0, 10, 10), face(5, 0, 10, 10)) - 50 / 150) < 1e-9);
});

test('overlap measures how much of the smaller box is inside', () => {
  assert.equal(overlap(face(0, 0, 100, 100), face(10, 10, 20, 20)), 1);
});

test('mergeFaces keeps the most confident of duplicates', () => {
  const kept = mergeFaces([face(0, 0, 100, 100, 0.6), face(5, 5, 100, 100, 0.9), face(300, 0, 80, 80, 0.7)]);
  assert.equal(kept.length, 2);
  assert.equal(kept[0].score, 0.9);
  assert.equal(kept[1].x, 300);
});

test('mergeFaces drops a small box inside a bigger face', () => {
  assert.equal(mergeFaces([face(0, 0, 200, 200, 0.9), face(50, 50, 60, 60, 0.5)]).length, 1);
});

test('planTiles skips small images', () => {
  assert.deepEqual(planTiles(640, 480), []);
});

test('planTiles covers the whole of a large image', () => {
  const W = 4000, H = 3000, tiles = planTiles(W, H);
  assert.ok(tiles.length >= 4);
  for (const t of tiles) {
    assert.ok(t.x >= 0 && t.y >= 0 && t.x + t.width <= W && t.y + t.height <= H, JSON.stringify(t));
  }
  // every pixel row and column is inside some 2x2 tile
  const grid2 = tiles.slice(0, 4);
  assert.equal(Math.min(...grid2.map(t => t.x)), 0);
  assert.equal(Math.max(...grid2.map(t => t.x + t.width)), W);
  assert.equal(Math.max(...grid2.map(t => t.y + t.height)), H);
});

test('padFace grows the box and stays inside the image', () => {
  const p = padFace(face(5, 5, 100, 100), 120, 120);
  assert.equal(p.x, 0);
  assert.equal(p.y, 0);
  assert.ok(p.x + p.width <= 120 && p.y + p.height <= 120);
  assert.deepEqual(padFace(face(10, 10, 50, 50), 500, 500, 0), { x: 10, y: 10, width: 50, height: 50 });
});

test('mirrorFaces flips boxes and keypoints', () => {
  const [m] = mirrorFaces([{ ...face(10, 0, 20, 20), keypoints: [{ x: 15, y: 5 }] }], 100);
  assert.equal(m.x, 70);
  assert.deepEqual(m.keypoints, [{ x: 85, y: 5 }]);
});

test('fromMediaPipe maps tile results back to image pixels', () => {
  const result = { detections: [{ boundingBox: { originX: 10, originY: 20, width: 30, height: 40 }, categories: [{ score: 0.8 }], keypoints: [{ x: 0.5, y: 0.5 }] }] };
  const [f] = fromMediaPipe(result, { offsetX: 100, offsetY: 200, scale: 2, inputWidth: 50, inputHeight: 60 });
  assert.deepEqual(f, { x: 120, y: 240, width: 60, height: 80, score: 0.8, keypoints: [{ x: 150, y: 260 }] });
  assert.deepEqual(fromMediaPipe(null, { inputWidth: 1, inputHeight: 1 }), []);
});
