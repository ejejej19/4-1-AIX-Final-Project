// =============================================================
// Teachable Machine Pose 動作辨識
//
// 使用 index.html 載入的全域 tmPose（@teachablemachine/pose 0.8.6）。
// tmPose 由呼叫端傳入（index.js 讀 globalThis.tmPose），方便測試替換。
//
// - load()：載入 model/model.json + model/metadata.json，失敗時 reject
// - update(nowMs)：每幀呼叫；依 MODEL.predictIntervalMs 節流，
//   一次只跑一個辨識，辨識在背景 (async) 執行、不阻塞畫面
// - getResult()：最近一次辨識結果 { rawAction, confidence, probabilities, pose }
//
// 為什麼要先畫到 canvas：
//   TM 錄製訓練樣本時用的是 tmPose.Webcam 的畫面——置中裁成正方形、左右鏡像。
//   estimatePose(sample, flip) 的 flip 只翻轉回傳的 keypoints，不會翻轉分類器的
//   輸入，所以必須自己把每幀處理成和訓練時一樣：
//     video ──(squareCrop 置中裁正方形 / 否則整張拉伸成正方形)──(mirrorInput 鏡像)
//           ──► inputSize×inputSize canvas ──► model.estimatePose(canvas, false)
//   回傳的 pose.keypoints 再轉回「未鏡像的影片座標」（見 canvasToVideo）。
// =============================================================

// ---- 影像前處理：裁切與座標轉換（純函式，可測試）------------------

/**
 * 計算要從影片取出的區域（影片原始像素座標）。
 * squareCrop=true：取中央最大正方形；false：取整張影像（畫進正方形時會被拉伸變形）。
 */
export function computeCrop(srcWidth, srcHeight, squareCrop) {
  if (!squareCrop) return { sx: 0, sy: 0, sw: srcWidth, sh: srcHeight };
  const size = Math.min(srcWidth, srcHeight);
  return { sx: (srcWidth - size) / 2, sy: (srcHeight - size) / 2, sw: size, sh: size };
}

/**
 * canvas 座標 → 未鏡像的影片座標。
 * @param {{x:number,y:number}} point  canvas 上的座標（0..inputSize）
 * @param {{ crop, inputSize:number, mirror:boolean, scaleX?:number, scaleY?:number }} t
 *   scaleX/scaleY：影片原始像素 → 輸出座標的比例（例如攝影機實際 1280×720、
 *   但遊戲以 640×480 繪製時為 0.5 / 0.667），預設 1。
 */
export function canvasToVideo(point, { crop, inputSize, mirror, scaleX = 1, scaleY = 1 }) {
  const cx = mirror ? inputSize - point.x : point.x;
  const vx = crop.sx + (cx * crop.sw) / inputSize;
  const vy = crop.sy + (point.y * crop.sh) / inputSize;
  return { x: vx * scaleX, y: vy * scaleY };
}

// ---- 離線 PoseNet 權重 ---------------------------------------------
// tmPose 內建的 PoseNet 會用全域 fetch 從 Google 下載權重。若有設定
// MODEL.posenetMirrorPrefix（npm run vendor 下載到 vendor/posenet/），
// 先試本機鏡像，失敗（非 2xx 或網路錯誤）才改連原始網址。

export const POSENET_REMOTE_PREFIX = 'https://storage.googleapis.com/tfjs-models/savedmodel/posenet/';
const MIRROR_MARK = Symbol.for('yu-ni-wu-guan.posenetMirror');

function requestUrl(input) {
  if (typeof input === 'string') return input;
  if (input && typeof input.url === 'string') return input.url;   // Request
  if (input && typeof input.href === 'string') return input.href; // URL
  return '';
}

/**
 * 回傳包一層的 fetch：POSENET_REMOTE_PREFIX 開頭的網址先試 mirrorPrefix + 其餘路徑。
 * @param {Function} baseFetch 原本的 fetch
 * @param {string} mirrorPrefix 例如 'vendor/posenet/'
 */
