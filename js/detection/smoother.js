// =============================================================
// 動作平滑化（純邏輯，不碰 DOM，可在 node 測試）
//
// 每幀把「未平滑的動作」(raw action) 推進來，回傳穩定後的結果。
//
// 名詞：
//   candidate  目前正在被維持的 raw 動作（raw 一改變就換人，並重新計時）
//   action     已確認的穩定動作。只有當 candidate 連續維持 ≥ holdMs，
//              action 才會改成 candidate。初始為 'idle'（尚未確認）。
//   stable     action 已經被「維持 holdMs」確認過，而且玩家現在仍在做它
//              （candidate === action）。
//
// 時間軸範例（holdMs = 400）：
//   t=0    raw=stretch → candidate=stretch, action=idle,    stable=false
//   t=400  raw=stretch → 維持滿 400ms → action=stretch,     stable=true
//   t=500  raw=typing  → candidate=typing, action=stretch,  stable=false（過渡中）
//   t=600  raw=stretch → candidate=stretch（又回到 action） → stable=true
//          （action 早已確認過，短暫雜訊不需要重新計時）
//   t=700  raw=typing  → candidate=typing 重新計時
//   t=1100 raw=typing  → action=typing, stable=true
// =============================================================

/**
 * @param {{ holdMs?: number, initialAction?: string }} [options]
 * @returns {{
 *   push(rawAction: string, nowMs: number): { action: string, stable: boolean, candidate: string },
 *   peek(): { action: string, stable: boolean, candidate: string },
 *   reset(): void,
 * }}
 */
export function createSmoother({ holdMs = 400, initialAction = 'idle' } = {}) {
  const hold = Math.max(0, Number(holdMs) || 0);

  let action;        // 已確認的穩定動作
  let confirmed;     // action 是否曾被維持 holdMs 確認過（初始預設值不算）
  let candidate;     // 目前被維持中的 raw 動作
  let candidateSince; // candidate 開始的時間（ms）

  function reset() {
    action = initialAction;
    confirmed = false;
    candidate = initialAction;
    candidateSince = null; // null：還沒收到任何 raw，下一次 push 開始計時
  }

  function snapshot() {
    return { action, stable: confirmed && candidate === action, candidate };
  }

  function push(rawAction, nowMs) {
    const raw = rawAction || initialAction;
    const now = Number.isFinite(nowMs) ? nowMs : 0;

    if (candidateSince === null || raw !== candidate) {
      candidate = raw;
      candidateSince = now;
    }

    // 時間倒退（例如外部重設時鐘）時視為剛開始維持
    if (now < candidateSince) candidateSince = now;

    const needsConfirm = candidate !== action || !confirmed;
    if (needsConfirm && now - candidateSince >= hold) {
      action = candidate;
      confirmed = true;
    }

    return snapshot();
  }

  reset();
  return { push, peek: snapshot, reset };
}
