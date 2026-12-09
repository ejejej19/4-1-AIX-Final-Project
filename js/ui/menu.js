// 右上角選單：☰ 按鈕＋下拉面板。開啟時遊戲暫停（由 main.js 處理）。
// 這個模組只負責畫面與輸入判斷，選到的項目以 action 字串回傳給 main.js 執行：
//   'resume' | 'restart' | 'stop' | 'mute' | 'debug' | 'fullscreen'
import { C, fillC, strokeC, panel } from './theme.js';

export const MENU_BUTTON = Object.freeze({ x: 1194, y: 14, w: 66, h: 66 });

const PANEL_W = 340;
const PANEL_X = MENU_BUTTON.x + MENU_BUTTON.w - PANEL_W;
const PANEL_Y = MENU_BUTTON.y + MENU_BUTTON.h + 12;
const PAD = 12;
const HEADER_H = 48;

// toggle(ui) 回傳目前是否「開」
const ITEMS = [
  { id: 'resume', label: '繼續遊戲', key: 'Esc' },
  { id: 'restart', label: '重新開始', desc: '從動作測試開始新的一局' },
  { id: 'stop', label: '停止此輪', key: 'R', desc: '結束這一局，回到開始畫面', danger: true },
  { sep: true },
  { id: 'mute', label: '音效', key: 'M', toggle: (ui) => !ui.muted },
  { id: 'debug', label: '除錯資訊', key: 'D', toggle: (ui) => !!ui.debug },
  { id: 'fullscreen', label: '全螢幕', key: 'F', toggle: (ui) => !!ui.fullscreen },
];

// 預先算好每個項目的位置
const LAYOUT = (() => {
  let y = PANEL_Y + HEADER_H;
  const rows = [];
  for (const item of ITEMS) {
    if (item.sep) {
      rows.push({ sep: true, y: y + 8 });
      y += 16;
      continue;
    }
    const h = item.desc ? 64 : 52;
    rows.push({ item, x: PANEL_X + PAD, y, w: PANEL_W - PAD * 2, h });
    y += h + 4;
  }
  return { rows, panelH: y - PANEL_Y + PAD - 4 };
})();

const SELECTABLE = LAYOUT.rows.filter((r) => r.item);

// 不顯示選單按鈕的階段
const HIDDEN_PHASES = new Set(['title']);

