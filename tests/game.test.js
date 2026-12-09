// 遊戲邏輯單元測試：node --test tests/game.test.js
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import CONFIG from '../js/config.js';
import { EventBus } from '../js/events.js';
import { createGame } from '../js/game/index.js';
import { planNpcVisits } from '../js/game/npcScheduler.js';

// ---- helpers ------------------------------------------------------
function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fakeBus() {
  const bus = new EventBus();
  const events = [];
  const orig = bus.emit.bind(bus);
  bus.emit = (type, payload = {}) => { events.push({ type, payload }); orig(type, payload); };
  bus.events = events;
  bus.of = (type) => events.filter((e) => e.type === type).map((e) => e.payload);
  return bus;
}

const det = (action, stable = true) => ({
  action, stable, rawAction: action, confidence: 1, probabilities: { [action]: 1 }, pose: null,
});

/** 短時間設定，方便測試 */
function makeConfig({ levels, rules = {}, npc = {}, timing = {} } = {}) {
  return {
    ...CONFIG,
    TIMING: { calibration: 1, story: 1, ending: 1, ...timing },
    RULES: { ...CONFIG.RULES, ...rules },
    NPC: { ...CONFIG.NPC, ...npc },
    LEVELS: levels || [
      { id: 'T1', name: 't1', goal: '', duration: 3, introSeconds: 1, npc: { boss: 0, coworker: 0 } },
    ],
  };
}

/** 以固定步長推進 ms 毫秒；detFn 可以是 detection 或 (gameState) => detection */
function run(game, ms, detFn, step = 16) {
  let left = ms;
  while (left > 0) {
    const dt = Math.min(step, left);
    const d = typeof detFn === 'function' ? detFn(game.getState()) : detFn;
    game.update(dt, d);
    left -= dt;
  }
}

/** 推進直到 predicate 成立（或超時） */
function runUntil(game, predicate, detFn, step = 16, maxMs = 600000) {
  let t = 0;
  while (!predicate(game.getState()) && t < maxMs) {
    const d = typeof detFn === 'function' ? detFn(game.getState()) : detFn;
    game.update(step, d);
    t += step;
  }
  assert.ok(predicate(game.getState()), 'runUntil timed out');
}

function skipToLevel(game, idle = det('idle')) {
  runUntil(game, (st) => st.phase === 'level', idle);
}

/** 依序做出動作測試要求的四個動作，並等「全部完成」的停留時間結束 */
function passCalibration(game, cal = CONFIG.CALIBRATION) {
  assert.equal(game.getState().phase, 'calibration');
  const steps = (ms) => Math.ceil(ms / 16) * 16 + 32; // 保持 16ms 對齊
  for (const id of cal.actions) run(game, steps(cal.holdMs), det(id));
  run(game, steps(cal.doneDelayMs), det('idle'));
  assert.notEqual(game.getState().phase, 'calibration');
}

/** start() 並通過動作測試 */
function startGame(game) {
  game.start();
  passCalibration(game);
}

