// 計分、扣分、抓包判定、結局判定（純邏輯，不碰 DOM）

/** 遊戲採用的動作：只有 stable 且是已知動作才算數，其餘視為 idle */
export function adoptAction(detection, actionMeta) {
  if (detection && detection.stable && actionMeta[detection.action]) return detection.action;
  return 'idle';
}

export function actionTypeOf(action, actionMeta) {
  return actionMeta[action]?.type || 'idle';
}

/** 老闆判定：slack 一定抓；idle 依 RULES.idleIsSafe */
export function isCaughtByBoss(actionType, rules) {
  if (actionType === 'slack') return true;
  if (actionType === 'idle' && rules.idleIsSafe === false) return true;
  return false;
}

/** 同事判定：只有 slack 會被扣分 */
export function isSeenByCoworker(actionType) {
  return actionType === 'slack';
}

export function decideEnding({ caught, score, rules }) {
  if (caught) return 'fired';
  if (score >= rules.masterThreshold) return 'master';
  return 'normal';
}

/**
 * 分數管理：內部保留小數，對外只給整數。
 * score:add 依 reason 分桶，每累積滿 1 秒才發一次事件（避免每幀發送）。
 */
export function createScoreKeeper(emit) {
  let exact = 0;
  let buckets = new Map(); // reason → { points, ms }

  const score = () => Math.floor(exact + 1e-6);

  return {
    get score() { return score(); },

    /** 持續加分：rate 分／秒，持續 ms 毫秒 */
    accrue(reason, ratePerSecond, ms) {
      if (!(ratePerSecond > 0) || !(ms > 0)) return;
      const pts = (ratePerSecond * ms) / 1000;
      exact += pts;
      const b = buckets.get(reason) || { points: 0, ms: 0 };
      b.points += pts;
      b.ms += ms;
      if (b.ms >= 1000 - 1e-6) {
        const amount = Math.floor(b.points + 1e-6);
        b.points -= amount;
        b.ms = b.ms >= 1000 ? b.ms % 1000 : 0; // 保留零頭，讓發送節奏維持每秒一次
        if (amount > 0) emit('score:add', { amount, total: score(), reason });
      }
      buckets.set(reason, b);
    },

    /** 一次性扣分，分數不低於 0；回傳實際扣掉的整數分 */
    penalize(amount, reason) {
      const before = score();
      exact = Math.max(0, exact - amount);
      const deducted = before - score();
      emit('score:penalty', { amount: deducted, total: score(), reason });
      return deducted;
    },

    reset() {
      exact = 0;
      buckets = new Map();
    },
  };
}
