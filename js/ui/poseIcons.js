// 動作示意小人（上半身火柴人），用在關卡右下角的任務面板。
// drawPoseIcon(p, actionId, cx, cy, size, color)：在 (cx, cy) 畫一個約 size×size 的圖示。
// 座標以 44×44 為基準設計，再依 size 縮放。
import { C, fillC, strokeC } from './theme.js';

const HEAD = { x: 0, y: -11, r: 13 }; // 頭（直徑）
const NECK = { x: 0, y: -3 };
const HIP = { x: 0, y: 14 };
const SHOULDER_L = { x: -7, y: 0 };
const SHOULDER_R = { x: 7, y: 0 };

// 每個動作：兩隻手臂各 [肩, 肘, 手]，以及額外的道具
const POSES = {
  stretch: {
    arms: [
      [SHOULDER_L, { x: -14, y: -8 }, { x: -11, y: -21 }],
      [SHOULDER_R, { x: 14, y: -8 }, { x: 11, y: -21 }],
    ],
  },
  snack: {
    arms: [
      [SHOULDER_L, { x: -11, y: 8 }, { x: -12, y: 17 }],
      [SHOULDER_R, { x: 13, y: 7 }, { x: 7, y: -6 }],
    ],
    prop: (p) => { // 零食（洋芋片袋）
      p.noStroke();
      fillC(p, C.gold);
      p.rect(7, -12, 8, 10, 2);
    },
  },
  typing: {
    arms: [
      [SHOULDER_L, { x: -12, y: 8 }, { x: -6, y: 14 }],
      [SHOULDER_R, { x: 12, y: 8 }, { x: 6, y: 14 }],
    ],
    prop: (p) => { // 鍵盤
      p.noStroke();
      fillC(p, C.ink);
      p.rect(-15, 16, 30, 5, 2);
    },
  },
  phone: {
    arms: [
      [SHOULDER_L, { x: -11, y: 8 }, { x: -12, y: 17 }],
      [SHOULDER_R, { x: 14, y: 2 }, { x: 9, y: -10 }],
    ],
    prop: (p) => { // 手機
      p.noStroke();
      fillC(p, C.ink);
      p.rect(9, -19, 6, 12, 1.5);
    },
  },
  idle: {
    arms: [
      [SHOULDER_L, { x: -10, y: 8 }, { x: -11, y: 17 }],
      [SHOULDER_R, { x: 10, y: 8 }, { x: 11, y: 17 }],
    ],
  },
};

export function drawPoseIcon(p, id, cx, cy, size, color) {
  const pose = POSES[id] || POSES.idle;
  const s = size / 44;
  p.push();
  p.translate(cx, cy);
  p.scale(s);
  strokeC(p, color);
  p.strokeWeight(3.6);
  p.strokeCap(p.ROUND);
  p.strokeJoin(p.ROUND);
  p.noFill();
  // 身體與肩膀
  p.line(NECK.x, NECK.y, HIP.x, HIP.y);
  p.line(SHOULDER_L.x, SHOULDER_L.y, SHOULDER_R.x, SHOULDER_R.y);
  // 手臂
  for (const [a, b, c] of pose.arms) {
    p.beginShape();
    p.vertex(a.x, a.y);
    p.vertex(b.x, b.y);
    p.vertex(c.x, c.y);
    p.endShape();
  }
  // 頭
  p.noStroke();
  fillC(p, color);
  p.circle(HEAD.x, HEAD.y, HEAD.r);
  if (pose.prop) pose.prop(p);
  p.pop();
}
