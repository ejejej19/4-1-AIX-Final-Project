# 架構說明

純前端，不需要打包工具。瀏覽器直接載入 ES modules，透過本機伺服器（VS Code Live Server 或 `npm start`）執行。

```
攝影機 ──► detection/ ──► getDetection() ──► game/ ──► getState() ──► ui/renderer
                                              │
                                              └─ bus 事件 ──► audio/sound、ui（飄字特效）
```

## 檔案與負責範圍

| 路徑 | 內容 | 負責 |
|---|---|---|
| `index.html` `css/` | 頁面、函式庫載入（本機 vendor/ 優先，否則 CDN） | 共用 |
| `js/config.js` | **所有數值與文字**：動作、門檻、時間、關卡、素材路徑 | 共用（改數值只改這裡） |
| `js/events.js` | EventBus | 共用 |
| `js/main.js` | 進入點：p5 instance、把模組接起來、全域按鍵 | 共用 |
| `js/detection/` | 動作辨識（Teachable Machine／鍵盤模擬／平滑化） | 動作辨識組 |
| `js/game/` | 狀態機、關卡流程、計分、老闆同事排程、結局判定 | 遊戲邏輯組 |
| `js/ui/` | 畫面繪製、HUD、素材載入（缺圖時畫佔位圖） | 美術／畫面組 |
| `js/audio/` | 音效（缺檔時用 WebAudio 合成） | 美術／畫面組 |
| `model/` | Teachable Machine 匯出的模型 | 動作辨識組 |
| `assets/` | 圖片、音效 | 美術組 |
| `tests/` | `node --test` 單元測試（純邏輯模組） | 各組各自 |

**模組之間不互相 import**（只 import `config.js`），全靠 `main.js` 傳入的參數與 `bus` 事件溝通。

---

## 共用資料形狀

### Detection（detection → game / ui）

```js
{
  action: 'stretch' | 'snack' | 'typing' | 'phone' | 'idle', // 平滑後的穩定動作
  stable: boolean,        // 是否已維持 SMOOTHING.holdMs
  rawAction: string,      // 這一幀未平滑的結果
  confidence: number,     // 0~1
  probabilities: { [actionId]: number },
  pose: null | { keypoints: [{ part, score, position: { x, y } }] }, // 影片座標（未鏡像）
}
```

### GameState（game → ui）

```js
{
  phase: 'title' | 'calibration' | 'story' | 'levelIntro' | 'level' | 'ending',
  phaseElapsed: number,      // 秒
  phaseDuration: number,     // 秒（title 為 Infinity）
  phaseTimeLeft: number,     // 秒
  levelIndex: number,        // -1 表示還沒進關卡
  level: null | LevelDef,    // config.LEVELS[levelIndex]
  totalLevels: number,
  score: number,             // 整數
  currentAction: string,     // 遊戲採用的動作 id
  actionType: 'slack' | 'work' | 'idle',
  npc: {
    who: null | 'boss' | 'coworker',
    status: 'none' | 'warning' | 'present',
    timeLeftMs: number,      // 該狀態剩餘時間
    graceLeftMs: number,     // present 時剩餘寬限
  },
  calibration: { [actionId]: boolean }, // 動作測試階段已通過的動作
  calibrationRequired: string[],        // 必須通過的動作（CALIBRATION.actions）
  calibrationProgress: { [actionId]: number }, // 0~1，目前維持進度（通過 = 1）
  calibrationComplete: boolean,         // 全部通過（停留 doneDelayMs 後進入 story）
  caught: boolean,
  caughtBy: null | 'boss',
  ending: null | 'master' | 'normal' | 'fired',
}
```

---

## 模組介面

### `js/detection/index.js`

```js
createDetector({ video, config, bus, mode }) → {
  mode: 'model' | 'keyboard',     // 實際使用的模式（auto 載入失敗時變成 keyboard）
  ready: Promise<void>,
  update(nowMs),                  // 每幀呼叫，不可阻塞（內部節流非同步辨識）
  getDetection(): Detection,
  handleKey(key): boolean,        // 鍵盤 1/2/3/4/0 模擬動作；model 模式下也可用來覆寫（除錯）
  dispose(),
}
```

