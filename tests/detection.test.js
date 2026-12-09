// 動作辨識模組單元測試：node --test tests/detection.test.js
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import CONFIG from '../js/config.js';
import { createSmoother } from '../js/detection/smoother.js';
import { createKeyboardDetector } from '../js/detection/keyboardDetector.js';
import {
  mapPrediction, resolveLabel, computeCrop, canvasToVideo,
  createMirroredFetch, installPosenetMirror, POSENET_REMOTE_PREFIX,
} from '../js/detection/tmPoseDetector.js';
import { createDetector } from '../js/detection/index.js';

const ACTION_IDS = Object.keys(CONFIG.ACTION_META);

function fakeBus() {
  const events = [];
  return {
    events,
    emit(type, payload) { events.push({ type, payload }); },
    of(type) { return events.filter((e) => e.type === type).map((e) => e.payload); },
  };
}

// 靜音 console.warn/error/info，避免測試輸出被預期中的警告洗版
async function quietly(fn) {
  const saved = { warn: console.warn, error: console.error, info: console.info };
  console.warn = () => {}; console.error = () => {}; console.info = () => {};
  try { return await fn(); } finally { Object.assign(console, saved); }
}

// 假的 document／canvas：記錄 drawImage 與 setTransform 呼叫
function installFakeDocument() {
  const calls = [];
  const canvases = [];
  const ctx = {
    setTransform: (...a) => calls.push(['setTransform', ...a]),
    drawImage: (...a) => calls.push(['drawImage', ...a.slice(1)]),
  };
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      const c = { width: 0, height: 0, getContext: () => ctx };
      canvases.push(c);
      return c;
    },
  };
  return { calls, canvases, restore: () => { delete globalThis.document; } };
}

function assertDetectionShape(d) {
  assert.deepEqual(Object.keys(d).sort(), ['action', 'confidence', 'pose', 'probabilities', 'rawAction', 'stable']);
  assert.equal(typeof d.action, 'string');
  assert.equal(typeof d.stable, 'boolean');
  assert.equal(typeof d.rawAction, 'string');
  assert.equal(typeof d.confidence, 'number');
  assert.ok(d.confidence >= 0 && d.confidence <= 1);
  assert.deepEqual(Object.keys(d.probabilities).sort(), [...ACTION_IDS].sort());
  for (const id of ACTION_IDS) assert.equal(typeof d.probabilities[id], 'number');
  assert.ok(d.pose === null || Array.isArray(d.pose.keypoints));
}

