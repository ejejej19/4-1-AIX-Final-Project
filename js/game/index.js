// 遊戲邏輯：狀態機、關卡流程、老闆／同事、計分、結局（不碰 DOM）
// 介面規格見 docs/ARCHITECTURE.md
import { phaseDurationMs, nextPhase } from './stateMachine.js';
import { planNpcVisits } from './npcScheduler.js';
import {
  adoptAction, actionTypeOf, isCaughtByBoss, isSeenByCoworker, decideEnding, createScoreKeeper,
} from './scoring.js';

const DEFAULT_START_KEYS = [' ', 'Enter'];

export function createGame({ bus, config, rng = Math.random } = {}) {
  const emit = (type, payload) => { if (bus) bus.emit(type, payload); };
  const LEVELS = config.LEVELS || [];
  const META = config.ACTION_META;
  const startKeys = config.KEYS?.start || DEFAULT_START_KEYS;

  const scorer = createScoreKeeper(emit);
  let s; // 內部可變狀態

  function freshState() {
    const calibration = {};
    for (const id of Object.keys(META)) calibration[id] = false;
    return {
      phase: 'title',
      elapsedMs: 0,
      durationMs: Infinity,
      levelIndex: -1,
      plans: [],          // 每關的 NPC 造訪排程
      visits: [],         // 目前關卡的排程
      visitIdx: 0,        // 目前（或下一個）造訪
      visitStatus: 'none',// 'none' | 'warning' | 'present'
      penalized: false,   // 本次同事造訪是否已扣分
      currentAction: 'idle',
      actionType: 'idle',
      calibration,
      calibrationHoldMs: {},  // 各動作目前連續穩定偵測的時間
      calibrationDoneMs: 0,   // 全部通過後經過的時間
      caught: false,
      caughtBy: null,
      ending: null,
    };
  }

  function enterPhase(phase, levelIndex) {
    const prevPhase = s.phase;
    if (phase === 'title') {
      // 回到標題 = 全新狀態
      const keepAction = { currentAction: s.currentAction, actionType: s.actionType };
      s = { ...freshState(), ...keepAction };
      scorer.reset();
    } else {
      s.phase = phase;
      s.levelIndex = levelIndex;
      s.elapsedMs = 0;
      s.durationMs = phaseDurationMs(phase, levelIndex, config);
      s.visitStatus = 'none';
      s.penalized = false;
      if (phase === 'level') {
        s.visits = s.plans[levelIndex] || [];
        s.visitIdx = 0;
      } else {
        s.visits = [];
        s.visitIdx = 0;
      }
      if (phase === 'ending') s.ending = decideEnding({ caught: s.caught, score: scorer.score, rules: config.RULES });
    }
    emit('phase:change', { phase: s.phase, prevPhase, levelIndex: s.levelIndex });
    if (phase === 'ending') emit('game:end', { ending: s.ending, score: scorer.score });
  }

  function advancePhase() {
    const next = nextPhase(s.phase, s.levelIndex, LEVELS.length);
    enterPhase(next.phase, next.levelIndex);
  }

  // ---- 關卡中的 NPC 狀態 ----------------------------------------
  const currentVisit = () => s.visits[s.visitIdx] || null;

  /** 依目前時間推進造訪狀態並發事件 */
  function processVisits() {
    const t = s.elapsedMs;
    for (;;) {
      const v = currentVisit();
      if (!v) { s.visitStatus = 'none'; return; }
      if (s.visitStatus === 'none' && t >= v.warnAt) {
        s.visitStatus = 'warning';
        emit('npc:warning', { who: v.who });
      } else if (s.visitStatus === 'warning' && t >= v.enterAt) {
        s.visitStatus = 'present';
        s.penalized = false;
        emit('npc:enter', { who: v.who });
      } else if (s.visitStatus === 'present' && t >= v.leaveAt) {
        emit('npc:leave', { who: v.who });
        s.visitStatus = 'none';
        s.visitIdx += 1;
      } else {
        return;
      }
    }
  }

  function isJudging() {
    const v = currentVisit();
    return !!v && s.visitStatus === 'present'
      && s.elapsedMs >= v.enterAt + config.NPC.graceMs && s.elapsedMs < v.leaveAt;
  }

  /** 判定；回傳 true 代表被抓包並已切到 ending */
  function judge() {
    if (!isJudging()) return false;
    const v = currentVisit();
    if (v.who === 'boss' && isCaughtByBoss(s.actionType, config.RULES)) {
      s.caught = true;
      s.caughtBy = 'boss';
      emit('player:caught', { by: 'boss' });
      enterPhase('ending', s.levelIndex);
      return true;
    }
    if (v.who === 'coworker' && !s.penalized && isSeenByCoworker(s.actionType)) {
      s.penalized = true;
      scorer.penalize(config.RULES.coworkerPenalty, 'coworker');
    }
    return false;
  }

  /** 下一個時間邊界（毫秒，> elapsed），讓大 dt 也能精確處理事件 */
  function nextBoundary() {
    let b = s.durationMs;
    if (s.phase === 'level') {
      const v = currentVisit();
      if (v) {
        for (const x of [v.warnAt, v.enterAt, v.enterAt + config.NPC.graceMs, v.leaveAt]) {
          if (x > s.elapsedMs && x < b) b = x;
        }
      }
    }
    return b;
  }

  function accrue(ms) {
    if (s.phase !== 'level' || ms <= 0) return;
    if (s.actionType === 'slack') {
      scorer.accrue(s.currentAction, META[s.currentAction].pointsPerSecond, ms);
    } else if (s.actionType === 'work' && s.visitStatus === 'present') {
      scorer.accrue('work', config.RULES.workBonusPerSecond, ms);
    }
  }

  /** 處理目前時間點：NPC 轉換 → 判定 → 階段結束；回傳 false 表示這次 update 應停止 */
  function settle() {
    for (;;) {
      if (s.phase === 'level') {
        processVisits();
        if (judge()) return false; // 被抓包：剩餘時間丟棄
      }
      if (s.elapsedMs >= s.durationMs) advancePhase();
      else return true;
    }
  }

  // ---- 使用者動作測試 ----------------------------------------------
  const CAL = {
    actions: ['stretch', 'snack', 'typing', 'phone'],
    holdMs: 1000,
    doneDelayMs: 1500,
    allowSkip: false,
    ...(config.CALIBRATION || {}),
  };
  const calibrationComplete = () => CAL.actions.every((id) => s.calibration[id]);

  /** 每個動作要連續穩定偵測 holdMs 才通過；全部通過後 doneDelayMs 自動進入下一步。
   *  回傳 true 代表已切換階段（這一幀剩下的時間丟棄）。 */
  function updateCalibration(dt, detection) {
    if (dt <= 0) return false; // 暫停中
    const action = detection?.stable ? detection.action : null;
    for (const id of CAL.actions) {
      if (s.calibration[id]) continue;
      s.calibrationHoldMs[id] = id === action ? (s.calibrationHoldMs[id] || 0) + dt : 0;
      if (s.calibrationHoldMs[id] >= CAL.holdMs) {
        s.calibration[id] = true;
        emit('calibration:pass', { action: id, done: CAL.actions.filter((a) => s.calibration[a]).length, total: CAL.actions.length });
      }
    }
    if (!calibrationComplete()) return false;
    s.calibrationDoneMs += dt;
    s.elapsedMs += dt;
    if (s.calibrationDoneMs < CAL.doneDelayMs) return false;
    advancePhase();
    return true;
  }

  // ---- 公開介面 ----------------------------------------------------
  function update(dtMs, detection) {
    s.currentAction = adoptAction(detection, META);
    s.actionType = actionTypeOf(s.currentAction, META);

    let remaining = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
    if (s.phase === 'calibration') {
      updateCalibration(remaining, detection);
      return;
    }
    if (!settle()) return;
    while (remaining > 0) {
      const boundary = nextBoundary();
      const gap = boundary - s.elapsedMs;
      if (remaining >= gap) {
        accrue(gap);
        s.elapsedMs = boundary;
        remaining -= gap;
      } else {
        accrue(remaining);
        s.elapsedMs += remaining;
        remaining = 0;
      }
      if (!settle()) return;
    }
  }

  function getState() {
    const level = s.levelIndex >= 0 ? (LEVELS[s.levelIndex] || null) : null;
    const v = s.visitStatus !== 'none' ? currentVisit() : null;
    const t = s.elapsedMs;
    let npc = { who: null, status: 'none', timeLeftMs: 0, graceLeftMs: 0 };
    if (v && s.visitStatus === 'warning') {
      npc = { who: v.who, status: 'warning', timeLeftMs: Math.max(0, v.enterAt - t), graceLeftMs: 0 };
    } else if (v && s.visitStatus === 'present') {
      npc = {
        who: v.who,
        status: 'present',
        timeLeftMs: Math.max(0, v.leaveAt - t),
        graceLeftMs: Math.max(0, v.enterAt + config.NPC.graceMs - t),
      };
    }
    const durationSec = s.durationMs / 1000;
    return {
      phase: s.phase,
      phaseElapsed: t / 1000,
      phaseDuration: durationSec,
      phaseTimeLeft: Math.max(0, durationSec - t / 1000),
      levelIndex: s.levelIndex,
      level,
      totalLevels: LEVELS.length,
      score: scorer.score,
      currentAction: s.currentAction,
      actionType: s.actionType,
      npc,
      calibration: { ...s.calibration },
      calibrationRequired: [...CAL.actions],
      calibrationProgress: Object.fromEntries(CAL.actions.map((id) => [
        id, s.calibration[id] ? 1 : Math.min(1, (s.calibrationHoldMs[id] || 0) / Math.max(1, CAL.holdMs)),
      ])),
      calibrationComplete: calibrationComplete(),
      caught: s.caught,
      caughtBy: s.caughtBy,
      ending: s.ending,
    };
  }

  function start() {
    const prevPhase = s.phase;
    s = freshState();
    scorer.reset();
    // 一開始就排好所有關卡的 NPC 造訪
    s.plans = LEVELS.map((level) => planNpcVisits({
      npcConfig: config.NPC,
      counts: level.npc,
      durationMs: level.duration * 1000,
      rng,
    }));
    s.phase = prevPhase; // 讓 phase:change 的 prevPhase 正確
    enterPhase('calibration', -1);
  }

  function reset() {
    const wasTitle = s.phase === 'title';
    const prevPhase = s.phase;
    s = freshState();
    scorer.reset();
    if (!wasTitle) emit('phase:change', { phase: 'title', prevPhase, levelIndex: -1 });
  }

  function handleKey(key) {
    if (!startKeys.includes(key)) return false;
    switch (s.phase) {
      case 'title': start(); return true;
      case 'calibration':
        // 預設不能跳過：四個動作都要被偵測到（CALIBRATION.allowSkip 可開啟）
        if (!CAL.allowSkip) return false;
        advancePhase(); return true;
      case 'story':
      case 'levelIntro':
        advancePhase(); return true;
      case 'ending':
        enterPhase('title', -1); return true;
      default:
        return false; // level 中不吃按鍵
    }
  }

  s = freshState();

  return {
    update,
    getState,
    handleKey,
    start,
    reset,
    /** 除錯／測試用：目前關卡的 NPC 排程（複本） */
    getSchedule: () => s.plans.map((p) => p.map((v) => ({ ...v }))),
  };
}
