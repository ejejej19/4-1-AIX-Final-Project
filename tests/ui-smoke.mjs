// UI 煙霧測試（不屬於 npm test）：用 Playwright 開 Chromium 跑一輪遊戲並截圖
//   node tests/ui-smoke.mjs [輸出資料夾]
// 需要：playwright（全域或本機）。p5 找不到 vendor/ 時，設定 P5_PATH 指向 p5.min.js
// （例如 npm install --no-save p5@1.9.4 到任意資料夾後指向 node_modules/p5/lib/p5.min.js）。
// 有頁面錯誤（pageerror）或流程卡住時以 exit code 1 結束。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(process.argv[2] || '/tmp/claude-0/s/446362695940/scratchpad/shots');
const SCRATCH_P5 = '/tmp/claude-0/s/446362695940/scratchpad/deps/node_modules/p5/lib/p5.min.js';
const URL_QUERY = '?mode=keyboard&speed=4&seed=1';

function findP5() {
  const candidates = [process.env.P5_PATH, path.join(ROOT, 'vendor/p5.min.js'), SCRATCH_P5];
  try { candidates.push(require.resolve('p5/lib/p5.min.js')); } catch { /* 沒裝 */ }
  return candidates.find((f) => f && fs.existsSync(f)) || null;
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.bin': 'application/octet-stream',
};