// ---- scheduler ----------------------------------------------------
describe('npcScheduler', () => {
  const N = CONFIG.NPC;

  function checkVisits(visits, durationMs, npcCfg = N) {
    let prevLeave = -Infinity;
    for (const v of visits) {
      assert.ok(v.warnAt >= npcCfg.startBufferMs, 'starts after startBuffer');
      assert.ok(v.leaveAt <= durationMs - npcCfg.endBufferMs, 'ends before endBuffer');
      assert.equal(v.enterAt - v.warnAt, npcCfg.warningMs);
      assert.ok(v.leaveAt - v.enterAt >= npcCfg.presentMsMin);
      assert.ok(v.leaveAt - v.enterAt <= npcCfg.presentMsMax);
      assert.ok(v.warnAt - prevLeave >= npcCfg.minGapMs, 'gap respected / no overlap');
      prevLeave = v.leaveAt;
    }
  }

  test('all config levels, many seeds: bounds, gaps, counts', () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const rng = seededRng(seed);
      for (const level of CONFIG.LEVELS) {
        const durationMs = level.duration * 1000;
        const visits = planNpcVisits({ npcConfig: N, counts: level.npc, durationMs, rng });
        checkVisits(visits, durationMs);
        const boss = visits.filter((v) => v.who === 'boss').length;
        const cw = visits.filter((v) => v.who === 'coworker').length;
        assert.ok(boss <= level.npc.boss && cw <= level.npc.coworker);
      }
    }
  });

  test('places the full requested count when it fits', () => {
    for (let seed = 1; seed <= 100; seed += 1) {
      const visits = planNpcVisits({ npcConfig: N, counts: { boss: 2, coworker: 0 }, durationMs: 20000, rng: seededRng(seed) });
      assert.equal(visits.length, 2);
      assert.ok(visits.every((v) => v.who === 'boss'));
    }
  });

  test('over-full request: places as many as fit, keeps boss', () => {
    // 依目前 NPC 設定計算 20s 關卡最多放得下幾次；要求 3 老闆 + 3 同事（一定超過）
    const windowMs = 20000 - N.startBufferMs - N.endBufferMs;
    const minVisit = N.warningMs + N.presentMsMin;
    const capacity = Math.floor((windowMs + N.minGapMs) / (minVisit + N.minGapMs));
    const visits = planNpcVisits({ npcConfig: N, counts: { boss: 3, coworker: 3 }, durationMs: 20000, rng: seededRng(7) });
    assert.ok(capacity < 6);
    assert.equal(visits.length, capacity);
    assert.ok(visits.some((v) => v.who === 'boss'));
    checkVisits(visits, 20000);
  });

  test('tight fit compresses present time to the minimum', () => {
    const cfg = { ...N, presentMsMin: 3000, presentMsMax: 5000 };
    // 可用 = 20000-3000-1500 = 15500；3 次最短需要 3*4500+2*2000 = 17500 → 只能 2 次
    // 用剛好 2 次最短的空間：2*4500 + 2000 = 11000
    const durationMs = 11000 + cfg.startBufferMs + cfg.endBufferMs;
    for (let seed = 1; seed <= 50; seed += 1) {
      const visits = planNpcVisits({ npcConfig: cfg, counts: { boss: 1, coworker: 1 }, durationMs, rng: seededRng(seed) });
      assert.equal(visits.length, 2);
      checkVisits(visits, durationMs, cfg);
    }
  });

  test('empty when nothing requested or window too small', () => {
    assert.deepEqual(planNpcVisits({ npcConfig: N, counts: { boss: 0, coworker: 0 }, durationMs: 20000 }), []);
    assert.deepEqual(planNpcVisits({ npcConfig: N, counts: { boss: 3, coworker: 0 }, durationMs: 5000 }), []);
  });

  test('deterministic for the same seed', () => {
    const a = planNpcVisits({ npcConfig: N, counts: { boss: 1, coworker: 1 }, durationMs: 20000, rng: seededRng(42) });
    const b = planNpcVisits({ npcConfig: N, counts: { boss: 1, coworker: 1 }, durationMs: 20000, rng: seededRng(42) });
    assert.deepEqual(a, b);
  });
});

