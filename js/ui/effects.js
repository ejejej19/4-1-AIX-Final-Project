// 由 bus 事件觸發的畫面特效：飄字、震動、閃光（數量有上限）
import { C, fillC } from './theme.js';

const MAX_FLOATERS = 16;
const FLOAT_MS = 1200;

export function createEffects({ p, bus, anchors }) {
  const floaters = []; // { text, color, x, y, born, size }
  let shakeUntil = 0;
  let shakeMs = 1;
  let shakeAmp = 0;
  let flashUntil = 0;
  let flashMs = 1;
  let flashColor = C.danger;
  let flashAlpha = 0;

  function addFloater(text, color, x, y, size) {
    if (floaters.length >= MAX_FLOATERS) floaters.shift();
    floaters.push({ text, color, x, y, born: p.millis(), size });
  }

  function shake(ms, amp) {
    const now = p.millis();
    if (now >= shakeUntil || amp >= shakeAmp) {
      shakeAmp = amp;
      shakeMs = ms;
      shakeUntil = now + ms;
    }
  }

  function flash(ms, color, alpha) {
    flashUntil = p.millis() + ms;
    flashMs = ms;
    flashColor = color;
    flashAlpha = alpha;
  }

  const offs = [
    bus.on('score:add', ({ amount } = {}) => {
      if (!(amount > 0)) return;
      const a = anchors.scoreAdd();
      addFloater(`+${Math.round(amount)}`, C.slack, a.x + (Math.random() - 0.5) * 120, a.y, 40);
    }),
    bus.on('score:penalty', ({ amount } = {}) => {
      const a = anchors.penalty();
      addFloater(`-${Math.round(amount || 0)}`, C.danger, a.x, a.y, 72);
      shake(350, 8);
      flash(300, C.danger, 110);
    }),
    bus.on('player:caught', () => {
      shake(900, 22);
      flash(700, C.danger, 200);
    }),
    bus.on('npc:enter', () => flash(160, C.white, 120)),
    bus.on('phase:change', () => { floaters.length = 0; }),
  ];

  return {
    /** 回傳本幀的震動位移（呼叫端 translate） */
    shakeX() {
      const now = p.millis();
      if (now >= shakeUntil) return 0;
      const k = (shakeUntil - now) / shakeMs;
      return Math.sin(now * 0.09) * shakeAmp * k;
    },
    shakeY() {
      const now = p.millis();
      if (now >= shakeUntil) return 0;
      const k = (shakeUntil - now) / shakeMs;
      return Math.cos(now * 0.11) * shakeAmp * 0.6 * k;
    },

    draw() {
      const now = p.millis();
      if (now < flashUntil) {
        const k = (flashUntil - now) / flashMs;
        p.noStroke();
        fillC(p, flashColor, flashAlpha * k);
        p.rect(0, 0, p.width, p.height);
      }
      // 清除過期
      while (floaters.length && now - floaters[0].born > FLOAT_MS) floaters.shift();
      p.textAlign(p.CENTER, p.CENTER);
      p.textStyle(p.BOLD);
      for (const f of floaters) {
        const k = (now - f.born) / FLOAT_MS;
        const pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.5 : 1.1 - Math.min(0.1, (k - 0.15));
        const y = f.y - k * 90;
        const a = k < 0.7 ? 255 : 255 * (1 - (k - 0.7) / 0.3);
        p.textSize(f.size * pop);
        p.stroke(255, 255, 255, a);
        p.strokeWeight(6);
        fillC(p, f.color, a);
        p.text(f.text, f.x, y);
      }
      p.noStroke();
      p.textStyle(p.NORMAL);
    },

    dispose() { offs.forEach((off) => off()); },
  };
}