function startServer(p5Path) {
  const server = http.createServer((req, res) => {
    let rel = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    let file = path.join(ROOT, path.normalize(rel));
    if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
    if (rel === '/vendor/p5.min.js' && !fs.existsSync(file) && p5Path) file = p5Path;
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found'); return; }
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(file).pipe(res);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { chromium } = require('playwright');
  const p5Path = findP5();
  if (!p5Path) console.warn('[smoke] 找不到本機 p5.min.js，將嘗試 CDN（設定 P5_PATH 可指定）');
  fs.mkdirSync(OUT, { recursive: true });

  const server = await startServer(p5Path);
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, permissions: ['camera'] });
  const page = await context.newPage();

  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(String(err?.stack || err)));
  let missingResources = 0; // 缺素材的 404 是預期中的，只計數
  page.on('console', (msg) => {
    if (msg.text().startsWith('Failed to load resource')) { missingResources += 1; return; }
    if (msg.type() === 'error' || msg.type() === 'warning') console.log(`[page ${msg.type()}] ${msg.text()}`);
  });

  // CDN 可能連不到：p5 改用本機檔，其餘（tf、teachablemachine）直接失敗讓鍵盤模式接手
  await page.route('https://cdn.jsdelivr.net/**', (route) => {
    const u = route.request().url();
    if (p5Path && u.includes('/p5@')) {
      return route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(p5Path) });
    }
    return route.abort();
  });

  const shots = [];
  const shot = async (name) => {
    const file = path.join(OUT, `${String(shots.length + 1).padStart(2, '0')}-${name}.png`);
    await page.screenshot({ path: file });
    shots.push(file);
    console.log(`[smoke] ${file}`);
  };
  const getState = () => page.evaluate(() => {
    const s = window.__fish?.game?.getState();
    return s ? { phase: s.phase, levelIndex: s.levelIndex, npc: s.npc, actionType: s.actionType, ending: s.ending, score: s.score, calibration: s.calibration, calibrationComplete: s.calibrationComplete } : null;
  });
  const waitPhase = async (phase, timeoutMs = 30000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const s = await getState();
      if (s?.phase === phase) return s;
      await sleep(60);
    }
    throw new Error(`timeout waiting for phase "${phase}"`);
  };
  const key = (k) => page.keyboard.press(k);

  // 動作測試不能跳過：依序做出四個動作，等每個都被勾選
  const passCalibration = async ({ shotHalfway = false } = {}) => {
    const steps = [['1', 'stretch'], ['3', 'typing'], ['2', 'snack'], ['4', 'phone']];
    for (let i = 0; i < steps.length; i++) {
      const [k, id] = steps[i];
      await key(k);
      const t = Date.now();
      while (!(await getState())?.calibration?.[id]) {
        if (Date.now() - t > 10000) throw new Error(`calibration stuck on ${id}`);
        await sleep(60);
      }
      if (shotHalfway && i === 1) { await key('2'); await sleep(250); await shot('calibration'); }
    }
    await sleep(200);
    await shot('calibration-complete');
  };

  await page.goto(base + 'index.html' + URL_QUERY);
  await page.waitForFunction(() => window.__fish?.game, null, { timeout: 30000 });
  await sleep(1200);
  await shot('title');

  // 第一輪：正常遊玩
  await key('Space');
  await waitPhase('calibration');
  await passCalibration({ shotHalfway: true });

  await waitPhase('story');
  await sleep(1300);
  await shot('story');

  await waitPhase('levelIntro');
  await sleep(300);
  await shot('level-intro');

  await waitPhase('level');
  await key('1');
  await sleep(1500);
  await shot('level-slack');
  await key('d'); await sleep(300);
  await shot('level-debug');
  await key('d');
  await key('m'); await sleep(200);
  await shot('level-muted');
  await key('m');

  const taken = new Set();
  let slackKey = '1';
  let lastWho = null;
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 150000) throw new Error('timeout waiting for ending (run 1)');
    const s = await getState();
    if (!s) { await sleep(80); continue; }
    if (s.phase === 'ending') break;
    if (s.phase === 'levelIntro' && s.levelIndex >= 1 && !taken.has('intro2')) {
      taken.add('intro2');
      await sleep(200);
      await shot(`level-intro-${s.levelIndex + 1}`);
    }
    if (s.phase === 'level') {
      const { status, who } = s.npc || {};
      if (status === 'warning') {
        if (!taken.has(`warn-${who}`)) { taken.add(`warn-${who}`); await shot(`npc-warning-${who}`); }
        // 同事第一次出現時故意繼續摸魚，拍危險畫面；其餘都立刻切換成工作
        const tease = who === 'coworker' && !taken.has('coworker-danger');
        if (!tease && lastWho !== `${who}-w`) { await key(who === 'boss' ? '3' : '4'); lastWho = `${who}-w`; }
      } else if (status === 'present') {
        if (who === 'coworker' && !taken.has('coworker-danger')) {
          taken.add('coworker-danger');
          await sleep(350);
          await shot('coworker-danger');
          await key('4');
        } else if (who === 'boss' && !taken.has('boss-present')) {
          taken.add('boss-present');
          await sleep(150);
          await shot('boss-present-working');
        }
        if (s.actionType === 'slack') await key(who === 'boss' ? '3' : '4');
      } else if (s.actionType !== 'slack') {
        lastWho = null;
        slackKey = slackKey === '1' ? '2' : '1';
        await key(slackKey);
      }
    }
    await sleep(70);
  }
  await sleep(700);
  const end1 = await getState();
  await shot(`ending-${end1.ending}`);

  // 第二輪：一直摸魚，等老闆抓包 → fired
  await key('r');
  await waitPhase('title');
  await key('Space');
  for (let i = 0; i < 200; i++) {
    const s = await getState();
    if (s.phase === 'level' || s.phase === 'ending') break;
    if (s.phase === 'calibration' && !s.calibrationComplete) await passCalibration();
    if (['story', 'levelIntro'].includes(s.phase)) await key('Enter');
    await sleep(150);
  }
  await key('1');
  const s2 = await waitPhase('ending', 90000);
  await sleep(250);
  await shot(`ending-${s2.ending}-caught`);

  await browser.close();
  server.close();

  console.log(`[smoke] ${shots.length} screenshots → ${OUT}`);
  console.log(`[smoke] ${missingResources} resource request(s) failed (missing assets / vendor files, expected)`);
  if (pageErrors.length) {
    console.error(`[smoke] ${pageErrors.length} page error(s):\n${pageErrors.join('\n')}`);
    process.exit(1);
  }
  console.log('[smoke] OK');
}

main().catch((err) => {
  console.error('[smoke] FAILED', err);
  process.exit(1);
});
