// 共用色票與繪圖小工具（只用 p5 基本繪圖，g 可以是 p 或 p5.Graphics）

// p5 會把含空白的字型名稱整串加引號，導致字型堆疊失效；
// 這裡用 CSS 跳脫（\20 = 空白）讓字串不含空白。
export const FONT_STACK = 'Noto\\20Sans\\20TC,Microsoft\\20JhengHei,PingFang\\20TC,Noto\\20Sans\\20CJK\\20TC,sans-serif';

export const C = Object.freeze({
  ink: [31, 42, 68],        // 深藍字
  inkSoft: [86, 99, 128],
  paper: [255, 248, 234],   // 米白面板
  wall: [246, 236, 216],
  wallDark: [232, 217, 190],
  floor: [201, 160, 118],
  floorDark: [176, 136, 96],
  wood: [150, 104, 68],
  slack: [255, 138, 61],    // 摸魚：橘
  slackSoft: [255, 222, 196],
  work: [61, 139, 255],     // 工作：藍
  workSoft: [205, 225, 255],
  idle: [154, 163, 178],
  idleSoft: [226, 230, 236],
  danger: [229, 72, 77],
  dangerDark: [160, 30, 40],
  good: [60, 203, 127],
  gold: [255, 199, 44],
  fish: [79, 195, 201],
  fishDark: [36, 140, 150],
  night: [24, 32, 54],      // 深色背景
  white: [255, 255, 255],
  black: [0, 0, 0],
});

export const TYPE_COLOR = { slack: C.slack, work: C.work, idle: C.idle };
export const TYPE_SOFT = { slack: C.slackSoft, work: C.workSoft, idle: C.idleSoft };
export const TYPE_LABEL = { slack: '摸魚中', work: '工作中', idle: '待命' };

export function fillC(g, c, a = 255) { g.fill(c[0], c[1], c[2], a); }
export function strokeC(g, c, a = 255) { g.stroke(c[0], c[1], c[2], a); }

/** 圓角面板＋底部陰影 */
export function panel(g, x, y, w, h, { fill = C.paper, alpha = 255, r = 18, shadow = 6, stroke = null, sw = 3 } = {}) {
  g.push();
  g.noStroke();
  if (shadow) {
    g.fill(0, 0, 0, 50 * (alpha / 255));
    g.rect(x, y + shadow, w, h, r);
  }
  fillC(g, fill, alpha);
  if (stroke) { strokeC(g, stroke); g.strokeWeight(sw); }
  g.rect(x, y, w, h, r);
  g.pop();
}

/** 膠囊標籤，回傳寬度 */
export function chip(g, x, y, label, { bg = C.ink, fg = C.white, size = 20, padX = 14, h = null, align = 'left' } = {}) {
  g.push();
  g.textSize(size);
  g.textStyle(g.BOLD);
  const w = g.textWidth(label) + padX * 2;
  const hh = h || size * 1.7;
  const x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  g.noStroke();
  fillC(g, bg);
  g.rect(x0, y, w, hh, hh / 2);
  fillC(g, fg);
  g.textAlign(g.CENTER, g.CENTER);
  g.text(label, x0 + w / 2, y + hh / 2 + 1);
  g.pop();
  return w;
}

/** 縮小字級直到寬度放得下 */
export function fitTextSize(g, str, maxW, size, minSize = 10) {
  g.textSize(size);
  let s = size;
  while (s > minSize && g.textWidth(str) > maxW) {
    s -= 2;
    g.textSize(s);
  }
  return s;
}

// 中文逐字斷行（p5 預設只在空白斷行），結果快取
const wrapCache = new Map();
export function wrapLines(g, str, maxW, size) {
  const key = `${size}|${maxW}|${str}`;
  const hit = wrapCache.get(key);
  if (hit) return hit;
  g.textSize(size);
  const lines = [];
  let line = '';
  for (const ch of String(str)) {
    if (g.textWidth(line + ch) > maxW && line) {
      lines.push(line);
      line = ch.trim() ? ch : '';
    } else {
      line += ch;
    }
  }
  if (line) lines.push(line);
  if (wrapCache.size > 200) wrapCache.clear();
  wrapCache.set(key, lines);
  return lines;
}

/** 畫多行文字（左上對齊），回傳總高度 */
export function drawWrapped(g, str, x, y, maxW, size, leading = 1.45) {
  const lines = wrapLines(g, str, maxW, size);
  g.textSize(size);
  g.textAlign(g.LEFT, g.TOP);
  for (let i = 0; i < lines.length; i++) g.text(lines[i], x, y + i * size * leading);
  return lines.length * size * leading;
}

/** 環狀倒數 */
export function countdownRing(g, cx, cy, r, timeLeft, duration, { color = C.slack, track = C.idleSoft, fg = C.ink, size = null } = {}) {
  const frac = duration > 0 && Number.isFinite(duration) ? Math.max(0, Math.min(1, timeLeft / duration)) : 0;
  g.push();
  g.noStroke();
  fillC(g, C.paper);
  g.circle(cx, cy, r * 2);
  g.noFill();
  g.strokeWeight(r * 0.18);
  strokeC(g, track);
  g.circle(cx, cy, r * 1.7);
  strokeC(g, color);
  g.strokeCap(g.ROUND);
  if (frac > 0.002) g.arc(cx, cy, r * 1.7, r * 1.7, -g.HALF_PI, -g.HALF_PI + g.TWO_PI * frac);
  g.noStroke();
  fillC(g, fg);
  g.textAlign(g.CENTER, g.CENTER);
  g.textStyle(g.BOLD);
  g.textSize(size || r * 0.9);
  g.text(Math.max(0, Math.ceil(timeLeft || 0)), cx, cy + 2);
  g.pop();
}

/** 水平進度條 */
export function bar(g, x, y, w, h, frac, color, track = C.idleSoft) {
  const f = Math.max(0, Math.min(1, frac || 0));
  g.push();
  g.noStroke();
  fillC(g, track);
  g.rect(x, y, w, h, h / 2);
  if (f > 0) {
    fillC(g, color);
    g.rect(x, y, Math.max(h, w * f), h, h / 2);
  }
  g.pop();
}

/** 小魚圖示（標誌） */
export function fishIcon(g, x, y, s, c = C.fish, dir = 1) {
  g.push();
  g.translate(x, y);
  g.scale(dir * s, s);
  g.noStroke();
  fillC(g, c);
  g.ellipse(0, 0, 60, 34);
  g.triangle(-24, 0, -46, -18, -46, 18);
  fillC(g, C.white);
  g.circle(16, -4, 11);
  fillC(g, C.ink);
  g.circle(18, -4, 5);
  g.pop();
}
