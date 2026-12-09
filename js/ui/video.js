// 玩家攝影機畫面（水平鏡像、圓角裁切、未啟用時的佔位、除錯骨架）
import { C, fillC, strokeC } from './theme.js';

// PoseNet 骨架連線
const BONES = [
  ['leftShoulder', 'rightShoulder'], ['leftShoulder', 'leftElbow'], ['leftElbow', 'leftWrist'],
  ['rightShoulder', 'rightElbow'], ['rightElbow', 'rightWrist'], ['leftShoulder', 'leftHip'],
  ['rightShoulder', 'rightHip'], ['leftHip', 'rightHip'], ['leftHip', 'leftKnee'], ['leftKnee', 'leftAnkle'],
  ['rightHip', 'rightKnee'], ['rightKnee', 'rightAnkle'], ['nose', 'leftEye'], ['nose', 'rightEye'],
  ['leftEye', 'leftEar'], ['rightEye', 'rightEar'],
];
const MIN_SCORE = 0.3;

export function videoReady(video) {
  const el = video?.elt;
  return !!el && el.readyState >= 2 && el.videoWidth > 0;
}

export function createVideoPanel(p, config) {
  const VW = config.VIDEO?.width || 640;
  const VH = config.VIDEO?.height || 480;
  const mirror = config.VIDEO?.mirror !== false;
  const byPart = {}; // 重複使用，避免每幀配置

  function clipRounded(x, y, w, h, r) {
    const ctx = p.drawingContext;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
    else ctx.rect(x, y, w, h);
    ctx.clip();
  }

  function mapX(kx, x, w) {
    const u = kx / VW;
    return x + (mirror ? 1 - u : u) * w;
  }

  function drawSkeleton(pose, x, y, w, h) {
    const kps = pose?.keypoints;
    if (!Array.isArray(kps)) return;
    for (const k in byPart) byPart[k] = null;
    for (const kp of kps) if (kp?.part) byPart[kp.part] = kp;
    p.strokeWeight(4);
    strokeC(p, C.gold, 230);
    for (const [a, b] of BONES) {
      const ka = byPart[a];
      const kb = byPart[b];
      if (!ka || !kb || ka.score < MIN_SCORE || kb.score < MIN_SCORE) continue;
      p.line(mapX(ka.position.x, x, w), y + (ka.position.y / VH) * h, mapX(kb.position.x, x, w), y + (kb.position.y / VH) * h);
    }
    p.noStroke();
    for (const kp of kps) {
      if (!kp?.position || kp.score < MIN_SCORE) continue;
      fillC(p, kp.part?.includes('Wrist') ? C.danger : C.fish);
      p.circle(mapX(kp.position.x, x, w), y + (kp.position.y / VH) * h, 10);
    }
  }

  /** 畫攝影機畫面；回傳是否有畫到影像 */
  function draw(video, x, y, w, h, { r = 14, pose = null, debug = false } = {}) {
    const ready = videoReady(video);
    p.push();
    clipRounded(x, y, w, h, r);
    p.noStroke();
    if (ready) {
      if (mirror) {
        p.translate(x + w, y);
        p.scale(-1, 1);
        p.image(video, 0, 0, w, h);
      } else {
        p.image(video, x, y, w, h);
      }
    } else {
      fillC(p, C.night);
      p.rect(x, y, w, h);
      // 相機圖示
      const cx = x + w / 2;
      const cy = y + h / 2 - 20;
      const s = Math.min(w, h) / 300;
      fillC(p, C.inkSoft);
      p.rect(cx - 50 * s, cy - 30 * s, 100 * s, 66 * s, 12 * s);
      p.rect(cx - 18 * s, cy - 42 * s, 36 * s, 16 * s, 4 * s);
      fillC(p, C.night);
      p.circle(cx, cy + 3 * s, 42 * s);
      strokeC(p, C.danger);
      p.strokeWeight(6 * s);
      p.line(cx - 60 * s, cy + 46 * s, cx + 60 * s, cy - 50 * s);
      p.noStroke();
      fillC(p, C.idleSoft);
      p.textAlign(p.CENTER, p.CENTER);
      p.textStyle(p.BOLD);
      p.textSize(Math.max(16, 26 * s));
      p.text('攝影機未啟用', cx, cy + 80 * s);
    }
    p.pop();
    if (debug && pose) {
      p.push();
      drawSkeleton(pose, x, y, w, h);
      p.pop();
    }
    return ready;
  }

  return { draw };
}
