// 缺圖時的佔位圖形：辦公室背景、老闆、同事、結局插圖
import { C, fillC, strokeC, fishIcon, FONT_STACK as FONT } from './theme.js';

// 辦公室版面（renderer 也會用到門的位置來放 NPC）
export const OFFICE = Object.freeze({
  floorY: 470,
  door: { x: 640, y: 150, w: 170, h: 320 },
  deskY: 580,
  npcX: 725,
  npcBaseY: 640,
});

/** 預先畫好的辦公室背景（bg）與前景桌子（fg），只建立一次 */
export function buildOfficeLayers(p, w, h) {
  const bg = p.createGraphics(w, h);
  bg.pixelDensity(1);
  bg.textFont(FONT);
  drawOfficeBackground(bg, w, h);

  const fg = p.createGraphics(w, h);
  fg.pixelDensity(1);
  fg.textFont(FONT);
  fg.clear();
  drawDesk(fg, w);
  return { bg, fg };
}

function drawOfficeBackground(g, w, h) {
  const { floorY, door } = OFFICE;
  g.noStroke();
  fillC(g, C.wall);
  g.rect(0, 0, w, floorY);
  // 壁紙直條紋
  fillC(g, C.wallDark, 90);
  for (let x = 0; x < w; x += 64) g.rect(x, 0, 28, floorY);
  // 護牆板
  fillC(g, C.wallDark);
  g.rect(0, floorY - 46, w, 46);
  fillC(g, C.wood);
  g.rect(0, floorY - 50, w, 6);
  // 地板
  fillC(g, C.floor);
  g.rect(0, floorY, w, h - floorY);
  strokeC(g, C.floorDark);
  g.strokeWeight(2);
  for (let y = floorY + 28; y < h; y += 34) g.line(0, y, w, y);
  for (let y = floorY, i = 0; y < h; y += 34, i++) {
    for (let x = (i % 2) * 90; x < w; x += 180) g.line(x, y, x, y + 34);
  }
  g.noStroke();

  // 窗戶
  const wx = 60, wy = 100, ww = 330, wh = 200;
  fillC(g, C.wood);
  g.rect(wx - 12, wy - 12, ww + 24, wh + 24, 10);
  g.fill(170, 215, 245);
  g.rect(wx, wy, ww, wh, 4);
  g.fill(255, 255, 255, 220);
  g.ellipse(wx + 80, wy + 60, 90, 34);
  g.ellipse(wx + 110, wy + 50, 70, 30);
  g.ellipse(wx + 240, wy + 90, 80, 26);
  // 遠方大樓
  const blds = [[0, 120, 60], [64, 150, 50], [118, 100, 70], [192, 170, 56], [252, 130, 78]];
  for (const [bx, bh, bw] of blds) {
    g.fill(120, 150, 185);
    g.rect(wx + bx, wy + wh - bh, bw, bh);
    g.fill(200, 225, 250, 180);
    for (let yy = wy + wh - bh + 12; yy < wy + wh - 10; yy += 22) {
      for (let xx = wx + bx + 8; xx < wx + bx + bw - 10; xx += 16) g.rect(xx, yy, 8, 10);
    }
  }
  fillC(g, C.wood);
  g.rect(wx + ww / 2 - 5, wy, 10, wh);
  g.rect(wx, wy + wh / 2 - 5, ww, 10);
  // 窗台
  g.rect(wx - 22, wy + wh + 10, ww + 44, 14, 4);

  // 時鐘
  const cx = 500, cy = 150;
  fillC(g, C.ink);
  g.circle(cx, cy, 92);
  fillC(g, C.paper);
  g.circle(cx, cy, 78);
  strokeC(g, C.ink);
  g.strokeWeight(5);
  g.strokeCap(g.ROUND);
  g.line(cx, cy, cx, cy - 26);
  g.line(cx, cy, cx + 20, cy + 8);
  g.strokeWeight(2);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.line(cx + Math.cos(a) * 32, cy + Math.sin(a) * 32, cx + Math.cos(a) * 36, cy + Math.sin(a) * 36);
  }
  g.noStroke();

  // 門
  fillC(g, C.wood);
  g.rect(door.x - 14, door.y - 14, door.w + 28, door.h + 14, 8, 8, 0, 0);
  g.fill(196, 146, 102);
  g.rect(door.x, door.y, door.w, door.h);
  g.fill(180, 132, 90);
  g.rect(door.x + 18, door.y + 150, door.w - 36, 130, 6);
  // 門上玻璃
  g.fill(190, 220, 240);
  g.rect(door.x + 24, door.y + 24, door.w - 48, 100, 6);
  g.fill(255, 255, 255, 120);
  g.quad(door.x + 34, door.y + 30, door.x + 60, door.y + 30, door.x + 40, door.y + 118, door.x + 30, door.y + 118);
  fillC(g, C.gold);
  g.circle(door.x + door.w - 24, door.y + 170, 16);
  // 門牌
  fillC(g, C.paper);
  g.rect(door.x + 35, door.y - 52, door.w - 70, 30, 6);
  fillC(g, C.ink);
  g.textAlign(g.CENTER, g.CENTER);
  g.textSize(16);
  g.textStyle(g.BOLD);
  g.text('總經理室', door.x + door.w / 2, door.y - 37);

  // 白板
  const bx = 900, by = 110, bw = 340, bh = 230;
  g.fill(200, 205, 212);
  g.rect(bx - 8, by - 8, bw + 16, bh + 16, 10);
  g.fill(252, 253, 255);
  g.rect(bx, by, bw, bh, 6);
  fillC(g, C.danger);
  g.textAlign(g.LEFT, g.TOP);
  g.textSize(22);
  g.text('本季 KPI', bx + 18, by + 14);
  strokeC(g, C.work);
  g.strokeWeight(4);
  g.noFill();
  g.beginShape();
  const pts = [[20, 190], [80, 170], [130, 180], [190, 130], [240, 140], [300, 70]];
  for (const [px, py] of pts) g.vertex(bx + px, by + py);
  g.endShape();
  g.line(bx + 300, by + 70, bx + 284, by + 72);
  g.line(bx + 300, by + 70, bx + 296, by + 86);
  strokeC(g, C.inkSoft);
  g.strokeWeight(2);
  g.line(bx + 18, by + 205, bx + 320, by + 205);
  g.line(bx + 18, by + 60, bx + 18, by + 205);
  g.noStroke();
  // 便利貼
  const notes = [[bx + 200, by + 16, C.gold], [bx + 262, by + 22, C.slackSoft]];
  for (const [nx, ny, nc] of notes) {
    fillC(g, nc);
    g.rect(nx, ny, 52, 48, 3);
  }
  fishIcon(g, bx + 228, by + 40, 0.3, C.fishDark);
}