// ------------------------------------------------------------------
describe('smoother', () => {
  test('initial state is idle, not stable', () => {
    const s = createSmoother({ holdMs: 400 });
    assert.deepEqual(s.peek(), { action: 'idle', stable: false, candidate: 'idle' });
    assert.deepEqual(s.push('idle', 0), { action: 'idle', stable: false, candidate: 'idle' });
  });

  test('idle becomes stable after being held holdMs', () => {
    const s = createSmoother({ holdMs: 400 });
    s.push('idle', 1000);
    assert.equal(s.push('idle', 1399).stable, false);
    assert.deepEqual(s.push('idle', 1400), { action: 'idle', stable: true, candidate: 'idle' });
  });

  test('new action is adopted only after continuous hold of holdMs', () => {
    const s = createSmoother({ holdMs: 400 });
    assert.deepEqual(s.push('stretch', 0), { action: 'idle', stable: false, candidate: 'stretch' });
    assert.deepEqual(s.push('stretch', 399), { action: 'idle', stable: false, candidate: 'stretch' });
    assert.deepEqual(s.push('stretch', 400), { action: 'stretch', stable: true, candidate: 'stretch' });
    assert.deepEqual(s.push('stretch', 1000), { action: 'stretch', stable: true, candidate: 'stretch' });
  });

  test('interruption restarts the hold timer', () => {
    const s = createSmoother({ holdMs: 400 });
    s.push('stretch', 0);
    s.push('stretch', 300);
    s.push('snack', 350);   // 中斷
    s.push('stretch', 360); // 重新開始計時
    assert.equal(s.push('stretch', 700).action, 'idle');
    assert.equal(s.push('stretch', 760).action, 'stretch');
  });

  test('during a transition the old action is kept but stable=false', () => {
    const s = createSmoother({ holdMs: 400 });
    s.push('stretch', 0);
    s.push('stretch', 400);
    const r = s.push('typing', 500);
    assert.deepEqual(r, { action: 'stretch', stable: false, candidate: 'typing' });
    assert.deepEqual(s.push('typing', 899), { action: 'stretch', stable: false, candidate: 'typing' });
    assert.deepEqual(s.push('typing', 900), { action: 'typing', stable: true, candidate: 'typing' });
  });

  test('brief noise does not reset an already-confirmed action', () => {
    const s = createSmoother({ holdMs: 400 });
    s.push('stretch', 0);
    s.push('stretch', 400);
    assert.equal(s.push('phone', 500).stable, false);
    assert.deepEqual(s.push('stretch', 600), { action: 'stretch', stable: true, candidate: 'stretch' });
  });

  test('holdMs 0 switches immediately', () => {
    const s = createSmoother({ holdMs: 0 });
    assert.deepEqual(s.push('snack', 5), { action: 'snack', stable: true, candidate: 'snack' });
    assert.deepEqual(s.push('phone', 6), { action: 'phone', stable: true, candidate: 'phone' });
  });

  test('reset returns to initial state', () => {
    const s = createSmoother({ holdMs: 100 });
    s.push('snack', 0);
    s.push('snack', 100);
    s.reset();
    assert.deepEqual(s.peek(), { action: 'idle', stable: false, candidate: 'idle' });
  });

  test('time going backwards does not confirm early', () => {
    const s = createSmoother({ holdMs: 400 });
    s.push('snack', 1000);
    assert.equal(s.push('snack', 500).action, 'idle');
    assert.equal(s.push('snack', 899).action, 'idle');
    assert.equal(s.push('snack', 900).action, 'snack');
  });
});

// ------------------------------------------------------------------
describe('keyboardDetector', () => {
  test('starts idle', () => {
    const k = createKeyboardDetector({ config: CONFIG });
    assert.equal(k.getRawAction(), 'idle');
  });

  test('keys from ACTION_META map to actions and latch', () => {
    const k = createKeyboardDetector({ config: CONFIG });
    for (const id of ACTION_IDS) {
      assert.equal(k.handleKey(CONFIG.ACTION_META[id].key), true);
      assert.equal(k.getRawAction(), id);
    }
    k.handleKey('1');
    assert.equal(k.handleKey('x'), false); // 非動作鍵不改變狀態
    assert.equal(k.handleKey(' '), false);
    assert.equal(k.getRawAction(), 'stretch');
  });

  test('expected default key bindings', () => {
    const k = createKeyboardDetector({ config: CONFIG });
    const expected = { 1: 'stretch', 2: 'snack', 3: 'typing', 4: 'phone', 0: 'idle' };
    for (const [key, id] of Object.entries(expected)) {
      k.handleKey(key);
      assert.equal(k.getRawAction(), id);
    }
  });

  test('getResult is one-hot with confidence 1', () => {
    const k = createKeyboardDetector({ config: CONFIG });
    k.handleKey('2');
    const r = k.getResult();
    assert.equal(r.rawAction, 'snack');
    assert.equal(r.confidence, 1);
    for (const id of ACTION_IDS) assert.equal(r.probabilities[id], id === 'snack' ? 1 : 0);
  });

  test('reset goes back to idle', () => {
    const k = createKeyboardDetector({ config: CONFIG });
    k.handleKey('4');
    k.reset();
    assert.equal(k.getRawAction(), 'idle');
  });
});

