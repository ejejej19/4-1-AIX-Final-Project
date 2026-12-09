#!/usr/bin/env node
// =============================================================
// 魚你無關 — 下載離線用函式庫到 vendor/（npm run vendor）
//
// 1. index.html 用到的三個函式庫（p5 / tfjs / teachablemachine-pose）
//    index.html 會先找 vendor/，找不到才用 CDN。
// 2. PoseNet MobileNet 權重（teachablemachine-pose 執行時會從
//    storage.googleapis.com 下載）→ vendor/posenet/...
//    遊戲會優先讀這份本機權重（js/detection 的 fetch 轉址，
//    路徑由 config.MODEL.posenetMirrorPrefix 設定），找不到才連 Google。
//
// 用法：
//   npm run vendor                  下載全部
//   npm run vendor -- --no-posenet  只下載三個函式庫
//
// 不需要安裝任何套件（使用 Node 18+ 內建的 fetch）。
// =============================================================
import { mkdir, readFile, rename, writeFile, rm } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR_DIR = join(ROOT, 'vendor');
const METADATA_PATH = join(ROOT, 'model', 'metadata.json');

// 與 index.html 的 LIBS 保持一致（改版本時兩邊都要改）
const LIBS = [
  ['https://cdn.jsdelivr.net/npm/p5@1.9.4/lib/p5.min.js', 'p5.min.js'],
  ['https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@1.3.1/dist/tf.min.js', 'tf.min.js'],
  ['https://cdn.jsdelivr.net/npm/@teachablemachine/pose@0.8.6/dist/teachablemachine-pose.min.js', 'teachablemachine-pose.min.js'],
];

// @tensorflow-models/posenet（被打包在 teachablemachine-pose 裡）使用的權重位置
const POSENET_BASE = 'https://storage.googleapis.com/tfjs-models/savedmodel/posenet/';
const POSENET_DIR = join(VENDOR_DIR, 'posenet');
// teachablemachine-pose 的預設值（custom-posenet.js fillConfig）
const POSENET_DEFAULTS = { architecture: 'MobileNetV1', outputStride: 16, multiplier: 0.75 };
const MULTIPLIER_DIR = { 1: '100', 0.75: '075', 0.5: '050' };

const TIMEOUT_MS = 60_000;
const RETRIES = 2;

const args = new Set(process.argv.slice(2));
const skipPosenet = args.has('--no-posenet');

function formatBytes(n) {
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024).toFixed(0)} KB`;
}

async function fetchBuffer(url) {
  let lastErr;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0) throw new Error('下載到空檔案');
      return buf;
    } catch (err) {
      lastErr = err;
      // 404 之類的錯誤重試也沒用
      if (/^HTTP 4\d\d/.test(err.message)) break;
      if (attempt < RETRIES) process.stdout.write(`重試 ${attempt + 1}/${RETRIES} … `);
    }
  }
  throw new Error(`${url}\n    → ${lastErr?.cause?.message || lastErr?.message || lastErr}`);
}

// 先寫到 .part 再改名，下載失敗時不會弄壞舊檔案
async function saveAtomic(dest, buf) {
  await mkdir(dirname(dest), { recursive: true });
  const tmp = `${dest}.part`;
  await writeFile(tmp, buf);
  await rename(tmp, dest);
}

async function download(url, dest) {
  const label = relative(ROOT, dest).split('\\').join('/');
  process.stdout.write(`  ↓ ${label} … `);
  try {
    const buf = await fetchBuffer(url);
    await saveAtomic(dest, buf);
    console.log(`完成（${formatBytes(buf.length)}）`);
    return buf;
  } catch (err) {
    console.log('失敗');
    await rm(`${dest}.part`, { force: true });
    throw err;
  }
}

async function readPosenetSettings() {
  let fromMetadata = null;
  try {
    const meta = JSON.parse(await readFile(METADATA_PATH, 'utf8'));
    fromMetadata = meta?.modelSettings?.posenet ?? null;
  } catch {
    // 還沒放模型也沒關係，用預設值
  }
  const settings = { ...POSENET_DEFAULTS, ...(fromMetadata || {}) };
  return { settings, source: fromMetadata ? 'model/metadata.json' : '預設值（model/metadata.json 不存在或沒有 modelSettings）' };
}

// 與 @tensorflow-models/posenet 2.x 組網址的方式相同（tmPose 沒傳 quantBytes → 4 → float）
function posenetModelPath({ architecture, outputStride, multiplier }) {
  const file = `model-stride${outputStride}.json`;
  if (architecture === 'ResNet50') return `resnet50/float/${file}`;
  if (architecture !== 'MobileNetV1') throw new Error(`不支援的 PoseNet architecture：${architecture}`);
  const m = MULTIPLIER_DIR[multiplier];
  if (!m) throw new Error(`不支援的 PoseNet multiplier：${multiplier}（只能是 1 / 0.75 / 0.5）`);
  return `mobilenet/float/${m}/${file}`;
}

async function downloadPosenet() {
  const { settings, source } = await readPosenetSettings();
  const modelPath = posenetModelPath(settings);
  console.log(`\n[2/2] PoseNet 權重（${settings.architecture}, stride ${settings.outputStride}, multiplier ${settings.multiplier}；來源：${source}）`);

  const modelBuf = await download(POSENET_BASE + modelPath, join(POSENET_DIR, modelPath));
  let manifest;
  try {
    manifest = JSON.parse(modelBuf.toString('utf8')).weightsManifest;
  } catch {
    throw new Error(`${modelPath} 不是合法的 JSON`);
  }
  if (!Array.isArray(manifest)) throw new Error(`${modelPath} 裡沒有 weightsManifest`);

  // 權重分片與 model.json 放在同一個資料夾（tfjs 用相對路徑讀）
  const modelDir = modelPath.slice(0, modelPath.lastIndexOf('/') + 1);
  const shards = manifest.flatMap((group) => group.paths || []);
  for (const shard of shards) {
    await download(POSENET_BASE + modelDir + shard, join(POSENET_DIR, modelDir, shard));
  }
  console.log(`  → 網址 ${POSENET_BASE}${modelPath}`);
  console.log(`     對應 vendor/posenet/${modelPath}`);
}

async function main() {
  console.log('魚你無關：下載離線用檔案到 vendor/\n');
  console.log(`[1/${skipPosenet ? 1 : 2}] 函式庫`);
  for (const [url, name] of LIBS) {
    await download(url, join(VENDOR_DIR, name));
  }

  if (skipPosenet) {
    console.log('\n已略過 PoseNet 權重（--no-posenet）。');
  } else {
    await downloadPosenet();
  }

  console.log('\n全部完成！重新整理遊戲頁面即可使用 vendor/ 裡的檔案。');
  if (!skipPosenet) {
    console.log('提醒：重新訓練模型、改了 PoseNet 設定後，請再跑一次 npm run vendor。');
  }
}

main().catch((err) => {
  console.error(`\n下載失敗：${err.message}`);
  console.error('請確認網路連線（學校網路若擋 CDN，可改用手機熱點），然後再執行一次 npm run vendor。');
  process.exitCode = 1;
});
