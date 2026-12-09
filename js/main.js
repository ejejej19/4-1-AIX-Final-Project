// =============================================================
// 魚你無關 — 進入點
// 只負責把各模組接起來：攝影機 → 動作辨識 → 遊戲邏輯 → 畫面／音效
// 各模組的介面規格見 docs/ARCHITECTURE.md
// =============================================================
import CONFIG from './config.js';
import { EventBus } from './events.js';
import { createDetector } from './detection/index.js';
import { createGame } from './game/index.js';
import { createRenderer } from './ui/renderer.js';
import { createMenu } from './ui/menu.js';
import { loadAssets } from './ui/assets.js';
import { createSound } from './audio/sound.js';

// ---- URL 參數（方便測試）------------------------------------
//   ?mode=keyboard   不用攝影機模型，用鍵盤 1/2/3/4/0 模擬動作
//   ?mode=model      強制使用 Teachable Machine 模型
//   ?speed=4         時間加速（測試用）
//   ?seed=42         固定老闆／同事出現時間
//   ?debug=1         一開始就顯示除錯資訊
const params = new URLSearchParams(window.location.search);
const MODE = params.get('mode') || 'auto';
const SPEED = Math.max(0.1, Number(params.get('speed')) || 1);
const SEED = params.has('seed') ? Number(params.get('seed')) : null;

// 可重現的亂數（mulberry32）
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

const bus = new EventBus();

const sketch = (p) => {
  let video;
  let detector;
  let game;
  let renderer;
  let sound;
  let assets;
  let menu;
  let lastMs = 0;
  let debug = params.get('debug') === '1';

  p.setup = () => {
    const canvas = p.createCanvas(CONFIG.CANVAS.width, CONFIG.CANVAS.height);
    canvas.parent('app');
    p.pixelDensity(1);
    // 字型由 ui/renderer 設定（見 ui/theme.js 的 FONT_STACK）

    // 鍵盤模式不需要攝影機，但還是嘗試開啟，讓畫面有玩家影像
    video = p.createCapture({
      video: { width: CONFIG.VIDEO.width, height: CONFIG.VIDEO.height, facingMode: 'user' },
      audio: false,
    });
    video.size(CONFIG.VIDEO.width, CONFIG.VIDEO.height);
    video.hide();

    assets = loadAssets(p, CONFIG);
    sound = createSound({ bus, config: CONFIG });
    game = createGame({ bus, config: CONFIG, rng: SEED === null ? Math.random : seededRng(SEED) });
    renderer = createRenderer({ p, config: CONFIG, bus, assets });
    menu = createMenu({ p, config: CONFIG });
    detector = createDetector({ video: video.elt, config: CONFIG, bus, mode: MODE });

    detector.ready
      .then(() => console.info(`[main] detector ready, mode = ${detector.mode}`))
      .catch((err) => console.error('[main] detector failed', err));

    lastMs = p.millis();

    // 給 console 除錯與自動化測試使用
    window.__fish = { bus, config: CONFIG, get game() { return game; }, get detector() { return detector; }, get sound() { return sound; }, get menu() { return menu; } };
  };

  p.draw = () => {
    const now = p.millis();
    const dt = Math.min(now - lastMs, 100) * SPEED; // 分頁切到背景再回來時避免時間暴衝
    lastMs = now;

    detector.update(now);
    const detection = detector.getDetection();
    game.update(menu.isOpen ? 0 : dt, detection); // 選單開啟時暫停
    const state = game.getState();
    const ui = {
      debug,
      detectorMode: detector.mode,
      muted: sound.muted,
      fullscreen: !!p.fullscreen(),
      fps: p.frameRate(),
      paused: menu.isOpen,
    };
    renderer.draw(state, detection, video, ui);

    const hover = menu.updateHover(p.mouseX, p.mouseY, state.phase);
    p.cursor(hover ? p.HAND : p.ARROW);
    menu.draw(state.phase, ui, { x: p.mouseX, y: p.mouseY });
  };

  // 執行選單選到的項目
  function runMenuAction(action) {
    switch (action) {
      case 'resume': menu.close(); break;
      case 'restart': menu.close(); game.start(); break;
      case 'stop': menu.close(); game.reset(); break;
      case 'mute': sound.setMuted(!sound.muted); break;
      case 'debug': debug = !debug; break;
      case 'fullscreen': p.fullscreen(!p.fullscreen()); break;
      default: break;
    }
  }

  function handleKey(key) {
    sound.unlock(); // 瀏覽器規定：使用者互動後才能播放聲音

    // 選單優先：Esc 開關；開啟時方向鍵／Enter 操作選單，其他按鍵不傳給遊戲
    const m = menu.key(key, game.getState().phase);
    if (m.handled) { runMenuAction(m.action); return; }

    if (CONFIG.KEYS.mute.includes(key)) { sound.setMuted(!sound.muted); return; }
    if (CONFIG.KEYS.debug.includes(key)) { debug = !debug; return; }
    if (CONFIG.KEYS.fullscreen.includes(key)) { p.fullscreen(!p.fullscreen()); return; }
    if (CONFIG.KEYS.restart.includes(key)) { game.reset(); return; }

    if (game.handleKey(key)) return;
    detector.handleKey(key);
  }

  p.keyPressed = () => {
    handleKey(p.key);
    // 防止空白鍵捲動頁面
    if (p.key === ' ') return false;
    return undefined;
  };

  p.mousePressed = () => {
    sound.unlock();
    const m = menu.click(p.mouseX, p.mouseY, game.getState().phase);
    if (m.handled) { runMenuAction(m.action); return; }
    game.handleKey('Enter');
  };
};

// eslint-disable-next-line no-new, no-undef
new p5(sketch);
