// =============================================================
// 魚你無關 — 全域設定（所有模組共用的資料契約）
// 調整數值只需要改這個檔案，不需要改邏輯程式。
// =============================================================

// ---- 動作 ---------------------------------------------------
// id 是程式內部使用的名稱；Teachable Machine 的類別名稱透過
// MODEL.labelMap 對應到這些 id。
export const ACTIONS = Object.freeze({
  STRETCH: 'stretch', // 伸懶腰（加分）
  SNACK: 'snack',     // 偷吃零食（加分）
  TYPING: 'typing',   // 打字（工作）
  PHONE: 'phone',     // 講電話（工作）
  IDLE: 'idle',       // 無動作／過渡期
});

// type: 'slack' = 摸魚加分動作, 'work' = 工作動作, 'idle' = 無動作
// hint: 完整動作說明（動作測試畫面）；cue: 精簡版（關卡右下角任務面板）
export const ACTION_META = Object.freeze({
  stretch: { label: '伸懶腰', type: 'slack', hint: '雙手舉過頭', cue: '雙手舉過頭', pointsPerSecond: 10, key: '1' },
  snack:   { label: '偷吃零食', type: 'slack', hint: '手靠近嘴巴', cue: '單手靠近嘴巴', pointsPerSecond: 10, key: '2' },
  typing:  { label: '打字', type: 'work', hint: '雙手平放在前方同一高度，手指有動作', cue: '雙手平放前方、手指動', pointsPerSecond: 0, key: '3' },
  phone:   { label: '講電話', type: 'work', hint: '單手貼在耳邊', cue: '單手貼在耳邊', pointsPerSecond: 0, key: '4' },
  idle:    { label: '無動作', type: 'idle', hint: '自然站好', pointsPerSecond: 0, key: '0' },
});

// ---- 動作辨識 -----------------------------------------------
export const MODEL = Object.freeze({
  // Teachable Machine 匯出（Pose → Tensorflow.js → Download）後放進 /model
  modelUrl: './model/model.json',
  metadataUrl: './model/metadata.json',
  // Teachable Machine 類別名稱 → 動作 id（中英文都可以，沒列到的類別視為 idle）
  labelMap: {
    stretch: 'stretch', '伸懶腰': 'stretch',
    snack: 'snack', '偷吃零食': 'snack', '吃零食': 'snack',
    typing: 'typing', '打字': 'typing',
    phone: 'phone', '講電話': 'phone',
    idle: 'idle', '無動作': 'idle', none: 'idle', 'Class 1': 'idle',
  },
  confidenceThreshold: 0.8, // 低於此機率視為 idle
  predictIntervalMs: 100,   // 多久辨識一次（約 10 FPS）
  // Teachable Machine 錄製時的畫面是「置中裁成正方形 + 左右鏡像」，
  // 辨識時把攝影機影像做同樣處理，結果才會和 TM 的 Preview 一致。
  squareCrop: true,   // 置中裁成正方形再送進 PoseNet
  mirrorInput: true,  // 送進 PoseNet 前先左右翻轉（對應 TM webcam flip=true）
  inputSize: 257,     // 正方形邊長（TM 預設 257）
  // 離線用：npm run vendor 會把 PoseNet 權重下載到這裡；找不到時改連 Google
  posenetMirrorPrefix: 'vendor/posenet/',
});

export const SMOOTHING = Object.freeze({
  holdMs: 400, // 同一動作需連續維持多久才算「穩定」(stable)
});

// ---- 攝影機與畫面 -------------------------------------------
export const VIDEO = Object.freeze({ width: 640, height: 480, mirror: true });
export const CANVAS = Object.freeze({ width: 1280, height: 720 });

// ---- 階段時間（秒）-----------------------------------------
export const TIMING = Object.freeze({
  story: 10,       // 故事背景說明
  ending: 10,      // 結局畫面，結束後自動回到標題
});

// ---- 使用者動作測試 -----------------------------------------
// 沒有時間限制：玩家要把 actions 裡的每個動作都做出來、被正確偵測到，才會進入下一步。
export const CALIBRATION = Object.freeze({
  actions: ['stretch', 'snack', 'typing', 'phone'], // 必須全部通過
  holdMs: 600,        // 每個動作需「連續穩定偵測」多久才算通過（0.6 秒）
  doneDelayMs: 1500,  // 全部通過後停留多久（顯示「全部完成」）再進入故事說明
  allowSkip: false,   // true：可按 Enter／點擊跳過（展示、除錯用）
});

// ---- 老闆／同事 ---------------------------------------------
export const NPC = Object.freeze({
  warningMs: 1500,     // 出現前的預警（腳步聲）時間
  graceMs: 1000,       // 出現後給玩家的反應寬限
  presentMsMin: 2500,  // 停留時間範圍
  presentMsMax: 4000,
  minGapMs: 1500,      // 兩次事件之間至少間隔
  // 20 秒關卡扣掉前後緩衝約 15.5 秒，最多可放 3 次事件
  // （每次至少 warningMs + presentMsMin = 4 秒，加上間隔）
  startBufferMs: 3000, // 關卡開始後多久才可能出現
  endBufferMs: 1500,   // 關卡結束前多久不再出現
});

