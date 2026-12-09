// 關卡畫面：辦公室、玩家攝影機、HUD、動作面板、老闆／同事
import {
  C, TYPE_COLOR, TYPE_SOFT, TYPE_LABEL, fillC, strokeC, panel, chip, fitTextSize, bar,
} from './theme.js';
import { OFFICE, drawBoss, drawCoworker } from './placeholders.js';
import { drawPoseIcon } from './poseIcons.js';

export const LEVEL_LAYOUT = Object.freeze({
  cam: { x: 24, y: 400, w: 400, h: 300 },
  actions: { x: 964, y: 346, w: 296, h: 354 }, // 右下角任務面板（含動作示意）
  hud: { x: 20, y: 14, w: 1162, h: 66 }, // 右邊留給選單按鈕（ui/menu.js MENU_BUTTON）
  banner: { cx: 640, y: 100, w: 600, h: 64 },
});

const SLACK_IDS = ['stretch', 'snack'];
const WORK_IDS = ['typing', 'phone'];

export function splitLevelName(name = '') {
  const i = name.indexOf('｜');
  return i < 0 ? ['', name] : [name.slice(0, i), name.slice(i + 1)];
}

export function createLevelView(ctx) {
  const { p, config, assets, videoPanel } = ctx;
  const L = LEVEL_LAYOUT;
  const meta = config.ACTION_META || {};
  const graceMs = config.NPC?.graceMs || 1000;
  const npcAnim = { status: 'none', who: null, since: 0 };
  const scoreAnim = { value: 0, changedAt: -1e9 };

  function trackNpc(npc, now) {
    const status = npc?.status || 'none';
    if (status !== npcAnim.status || (npc?.who || null) !== npcAnim.who) {
      npcAnim.status = status;
      npcAnim.who = npc?.who || null;
      npcAnim.since = now;
    }
  }

  function drawOffice() {
    if (assets.isLoaded('office')) {
      p.image(assets.images.office, 0, 0, p.width, p.height);
    } else {
      p.image(ctx.officeLayers().bg, 0, 0);
    }
  }

  function drawDoorSilhouette(now) {
    if (assets.isLoaded('office')) return;
    const d = OFFICE.door;
    const k = Math.min(1, (now - npcAnim.since) / 200);
    p.noStroke();
    p.fill(30, 36, 56, 200 * k);
    const cx = d.x + d.w / 2 + Math.sin(now / 120) * 6;
    p.circle(cx, d.y + 70, 46);
    p.rect(cx - 36, d.y + 96, 72, 40, 20, 20, 0, 0);
  }

  function drawNpc(who, now) {
    const t = now / 1000;
    const k = Math.min(1, (now - npcAnim.since) / 350);
    const ease = 1 - (1 - k) * (1 - k);
    const cx = OFFICE.npcX + (1 - ease) * 160;
    const key = who === 'boss' ? 'boss' : 'coworker';
    if (assets.isLoaded(key)) {
      const img = assets.images[key];
      const h = 440;
      const w = (img.width / img.height) * h;
      p.image(img, cx - w / 2, OFFICE.deskY + 40 - h, w, h);
    } else if (who === 'boss') {
      drawBoss(p, cx, OFFICE.npcBaseY, 0.95, t);
    } else {
      drawCoworker(p, cx, OFFICE.npcBaseY, 0.95, t);
    }
    // 對話框
    const say = who === 'boss' ? '嗯？在忙什麼？' : '欸～在忙嗎？';
    const bx = cx + 120;
    const by = 230;
    p.textSize(24);
    p.textStyle(p.BOLD);
    const bw = p.textWidth(say) + 36;
    p.noStroke();
    fillC(p, C.white, 240 * ease);
    p.rect(bx, by, bw, 52, 18);
    p.triangle(bx + 10, by + 40, bx + 34, by + 52, bx - 10, by + 70);
    fillC(p, C.ink, 255 * ease);
    p.textAlign(p.LEFT, p.CENTER);
    p.text(say, bx + 18, by + 27);
  }

  function drawOfficeForeground() {
    if (assets.isLoaded('office')) return;
    p.image(ctx.officeLayers().fg, 0, 0);
  }

  function drawVignette(color, strength) {
    const g = p.drawingContext;
    const grad = g.createRadialGradient(p.width / 2, p.height / 2, p.height * 0.42, p.width / 2, p.height / 2, p.width * 0.6);
    grad.addColorStop(0, `rgba(${color[0]},${color[1]},${color[2]},0)`);
    grad.addColorStop(1, `rgba(${color[0]},${color[1]},${color[2]},${strength.toFixed(3)})`);
    g.save();
    g.fillStyle = grad;
    g.fillRect(0, 0, p.width, p.height);
    g.restore();
  }

  function drawHud(state, now) {
    const { x, y, w, h } = L.hud;
    panel(p, x, y, w, h, { r: 22, shadow: 5 });
    // 關卡名稱
    const [lv, nm] = splitLevelName(state.level?.name || '');
    let cx = x + 14;
    if (lv) cx += chip(p, cx, y + 15, lv, { bg: C.ink, size: 18 }) + 12;
    fillC(p, C.ink);
    p.textStyle(p.BOLD);
    fitTextSize(p, nm, 430 - (cx - x), 26, 16);
    p.textAlign(p.LEFT, p.CENTER);
    p.text(nm, cx, y + h / 2 + 1);

    // 剩餘時間
    const dur = state.phaseDuration || state.level?.duration || 1;
    const left = Math.max(0, state.phaseTimeLeft || 0);
    const urgent = left <= 5;
    const tx = x + 470;
    const tw = 380;
    fillC(p, C.inkSoft);
    p.textSize(18);
    p.textStyle(p.BOLD);
    p.textAlign(p.LEFT, p.CENTER);
    p.text('剩餘時間', tx, y + h / 2);
    bar(p, tx + 90, y + h / 2 - 9, tw - 90, 18, left / dur, urgent ? C.danger : C.good);
    fillC(p, urgent ? C.danger : C.ink);
    p.textSize(26);
    p.text(`${Math.ceil(left)}s`, tx + tw + 12, y + h / 2 + 1);

    // 分數
    const score = Math.round(state.score || 0);
    if (score !== scoreAnim.value) {
      scoreAnim.value = score;
      scoreAnim.changedAt = now;
    }
    const pop = Math.max(0, 1 - (now - scoreAnim.changedAt) / 300);
    fillC(p, C.inkSoft);
    p.textSize(18);
    p.textAlign(p.RIGHT, p.CENTER);
    p.text('摸魚積分', x + w - 150, y + h / 2);
    fillC(p, C.slack);
    p.textSize(38 + pop * 10);
    p.text(score, x + w - 22, y + h / 2 + 2);
    p.textStyle(p.NORMAL);
  }

  function drawCamera(state, detection, video, ui, danger) {
    const { x, y, w, h } = L.cam;
    const type = state.actionType || 'idle';
    const col = danger ? C.danger : TYPE_COLOR[type] || C.idle;
    panel(p, x - 8, y - 8, w + 16, h + 16, { fill: col, r: 22, shadow: 6 });
    videoPanel.draw(video, x, y, w, h, { r: 14, pose: detection?.pose, debug: ui.debug });
    chip(p, x + 12, y + 12, '你', { bg: C.ink, size: 18 });

    // 目前動作標籤（攝影機上方）
    const label = meta[state.currentAction]?.label || '無動作';
    fillC(p, C.ink);
    p.textStyle(p.BOLD);
    p.textSize(18);
    const cy = y - 62;
    const lw = chip(p, x - 8, cy, '目前動作', { bg: C.paper, fg: C.inkSoft, size: 18, h: 44 });
    const cw = chip(p, x + lw - 2, cy, label, { bg: col, size: 26, h: 44 });
    chip(p, x + lw + cw + 4, cy + 7, danger ? '危險！' : TYPE_LABEL[type], {
      bg: danger ? C.dangerDark : C.paper, fg: danger ? C.white : col, size: 16, h: 30,
    });
  }

  const ITEM_H = 58;

  // 一列任務：姿勢小圖＋名稱＋動作提示（cue）
  function actionItem(id, x, y, w, current, ui, now) {
    const m = meta[id];
    if (!m) return;
    const col = TYPE_COLOR[m.type] || C.idle;
    const on = current === id;
    const h = ITEM_H;
    p.noStroke();
    if (on) {
      const bump = 1 + 0.03 * Math.sin(now / 90);
      p.push();
      p.translate(x + w / 2, y + h / 2);
      p.scale(bump);
      fillC(p, col);
      p.rect(-w / 2, -h / 2, w, h, 14);
      p.pop();
    } else {
      fillC(p, TYPE_SOFT[m.type] || C.idleSoft);
      p.rect(x, y, w, h, 14);
    }

    // 姿勢小圖（白底圓角方塊）
    const ix = x + 8;
    const iy = y + 7;
    const is = h - 14;
    fillC(p, C.white, on ? 70 : 255);
    p.rect(ix, iy, is, is, 10);
    drawPoseIcon(p, id, ix + is / 2, iy + is / 2, is - 4, on ? C.white : col);

    // 鍵盤模式：圖示左上角的按鍵角標（避開小人）
    if (ui.detectorMode === 'keyboard' && m.key) {
      const kx = ix + 3;
      const ky = iy + 3;
      fillC(p, on ? C.white : col);
      p.circle(kx, ky, 20);
      fillC(p, on ? col : C.white);
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(13);
      p.textStyle(p.BOLD);
      p.text(m.key, kx, ky + 1);
    }

    // 名稱
    const tx = ix + is + 12;
    const right = x + w - 10;
    fillC(p, on ? C.white : C.ink);
    p.textAlign(p.LEFT, p.CENTER);
    p.textStyle(p.BOLD);
    p.textSize(21);
    p.text(m.label, tx, y + 20);
    if (m.pointsPerSecond > 0) {
      fillC(p, on ? C.white : col);
      p.textSize(14);
      p.textAlign(p.RIGHT, p.CENTER);
      p.text(`+${m.pointsPerSecond}/秒`, right, y + 20);
    }

    // 動作提示
    const cue = m.cue || m.hint || '';
    fillC(p, on ? C.white : C.inkSoft);
    p.textStyle(p.NORMAL);
    p.textAlign(p.LEFT, p.CENTER);
    fitTextSize(p, cue, right - tx, 15, 11);
    p.text(cue, tx, y + 41);
  }

  function drawActions(state, ui, now, alert) {
    const { x, y, w, h } = L.actions;
    panel(p, x, y, w, h, { r: 20, alpha: 245 });
    const cur = state.currentAction;
    let yy = y + 12;
    chip(p, x + 12, yy, '摸魚行為', { bg: C.slack, size: 16, h: 30 });
    yy += 38;
    for (const id of SLACK_IDS) { actionItem(id, x + 12, yy, w - 24, cur, ui, now); yy += ITEM_H + 6; }
    yy += 4;
    // 有人來時工作群組閃爍提示
    if (alert && Math.floor(now / 250) % 2 === 0) {
      p.noFill();
      strokeC(p, C.work);
      p.strokeWeight(4);
      p.rect(x + 6, yy - 6, w - 12, 30 + 8 + ITEM_H * 2 + 6 + 12, 16);
      p.noStroke();
    }
    const wcw = chip(p, x + 12, yy, '工作任務', { bg: C.work, size: 16, h: 30 });
    if (alert) chip(p, x + 20 + wcw, yy + 3, '快切換！', { bg: C.danger, size: 14, h: 24 });
    yy += 38;
    for (const id of WORK_IDS) { actionItem(id, x + 12, yy, w - 24, cur, ui, now); yy += ITEM_H + 6; }
  }

  function banner(text, bg, now, pulse) {
    const { cx, y, w, h } = L.banner;
    const s = pulse ? 1 + 0.035 * Math.sin(now / 80) : 1;
    p.push();
    p.translate(cx, y + h / 2);
    p.scale(s);
    panel(p, -w / 2, -h / 2, w, h, { fill: bg, r: h / 2, shadow: 6 });
    fillC(p, C.white);
    p.textAlign(p.CENTER, p.CENTER);
    p.textStyle(p.BOLD);
    fitTextSize(p, text, w - 40, 34, 18);
    p.text(text, 0, 2);
    p.pop();
  }

  function drawGrace(npc) {
    const left = npc.graceLeftMs || 0;
    if (left <= 0) return;
    const { cx, y, h } = L.banner;
    const w = 300;
    const yy = y + h + 12;
    panel(p, cx - w / 2, yy, w, 40, { fill: C.ink, r: 20, shadow: 0, alpha: 230 });
    fillC(p, C.white);
    p.textStyle(p.BOLD);
    p.textSize(17);
    p.textAlign(p.LEFT, p.CENTER);
    p.text(`反應時間 ${(left / 1000).toFixed(1)}s`, cx - w / 2 + 16, yy + 21);
    bar(p, cx - w / 2 + 150, yy + 14, w - 168, 12, left / graceMs, C.gold, C.inkSoft);
  }

  function draw(state, detection, video, ui) {
    const now = p.millis();
    const npc = state.npc || { status: 'none' };
    trackNpc(npc, now);
    const present = npc.status === 'present';
    const warning = npc.status === 'warning';
    const danger = present && state.actionType === 'slack';

    drawOffice();
    if (warning) drawDoorSilhouette(now);
    if (present) drawNpc(npc.who, now);
    drawOfficeForeground();

    if (warning) drawVignette(C.danger, 0.45 + 0.25 * Math.sin(now / 110));
    if (danger) {
      const a = 70 + 40 * Math.sin(now / 70);
      p.noStroke();
      fillC(p, C.danger, a);
      p.rect(0, 0, p.width, p.height);
      drawVignette(C.dangerDark, 0.8);
    }

    drawCamera(state, detection, video, ui, danger);
    drawActions(state, ui, now, warning || present);
    drawHud(state, now);

    if (warning) {
      banner('腳步聲⋯有人來了！', C.danger, now, true);
    } else if (present) {
      const text = npc.who === 'boss' ? '老闆來了！快裝忙！' : '同事來了！假裝認真工作！';
      banner(text, npc.who === 'boss' ? C.dangerDark : C.slack, now, danger);
      drawGrace(npc);
      if ((npc.graceLeftMs || 0) <= 0 && state.actionType === 'work') {
        chip(p, L.banner.cx, L.banner.y + L.banner.h + 12, '裝得很像，繼續保持！', { bg: C.good, size: 18, h: 38, align: 'center' });
      }
    }
  }

  return { draw, drawOffice };
}
