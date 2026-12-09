// 老闆／同事出現排程（純函式，不碰 DOM）
//
// 每次造訪 = 預警 warningMs → 在場 presentMs（presentMsMin~Max 隨機）。
// 整段造訪（含預警）都落在 [startBufferMs, durationMs - endBufferMs] 內，
// 兩次造訪之間（上一次離開 → 下一次預警開始）至少間隔 minGapMs。
// 放不下時：先把停留時間往 presentMsMin 壓縮，再不夠就減少次數
// （優先刪掉數量較多的一方，同數量時先刪同事，盡量保留老闆）。

/**
 * @param {object} args
 * @param {object} args.npcConfig   config.NPC
 * @param {{boss?:number, coworker?:number}} args.counts  level.npc
 * @param {number} args.durationMs  關卡長度（毫秒）
 * @param {() => number} [args.rng]
 * @returns {Array<{who:'boss'|'coworker', warnAt:number, enterAt:number, leaveAt:number, presentMs:number}>}
 *          依時間排序，時間為相對關卡開始的毫秒（整數）
 */
export function planNpcVisits({ npcConfig, counts, durationMs, rng = Math.random }) {
  const {
    warningMs = 0, presentMsMin = 0, presentMsMax = presentMsMin,
    minGapMs = 0, startBufferMs = 0, endBufferMs = 0,
  } = npcConfig || {};

  let bosses = Math.max(0, Math.floor(counts?.boss || 0));
  let coworkers = Math.max(0, Math.floor(counts?.coworker || 0));

  const windowStart = startBufferMs;
  const windowEnd = durationMs - endBufferMs;
  const available = windowEnd - windowStart;
  const minLen = warningMs + presentMsMin;
  if (available < minLen || bosses + coworkers === 0) return [];

  // 減少次數直到最短長度也放得下
  const neededAtMin = (n) => n * minLen + Math.max(0, n - 1) * minGapMs;
  while (bosses + coworkers > 0 && neededAtMin(bosses + coworkers) > available) {
    if (coworkers >= bosses && coworkers > 0) coworkers -= 1;
    else bosses -= 1;
  }
  const n = bosses + coworkers;
  if (n === 0) return [];

  // 出場順序隨機（Fisher–Yates）
  const order = [...Array(bosses).fill('boss'), ...Array(coworkers).fill('coworker')];
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }

  // 停留時間
  const span = Math.max(0, presentMsMax - presentMsMin);
  const present = order.map(() => Math.round(presentMsMin + rng() * span));
  const fixed = n * warningMs + (n - 1) * minGapMs;
  let total = fixed + present.reduce((a, b) => a + b, 0);
  if (total > available) {
    // 依比例壓縮超出 presentMsMin 的部分
    const reducible = present.reduce((a, p) => a + (p - presentMsMin), 0);
    const excess = total - available;
    const ratio = reducible > 0 ? Math.min(1, excess / reducible) : 0;
    for (let i = 0; i < n; i += 1) {
      present[i] = Math.max(presentMsMin, Math.floor(present[i] - (present[i] - presentMsMin) * ratio));
    }
    total = fixed + present.reduce((a, b) => a + b, 0);
  }

  // 把剩餘空檔隨機分配到 n+1 個縫隙：n 個 [0, slack] 均勻切點排序後當作偏移
  const slack = Math.max(0, available - total);
  const cuts = order.map(() => Math.floor(rng() * (slack + 1))).sort((a, b) => a - b);

  const visits = [];
  let cursor = windowStart; // 不含 slack 的累積起點
  for (let i = 0; i < n; i += 1) {
    const warnAt = cursor + cuts[i];
    const enterAt = warnAt + warningMs;
    const leaveAt = enterAt + present[i];
    visits.push({ who: order[i], warnAt, enterAt, leaveAt, presentMs: present[i] });
    cursor += warningMs + present[i] + minGapMs;
  }
  return visits;
}