function drawDesk(g, w) {
  const y = OFFICE.deskY;
  g.noStroke();
  // 桌面與桌身
  g.fill(120, 82, 54);
  g.rect(400, y + 18, w - 400, 160);
  fillC(g, C.wood);
  g.rect(390, y, w - 380, 26, 8);
  g.fill(105, 70, 45);
  g.rect(440, y + 40, 200, 70, 8);
  g.fill(180, 140, 100);
  g.rect(520, y + 66, 40, 10, 5);

  // 螢幕
  const mx = 450, my = 410, mw = 230, mh = 150;
  fillC(g, C.ink);
  g.rect(mx + mw / 2 - 14, my + mh, 28, 24);
  g.rect(mx + mw / 2 - 50, y - 6, 100, 10, 4);
  g.rect(mx, my, mw, mh, 10);
  g.fill(30, 40, 62);
  g.rect(mx + 10, my + 10, mw - 20, mh - 20, 4);
  const code = [[0, 90, C.work], [20, 120, C.good], [20, 70, C.slack], [0, 60, C.work], [20, 140, C.fish], [40, 80, C.gold]];
  for (let i = 0; i < code.length; i++) {
    const [ind, len, col] = code[i];
    fillC(g, col, 220);
    g.rect(mx + 24 + ind, my + 24 + i * 18, len, 8, 4);
  }

  // 鍵盤
  fillC(g, C.idleSoft);
  g.rect(mx + 20, y - 4, 180, 14, 4);

  // 零食袋
  const sx = 860;
  fillC(g, C.danger);
  g.quad(sx, y + 4, sx + 60, y + 4, sx + 54, y - 70, sx + 6, y - 70);
  fillC(g, C.gold);
  g.rect(sx + 4, y - 76, 52, 10, 3);
  fillC(g, C.paper);
  g.textAlign(g.CENTER, g.CENTER);
  g.textSize(16);
  g.textStyle(g.BOLD);
  g.text('洋芋片', sx + 30, y - 34);
  // 馬克杯
  const ux = 800;
  fillC(g, C.paper);
  g.rect(ux, y - 46, 38, 46, 4, 4, 8, 8);
  g.noFill();
  strokeC(g, C.paper);
  g.strokeWeight(6);
  g.arc(ux + 40, y - 24, 22, 22, -g.HALF_PI, g.HALF_PI);
  g.noStroke();
  fillC(g, C.fish);
  g.rect(ux + 6, y - 32, 26, 10, 3);
  // 小盆栽
  const px = 720;
  g.fill(70, 160, 100);
  g.ellipse(px, y - 52, 30, 46);
  g.ellipse(px - 16, y - 40, 26, 36);
  g.ellipse(px + 16, y - 40, 26, 36);
  g.fill(190, 100, 70);
  g.quad(px - 20, y - 26, px + 20, y - 26, px + 14, y + 2, px - 14, y + 2);
}