// ------------------------------------------------------------------
describe('mapPrediction (tmPose output → actions)', () => {
  test('maps class names via labelMap and combines same-action classes', () => {
    const r = mapPrediction([
      { className: '伸懶腰', probability: 0.5 },
      { className: 'stretch', probability: 0.35 },
      { className: '打字', probability: 0.15 },
    ], CONFIG);
    assert.equal(r.rawAction, 'stretch');
    assert.ok(Math.abs(r.probabilities.stretch - 0.85) < 1e-9);
    assert.ok(Math.abs(r.confidence - 0.85) < 1e-9);
    assert.equal(r.probabilities.typing, 0.15);
    assert.deepEqual(Object.keys(r.probabilities).sort(), [...ACTION_IDS].sort());
  });

  test('below confidenceThreshold → idle', () => {
    const r = mapPrediction([
      { className: 'snack', probability: 0.6 },
      { className: 'phone', probability: 0.4 },
    ], CONFIG);
    assert.equal(r.rawAction, 'idle');
    assert.equal(r.probabilities.snack, 0.6);
    assert.equal(r.confidence, r.probabilities.idle);
  });

  test('unknown class names count as idle', () => {
    const r = mapPrediction([
      { className: 'Class 9', probability: 0.9 },
      { className: 'phone', probability: 0.1 },
    ], CONFIG);
    assert.equal(r.rawAction, 'idle');
    assert.equal(r.probabilities.idle, 0.9);
  });

  test('resolveLabel tolerates case and whitespace', () => {
    assert.equal(resolveLabel(' Typing ', CONFIG.MODEL.labelMap), 'typing');
    assert.equal(resolveLabel('PHONE', CONFIG.MODEL.labelMap), 'phone');
    assert.equal(resolveLabel('???', CONFIG.MODEL.labelMap), 'idle');
  });

  test('empty prediction is all zeros, idle', () => {
    const r = mapPrediction([], CONFIG);
    assert.equal(r.rawAction, 'idle');
    for (const id of ACTION_IDS) assert.equal(r.probabilities[id], 0);
  });
});

// ------------------------------------------------------------------
describe('createDetector (keyboard mode)', () => {
  test('mode, ready, and full Detection shape before any update', async () => {
    const bus = fakeBus();
    const d = createDetector({ video: null, config: CONFIG, bus, mode: 'keyboard' });
    assert.equal(d.mode, 'keyboard');
    await d.ready;
    const det = d.getDetection();
    assertDetectionShape(det);
    assert.equal(det.action, 'idle');
    assert.equal(det.stable, false);
    assert.equal(det.pose, null);
    assert.deepEqual(bus.of('detector:mode'), [{ mode: 'keyboard' }]);
  });

  test('key press → smoothed action change after holdMs, emits action:change', () => {
    const bus = fakeBus();
    const d = createDetector({ video: null, config: CONFIG, bus, mode: 'keyboard' });
    const hold = CONFIG.SMOOTHING.holdMs;

    d.update(0);
    assert.equal(d.handleKey('1'), true);
    d.update(100);
    let det = d.getDetection();
    assertDetectionShape(det);
    assert.equal(det.rawAction, 'stretch');
    assert.equal(det.confidence, 1);
    assert.equal(det.probabilities.stretch, 1);
    assert.equal(det.action, 'idle');
    assert.equal(det.stable, false);
    assert.equal(bus.of('action:change').length, 0);

    d.update(100 + hold);
    det = d.getDetection();
    assert.equal(det.action, 'stretch');
    assert.equal(det.stable, true);
    assert.deepEqual(bus.of('action:change'), [{ action: 'stretch', prevAction: 'idle' }]);

    // 持續維持不會重複發事件
    d.update(100 + hold * 3);
    assert.equal(bus.of('action:change').length, 1);

    // 切到打字
    d.handleKey('3');
    d.update(1000);
    assert.equal(d.getDetection().action, 'stretch');
    assert.equal(d.getDetection().stable, false);
    d.update(1000 + hold);
    assert.equal(d.getDetection().action, 'typing');
    assert.deepEqual(bus.of('action:change')[1], { action: 'typing', prevAction: 'stretch' });
  });

  test('non-action keys are not consumed', () => {
    const d = createDetector({ config: CONFIG, bus: fakeBus(), mode: 'keyboard' });
    assert.equal(d.handleKey('r'), false);
    assert.equal(d.handleKey('Enter'), false);
    assert.equal(d.handleKey('0'), true);
  });

  test('works without a bus and ignores input after dispose', () => {
    const d = createDetector({ config: CONFIG, mode: 'keyboard' });
    d.handleKey('2');
    d.update(0);
    d.update(1000);
    assert.equal(d.getDetection().action, 'snack');
    d.dispose();
    assert.equal(d.handleKey('1'), false);
    d.update(5000);
    assert.equal(d.getDetection().action, 'snack');
  });

  test('getDetection returns full shape after every update', () => {
    const d = createDetector({ config: CONFIG, bus: fakeBus(), mode: 'keyboard' });
    for (let t = 0; t < 2000; t += 50) {
      if (t === 500) d.handleKey('4');
      d.update(t);
      assertDetectionShape(d.getDetection());
    }
    assert.equal(d.getDetection().action, 'phone');
  });
});