export function createMirroredFetch(baseFetch, mirrorPrefix) {
  let announced = false;
  const wrapped = async function mirroredFetch(input, init) {
    const url = requestUrl(input);
    if (mirrorPrefix && url.startsWith(POSENET_REMOTE_PREFIX)) {
      const local = mirrorPrefix + url.slice(POSENET_REMOTE_PREFIX.length);
      try {
        const res = await baseFetch(local, init);
        if (res && res.ok) {
          if (!announced) {
            announced = true;
            console.info(`[detection] 使用本機 PoseNet 權重 / using local PoseNet weights: ${mirrorPrefix}`);
          }
          return res;
        }
      } catch {
        // 本機沒有 → 改連原始網址
      }
    }
    return baseFetch(input, init);
  };
  wrapped[MIRROR_MARK] = true;
  return wrapped;
}

/**
 * 在 target（瀏覽器為 window）上安裝一次 fetch 包裝；重複呼叫不會重複包。
 * @returns {boolean} 是否已安裝（含先前已裝過）
 */
export function installPosenetMirror(target, mirrorPrefix) {
  if (!mirrorPrefix || !target || typeof target.fetch !== 'function') return false;
  if (target.fetch[MIRROR_MARK]) return true;
  target.fetch = createMirroredFetch(target.fetch.bind(target), mirrorPrefix);
  return true;
}

// ---- 類別名稱 → 動作 ------------------------------------------------
/** 類別名稱 → 動作 id（先完全比對，再試 trim／小寫；找不到 → idle） */
export function resolveLabel(className, labelMap, fallback = 'idle') {
  if (className === undefined || className === null) return fallback;
  const name = String(className);
  if (Object.prototype.hasOwnProperty.call(labelMap, name)) return labelMap[name];
  const trimmed = name.trim();
  if (Object.prototype.hasOwnProperty.call(labelMap, trimmed)) return labelMap[trimmed];
  const lower = trimmed.toLowerCase();
  for (const key of Object.keys(labelMap)) {
    if (key.toLowerCase() === lower) return labelMap[key];
  }
  return fallback;
}

/**
 * 把 model.predict() 的輸出轉成動作機率。
 * - 對應到同一個動作的類別機率相加（例如「伸懶腰」與「stretch」兩個類別）
 * - 最高的動作若低於 confidenceThreshold → rawAction = 'idle'
 * - confidence = probabilities[rawAction]
 * - probabilities 一定包含 config.ACTION_META 的每個動作 id
 *
 * @param {Array<{ className: string, probability: number }>} prediction
 * @param {object} config
 */
export function mapPrediction(prediction, config) {
  const actionIds = Object.keys(config.ACTION_META);
  const idle = config.ACTION_META.idle ? 'idle' : actionIds[0];
  const labelMap = config.MODEL.labelMap || {};
  const threshold = Number(config.MODEL.confidenceThreshold) || 0;

  const probabilities = {};
  for (const id of actionIds) probabilities[id] = 0;

  for (const item of prediction || []) {
    if (!item) continue;
    let id = resolveLabel(item.className, labelMap, idle);
    if (!(id in probabilities)) id = idle; // labelMap 指到不存在的動作 id
    const p = Number(item.probability);
    if (Number.isFinite(p) && p > 0) probabilities[id] += p;
  }
  for (const id of actionIds) probabilities[id] = Math.min(1, probabilities[id]);

  let best = idle;
  for (const id of actionIds) {
    if (probabilities[id] > probabilities[best]) best = id;
  }
  const rawAction = probabilities[best] >= threshold ? best : idle;

  return { rawAction, confidence: probabilities[rawAction], probabilities };
}

/**
 * @param {{ video: HTMLVideoElement, config: object, tmPose: object,
 *           createCanvas?: () => HTMLCanvasElement }} options
 *   createCanvas：測試用，預設 document.createElement('canvas')（第一次辨識時才建立）
 */