// ---- 人物 ----------------------------------------------------
const SKIN = [247, 206, 170];
const SKIN_DARK = [222, 170, 130];

/** 老闆：西裝＋紅領帶＋怒眉。(cx, baseY) 是腳底附近，s 為縮放 */
export function drawBoss(g, cx, baseY, s = 1, t = 0) {
  g.push();
  g.translate(cx, baseY + Math.sin(t * 4) * 2);
  g.scale(s);
  g.noStroke();
  // 手臂
  g.fill(34, 42, 66);
  g.rect(-122, -258, 42, 190, 20);
  g.rect(80, -258, 42, 190, 20);
  fillC(g, SKIN);
  g.circle(-101, -66, 36);
  g.circle(101, -66, 36);
  // 西裝
  g.fill(44, 54, 84);
  g.rect(-100, -280, 200, 300, 46, 46, 0, 0);
  // 襯衫與領帶
  fillC(g, C.white);
  g.triangle(-36, -280, 36, -280, 0, -180);
  fillC(g, C.danger);
  g.quad(-10, -268, 10, -268, 6, -256, -6, -256);
  g.quad(-6, -256, 6, -256, 14, -190, -14, -190);
  g.triangle(-14, -190, 14, -190, 0, -172);
  // 翻領
  g.fill(30, 38, 62);
  g.triangle(-36, -280, -10, -180, -56, -240);
  g.triangle(36, -280, 10, -180, 56, -240);
  fillC(g, C.gold);
  g.circle(0, -130, 10);
  g.circle(0, -90, 10);
  // 脖子、頭
  fillC(g, SKIN_DARK);
  g.rect(-22, -300, 44, 30, 8);
  fillC(g, SKIN);
  g.ellipse(-58, -340, 24, 32);
  g.ellipse(58, -340, 24, 32);
  g.ellipse(0, -345, 116, 130);
  // 頭髮（油頭）
  g.fill(60, 60, 70);
  g.arc(0, -372, 118, 84, g.PI, g.TWO_PI, g.CHORD);
  g.fill(80, 80, 92);
  g.ellipse(-20, -404, 60, 20);
  // 怒眉
  g.stroke(40);
  g.strokeWeight(8);
  g.strokeCap(g.ROUND);
  g.line(-40, -368, -12, -356);
  g.line(40, -368, 12, -356);
  // 眼鏡
  g.strokeWeight(3);
  g.noFill();
  g.rect(-44, -352, 34, 24, 6);
  g.rect(10, -352, 34, 24, 6);
  g.line(-10, -342, 10, -342);
  g.noStroke();
  g.fill(30);
  g.circle(-26, -340, 8);
  g.circle(26, -340, 8);
  // 八字鬍與嘴
  g.fill(60, 60, 70);
  g.ellipse(-14, -306, 30, 12);
  g.ellipse(14, -306, 30, 12);
  g.stroke(120, 40, 40);
  g.strokeWeight(4);
  g.noFill();
  g.arc(0, -288, 28, 14, g.PI + 0.3, g.TWO_PI - 0.3);
  g.noStroke();
  g.pop();
}

