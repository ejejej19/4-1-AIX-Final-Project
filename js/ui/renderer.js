// 畫面繪製：依 state.phase 畫各階段，疊加特效、靜音圖示、除錯資訊
import {
  C, FONT_STACK, TYPE_COLOR, TYPE_SOFT, fillC, strokeC, panel, chip, fitTextSize, drawWrapped, countdownRing, bar, fishIcon,
} from './theme.js';
import { buildOfficeLayers, drawEndingArt, drawBoss, drawCoworker } from './placeholders.js';
import { createEffects } from './effects.js';
import { createVideoPanel } from './video.js';
import { createLevelView, splitLevelName, LEVEL_LAYOUT } from './level.js';
import { drawPoseIcon } from './poseIcons.js';

const CHECK_IDS = ['stretch', 'snack', 'typing', 'phone'];
const ENDING_BG = { master: [255, 206, 92], normal: [140, 186, 245], fired: [110, 28, 40] };
const ENDING_IMG = { master: 'endingMaster', normal: 'endingNormal', fired: 'endingFired' };

export function createRenderer({ p, config, bus, assets }) {
  const W = config.CANVAS?.width || 1280;
  const H = config.CANVAS?.height || 720;
  const meta = config.ACTION_META || {};
  const safeAssets = assets || { images: {}, isLoaded: () => false };
  p.textFont(FONT_STACK);

  let layers = null; // 辦公室佔位圖，第一次用到才畫
  let seaBg = null;
  const ctx = {
    p,
    config,
    assets: safeAssets,
    videoPanel: createVideoPanel(p, config),
    officeLayers() {
      if (!layers) layers = buildOfficeLayers(p, W, H);
      return layers;
    },
  };
  const levelView = createLevelView(ctx);
  const cam = LEVEL_LAYOUT.cam;
  const effects = createEffects({
    p,
    bus,
    anchors: {
      scoreAdd: () => ({ x: cam.x + cam.w / 2, y: cam.y + cam.h / 2 }),
      penalty: () => ({ x: W - 150, y: 190 }),
    },
  });

  // ---- 共用 -----------------------------------------------
  function text(str, x, y, size, color = C.ink, { h = p.LEFT, v = p.CENTER, bold = true, a = 255 } = {}) {
    fillC(p, color, a);
    p.textSize(size);
    p.textStyle(bold ? p.BOLD : p.NORMAL);
    p.textAlign(h, v);
    p.text(str, x, y);
  }

  function dimOffice(alpha = 170) {
    levelView.drawOffice();
    p.noStroke();
    fillC(p, C.night, alpha);
    p.rect(0, 0, W, H);
  }

  function drawSea(t) {
    if (!seaBg) {
      seaBg = p.createGraphics(W, H);
      seaBg.pixelDensity(1);
      seaBg.noStroke();
      for (let i = 0; i < 48; i++) {
        const k = i / 47;
        seaBg.fill(p.lerp(40, 18, k), p.lerp(110, 40, k), p.lerp(160, 80, k));
        seaBg.rect(0, (i * H) / 48, W, H / 48 + 1);
      }
    }
    p.image(seaBg, 0, 0);
    // 氣泡
    p.noStroke();
    for (let i = 0; i < 18; i++) {
      const x = (i * 173) % W;
      const y = H - ((t * (30 + (i % 5) * 12) + i * 97) % (H + 40));
      p.fill(255, 255, 255, 40 + (i % 3) * 20);
      p.circle(x + Math.sin(t * 2 + i) * 8, y, 8 + (i % 4) * 5);
    }
  }

  function footerHint(str, y = H - 34) {
    p.textSize(20);
    p.textStyle(p.BOLD);
    const w = p.textWidth(str) + 40;
    p.noStroke();
    p.fill(0, 0, 0, 110);
    p.rect(W / 2 - w / 2, y - 20, w, 40, 20);
    text(str, W / 2, y + 1, 20, C.white, { h: p.CENTER });
  }

  // ---- title ----------------------------------------------
  function drawTitle(ui, t) {
    drawSea(t);
    // 游動的魚
    for (let i = 0; i < 6; i++) {
      const dir = i % 2 ? -1 : 1;
      const speed = 50 + i * 14;
      const span = W + 200;
      let x = ((t * speed + i * 260) % span) - 100;
      if (dir < 0) x = W - x;
      const y = 120 + i * 95 + Math.sin(t * 1.5 + i) * 16;
      fishIcon(p, x, y, 0.6 + (i % 3) * 0.25, i % 2 ? C.slack : C.fish, dir);
    }

    // 標題卡
    const cw = 760;
    const chh = 380;
    const cx = W / 2 - cw / 2;
    const cy = 120;
    panel(p, cx, cy, cw, chh, { r: 36, shadow: 12 });
    chip(p, W / 2, cy - 22, '體感摸魚遊戲', { bg: C.slack, size: 22, h: 44, align: 'center' });
    // 主標＋陰影
    const bob = Math.sin(t * 2.4) * 4;
    text('魚你無關', W / 2 + 5, cy + 140 + bob + 6, 132, C.fishDark, { h: p.CENTER, a: 120 });
    text('魚你無關', W / 2, cy + 140 + bob, 132, C.ink, { h: p.CENTER });
    fishIcon(p, cx + 70, cy + 60 + Math.sin(t * 3) * 5, 0.8, C.fish, 1);
    fishIcon(p, cx + cw - 70, cy + 60 + Math.cos(t * 3) * 5, 0.8, C.slack, -1);
    text('老闆不在就摸魚，老闆來了就裝忙！', W / 2, cy + 250, 30, C.inkSoft, { h: p.CENTER });
    // 四個動作
    const items = CHECK_IDS.map((id) => meta[id]).filter(Boolean);
    p.textSize(20);
    const gap = 14;
    let total = 0;
    for (const m of items) total += p.textWidth(m.label) + 28 + gap;
    let x = W / 2 - (total - gap) / 2;
    for (const m of items) {
      x += chip(p, x, cy + 300, m.label, { bg: TYPE_COLOR[m.type], size: 20, h: 40 }) + gap;
    }

    // 開始提示（閃爍）
    const blink = 0.55 + 0.45 * Math.sin(t * 5);
    p.push();
    p.translate(W / 2, 572);
    p.scale(1 + 0.03 * blink);
    panel(p, -230, -32, 460, 64, { fill: C.gold, r: 32, shadow: 6 });
    text('按空白鍵或點擊開始', 0, 2, 30, C.ink, { h: p.CENTER });
    p.pop();

    // 偵測模式
    const mode = ui.detectorMode === 'keyboard'
      ? '鍵盤模式：1 伸懶腰　2 偷吃零食　3 打字　4 講電話　0 無動作'
      : '攝影機辨識：請站在鏡頭前，上半身入鏡';
    chip(p, W / 2, 634, mode, { bg: ui.detectorMode === 'keyboard' ? C.ink : C.fishDark, size: 20, h: 40, align: 'center' });
    text('R 重新開始 · M 靜音 · D 除錯 · F 全螢幕', W / 2, 696, 16, C.white, { h: p.CENTER, a: 170, bold: false });
  }

  // ---- calibration ----------------------------------------
  function checkMark(x, y, s, color) {
    strokeC(p, color);
    p.strokeWeight(5 * s);
    p.strokeCap(p.ROUND);
    p.noFill();
    p.line(x - 8 * s, y, x - 2 * s, y + 7 * s);
    p.line(x - 2 * s, y + 7 * s, x + 10 * s, y - 8 * s);
    p.noStroke();
  }

  // 進度圈：中間顯示「n / total」
  function progressRing(cx, cy, r, n, total, color) {
    const frac = total > 0 ? n / total : 0;
    p.push();
    p.noStroke();
    fillC(p, C.paper);
    p.circle(cx, cy, r * 2);
    p.noFill();
    p.strokeWeight(r * 0.18);
    strokeC(p, C.idleSoft);
    p.circle(cx, cy, r * 1.7);
    strokeC(p, color);
    p.strokeCap(p.ROUND);
    if (frac > 0.002) p.arc(cx, cy, r * 1.7, r * 1.7, -p.HALF_PI, -p.HALF_PI + p.TWO_PI * Math.min(1, frac));
    p.noStroke();
    fillC(p, C.ink);
    p.textAlign(p.CENTER, p.CENTER);
    p.textStyle(p.BOLD);
    p.textSize(r * 0.62);
    p.text(`${n}/${total}`, cx, cy + 2);
    p.pop();
  }

  function drawCalibration(state, detection, video, ui, t) {
    const cal = config.CALIBRATION || {};
    const ids = state.calibrationRequired || CHECK_IDS;
    const done = state.calibration || {};
    const prog = state.calibrationProgress || {};
    const n = ids.filter((id) => done[id]).length;
    const complete = !!state.calibrationComplete || n === ids.length;
    const holdSec = ((cal.holdMs ?? 1000) / 1000).toString();

    fillC(p, C.wall);
    p.rect(0, 0, W, H);
    fillC(p, C.wallDark, 90);
    for (let x = 0; x < W; x += 64) p.rect(x, 0, 28, H);

    text('使用者動作測試', 48, 56, 40, C.ink);
    text(`做出右邊四個動作（順序不拘），每個維持 ${holdSec} 秒，全部通過才會開始`, 50, 98, 20, C.inkSoft, { bold: false });
    progressRing(W - 168, 70, 46, n, ids.length, complete ? C.good : C.fish); // 右上角留給選單按鈕

    // 大攝影機畫面
    const vx = 40;
    const vy = 136;
    const vw = 640;
    const vh = 480;
    const act = detection?.action || 'idle';
    const type = meta[act]?.type || 'idle';
    panel(p, vx - 8, vy - 8, vw + 16, vh + 16, { fill: complete ? C.good : TYPE_COLOR[type], r: 24, shadow: 8 });
    ctx.videoPanel.draw(video, vx, vy, vw, vh, { r: 16, pose: detection?.pose, debug: ui.debug });

    if (complete) {
      // 全部通過
      const pop = 1 + 0.04 * Math.sin(t * 8);
      p.push();
      p.translate(vx + vw / 2, vy + vh / 2);
      p.scale(pop);
      panel(p, -210, -60, 420, 120, { fill: C.good, r: 28, shadow: 8 });
      checkMark(-150, 0, 2, C.white);
      text('偵測完成！', -100, -12, 40, C.white);
      text('準備開始遊戲⋯', -98, 30, 20, C.white, { bold: false });
      p.pop();
    }

    text('小提示：上半身完整入鏡、光線充足，動作做大一點', vx, vy + vh + 46, 20, C.inkSoft, { bold: false });

    // 偵測結果
    const rx = 720;
    const rw = W - rx - 40;
    panel(p, rx, 136, rw, 128, { r: 20 });
    text('目前偵測', rx + 20, 162, 18, C.inkSoft);
    const label = meta[act]?.label || act;
    chip(p, rx + 20, 184, label, { bg: TYPE_COLOR[type], size: 28, h: 56 });
    const conf = Math.max(0, Math.min(1, detection?.confidence || 0));
    text('信心度', rx + 240, 196, 18, C.inkSoft);
    text(`${Math.round(conf * 100)}%`, rx + rw - 20, 196, 22, C.ink, { h: p.RIGHT });
    bar(p, rx + 240, 222, rw - 260, 18, conf, conf >= (config.MODEL?.confidenceThreshold || 0.8) ? C.good : C.gold);

    // 動作清單
    let y = 284;
    for (const id of ids) {
      const m = meta[id];
      if (!m) continue;
      const ok = !!done[id];
      const active = act === id && !ok;
      const col = TYPE_COLOR[m.type];
      const pr = ok ? 1 : Math.max(0, Math.min(1, prog[id] || 0));
      panel(p, rx, y, rw, 76, { fill: ok ? TYPE_SOFT[m.type] : C.paper, r: 18, shadow: 4, stroke: active ? col : null, sw: 4 });

      // 勾選框＋維持進度圈
      const bx = rx + 40;
      const by = y + 38;
      p.noStroke();
      fillC(p, ok ? col : C.idleSoft);
      p.circle(bx, by, 40);
      if (!ok && pr > 0) {
        p.noFill();
        strokeC(p, col);
        p.strokeWeight(5);
        p.strokeCap(p.ROUND);
        p.arc(bx, by, 48, 48, -p.HALF_PI, -p.HALF_PI + p.TWO_PI * pr);
        p.noStroke();
      }
      if (ok) checkMark(bx, by, 1.1, C.white);
      else if (ui.detectorMode === 'keyboard') text(m.key, bx, by + 1, 20, C.inkSoft, { h: p.CENTER });

      // 姿勢小圖
      const ix = rx + 76;
      const is = 52;
      p.noStroke();
      fillC(p, C.white);
      p.rect(ix, y + 12, is, is, 12);
      drawPoseIcon(p, id, ix + is / 2, y + 12 + is / 2, is - 6, col);

      const tx = ix + is + 14;
      text(m.label, tx, y + 26, 24, C.ink);
      p.textStyle(p.NORMAL);
      fillC(p, C.inkSoft);
      const sub = ok ? '已通過' : active ? '維持住⋯' : m.hint;
      fitTextSize(p, sub, rx + rw - 110 - tx, 17, 12);
      p.textAlign(p.LEFT, p.CENTER);
      if (ok) fillC(p, col);
      p.text(sub, tx, y + 54);
      chip(p, rx + rw - 16, y + 22, m.type === 'slack' ? '摸魚' : '工作', { bg: col, size: 15, h: 30, align: 'right' });
      y += 86;
    }
    text(`完成 ${n} / ${ids.length}`, rx + 4, 652, 22, complete ? C.good : C.ink);
    const footer = complete ? '全部通過，即將開始！' : cal.allowSkip ? 'Enter 跳過' : '全部通過後自動開始';
    text(footer, W - 44, 652, 20, complete ? C.good : C.inkSoft, { h: p.RIGHT });
  }

  // ---- story ----------------------------------------------
  function drawStory(state, t) {
    dimOffice(190);
    const story = config.STORY || { title: '', lines: [] };
    const cw = 960;
    const ch = 470;
    const cx = W / 2 - cw / 2;
    const cy = 100;
    panel(p, cx, cy, cw, ch, { r: 32, shadow: 10 });
    chip(p, cx + 40, cy - 22, '故事背景', { bg: C.slack, size: 20, h: 44 });
    text(story.title, cx + 48, cy + 74, 56, C.ink);
    fishIcon(p, cx + 48 + p.textWidth(story.title) + 50, cy + 74, 0.8, C.fish);
    countdownRing(p, cx + cw - 66, cy + 70, 40, state.phaseTimeLeft, state.phaseDuration, { color: C.slack });

    const lines = story.lines || [];
    const per = Math.max(0.6, ((state.phaseDuration || 10) * 0.6) / Math.max(1, lines.length));
    let y = cy + 150;
    for (let i = 0; i < lines.length; i++) {
      const k = Math.max(0, Math.min(1, ((state.phaseElapsed || 0) - i * per) / 0.5));
      if (k <= 0) break;
      const a = 255 * k;
      const off = (1 - k) * 20;
      p.noStroke();
      fillC(p, i % 2 ? C.slack : C.fish, a);
      p.circle(cx + 62 + off, y + 18, 18);
      fillC(p, C.ink, a);
      p.textStyle(p.NORMAL);
      const hgt = drawWrapped(p, lines[i], cx + 90 + off, y, cw - 150, 32);
      y += Math.max(70, hgt + 22);
    }
    footerHint('Enter 跳過');
    void t;
  }

  // ---- levelIntro -----------------------------------------
  function drawLevelIntro(state, t) {
    dimOffice(200);
    const lvl = state.level || {};
    const [lv, nm] = splitLevelName(lvl.name || '');
    const cw = 860;
    const ch = 420;
    const cx = W / 2 - cw / 2;
    const cy = 90;
    panel(p, cx, cy, cw, ch, { r: 32, shadow: 10 });
    const idx = (state.levelIndex ?? 0) + 1;
    chip(p, W / 2, cy - 22, `第 ${idx} / ${state.totalLevels || config.LEVELS?.length || idx} 關`, { bg: C.ink, size: 22, h: 44, align: 'center' });
    if (lv) text(lv, W / 2, cy + 64, 30, C.slack, { h: p.CENTER });
    p.textStyle(p.BOLD);
    const s = fitTextSize(p, nm, cw - 80, 64, 28);
    text(nm, W / 2, cy + 130, s, C.ink, { h: p.CENTER });
    fillC(p, C.inkSoft);
    p.textStyle(p.NORMAL);
    p.textSize(26);
    p.textAlign(p.CENTER, p.CENTER);
    const gs = fitTextSize(p, lvl.goal || '', cw - 100, 26, 16);
    text(lvl.goal || '', W / 2, cy + 200, gs, C.inkSoft, { h: p.CENTER, bold: false });

    // 本關出現角色
    const boss = lvl.npc?.boss || 0;
    const cow = lvl.npc?.coworker || 0;
    const py = cy + 330;
    if (boss + cow === 0) {
      chip(p, W / 2, py - 20, '本關沒有人會來，盡情摸魚吧！', { bg: C.good, size: 22, h: 44, align: 'center' });
    } else {
      const parts = [];
      if (boss) parts.push(['boss', `老闆 ×${boss}`]);
      if (cow) parts.push(['coworker', `同事 ×${cow}`]);
      const slot = 260;
      let x = W / 2 - (parts.length * slot) / 2 + slot / 2;
      for (const [who, label] of parts) {
        // 圓形頭像（裁切頭肩）
        const ax = x - 50;
        const ay = py - 20;
        p.noStroke();
        fillC(p, who === 'boss' ? C.workSoft : C.slackSoft);
        p.circle(ax, ay, 110);
        p.push();
        p.drawingContext.beginPath();
        p.drawingContext.arc(ax, ay, 55, 0, Math.PI * 2);
        p.drawingContext.clip();
        if (who === 'boss') drawBoss(p, ax, ay + 10 + 345 * 0.5, 0.5, t);
        else drawCoworker(p, ax, ay + 10 + 345 * 0.5, 0.5, t);
        p.pop();
        text(label, ax + 70, ay + 2, 28, who === 'boss' ? C.dangerDark : C.slack);
        x += slot;
      }
    }
    // 大倒數
    const left = Math.max(0, state.phaseTimeLeft || 0);
    const num = Math.max(1, Math.ceil(left));
    const frac = left - Math.floor(left);
    const sc = 1 + 0.25 * (frac > 0 ? frac : 0);
    p.push();
    p.translate(W / 2, 600);
    p.scale(sc);
    p.noStroke();
    fillC(p, C.gold);
    p.circle(0, 0, 120);
    text(num, 0, 4, 76, C.ink, { h: p.CENTER });
    p.pop();
    text('Enter 跳過', 44, H - 34, 20, C.white, { a: 200 });
  }

  // ---- ending ---------------------------------------------
  function drawEnding(state, t) {
    const kind = state.ending || 'normal';
    const info = config.ENDINGS?.[kind] || { title: kind, desc: '' };
    const bg = ENDING_BG[kind] || ENDING_BG.normal;
    p.noStroke();
    fillC(p, bg);
    p.rect(0, 0, W, H);
    // 放射光
    p.push();
    p.translate(340, 380);
    p.rotate(t * 0.15);
    p.fill(255, 255, 255, kind === 'fired' ? 14 : 40);
    for (let i = 0; i < 16; i++) {
      p.rotate(Math.PI / 8);
      p.triangle(0, 0, -60, -900, 60, -900);
    }
    p.pop();
    // 彩帶（大師）
    if (kind === 'master') {
      for (let i = 0; i < 40; i++) {
        const x = (i * 131) % W;
        const y = ((t * (80 + (i % 7) * 20) + i * 53) % (H + 40)) - 20;
        const c = [C.slack, C.fish, C.danger, C.work, C.white][i % 5];
        fillC(p, c);
        p.push();
        p.translate(x, y);
        p.rotate(t * 3 + i);
        p.rect(-5, -9, 10, 18, 2);
        p.pop();
      }
    }
    // 插圖
    const imgKey = ENDING_IMG[kind];
    if (safeAssets.isLoaded(imgKey)) {
      const img = safeAssets.images[imgKey];
      const s = Math.min(520 / img.width, 480 / img.height);
      p.image(img, 340 - (img.width * s) / 2, 380 - (img.height * s) / 2, img.width * s, img.height * s);
    } else {
      drawEndingArt(p, kind, 340, 380, 1.15, t);
    }
    // 結果卡
    const cx = 660;
    const cy = 110;
    const cw = 580;
    const ch = 500;
    panel(p, cx, cy, cw, ch, { r: 32, shadow: 10 });
    const accent = kind === 'fired' ? C.danger : kind === 'master' ? C.slack : C.work;
    chip(p, cx + 40, cy - 22, '結局', { bg: accent, size: 22, h: 44 });
    p.textStyle(p.BOLD);
    const ts = fitTextSize(p, info.title, cw - 80, 88, 40);
    text(info.title, cx + 40, cy + 96, ts, accent);
    p.textStyle(p.NORMAL);
    fillC(p, C.inkSoft);
    drawWrapped(p, info.desc, cx + 42, cy + 160, cw - 84, 26);
    // 分數
    fillC(p, TYPE_SOFT[kind === 'fired' ? 'idle' : 'slack']);
    p.rect(cx + 40, cy + 250, cw - 80, 130, 20);
    text('最終摸魚積分', cx + 64, cy + 284, 22, C.inkSoft);
    text(Math.round(state.score || 0), cx + 64, cy + 340, 64, C.ink);
    const th = config.RULES?.masterThreshold;
    if (th != null) text(`摸魚大師門檻 ${th} 分`, cx + cw - 64, cy + 344, 18, C.inkSoft, { h: p.RIGHT, bold: false });
    countdownRing(p, cx + cw - 70, cy + 440, 36, state.phaseTimeLeft, state.phaseDuration, { color: accent });
    text('Enter 回到開始', cx + 40, cy + 440, 26, C.ink);
  }

  // ---- 靜音與除錯 ------------------------------------------
  function drawMuted(phase) {
    const x = W - 64;
    const y = phase === 'level' ? 112 : H - 40;
    p.push();
    p.noStroke();
    p.fill(0, 0, 0, 150);
    p.rect(x - 70, y - 22, 120, 44, 22);
    // 喇叭
    fillC(p, C.white);
    p.rect(x - 56, y - 7, 10, 14, 2);
    p.quad(x - 46, y - 7, x - 34, y - 16, x - 34, y + 16, x - 46, y + 7);
    strokeC(p, C.danger);
    p.strokeWeight(3);
    p.line(x - 28, y - 7, x - 16, y + 7);
    p.line(x - 28, y + 7, x - 16, y - 7);
    p.noStroke();
    text('靜音', x - 8, y + 1, 18, C.white);
    p.pop();
  }

  function drawDebug(state, detection, ui) {
    const w = 440;
    const x = W - w - 12;
    const y = 96;
    const ids = Object.keys(meta);
    const h = 250 + ids.length * 26;
    p.push();
    p.noStroke();
    p.fill(10, 14, 28, 215);
    p.rect(x, y, w, h, 14);
    p.textFont('monospace');
    p.textStyle(p.NORMAL);
    p.textSize(14);
    p.textAlign(p.LEFT, p.TOP);
    fillC(p, C.white);
    const npc = state.npc || {};
    const f = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : String(v));
    const rows = [
      `FPS ${f(ui.fps, 0)}   detector: ${ui.detectorMode}`,
      `phase: ${state.phase}  level: ${state.levelIndex}/${state.totalLevels}`,
      `elapsed ${f(state.phaseElapsed)}s  dur ${f(state.phaseDuration)}s  left ${f(state.phaseTimeLeft)}s`,
      `score ${state.score}  current ${state.currentAction} (${state.actionType})`,
      `action ${detection?.action} stable=${!!detection?.stable}`,
      `raw ${detection?.rawAction}  conf ${f(detection?.confidence, 2)}`,
      `npc ${npc.who || '-'} ${npc.status} left ${f(npc.timeLeftMs, 0)}ms grace ${f(npc.graceLeftMs, 0)}ms`,
      `caught ${!!state.caught} ending ${state.ending || '-'} pose ${detection?.pose ? 'yes' : 'no'}`,
    ];
    for (let i = 0; i < rows.length; i++) p.text(rows[i], x + 14, y + 12 + i * 24);
    const probs = detection?.probabilities || {};
    let yy = y + 22 + rows.length * 24;
    for (const id of ids) {
      const v = Number(probs[id]) || 0;
      fillC(p, C.white);
      p.text(id.padEnd(8), x + 14, yy);
      bar(p, x + 110, yy + 3, w - 190, 12, v, TYPE_COLOR[meta[id].type] || C.idle, C.inkSoft);
      fillC(p, C.white);
      p.text(v.toFixed(2), x + w - 66, yy);
      yy += 26;
    }
    p.pop();
  }

  // ---- 主繪製 ----------------------------------------------
  function draw(state, detection, video, ui = {}) {
    const t = p.millis() / 1000;
    const s = state || { phase: 'title' };
    const u = { debug: false, detectorMode: 'keyboard', muted: false, fps: 0, ...ui };
    p.background(C.night[0], C.night[1], C.night[2]);
    p.push();
    p.translate(effects.shakeX(), effects.shakeY());
    p.noStroke();
    switch (s.phase) {
      case 'calibration': drawCalibration(s, detection, video, u, t); break;
      case 'story': drawStory(s, t); break;
      case 'levelIntro': drawLevelIntro(s, t); break;
      case 'level': levelView.draw(s, detection, video, u); break;
      case 'ending': drawEnding(s, t); break;
      default: drawTitle(u, t);
    }
    p.pop();
    effects.draw();
    if (u.muted) drawMuted(s.phase);
    if (u.debug) drawDebug(s, detection, u);
  }

  return { draw };
}
