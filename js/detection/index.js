// =============================================================
// 動作辨識模組入口
//
// createDetector({ video, config, bus, mode }) → {
//   mode,            // getter：實際使用的模式 'model' | 'keyboard'
//   loading,         // getter：auto/model 模式正在載入模型
//   ready,           // Promise<void>
//   update(nowMs),   // 每幀呼叫，不阻塞
//   getDetection(),  // Detection（形狀見 docs/ARCHITECTURE.md）
//   handleKey(key),  // boolean：是否為動作鍵
//   dispose(),
// }
//
// 模式：
//   'keyboard'  只用鍵盤 1/2/3/4/0 模擬（鎖定式）。ready 立即 resolve。
//   'model'     使用 Teachable Machine 模型；載入失敗時 ready reject、
//               畫面維持 idle（鍵盤覆寫仍可用）。
//   'auto'      嘗試載入模型，失敗（沒有 tmPose、model/ 檔案 404…）就改用
//               keyboard 並 bus.emit('detector:mode', { mode: 'keyboard' })。
//               ready 一定 resolve、不會 reject。
//               載入期間 mode 回報 'keyboard'（鍵盤此時可用），loading = true；
//               載入成功後切到 'model' 並 emit('detector:mode', { mode: 'model' })。
//
// model 模式下的鍵盤除錯覆寫：
//   按 1/2/3/4 → 強制 raw 動作為該動作（one-hot，confidence 1），會一直維持；
//   按 0       → 取消覆寫，回到模型辨識。
//   （實作上與鍵盤模式共用同一個 keyboardDetector：鎖定在 idle 以外的動作即為覆寫。）
//
// 兩種模式的 raw 動作都會經過 smoother（SMOOTHING.holdMs），行為一致。
// stable 動作改變時 bus.emit('action:change', { action, prevAction })。
//
// 注意：import 時與 keyboard 模式下都不會碰 window／document（可在 node 測試）。
// =============================================================
import { createSmoother } from './smoother.js';
import { createKeyboardDetector } from './keyboardDetector.js';
import { createTmPoseDetector } from './tmPoseDetector.js';

const VALID_MODES = ['auto', 'model', 'keyboard'];

/**
 * @param {{ video?: HTMLVideoElement, config: object, bus?: { emit: Function }, mode?: string }} options
 */
export function createDetector({ video = null, config, bus = null, mode = 'auto' } = {}) {
  if (!config || !config.ACTION_META || !config.MODEL) {
    throw new Error('createDetector: config with ACTION_META and MODEL is required');
  }

  const requested = VALID_MODES.includes(mode) ? mode : 'auto';
  if (requested !== mode) {
    console.warn(`[detection] unknown mode "${mode}", using "auto"`);
  }

  const actionIds = Object.keys(config.ACTION_META);
  const holdMs = config.SMOOTHING ? config.SMOOTHING.holdMs : 400;

  const keyboard = createKeyboardDetector({ config });
  const smoother = createSmoother({ holdMs });
  let tm = null;           // tmPoseDetector（模型載入成功後才有值）
  let actualMode = requested === 'model' ? 'model' : 'keyboard';
  let loading = requested !== 'keyboard';
  let disposed = false;

  let detection = makeDetection({
    action: 'idle', stable: false, rawAction: 'idle', confidence: 0, probabilities: {}, pose: null,
  });

  function emit(type, payload) {
    if (bus && typeof bus.emit === 'function') bus.emit(type, payload);
  }

  // 保證每個欄位都存在、probabilities 含所有動作 id
  function makeDetection(d) {
    const probabilities = {};
    for (const id of actionIds) {
      const p = d.probabilities ? Number(d.probabilities[id]) : 0;
      probabilities[id] = Number.isFinite(p) ? p : 0;
    }
    const confidence = Number(d.confidence);
    return {
      action: d.action || 'idle',
      stable: !!d.stable,
      rawAction: d.rawAction || 'idle',
      confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : 0,
      probabilities,
      pose: d.pose || null,
    };
  }

  // ---- 模型載入 -------------------------------------------------
  function loadModel() {
    const tmPose = globalThis.tmPose; // 只在 auto/model 模式讀取
    const candidate = createTmPoseDetector({ video, config, tmPose });
    return candidate.load().then(() => {
      if (disposed) { candidate.dispose(); return; }
      tm = candidate;
      actualMode = 'model';
      loading = false;
      keyboard.reset(); // 載入期間按的鍵不要變成卡住的覆寫
      emit('detector:mode', { mode: 'model' });
    });
  }

  let ready;
  if (requested === 'keyboard') {
    ready = Promise.resolve();
    emit('detector:mode', { mode: 'keyboard' });
  } else if (requested === 'model') {
    ready = loadModel().catch((err) => {
      loading = false;
      console.error('[detection] 無法載入 Teachable Machine 模型 / failed to load model (mode=model)', err);
      throw err;
    });
  } else {
    ready = loadModel().catch((err) => {
      loading = false;
      if (disposed) return;
      actualMode = 'keyboard';
      console.warn(
        '[detection] 找不到或無法載入動作辨識模型，改用鍵盤模式（1 伸懶腰／2 偷吃零食／3 打字／4 講電話／0 無動作）。' +
        '請把 Teachable Machine 匯出的檔案放進 model/（見 model/README.md）。\n' +
        'Could not load the pose model, falling back to keyboard mode (keys 1/2/3/4/0). ' +
        'Put the exported Teachable Machine files in model/ (see model/README.md).',
        err && err.message ? `\n(${err.message})` : '',
      );
      emit('detector:mode', { mode: 'keyboard' });
    });
  }

  // ---- 每幀 -----------------------------------------------------
  function currentRaw() {
    const override = keyboard.getRawAction() !== 'idle';
    if (actualMode === 'keyboard' || override) {
      // 鍵盤模式，或 model 模式的除錯覆寫；pose 仍沿用模型的骨架（若有）
      return { ...keyboard.getResult(), pose: tm ? tm.getResult().pose : null };
    }
    if (tm) return tm.getResult();
    // model 模式但模型尚未載入／載入失敗
    return { rawAction: 'idle', confidence: 0, probabilities: {}, pose: null };
  }

  function update(nowMs) {
    if (disposed) return;
    const now = Number.isFinite(nowMs) ? nowMs : 0;
    if (tm) tm.update(now); // 背景辨識，不等待

    const raw = currentRaw();
    const prevAction = detection.action;
    const smoothed = smoother.push(raw.rawAction, now);
    detection = makeDetection({
      action: smoothed.action,
      stable: smoothed.stable,
      rawAction: raw.rawAction,
      confidence: raw.confidence,
      probabilities: raw.probabilities,
      pose: raw.pose,
    });
    if (detection.action !== prevAction) {
      emit('action:change', { action: detection.action, prevAction });
    }
  }

  return {
    get mode() { return actualMode; },
    get loading() { return loading; },
    ready,
    update,
    getDetection() { return detection; },
    handleKey(key) {
      if (disposed) return false;
      return keyboard.handleKey(key);
    },
    dispose() {
      disposed = true;
      if (tm) tm.dispose();
      tm = null;
    },
  };
}