function inside(x, y, r) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export function createMenu({ p, config }) {
  const menuKeys = config?.KEYS?.menu || ['Escape'];
  let open = false;
  let selected = 0;       // 鍵盤選擇
  let hovered = -1;       // 滑鼠停留
  const lastMouse = { x: -1, y: -1 };
  let openedAt = 0;

  function setOpen(v) {
    if (v === open) return;
    open = v;
    openedAt = p.millis();
    selected = 0;
  }

  /** 這個階段要不要顯示 ☰ 按鈕 */
  function isAvailable(phase) {
    return !HIDDEN_PHASES.has(phase);
  }

  /**
   * 滑鼠點擊。回傳：
   *   { handled: false }                 沒點到選單，交給遊戲
   *   { handled: true, action?: string } 選單處理了（可能帶 action）
   */
  function click(x, y, phase) {
    if (!isAvailable(phase)) return { handled: false };
    if (inside(x, y, MENU_BUTTON)) {
      setOpen(!open);
      return { handled: true, action: open ? null : 'resume' };
    }
    if (!open) return { handled: false };
    const row = SELECTABLE.find((r) => inside(x, y, r));
    if (row) return { handled: true, action: row.item.id };
    // 點選單外面 = 關閉選單繼續遊戲
    setOpen(false);
    return { handled: true, action: 'resume' };
  }

  /** 鍵盤。選單開啟時吃掉所有按鍵。回傳同 click()。 */
  function key(k, phase) {
    if (!isAvailable(phase)) return { handled: false };
    if (menuKeys.includes(k)) {
      setOpen(!open);
      return { handled: true, action: open ? null : 'resume' };
    }
    if (!open) return { handled: false };
    if (k === 'ArrowDown') selected = (selected + 1) % SELECTABLE.length;
    else if (k === 'ArrowUp') selected = (selected - 1 + SELECTABLE.length) % SELECTABLE.length;
    else if (k === 'Enter' || k === ' ') return { handled: true, action: SELECTABLE[selected].item.id };
    return { handled: true };
  }

  function updateHover(x, y, phase) {
    hovered = -1;
    if (!isAvailable(phase)) return false;
    const onButton = inside(x, y, MENU_BUTTON);
    if (open) {
      hovered = SELECTABLE.findIndex((r) => inside(x, y, r));
      // 只有滑鼠真的移動時才改選擇，避免蓋掉鍵盤的選擇
      const moved = x !== lastMouse.x || y !== lastMouse.y;
      if (moved && hovered >= 0) selected = hovered;
    }
    lastMouse.x = x;
    lastMouse.y = y;
    return onButton || hovered >= 0;
  }

  // ---- 繪製 ----------------------------------------------------
  function drawButton(hover) {
    const { x, y, w, h } = MENU_BUTTON;
    panel(p, x, y, w, h, { r: 22, shadow: 5, fill: open ? C.ink : hover ? C.wall : C.paper });
    const cx = x + w / 2;
    const cy = y + h / 2;
    p.push();
    strokeC(p, open ? C.white : C.ink);
    p.strokeWeight(5);
    p.strokeCap(p.ROUND);
    if (open) {
      p.line(cx - 12, cy - 12, cx + 12, cy + 12);
      p.line(cx - 12, cy + 12, cx + 12, cy - 12);
    } else {
      for (const dy of [-11, 0, 11]) p.line(cx - 15, cy + dy, cx + 15, cy + dy);
    }
    p.pop();
  }

  function drawSwitch(x, y, on) {
    const w = 58;
    const h = 30;
    p.noStroke();
    fillC(p, on ? C.good : C.idle);
    p.rect(x - w, y - h / 2, w, h, h / 2);
    fillC(p, C.white);
    p.circle(on ? x - h / 2 : x - w + h / 2, y, h - 8);
    p.textSize(15);
    p.textStyle(p.BOLD);
    p.textAlign(p.RIGHT, p.CENTER);
    fillC(p, C.inkSoft);
    p.text(on ? '開' : '關', x - w - 10, y + 1);
  }

  function drawPanel(ui) {
    const k = Math.min(1, (p.millis() - openedAt) / 140);
    const dy = (1 - k) * -10;

    // 暗化背景
    p.noStroke();
    p.fill(10, 14, 28, 150 * k);
    p.rect(0, 0, p.width, p.height);

    p.push();
    p.translate(0, dy);
    panel(p, PANEL_X, PANEL_Y, PANEL_W, LAYOUT.panelH, { r: 20, shadow: 8, alpha: 255 * k });

    // 標題
    fillC(p, C.ink, 255 * k);
    p.textStyle(p.BOLD);
    p.textSize(22);
    p.textAlign(p.LEFT, p.CENTER);
    p.text('遊戲暫停', PANEL_X + PAD + 10, PANEL_Y + HEADER_H / 2 + 4);
    fillC(p, C.inkSoft, 255 * k);
    p.textSize(14);
    p.textStyle(p.NORMAL);
    p.textAlign(p.RIGHT, p.CENTER);
    p.text('↑↓ 選擇　Enter 確定', PANEL_X + PANEL_W - PAD - 10, PANEL_Y + HEADER_H / 2 + 4);

    let i = 0;
    for (const row of LAYOUT.rows) {
      if (row.sep) {
        strokeC(p, C.idleSoft, 255 * k);
        p.strokeWeight(2);
        p.line(PANEL_X + PAD + 8, row.y, PANEL_X + PANEL_W - PAD - 8, row.y);
        p.noStroke();
        continue;
      }
      const { item, x, y, w, h } = row;
      const active = i === selected;
      const tone = item.danger ? C.danger : C.ink;
      if (active) {
        p.noStroke();
        fillC(p, item.danger ? [253, 226, 226] : C.workSoft, 255 * k);
        p.rect(x, y, w, h, 14);
      }
      fillC(p, tone, 255 * k);
      p.textStyle(p.BOLD);
      p.textSize(22);
      p.textAlign(p.LEFT, p.CENTER);
      p.text(item.label, x + 16, item.desc ? y + 22 : y + h / 2 + 1);
      if (item.desc) {
        fillC(p, C.inkSoft, 255 * k);
        p.textStyle(p.NORMAL);
        p.textSize(15);
        p.text(item.desc, x + 16, y + 46);
      }
      if (item.toggle) {
        drawSwitch(x + w - 12, y + h / 2, item.toggle(ui));
      } else if (item.key) {
        // 快捷鍵標籤
        p.textStyle(p.BOLD);
        p.textSize(14);
        const kw = p.textWidth(item.key) + 18;
        p.noStroke();
        fillC(p, C.idleSoft, 255 * k);
        p.rect(x + w - 12 - kw, y + h / 2 - 13, kw, 26, 8);
        fillC(p, C.inkSoft, 255 * k);
        p.textAlign(p.CENTER, p.CENTER);
        p.text(item.key, x + w - 12 - kw / 2, y + h / 2 + 1);
      }
      i += 1;
    }
    p.pop();
  }

  /** 每幀在所有畫面之上呼叫 */
  function draw(phase, ui = {}, mouse = { x: -1, y: -1 }) {
    if (!isAvailable(phase)) {
      if (open) setOpen(false);
      return;
    }
    p.push();
    if (open) drawPanel(ui);
    drawButton(inside(mouse.x, mouse.y, MENU_BUTTON));
    p.pop();
  }

  return {
    get isOpen() { return open; },
    open: () => setOpen(true),
    close: () => setOpen(false),
    isAvailable,
    click,
    key,
    updateHover,
    draw,
  };
}