/** 同事：休閒帽 T＋咖啡杯＋笑臉 */
export function drawCoworker(g, cx, baseY, s = 1, t = 0) {
  g.push();
  g.translate(cx, baseY + Math.sin(t * 5) * 2);
  g.scale(s);
  g.noStroke();
  const shirt = [94, 186, 125];
  const shirtDark = [70, 150, 100];
  // 左手垂下
  fillC(g, shirtDark);
  g.rect(-118, -250, 40, 180, 20);
  fillC(g, SKIN);
  g.circle(-98, -66, 34);
  // 上衣
  fillC(g, shirt);
  g.rect(-96, -272, 192, 292, 50, 50, 0, 0);
  fillC(g, shirtDark);
  g.rect(-50, -120, 100, 60, 14);
  g.arc(0, -272, 120, 60, 0, g.PI);
  // 帽 T 繩
  g.stroke(255);
  g.strokeWeight(4);
  g.line(-18, -246, -20, -196);
  g.line(18, -246, 20, -196);
  g.noStroke();
  // 右手拿咖啡
  fillC(g, shirtDark);
  g.push();
  g.translate(84, -236);
  g.rotate(-2.26);
  g.rect(-20, 0, 40, 104, 20);
  g.pop();
  fillC(g, SKIN);
  g.circle(160, -300, 34);
  fillC(g, C.paper);
  g.rect(140, -350, 44, 52, 4, 4, 10, 10);
  fillC(g, C.slack);
  g.rect(140, -334, 44, 14);
  // 熱氣
  g.noFill();
  g.stroke(255, 255, 255, 180);
  g.strokeWeight(3);
  const k = Math.sin(t * 3) * 4;
  g.bezier(152, -360, 146 + k, -376, 160 - k, -386, 152, -402);
  g.bezier(170, -360, 164 - k, -376, 178 + k, -386, 170, -402);
  g.noStroke();
  // 頭
  fillC(g, SKIN_DARK);
  g.rect(-20, -296, 40, 30, 8);
  fillC(g, SKIN);
  g.ellipse(-54, -340, 22, 30);
  g.ellipse(54, -340, 22, 30);
  g.ellipse(0, -345, 110, 124);
  // 亂髮
  g.fill(110, 70, 40);
  for (let i = -3; i <= 3; i++) g.circle(i * 16, -398 + Math.abs(i) * 4, 40);
  g.circle(-46, -376, 30);
  g.circle(46, -376, 30);
  // 眼睛（瞇眼笑）
  g.stroke(40);
  g.strokeWeight(5);
  g.strokeCap(g.ROUND);
  g.noFill();
  g.arc(-24, -342, 20, 14, g.PI, g.TWO_PI);
  g.arc(24, -342, 20, 14, g.PI, g.TWO_PI);
  g.noStroke();
  g.fill(255, 140, 140, 140);
  g.ellipse(-36, -318, 20, 10);
  g.ellipse(36, -318, 20, 10);
  g.fill(150, 50, 50);
  g.arc(0, -312, 36, 26, 0, g.PI, g.CHORD);
  g.pop();
}

// ---- 結局插圖（中心 cx, cy，約 400×360 範圍）----------------
export function drawEndingArt(g, kind, cx, cy, s = 1, t = 0) {
  g.push();
  g.translate(cx, cy);
  g.scale(s);
  g.noStroke();
  if (kind === 'master') drawTrophy(g, t);
  else if (kind === 'fired') drawBox(g, t);
  else drawDeskLife(g, t);
  g.pop();
}

function sparkle(g, x, y, r) {
  g.quad(x, y - r, x + r * 0.25, y, x, y + r, x - r * 0.25, y);
  g.quad(x - r, y, x, y - r * 0.25, x + r, y, x, y + r * 0.25);
}

function drawTrophy(g, t) {
  g.fill(255, 255, 255, 60);
  g.circle(0, 0, 360 + Math.sin(t * 2) * 10);
  // 光芒
  g.push();
  g.rotate(t * 0.3);
  g.fill(255, 230, 140, 90);
  for (let i = 0; i < 12; i++) {
    g.rotate(Math.PI / 6);
    g.triangle(0, 0, -18, -200, 18, -200);
  }
  g.pop();
  // 底座
  fillC(g, C.wood);
  g.rect(-90, 110, 180, 44, 8);
  g.rect(-60, 86, 120, 30, 6);
  fillC(g, C.gold);
  g.rect(-50, 122, 100, 20, 4);
  // 杯身
  g.fill(240, 180, 30);
  g.rect(-14, 20, 28, 70);
  fillC(g, C.gold);
  g.arc(0, -60, 200, 220, 0, Math.PI, g.CHORD);
  g.rect(-100, -110, 200, 52, 10);
  g.noFill();
  strokeC(g, C.gold);
  g.strokeWeight(16);
  g.arc(-100, -40, 70, 80, Math.PI / 2, Math.PI * 1.5);
  g.arc(100, -40, 70, 80, -Math.PI / 2, Math.PI / 2);
  g.noStroke();
  // 杯上的魚
  fishIcon(g, 0, -10, 1.3, C.fish);
  // 皇冠
  g.push();
  g.translate(0, -150 + Math.sin(t * 3) * 6);
  fillC(g, C.gold);
  g.beginShape();
  g.vertex(-50, 20); g.vertex(-50, -20); g.vertex(-25, 0); g.vertex(0, -30); g.vertex(25, 0); g.vertex(50, -20); g.vertex(50, 20);
  g.endShape(g.CLOSE);
  fillC(g, C.danger);
  g.circle(0, 6, 12);
  g.pop();
  fillC(g, C.white);
  sparkle(g, -150, -110, 22 + Math.sin(t * 5) * 6);
  sparkle(g, 160, -60, 16 + Math.cos(t * 4) * 5);
  sparkle(g, 130, 120, 14);
}