// ------------------------------------------------------------------
describe('createDetector (auto / model with a fake tmPose)', () => {
  test('auto: no tmPose global → falls back to keyboard, ready resolves', async () => {
    await quietly(async () => {
      delete globalThis.tmPose;
      const bus = fakeBus();
      const d = createDetector({ video: null, config: CONFIG, bus, mode: 'auto' });
      await d.ready; // 不可 reject
      assert.equal(d.mode, 'keyboard');
      assert.equal(d.loading, false);
      assert.deepEqual(bus.of('detector:mode'), [{ mode: 'keyboard' }]);
      d.handleKey('1');
      d.update(0);
      d.update(CONFIG.SMOOTHING.holdMs);
      assert.equal(d.getDetection().action, 'stretch');
    });
  });

  test('auto: model load failure (404) → keyboard, ready resolves', async () => {
    await quietly(async () => {
      globalThis.tmPose = { load: async () => { throw new Error('404 Not Found'); } };
      try {
        const bus = fakeBus();
        const d = createDetector({ video: null, config: CONFIG, bus, mode: 'auto' });
        await d.ready;
        assert.equal(d.mode, 'keyboard');
        assert.deepEqual(bus.of('detector:mode'), [{ mode: 'keyboard' }]);
      } finally {
        delete globalThis.tmPose;
      }
    });
  });

  test('model mode: load failure → ready rejects', async () => {
    await quietly(async () => {
      delete globalThis.tmPose;
      const d = createDetector({ video: null, config: CONFIG, bus: fakeBus(), mode: 'model' });
      assert.equal(d.mode, 'model');
      await assert.rejects(d.ready);
      d.update(0);
      assertDetectionShape(d.getDetection());
    });
  });

  test('auto: successful load → model mode, throttled async predictions, keyboard override', async () => {
    await quietly(async () => {
      let next = [{ className: 'snack', probability: 0.95 }, { className: 'idle', probability: 0.05 }];
      let estimateCalls = 0;
      let pending = null; // 讓測試控制辨識何時完成
      const estimateArgs = [];
      const fakeDoc = installFakeDocument();
      const fakeModel = {
        getClassLabels: () => ['snack', 'idle'],
        estimatePose: (sample, flip) => {
          estimateCalls += 1;
          estimateArgs.push([sample, flip]);
          return new Promise((resolve) => {
            pending = () => resolve({
              pose: { keypoints: [{ part: 'nose', score: 0.9, position: { x: 10, y: 20 } }] },
              posenetOutput: 'out',
            });
          });
        },
        predict: async () => next,
        dispose() {},
      };
      globalThis.tmPose = { load: async () => fakeModel };
      try {
        const bus = fakeBus();
        const video = { readyState: 4, width: 640, height: 480, videoWidth: 640, videoHeight: 480 };
        const d = createDetector({ video, config: CONFIG, bus, mode: 'auto' });
        assert.equal(d.mode, 'keyboard'); // 載入中
        assert.equal(d.loading, true);
        await d.ready;
        assert.equal(d.mode, 'model');
        assert.deepEqual(bus.of('detector:mode'), [{ mode: 'model' }]);

        d.update(0);
        assert.equal(estimateCalls, 1);
        d.update(500); // 前一次還沒完成 → 不可同時跑第二次
        assert.equal(estimateCalls, 1);
        pending();
        await new Promise((r) => setTimeout(r, 0));

        d.update(510);
        assert.equal(d.getDetection().rawAction, 'snack');
        assert.equal(d.getDetection().pose.keypoints[0].part, 'nose');
        assert.equal(estimateCalls, 2);

        // 送進 estimatePose 的是同一個 inputSize 正方形 canvas，flip=false
        const size = CONFIG.MODEL.inputSize;
        assert.equal(fakeDoc.canvases.length, 1);
        assert.equal(estimateArgs[0][0], fakeDoc.canvases[0]);
        assert.equal(estimateArgs[0][1], false);
        assert.equal(fakeDoc.canvases[0].width, size);
        // 640×480 置中裁 480×480、鏡像
        assert.deepEqual(fakeDoc.calls[0], ['setTransform', -1, 0, 0, 1, size, 0]);
        assert.deepEqual(fakeDoc.calls[1], ['drawImage', 80, 0, 480, 480, 0, 0, size, size]);
        // keypoint 轉回未鏡像影片座標
        const kp = d.getDetection().pose.keypoints[0].position;
        assert.ok(Math.abs(kp.x - (80 + ((size - 10) * 480) / size)) < 1e-9);
        assert.ok(Math.abs(kp.y - (20 * 480) / size) < 1e-9);
        d.update(550); // 節流：距上次 < predictIntervalMs
        assert.equal(estimateCalls, 2);
        pending();
        await new Promise((r) => setTimeout(r, 0));
        d.update(510 + CONFIG.SMOOTHING.holdMs);
        assert.equal(d.getDetection().action, 'snack');

        // 鍵盤覆寫：按 3 → typing；按 0 → 回到模型
        assert.equal(d.handleKey('3'), true);
        d.update(1000);
        assert.equal(d.getDetection().rawAction, 'typing');
        assert.equal(d.getDetection().confidence, 1);
        d.handleKey('0');
        d.update(1001);
        assert.equal(d.getDetection().rawAction, 'snack');

        // video 尚未就緒 → 不辨識
        pending();
        await new Promise((r) => setTimeout(r, 0));
        video.readyState = 1;
        const before = estimateCalls;
        d.update(5000);
        assert.equal(estimateCalls, before);
        d.dispose();
      } finally {
        delete globalThis.tmPose;
        fakeDoc.restore();
      }
    });
  });

  test('prediction errors are caught and the loop keeps going', async () => {
    await quietly(async () => {
      let fail = true;
      const fakeModel = {
        estimatePose: async () => { if (fail) throw new Error('boom'); return { pose: null, posenetOutput: 1 }; },
        predict: async () => [{ className: 'phone', probability: 1 }],
      };
      globalThis.tmPose = { load: async () => fakeModel };
      const fakeDoc = installFakeDocument();
      try {
        const d = createDetector({ video: { readyState: 4, width: 640 }, config: CONFIG, bus: fakeBus(), mode: 'model' });
        await d.ready;
        d.update(0);
        await new Promise((r) => setTimeout(r, 0));
        fail = false;
        d.update(1000);
        await new Promise((r) => setTimeout(r, 0));
        d.update(1001);
        assert.equal(d.getDetection().rawAction, 'phone');
        assert.equal(d.getDetection().pose, null);
      } finally {
        delete globalThis.tmPose;
        fakeDoc.restore();
      }
    });
  });
});