// ---- 計分與結局 ---------------------------------------------
export const RULES = Object.freeze({
  idleIsSafe: true,              // 老闆在時「無動作」不算摸魚（過渡期不判定抓包）
  workBonusPerSecond: 2,         // 老闆／同事在場時認真工作的小額加分
  coworkerPenalty: 30,           // 被同事看到摸魚扣分（每次出現最多扣一次）
  masterThreshold: 500,          // 摸魚大師門檻（需多人實測後調整）
});

export const ENDINGS = Object.freeze({
  master: { title: '摸魚大師', desc: '成功過關且達到高分門檻。' },
  normal: { title: '普通員工', desc: '成功過關，但積分不足。' },
  fired:  { title: '慘遭開除', desc: '偷懶時被老闆當場抓包。' },
});

// ---- 故事 ---------------------------------------------------
export const STORY = Object.freeze({
  title: '魚你無關',
  lines: [
    '你是一名在辦公室工作的員工，趁老闆不在時偷偷摸魚。',
    '老闆隨時可能突然出現，必須立即假裝認真工作！',
    '完成指定的偷懶動作，累積越高的摸魚積分。',
    '避免被老闆抓包，成功完成所有關卡。',
  ],
});

// ---- 關卡 ---------------------------------------------------
// npc: 該關會出現幾次老闆／同事（時間點由 game/npcScheduler 隨機排定）
export const LEVELS = Object.freeze([
  { id: 'L1', name: 'Level 1｜摸魚新手村', goal: '學習基本偷懶動作，完成指定姿勢累積積分',
    duration: 30, introSeconds: 5, npc: { boss: 0, coworker: 0 } },
  { id: 'L2', name: 'Level 2｜老闆突襲', goal: '老闆突然出現！立即切換成工作動作，避免被抓包',
    duration: 20, introSeconds: 5, npc: { boss: 2, coworker: 0 } },
  { id: 'L3', name: 'Level 3｜同事來了', goal: '同事突然出現提醒，快速反應、假裝認真工作',
    duration: 20, introSeconds: 5, npc: { boss: 0, coworker: 2 } },
  { id: 'L4-1', name: 'Level 4｜終極職場生存戰 第 1 輪', goal: '隨機切換偷懶與工作模式，考驗反應速度',
    duration: 20, introSeconds: 5, npc: { boss: 1, coworker: 1 } },
  { id: 'L4-2', name: 'Level 4｜終極職場生存戰 第 2 輪', goal: '事件變多了，保持警覺！',
    duration: 20, introSeconds: 2, npc: { boss: 2, coworker: 1 } },
  { id: 'L4-3', name: 'Level 4｜終極職場生存戰 第 3 輪', goal: '最後一輪，老闆瘋狂巡邏，撐過去！',
    duration: 20, introSeconds: 2, npc: { boss: 3, coworker: 0 } },
]);

// ---- 按鍵 ---------------------------------------------------
export const KEYS = Object.freeze({
  start: [' ', 'Enter'],  // 標題畫面開始／跳過說明階段
  restart: ['r', 'R'],
  mute: ['m', 'M'],
  debug: ['d', 'D'],      // 顯示除錯資訊
  fullscreen: ['f', 'F'],
  menu: ['Escape'],      // 開關右上角選單（遊戲暫停）
  // 1~4、0 由 detection/keyboardDetector 使用（見 ACTION_META.key）
});

// ---- 素材路徑（檔案不存在時會自動使用佔位圖形／合成音效）----
export const ASSETS = Object.freeze({
  images: {
    office: 'assets/images/office.png',
    boss: 'assets/images/boss.png',
    coworker: 'assets/images/coworker.png',
    endingMaster: 'assets/images/ending-master.png',
    endingNormal: 'assets/images/ending-normal.png',
    endingFired: 'assets/images/ending-fired.png',
  },
  sounds: {
    footsteps: 'assets/sounds/footsteps.mp3',
    caught: 'assets/sounds/caught.mp3',
    score: 'assets/sounds/score.mp3',
    penalty: 'assets/sounds/penalty.mp3',
    levelStart: 'assets/sounds/level-start.mp3',
    endingGood: 'assets/sounds/ending-good.mp3',
    endingBad: 'assets/sounds/ending-bad.mp3',
  },
});

const CONFIG = Object.freeze({
  ACTIONS, ACTION_META, MODEL, SMOOTHING, VIDEO, CANVAS, TIMING, CALIBRATION, NPC, RULES,
  ENDINGS, STORY, LEVELS, KEYS, ASSETS,
});
export default CONFIG;