// ---- game flow ----------------------------------------------------
describe('createGame', () => {
  test('initial state shape has no undefined fields', () => {
    const game = createGame({ bus: fakeBus(), config: CONFIG });
    const st = game.getState();
    for (const [k, v] of Object.entries(st)) assert.notEqual(v, undefined, k);
    for (const [k, v] of Object.entries(st.npc)) assert.notEqual(v, undefined, `npc.${k}`);
    assert.equal(st.phase, 'title');
    assert.equal(st.phaseDuration, Infinity);
    assert.equal(st.levelIndex, -1);
    assert.equal(st.level, null);
    assert.equal(st.totalLevels, CONFIG.LEVELS.length);
    assert.equal(st.score, 0);
    assert.deepEqual(st.npc, { who: null, status: 'none', timeLeftMs: 0, graceLeftMs: 0 });
    assert.deepEqual(Object.keys(st.calibration).sort(), Object.keys(CONFIG.ACTION_META).sort());
    assert.equal(st.ending, null);
    // 標題畫面不會自己開始
    game.update(60000, det('stretch'));
    assert.equal(game.getState().phase, 'title');
  });

  test('happy path with real config: full flow, ending normal, then back to title', () => {
    const bus = fakeBus();
    const game = createGame({ bus, config: CONFIG, rng: seededRng(1) });
    startGame(game);
    // 整場都工作（typing）：不會被抓、分數只有 work bonus
    runUntil(game, (st) => st.phase === 'ending', det('typing'), 33);
    const st = game.getState();
    assert.equal(st.ending, 'normal');
    assert.equal(st.caught, false);
    assert.ok(st.score > 0, 'work bonus earned while NPC present');
    const phases = bus.of('phase:change').map((p) => `${p.phase}:${p.levelIndex}`);
    const expected = ['calibration:-1', 'story:-1'];
    CONFIG.LEVELS.forEach((_, i) => expected.push(`levelIntro:${i}`, `level:${i}`));
    expected.push(`ending:${CONFIG.LEVELS.length - 1}`);
    assert.deepEqual(phases, expected);
    assert.deepEqual(bus.of('game:end'), [{ ending: 'normal', score: st.score }]);

    // 每個排程的造訪都有 warning/enter/leave
    const totalVisits = game.getSchedule().reduce((a, p) => a + p.length, 0);
    assert.ok(totalVisits > 0);
    assert.equal(bus.of('npc:warning').length, totalVisits);
    assert.equal(bus.of('npc:enter').length, totalVisits);
    assert.equal(bus.of('npc:leave').length, totalVisits);

    // ending 結束後自動回標題，且狀態重置
    run(game, CONFIG.TIMING.ending * 1000 + 50, det('typing'));
    const t = game.getState();
    assert.equal(t.phase, 'title');
    assert.equal(t.score, 0);
    assert.equal(t.ending, null);
  });

  test('master ending: slack with NPC-aware switching on real config', () => {
    const bus = fakeBus();
    const game = createGame({ bus, config: CONFIG, rng: seededRng(3) });
    startGame(game);
    // 聰明玩家：NPC 預警或在場就打字，否則伸懶腰
    const smart = (st) => (st.npc.status === 'none' ? det('stretch') : det('typing'));
    runUntil(game, (st) => st.phase === 'ending', smart, 33);
    const st = game.getState();
    assert.equal(st.caught, false);
    assert.ok(st.score >= CONFIG.RULES.masterThreshold, `score ${st.score}`);
    assert.equal(st.ending, 'master');
    assert.equal(bus.of('score:penalty').length, 0);
  });

  test('slack scoring: integer score, score:add about once per second', () => {
    const bus = fakeBus();
    const game = createGame({ bus, config: makeConfig({ levels: [
      { id: 'T', name: 't', goal: '', duration: 10, introSeconds: 0, npc: { boss: 0, coworker: 0 } },
    ] }) });
    startGame(game);
    skipToLevel(game);
    run(game, 5000, det('snack'), 16);
    const st = game.getState();
    assert.equal(st.score, 50);
    assert.ok(Number.isInteger(st.score));
    const adds = bus.of('score:add');
    assert.ok(adds.length >= 4 && adds.length <= 5, `adds=${adds.length}`);
    assert.ok(adds.every((a) => a.reason === 'snack' && a.amount > 0));
    assert.equal(adds.at(-1).total, st.score);
  });

  test('unstable detection does not score', () => {
    const game = createGame({ bus: fakeBus(), config: makeConfig() });
    startGame(game);
    skipToLevel(game);
    run(game, 2000, det('stretch', false));
    assert.equal(game.getState().score, 0);
    assert.equal(game.getState().currentAction, 'idle');
  });

  test('no scoring outside level phase', () => {
    const game = createGame({ bus: fakeBus(), config: makeConfig() });
    startGame(game);
    run(game, 1500, det('stretch')); // calibration + part of story
    assert.equal(game.getState().score, 0);
  });

  // 單一 NPC 的關卡
  const oneNpc = (who, rules) => makeConfig({
    rules,
    levels: [{ id: 'N', name: 'n', goal: '', duration: 12, introSeconds: 0, npc: { boss: who === 'boss' ? 1 : 0, coworker: who === 'coworker' ? 1 : 0 } }],
  });

  test('boss catches slacking after grace → fired ending', () => {
    const bus = fakeBus();
    const config = oneNpc('boss');
    const game = createGame({ bus, config, rng: seededRng(5) });
    startGame(game);
    skipToLevel(game);
    const [visit] = game.getSchedule()[0];
    assert.equal(visit.who, 'boss');
    let caughtAt = null;
    bus.on('player:caught', () => { caughtAt = game.getState(); });
    let levelMs = 0;
    runUntil(game, (st) => st.phase !== 'level', (st) => { levelMs = st.phaseElapsed * 1000; return det('stretch'); }, 10);
    const st = game.getState();
    assert.equal(st.phase, 'ending');
    assert.equal(st.ending, 'fired');
    assert.equal(st.caught, true);
    assert.equal(st.caughtBy, 'boss');
    assert.deepEqual(bus.of('player:caught'), [{ by: 'boss' }]);
    assert.equal(bus.of('game:end')[0].ending, 'fired');
    // 抓包發生在寬限結束的那一刻（不早於）
    assert.ok(levelMs + 10 >= visit.enterAt + config.NPC.graceMs, 'not before grace end');
    assert.ok(levelMs <= visit.enterAt + config.NPC.graceMs + 10, 'right at grace end');
    assert.ok(caughtAt);
    // 事件順序
    const order = bus.events.map((e) => e.type).filter((t) => t.startsWith('npc:') || t === 'player:caught' || t === 'game:end');
    assert.deepEqual(order, ['npc:warning', 'npc:enter', 'player:caught', 'game:end']);
  });

  test('caught even with one huge dt step', () => {
    const game = createGame({ bus: fakeBus(), config: oneNpc('boss'), rng: seededRng(5) });
    startGame(game);
    skipToLevel(game);
    game.update(60000, det('stretch'));
    assert.equal(game.getState().ending, 'fired');
  });

  test('grace period respected: switch to work during grace → safe + work bonus', () => {
    const bus = fakeBus();
    const config = oneNpc('boss');
    const game = createGame({ bus, config, rng: seededRng(9) });
    startGame(game);
    skipToLevel(game);
    const [visit] = game.getSchedule()[0];
    const switchAt = visit.enterAt + config.NPC.graceMs - 50; // 寬限快結束才換
    const player = (st) => (st.phaseElapsed * 1000 < switchAt || st.npc.status === 'none' && st.phaseElapsed * 1000 > visit.leaveAt
      ? det('stretch') : det('typing'));
    // 檢查寬限中 state.npc
    runUntil(game, (st) => st.npc.status === 'present', player, 10);
    const p = game.getState().npc;
    assert.equal(p.who, 'boss');
    assert.ok(p.graceLeftMs > 0 && p.graceLeftMs <= config.NPC.graceMs);
    runUntil(game, (st) => st.phase !== 'level', player, 10);
    const st = game.getState();
    assert.equal(st.caught, false);
    assert.equal(st.ending === 'fired', false);
    assert.ok(bus.of('score:add').some((a) => a.reason === 'work'));
    assert.equal(bus.of('npc:leave').length, 1);
  });

  test('idle is safe when idleIsSafe=true, caught when false', () => {
    for (const idleIsSafe of [true, false]) {
      const game = createGame({ bus: fakeBus(), config: oneNpc('boss', { idleIsSafe }), rng: seededRng(11) });
      startGame(game);
      skipToLevel(game);
      runUntil(game, (st) => st.phase !== 'level', det('idle'));
      assert.equal(game.getState().ending, idleIsSafe ? 'normal' : 'fired');
    }
  });

  test('unstable slack in front of boss counts as idle (safe)', () => {
    const game = createGame({ bus: fakeBus(), config: oneNpc('boss'), rng: seededRng(11) });
    startGame(game);
    skipToLevel(game);
    runUntil(game, (st) => st.phase !== 'level', det('stretch', false));
    assert.equal(game.getState().caught, false);
  });

  test('coworker penalty applied once per visit, score floors at 0', () => {
    const bus = fakeBus();
    const config = makeConfig({
      levels: [{ id: 'C', name: 'c', goal: '', duration: 20, introSeconds: 0, npc: { boss: 0, coworker: 2 } }],
    });
    const game = createGame({ bus, config, rng: seededRng(13) });
    startGame(game);
    skipToLevel(game);
    assert.equal(game.getSchedule()[0].length, 2);
    runUntil(game, (st) => st.phase !== 'level', det('stretch'), 16);
    const pens = bus.of('score:penalty');
    assert.equal(pens.length, 2, 'once per visit');
    assert.ok(pens.every((p) => p.reason === 'coworker' && p.amount === config.RULES.coworkerPenalty));
    assert.equal(game.getState().caught, false);
    // 20s × 10 分 − 2 × 30（±1：16ms 步長與階段邊界不一定對齊）
    assert.ok(Math.abs(game.getState().score - (200 - 60)) <= 1, `score ${game.getState().score}`);

    // 分數不會小於 0：扣分大於現有分數 → 歸零，amount 為實際扣掉的分數
    const bus2 = fakeBus();
    const game2 = createGame({ bus: bus2, config: makeConfig({
      rules: { coworkerPenalty: 1000 },
      levels: [{ id: 'C', name: 'c', goal: '', duration: 20, introSeconds: 0, npc: { boss: 0, coworker: 1 } }],
    }), rng: seededRng(13) });
    startGame(game2);
    skipToLevel(game2);
    let before = null;
    runUntil(game2, (st) => {
      if (st.npc.status === 'present' && st.npc.graceLeftMs > 0) before = st.score;
      return st.phase !== 'level';
    }, det('stretch'));
    const [pen] = bus2.of('score:penalty');
    assert.equal(bus2.of('score:penalty').length, 1);
    assert.equal(pen.total, 0);
    assert.ok(pen.amount > 0 && pen.amount < 1000 && pen.amount >= before);
    assert.ok(game2.getState().score >= 0);
  });

  test('coworker: slack only during grace → no penalty', () => {
    const bus = fakeBus();
    const config = oneNpc('coworker');
    const game = createGame({ bus, config, rng: seededRng(17) });
    startGame(game);
    skipToLevel(game);
    const [visit] = game.getSchedule()[0];
    const player = (st) => {
      const t = st.phaseElapsed * 1000;
      return t >= visit.enterAt + config.NPC.graceMs - 50 && t < visit.leaveAt ? det('phone') : det('snack');
    };
    runUntil(game, (st) => st.phase !== 'level', player, 10);
    assert.equal(bus.of('score:penalty').length, 0);
  });

  test('calibration: each required action must be stably held for holdMs', () => {
    const bus = fakeBus();
    const game = createGame({ bus, config: makeConfig() });
    const cal = CONFIG.CALIBRATION;
    game.start();
    // 沒有時間限制：一直不動就一直停在動作測試
    run(game, 60000, det('idle'));
    assert.equal(game.getState().phase, 'calibration');
    assert.equal(game.getState().phaseDuration, Infinity);

    // 不穩定的偵測不算
    run(game, cal.holdMs * 2, det('stretch', false));
    assert.equal(game.getState().calibration.stretch, false);

    // 維持不夠久就換動作 → 進度歸零
    run(game, cal.holdMs / 2, det('stretch'));
    const half = game.getState().calibrationProgress.stretch;
    assert.ok(half > 0.4 && half < 0.6, `progress ${half}`);
    run(game, 32, det('typing'));
    assert.equal(game.getState().calibrationProgress.stretch, 0);

    // 暫停（dt = 0）不會累積
    game.update(0, det('stretch'));
    game.update(0, det('stretch'));
    assert.equal(game.getState().calibrationProgress.stretch, 0);

    // 維持滿 holdMs → 通過，並發出 calibration:pass
    run(game, cal.holdMs + 32, det('stretch'));
    let st = game.getState();
    assert.equal(st.calibration.stretch, true);
    assert.equal(st.calibrationProgress.stretch, 1);
    assert.equal(st.calibrationComplete, false);
    assert.deepEqual(bus.of('calibration:pass')[0], { action: 'stretch', done: 1, total: cal.actions.length });

    // 已通過的動作不會被取消
    run(game, 500, det('idle'));
    assert.equal(game.getState().calibration.stretch, true);

    // 做完其他三個 → complete，但先停留 doneDelayMs
    for (const id of ['snack', 'typing', 'phone']) run(game, cal.holdMs + 32, det(id));
    st = game.getState();
    assert.equal(st.calibrationComplete, true);
    assert.equal(st.phase, 'calibration');
    assert.deepEqual(st.calibrationRequired, cal.actions);
    run(game, cal.doneDelayMs + 32, det('idle'));
    assert.equal(game.getState().phase, 'story');
    assert.equal(bus.of('calibration:pass').length, cal.actions.length);
    assert.equal(game.getState().score, 0);
  });

  test('calibration cannot be skipped unless allowSkip', () => {
    const game = createGame({ bus: fakeBus(), config: makeConfig() });
    game.start();
    assert.equal(game.handleKey('Enter'), false);
    assert.equal(game.handleKey(' '), false);
    assert.equal(game.getState().phase, 'calibration');

    const skippable = createGame({ bus: fakeBus(), config: { ...makeConfig(), CALIBRATION: { ...CONFIG.CALIBRATION, allowSkip: true } } });
    skippable.start();
    assert.equal(skippable.handleKey('Enter'), true);
    assert.equal(skippable.getState().phase, 'story');
  });

  test('key handling', () => {
    const bus = fakeBus();
    const game = createGame({ bus, config: makeConfig() });
    assert.equal(game.handleKey('1'), false);
    assert.equal(game.handleKey('0'), false);
    assert.equal(game.getState().phase, 'title');
    assert.equal(game.handleKey(' '), true);
    assert.equal(game.getState().phase, 'calibration');
    assert.equal(game.handleKey('3'), false);
    assert.equal(game.handleKey('Enter'), false, 'calibration cannot be skipped');
    passCalibration(game);
    assert.equal(game.getState().phase, 'story');
    assert.equal(game.handleKey(' '), true);
    assert.equal(game.getState().phase, 'levelIntro');
    assert.equal(game.handleKey('Enter'), true);
    assert.equal(game.getState().phase, 'level');
    assert.equal(game.handleKey('Enter'), false, 'level does not consume');
    assert.equal(game.handleKey('2'), false);
    assert.equal(game.getState().phase, 'level');
    runUntil(game, (st) => st.phase === 'ending', det('idle'));
    assert.equal(game.handleKey('4'), false);
    assert.equal(game.handleKey('Enter'), true);
    assert.equal(game.getState().phase, 'title');
    const changes = bus.of('phase:change');
    assert.deepEqual(changes[0], { phase: 'calibration', prevPhase: 'title', levelIndex: -1 });
    assert.deepEqual(changes.at(-1), { phase: 'title', prevPhase: 'ending', levelIndex: -1 });
  });

  test('reset returns to title with fresh state; start re-plans', () => {
    const bus = fakeBus();
    const game = createGame({ bus, config: CONFIG, rng: seededRng(21) });
    startGame(game);
    skipToLevel(game);
    run(game, 2000, det('stretch'));
    assert.ok(game.getState().score > 0);
    const plan1 = game.getSchedule();
    game.reset();
    const st = game.getState();
    assert.equal(st.phase, 'title');
    assert.equal(st.score, 0);
    assert.equal(st.levelIndex, -1);
    assert.equal(st.caught, false);
    assert.ok(Object.values(st.calibration).every((v) => v === false));
    assert.equal(bus.of('phase:change').at(-1).phase, 'title');
    game.start();
    assert.equal(game.getState().phase, 'calibration');
    assert.notDeepEqual(game.getSchedule(), plan1);
  });

  test('getState returns a fresh copy', () => {
    const game = createGame({ bus: fakeBus(), config: CONFIG });
    const a = game.getState();
    a.calibration.stretch = true;
    a.npc.status = 'present';
    const b = game.getState();
    assert.equal(b.calibration.stretch, false);
    assert.equal(b.npc.status, 'none');
  });

  test('one huge update runs the whole game in order', () => {
    const bus = fakeBus();
    const game = createGame({ bus, config: CONFIG, rng: seededRng(4) });
    startGame(game);
    const n = game.getSchedule().reduce((a, p) => a + p.length, 0); // 回標題後排程會清空，先記下
    game.update(10 * 60 * 1000, det('typing'));
    assert.equal(game.getState().phase, 'title');
    const phases = bus.of('phase:change').map((p) => p.phase);
    assert.equal(phases.at(-1), 'title');
    assert.equal(phases.at(-2), 'ending');
    assert.equal(bus.of('game:end')[0].ending, 'normal');
    assert.ok(n > 0);
    assert.equal(bus.of('npc:leave').length, n);
  });
});