// ------------------------------------------------------------------
describe('frame preprocessing (crop + coordinate mapping)', () => {
  test('computeCrop: centered square, or full frame', () => {
    assert.deepEqual(computeCrop(640, 480, true), { sx: 80, sy: 0, sw: 480, sh: 480 });
    assert.deepEqual(computeCrop(480, 640, true), { sx: 0, sy: 80, sw: 480, sh: 480 });
    assert.deepEqual(computeCrop(640, 480, false), { sx: 0, sy: 0, sw: 640, sh: 480 });
  });

  test('canvasToVideo undoes mirror, scale and crop offset', () => {
    const crop = computeCrop(640, 480, true);
    const t = { crop, inputSize: 240, mirror: true };
    // canvas 左上角（鏡像後）= 裁切區右上角
    assert.deepEqual(canvasToVideo({ x: 0, y: 0 }, t), { x: 560, y: 0 });
    assert.deepEqual(canvasToVideo({ x: 240, y: 240 }, t), { x: 80, y: 480 });
    assert.deepEqual(canvasToVideo({ x: 120, y: 60 }, t), { x: 320, y: 120 });
    // 不鏡像
    assert.deepEqual(canvasToVideo({ x: 0, y: 0 }, { ...t, mirror: false }), { x: 80, y: 0 });
  });

  test('canvasToVideo: stretched full frame and output scaling', () => {
    const crop = computeCrop(1280, 720, false);
    const t = { crop, inputSize: 100, mirror: false, scaleX: 0.5, scaleY: 480 / 720 };
    assert.deepEqual(canvasToVideo({ x: 50, y: 50 }, t), { x: 320, y: 240 });
    assert.deepEqual(canvasToVideo({ x: 100, y: 100 }, t), { x: 640, y: 480 });
  });
});