export function createTmPoseDetector({ video, config, tmPose, createCanvas = null }) {
  const MODEL = config.MODEL;
  const interval = Math.max(0, Number(MODEL.predictIntervalMs) || 0);
  const squareCrop = MODEL.squareCrop !== false;
  const mirror = MODEL.mirrorInput !== false;
  const inputSize = Math.max(1, Math.round(Number(MODEL.inputSize) || 257));

  let model = null;
  let busy = false;       // 正在辨識中（不可同時跑兩個）
  let lastStartMs = -Infinity;
  let disposed = false;
  let errorCount = 0;
  let canvas = null;
  let ctx = null;
  let result = { ...mapPrediction([], config), pose: null };

  async function load() {
    if (!tmPose || typeof tmPose.load !== 'function') {
      throw new Error('tmPose library is not loaded (window.tmPose missing)');
    }
    // 只在瀏覽器安裝（node 測試沒有 window）
    if (typeof window !== 'undefined') installPosenetMirror(window, MODEL.posenetMirrorPrefix);

    model = await tmPose.load(MODEL.modelUrl, MODEL.metadataUrl);
    if (disposed) {
      disposeModel();
      return;
    }
    // 提醒：Teachable Machine 類別名稱沒有對應到動作 id 的會被當成 idle
    const labels = typeof model.getClassLabels === 'function' ? model.getClassLabels() : [];
    const unknown = labels.filter((l) => resolveLabel(l, MODEL.labelMap, null) === null);
    console.info('[detection] model loaded, classes:', labels.join(', '));
    if (unknown.length) {
      console.warn(
        `[detection] 這些類別沒有在 config.MODEL.labelMap 中，會被視為 idle：${unknown.join(', ')}` +
        ` / Unmapped class names (treated as idle): ${unknown.join(', ')}`,
      );
    }
  }

  function ensureCanvas() {
    if (canvas) return;
    canvas = createCanvas ? createCanvas() : document.createElement('canvas');
    canvas.width = inputSize;
    canvas.height = inputSize;
    ctx = canvas.getContext('2d');
  }

  /** 把目前影格畫進正方形 canvas；回傳之後轉換座標需要的參數 */
  function drawFrame() {
    ensureCanvas();
    const srcW = video.videoWidth || video.width || config.VIDEO.width;
    const srcH = video.videoHeight || video.height || config.VIDEO.height;
    const crop = computeCrop(srcW, srcH, squareCrop);
    // 鏡像：x → inputSize - x
    ctx.setTransform(mirror ? -1 : 1, 0, 0, 1, mirror ? inputSize : 0, 0);
    ctx.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, inputSize, inputSize);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // 輸出座標系：影片元素的顯示尺寸（p5 video.size(640,480)），沒有時用 VIDEO 設定
    const outW = video.width || config.VIDEO.width;
    const outH = video.height || config.VIDEO.height;
    return { crop, inputSize, mirror, scaleX: outW / srcW, scaleY: outH / srcH };
  }

  function toPose(pose, transform) {
    if (!pose || !Array.isArray(pose.keypoints)) return null;
    return {
      keypoints: pose.keypoints.map((k) => ({
        part: k.part,
        score: k.score,
        // 契約：影片座標、未鏡像
        position: canvasToVideo(k.position || { x: 0, y: 0 }, transform),
      })),
    };
  }

  async function runPrediction() {
    const m = model;
    try {
      const transform = drawFrame();
      const { pose, posenetOutput } = await m.estimatePose(canvas, false);
      if (disposed) return;
      const prediction = await m.predict(posenetOutput);
      if (disposed) return;
      result = { ...mapPrediction(prediction, config), pose: toPose(pose, transform) };
    } catch (err) {
      errorCount += 1;
      // 避免每 100ms 洗版：前 3 次 + 之後每 50 次記一次
      if (errorCount <= 3 || errorCount % 50 === 0) {
        console.error(`[detection] prediction failed (#${errorCount})`, err);
      }
    } finally {
      busy = false;
    }
  }

  return {
    load,

    /** 每幀呼叫；需要時在背景啟動一次辨識，立即返回 */
    update(nowMs) {
      if (disposed || !model || busy) return;
      if (nowMs - lastStartMs < interval) return;
      if (!video || video.readyState < 2) return; // HAVE_CURRENT_DATA
      busy = true;
      lastStartMs = nowMs;
      runPrediction();
    },

    getResult() {
      return result;
    },

    get loaded() {
      return !!model;
    },

    dispose() {
      disposed = true;
      disposeModel();
      canvas = null;
      ctx = null;
    },
  };

  function disposeModel() {
    try {
      if (model && typeof model.dispose === 'function') model.dispose();
    } catch (err) {
      console.warn('[detection] model dispose failed', err);
    }
    model = null;
  }
}