- `mode: 'auto'` → 嘗試載入 `model/`，失敗就改用鍵盤模式並 `bus.emit('detector:mode', { mode })`
- stable 動作改變時 `bus.emit('action:change', { action, prevAction })`

### `js/game/index.js`

```js
createGame({ bus, config, rng }) → {
  update(dtMs, detection),
  getState(): GameState,
  handleKey(key): boolean,  // title：空白／Enter 開始；story/levelIntro：Enter 跳過；calibration 只有 CALIBRATION.allowSkip 時可跳過
  start(),                  // title → calibration
  reset(),                  // 回到 title
}
```

規則：
1. 流程：title → calibration（無時間限制）→ story(10s) → 每關 [levelIntro → level] → ending(10s) → title
   - calibration：`CALIBRATION.actions` 每個動作都要 stable 且連續維持 `holdMs` 才通過（換動作則該動作進度歸零），
     每通過一個發 `calibration:pass { action, done, total }`；全部通過後停留 `doneDelayMs` 自動進入 story
2. level 中，stable 的 slack 動作每秒加 `ACTION_META[a].pointsPerSecond` 分
3. 老闆／同事：`warning`（預警 `NPC.warningMs`）→ `present`（寬限 `NPC.graceMs` 後開始判定）→ 離開
4. 老闆在場、寬限已過、動作為 slack → 抓包 → 直接進 ending（fired）。idle 依 `RULES.idleIsSafe`
5. 同事在場、寬限已過、動作為 slack → 扣 `RULES.coworkerPenalty`（每次出現最多一次）
6. NPC 在場時做 work 動作 → 每秒 `RULES.workBonusPerSecond`
7. 結局：被抓 → fired；分數 ≥ `RULES.masterThreshold` → master；否則 normal

### `js/ui/menu.js`（右上角選單）

```js
createMenu({ p, config }) → {
  isOpen, open(), close(), isAvailable(phase),   // title 畫面不顯示
  click(x, y, phase) → { handled, action? },     // action: resume | restart | stop | mute | debug | fullscreen
  key(key, phase)    → { handled, action? },     // Esc 開關；開啟時吃掉所有按鍵
  updateHover(x, y, phase) → boolean,            // 是否該顯示手指游標
  draw(phase, ui, mouse),                        // 在所有畫面最上層繪製
}
```

- 選單開啟時 `main.js` 以 `game.update(0, …)` 暫停遊戲；選到的 action 由 `main.js` 執行
  （restart → `game.start()`、stop → `game.reset()`）
- 右上角 1194–1260 × 14–80 保留給選單按鈕，其他畫面不要在這裡放東西

### `js/ui/renderer.js` / `js/ui/assets.js`

```js
loadAssets(p, config) → { images: { [name]: p5.Image | null }, isLoaded(name) }
createRenderer({ p, config, bus, assets }) → {
  draw(state, detection, video, ui /* { debug, detectorMode, muted, fps } */),
}
```

- 畫布 1280×720，玩家影像要**水平鏡像**
- 素材不存在時畫佔位圖形，不可報錯
- 訂閱 bus 事件做飄字（+10、-30）、閃紅等特效

### `js/audio/sound.js`

```js
createSound({ bus, config }) → { unlock(), play(name), setMuted(bool), muted: boolean }
```

- 自己訂閱 bus 事件播放對應音效
- 音檔不存在時用 WebAudio 合成替代音

---

## 按鍵

| 鍵 | 功能 |
|---|---|
| 空白 / Enter / 滑鼠點擊 | 開始、跳過說明階段 |
| 1 / 2 / 3 / 4 / 0 | 鍵盤模式：伸懶腰／偷吃零食／打字／講電話／無動作 |
| Esc / 右上角 ☰ | 開關選單（遊戲暫停）；選單內 ↑↓ 選擇、Enter 確定 |
| R | 停止此輪（回到標題） |
| M | 靜音 |
| D | 除錯資訊（FPS、辨識機率、骨架） |
| F | 全螢幕 |

## URL 參數

`?mode=keyboard`、`?mode=model`、`?speed=4`、`?seed=42`、`?debug=1`