// ------------------------------------------------------------------
describe('PoseNet weight mirror (fetch wrapper)', () => {
  const MIRROR = 'vendor/posenet/';
  const REMOTE = `${POSENET_REMOTE_PREFIX}mobilenet/float/075/model-stride16.json`;
  const LOCAL = `${MIRROR}mobilenet/float/075/model-stride16.json`;

  function fakeFetch(okUrls, { throwOn = [] } = {}) {
    const seen = [];
    const fn = async (input, init) => {
      const url = typeof input === 'string' ? input : input.url;
      seen.push({ url, init });
      if (throwOn.includes(url)) throw new TypeError('network error');
      return { ok: okUrls.includes(url), status: okUrls.includes(url) ? 200 : 404, url };
    };
    fn.seen = seen;
    return fn;
  }

  test('uses the local mirror when it responds ok', async () => {
    await quietly(async () => {
      const base = fakeFetch([LOCAL, REMOTE]);
      const f = createMirroredFetch(base, MIRROR);
      const init = { method: 'GET' };
      const res = await f(REMOTE, init);
      assert.equal(res.url, LOCAL);
      assert.deepEqual(base.seen, [{ url: LOCAL, init }]);
    });
  });

  test('falls back to the original URL on 404 or network error', async () => {
    const base404 = fakeFetch([REMOTE]);
    const res = await createMirroredFetch(base404, MIRROR)(REMOTE);
    assert.equal(res.url, REMOTE);
    assert.deepEqual(base404.seen.map((s) => s.url), [LOCAL, REMOTE]);

    const baseErr = fakeFetch([REMOTE], { throwOn: [LOCAL] });
    const res2 = await createMirroredFetch(baseErr, MIRROR)(REMOTE);
    assert.equal(res2.url, REMOTE);
  });

  test('other URLs and Request-like inputs pass through untouched', async () => {
    const base = fakeFetch(['./model/model.json']);
    const f = createMirroredFetch(base, MIRROR);
    await f('./model/model.json');
    assert.deepEqual(base.seen.map((s) => s.url), ['./model/model.json']);

    const base2 = fakeFetch([REMOTE]);
    await quietly(() => createMirroredFetch(base2, MIRROR)({ url: REMOTE }));
    assert.deepEqual(base2.seen.map((s) => s.url), [LOCAL, REMOTE]);
  });

  test('installPosenetMirror is idempotent and needs a prefix', async () => {
    const base = fakeFetch([LOCAL]);
    const target = { fetch: base };
    assert.equal(installPosenetMirror(target, ''), false);
    assert.equal(target.fetch, base);
    assert.equal(installPosenetMirror(target, MIRROR), true);
    const wrapped = target.fetch;
    assert.notEqual(wrapped, base);
    assert.equal(installPosenetMirror(target, MIRROR), true);
    assert.equal(target.fetch, wrapped); // 不重複包
    await quietly(() => target.fetch(REMOTE));
    assert.deepEqual(base.seen.map((s) => s.url), [LOCAL]);
    assert.equal(installPosenetMirror({}, MIRROR), false);
  });
});