function drawDeskLife(g, t) {
  g.fill(255, 255, 255, 50);
  g.circle(0, 0, 360);
  // 桌子
  fillC(g, C.wood);
  g.rect(-170, 70, 340, 24, 8);
  g.rect(-150, 94, 20, 80);
  g.rect(130, 94, 20, 80);
  // 筆電
  fillC(g, C.ink);
  g.quad(-90, -70, 70, -70, 80, 60, -80, 60);
  g.fill(70, 120, 200);
  g.quad(-78, -58, 58, -58, 66, 48, -68, 48);
  fillC(g, C.idleSoft);
  g.quad(-110, 60, 100, 60, 120, 72, -130, 72);
  // 螢幕上的平淡表情
  fillC(g, C.white);
  g.circle(-30, -10, 14);
  g.circle(20, -10, 14);
  g.rect(-30, 22, 50, 6, 3);
  // 咖啡
  fillC(g, C.paper);
  g.rect(110, 16, 44, 54, 4, 4, 10, 10);
  fillC(g, C.work);
  g.rect(110, 30, 44, 12);
  g.noFill();
  g.stroke(255, 255, 255, 180);
  g.strokeWeight(3);
  const k = Math.sin(t * 3) * 4;
  g.bezier(124, 6, 118 + k, -10, 132 - k, -20, 124, -36);
  g.bezier(140, 6, 134 - k, -10, 148 + k, -20, 140, -36);
  g.noStroke();
  // 時鐘（準時下班）
  fillC(g, C.paper);
  g.circle(-130, -120, 70);
  strokeC(g, C.ink);
  g.strokeWeight(4);
  g.line(-130, -120, -130, -142);
  g.line(-130, -120, -114, -120);
  g.noStroke();
}

function drawBox(g, t) {
  g.fill(0, 0, 0, 60);
  g.circle(0, 0, 360);
  // 後方翻蓋
  g.fill(175, 125, 70);
  g.quad(-140, -10, -170, -50, -40, -50, -10, -10);
  g.quad(140, -10, 170, -50, 40, -50, 10, -10);
  // 箱子裡的東西
  g.fill(70, 160, 100);
  g.ellipse(-60, -60, 40, 70);
  g.ellipse(-80, -40, 36, 56);
  g.fill(190, 100, 70);
  g.rect(-86, -30, 50, 40, 4);
  fillC(g, C.paper);
  g.push();
  g.translate(40, -50);
  g.rotate(0.15);
  g.rect(-40, -50, 80, 100, 4);
  fillC(g, C.danger);
  g.textAlign(g.CENTER, g.CENTER);
  g.textSize(18);
  g.textStyle(g.BOLD);
  g.text('解僱', 0, -24);
  g.text('通知', 0, 0);
  fillC(g, C.inkSoft);
  g.rect(-28, 20, 56, 4);
  g.rect(-28, 32, 40, 4);
  g.pop();
  fishIcon(g, 96, -34, 0.7, C.fish, -1);
  // 紙箱
  g.fill(200, 150, 90);
  g.rect(-140, -10, 280, 160, 6);
  g.fill(220, 175, 115);
  g.rect(-60, 40, 120, 40, 4);
  fillC(g, C.ink);
  g.textAlign(g.CENTER, g.CENTER);
  g.textSize(20);
  g.textStyle(g.BOLD);
  g.text('私人物品', 0, 60);
  // 淚滴
  g.fill(120, 190, 255, 200);
  const dy = (t * 60) % 80;
  g.ellipse(-150, -120 + dy, 14, 20);
}
