# 魚你無關

> 用身體摸魚的體感遊戲：趁老闆不在時伸懶腰、偷吃零食賺「摸魚積分」，老闆一出現就要立刻假裝打字、講電話！

- 組員：許雅柔、陳奕潔、施羽庭
- 技術：[Teachable Machine](https://teachablemachine.withgoogle.com/)（Pose，PoseNet）＋ [p5.js](https://p5js.org/) ＋ TensorFlow.js
- 純前端、免安裝套件，用 VS Code 編輯、在瀏覽器（Chrome / Edge）本機執行

相關文件：

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)：程式架構、模組介面、共用資料格式
- [docs/TRAINING.md](docs/TRAINING.md)：怎麼錄出好的 Teachable Machine 訓練資料、怎麼調門檻
- [docs/TASKS.md](docs/TASKS.md)：各組待辦清單
- [assets/images/README.md](assets/images/README.md)、[assets/sounds/README.md](assets/sounds/README.md)：圖片／音效檔名與規格

---

## 目錄

1. [遊戲玩法](#遊戲玩法)
2. [快速開始（Windows）](#快速開始windows)
3. [沒有模型也能測：鍵盤模式](#沒有模型也能測鍵盤模式)
4. [按鍵與 URL 參數](#按鍵與-url-參數)
5. [放入 Teachable Machine 模型](#放入-teachable-machine-模型)
6. [離線模式（展場用）](#離線模式展場用)
7. [單元測試](#單元測試)
8. [資料夾結構](#資料夾結構)
9. [分工](#分工)
10. [Git 協作](#git-協作)
11. [常見問題](#常見問題)

---

## 遊戲玩法

你是一名辦公室員工，趁老闆不在時偷偷摸魚。站在攝影機前用**身體動作**操作遊戲：

| 動作 | 類型 | 怎麼做 | 效果 | 鍵盤模式按鍵 |
|---|---|---|---|---|
| 伸懶腰 | 摸魚 | 雙手舉過頭 | 每秒 +10 分 | `1` |
| 偷吃零食 | 摸魚 | 手靠近嘴巴 | 每秒 +10 分 | `2` |
| 打字 | 工作 | 雙手平放在前方同一高度，手指有動作 | NPC 在場時每秒 +2 分 | `3` |
| 講電話 | 工作 | 單手貼在耳邊 | NPC 在場時每秒 +2 分 | `4` |
| 無動作 | — | 自然站好 | 不加分；老闆在場時也不算摸魚 | `0` |

> 以上數值都來自 `js/config.js`（`ACTION_META`、`RULES`），改數值只需要改那個檔案。

### 規則

- 動作要**連續維持 0.4 秒**（`SMOOTHING.holdMs = 400`）才會被遊戲採用，避免一閃而過的誤判。
- **老闆／同事出現前有預警**：先聽到腳步聲，1.5 秒後（`NPC.warningMs`）才走進來；進來後還有 1 秒寬限（`NPC.graceMs`）讓你切換動作，之後才開始判定。每次停留 2.5～4 秒。
- **老闆**在場、寬限結束時你還在摸魚 → 當場抓包，直接進入「慘遭開除」結局。
- **同事**在場、寬限結束時你還在摸魚 → 扣 30 分（`RULES.coworkerPenalty`，每次出現最多扣一次）。
- 老闆或同事在場時認真做工作動作 → 每秒 +2 分（`RULES.workBonusPerSecond`）。
- 老闆在場時「無動作」不算摸魚（`RULES.idleIsSafe = true`），換動作的過渡期不會被誤判抓包。

### 流程與關卡

```
標題 → 動作測試（四個動作全部通過）→ 故事說明(10 秒) → 6 輪關卡（每輪先顯示說明）→ 結局(10 秒) → 回到標題
```

| 關卡 | 說明畫面 | 遊戲時間 | 老闆 | 同事 | 目標 |
|---|---|---|---|---|---|
| Level 1｜摸魚新手村 | 5 秒 | 30 秒 | 0 | 0 | 學習基本偷懶動作，完成指定姿勢累積積分 |
| Level 2｜老闆突襲 | 5 秒 | 20 秒 | 2 | 0 | 老闆突然出現！立即切換成工作動作，避免被抓包 |
| Level 3｜同事來了 | 5 秒 | 20 秒 | 0 | 2 | 同事突然出現提醒，快速反應、假裝認真工作 |
| Level 4｜終極職場生存戰 第 1 輪 | 5 秒 | 20 秒 | 1 | 1 | 隨機切換偷懶與工作模式，考驗反應速度 |
| Level 4｜終極職場生存戰 第 2 輪 | 2 秒 | 20 秒 | 2 | 1 | 事件變多了，保持警覺！ |
| Level 4｜終極職場生存戰 第 3 輪 | 2 秒 | 20 秒 | 3 | 0 | 最後一輪，老闆瘋狂巡邏，撐過去！ |

- 老闆／同事出現的時間點每次隨機（關卡開始 3 秒後才可能出現、結束前 1.5 秒不再出現、兩次之間至少隔 1.5 秒）。
- **動作測試**：伸懶腰、偷吃零食、打字、講電話四個動作，每個都要被穩定偵測到並維持 0.6 秒才會打勾；四個都通過後自動進入故事說明。沒有時間限制、預設不能跳過，確保鏡頭真的認得這位玩家（設定在 `js/config.js` 的 `CALIBRATION`，展示時可把 `allowSkip` 改成 `true`）。
- 一整場約 3 分鐘。故事、關卡說明可以按 `Enter` 跳過。
- 關卡畫面右下角的任務面板會顯示每個任務的姿勢小圖和動作提示（`ACTION_META[*].cue`）。

### 結局

| 結局 | 條件 |
|---|---|
| 摸魚大師 | 成功過關，且分數 ≥ 500（`RULES.masterThreshold`，需實測後調整） |
| 普通員工 | 成功過關，但積分不足 |
| 慘遭開除 | 偷懶時被老闆當場抓包 |

---

## 快速開始（Windows）

### 需要準備

- **Chrome 或 Edge**（建議最新版）與一顆**網路攝影機**（筆電內建的就可以）
- **VS Code**
- **Node.js 22 LTS**（[nodejs.org](https://nodejs.org/) 下載安裝）：方法 B、`npm test`、`npm run vendor` 會用到。只用方法 A 玩遊戲的話可以不裝。
- 第一次執行需要**網路**（從 CDN 載入函式庫、下載 PoseNet 權重），展場離線請看[離線模式](#離線模式展場用)。

> ⚠️ **不能直接雙擊 `index.html`！** 用 `file://` 開啟時，瀏覽器會擋掉 ES modules 與模型檔的讀取，攝影機也可能無法使用。一定要透過下面兩種方法之一，用 `http://127.0.0.1:5500` 或 `http://localhost:5500` 開啟。

### 方法 A：VS Code + Live Server（推薦）

1. 在 VS Code 選 **檔案 → 開啟資料夾**，打開這個專案資料夾（最上層，看得到 `index.html` 的那層）。
2. 右下角跳出「建議安裝擴充功能」時按安裝；或到擴充功能搜尋 **Live Server**（作者 Ritwick Dey）安裝。
3. 在左側檔案總管的 `index.html` 上**按右鍵 → Open with Live Server**。
4. 瀏覽器會自動開啟 `http://127.0.0.1:5500/index.html`。存檔後頁面會自動重新整理。

專案已在 `.vscode/settings.json` 設定好 port 5500。

### 方法 B：`npm start`

在 VS Code 按 `` Ctrl+` `` 開終端機，輸入：

```bash
npm start
```

會用 `npx` 臨時下載 [http-server](https://www.npmjs.com/package/http-server) 並在 port 5500 啟動、自動開啟瀏覽器（停止按 `Ctrl+C`）。若 port 5500 已被 Live Server 佔用，請先把 Live Server 關掉（VS Code 右下角的 **Port : 5500** 按一下）。

### 攝影機權限

- 第一次開啟時瀏覽器會詢問「是否允許使用攝影機」，請按**允許**。
- 不小心按到封鎖：點網址列左邊的鎖頭／設定圖示 → 攝影機 → 允許，然後重新整理。
- 攝影機只能在 `localhost`、`127.0.0.1` 或 `https` 網址使用。用區網 IP（例如 `http://192.168.x.x:5500`）從別台電腦連線會打不開攝影機。
- 攝影機被其他程式（Teams、Meet、LINE、OBS…）佔用時會打不開，請先關掉那些程式。

### 第一次開啟會看到什麼

預設是 `auto` 模式：會嘗試載入 `model/` 裡的模型，**載入失敗（例如還沒放模型）就自動改成鍵盤模式**，遊戲照樣可以玩。按 `D` 可以看到目前的模式、FPS 與辨識機率。

---

## 沒有模型也能測：鍵盤模式

還沒訓練好模型、或想專心測遊戲流程時，在網址後面加上 `?mode=keyboard`：

```
http://127.0.0.1:5500/index.html?mode=keyboard
```

用數字鍵模擬動作：`1` 伸懶腰、`2` 偷吃零食、`3` 打字、`4` 講電話、`0` 無動作。

搭配其他參數會更方便，例如加速 4 倍並固定 NPC 出現時間：

```
http://127.0.0.1:5500/index.html?mode=keyboard&speed=4&seed=42&debug=1
```

---

## 按鍵與 URL 參數

### 按鍵

| 鍵 | 功能 |
|---|---|
| 空白鍵 / `Enter` / 滑鼠點擊 | 標題畫面開始；跳過故事、關卡說明（動作測試不能跳過） |
| `1` `2` `3` `4` `0` | 鍵盤模式：伸懶腰／偷吃零食／打字／講電話／無動作（模型模式下也可以用來覆寫，方便除錯） |
| `Esc` / 右上角 ☰ | 開關選單（開啟時遊戲暫停）：繼續遊戲、重新開始、停止此輪、音效、除錯資訊、全螢幕。選單內可用 ↑↓ 選擇、`Enter` 確定 |
| `R` | 停止此輪（回到標題） |
| `M` | 靜音／取消靜音 |
| `D` | 顯示／隱藏除錯資訊（FPS、辨識機率、骨架） |
| `F` | 全螢幕 |

> 瀏覽器規定使用者互動之後才能播放聲音，所以**開場要先按一下鍵盤或點一下畫面**才會有音效。

### URL 參數

| 參數 | 說明 |
|---|---|
| （不加） | `auto`：先試模型，失敗就改用鍵盤模式 |
| `?mode=keyboard` | 不用模型，用鍵盤 1/2/3/4/0 模擬動作（攝影機仍會嘗試開啟，讓畫面有玩家影像） |
| `?mode=model` | 強制使用 Teachable Machine 模型 |
| `?speed=4` | 遊戲時間加速（測試用，最小 0.1） |
| `?seed=42` | 固定亂數種子，讓老闆／同事每次在同樣時間出現 |
| `?debug=1` | 一開始就顯示除錯資訊 |

多個參數用 `&` 連接，例如 `?mode=keyboard&speed=4`。

---

## 放入 Teachable Machine 模型

詳細的錄製技巧請看 **[docs/TRAINING.md](docs/TRAINING.md)**，這裡只列步驟：

1. 到 [Teachable Machine](https://teachablemachine.withgoogle.com/) → **Get Started → Pose Project**。
2. 建立 5 個類別，名稱用 `伸懶腰`、`偷吃零食`、`打字`、`講電話`、`無動作`（或英文 `stretch`、`snack`、`typing`、`phone`、`idle`）。類別名稱必須能在 `js/config.js` 的 `MODEL.labelMap` 找到，**沒有對應到的類別會被當成「無動作」**（瀏覽器主控台會出現警告）。
3. 錄製資料 → **Train Model** → **Export Model** → 選 **Tensorflow.js** 分頁 → **Download** → **Download my model**。
4. 解壓縮下載的 zip，把裡面的三個檔案**直接**放進 `model/`（不要多一層資料夾）：

   ```
   model/
   ├── model.json
   ├── metadata.json
   └── weights.bin
   ```

5. 重新整理遊戲頁面，按 `D` 確認模式顯示為 model。

更多說明見 [model/README.md](model/README.md)。

---

## 離線模式（展場用）

平常 `index.html` 會先找 `vendor/` 裡的函式庫，找不到才從 CDN（jsdelivr）下載。展場網路不穩時，先在**有網路**的地方執行：

```bash
npm run vendor
```

它會下載：

| 檔案 | 用途 |
|---|---|
| `vendor/p5.min.js` | p5.js 1.9.4 |
| `vendor/tf.min.js` | TensorFlow.js 1.3.1 |
| `vendor/teachablemachine-pose.min.js` | @teachablemachine/pose 0.8.6 |
| `vendor/posenet/mobilenet/float/075/model-stride16.json` ＋ 權重 `.bin` | PoseNet 骨架模型權重（依 `model/metadata.json` 的設定決定下載哪一組） |

只想下載三個函式庫：`npm run vendor -- --no-posenet`。

> **PoseNet 權重**：Teachable Machine Pose 執行時需要 PoseNet 權重（約數 MB），原本是從 `storage.googleapis.com` 下載。遊戲會先找 `vendor/posenet/`（`MODEL.posenetMirrorPrefix`），找不到才連 Google。所以**執行過 `npm run vendor` 之後，模型模式可以完全離線執行**。展場前仍請拔網路實測一次。

- `vendor/` 已列在 `.gitignore`，每台電腦各自執行 `npm run vendor` 產生。
- 重新訓練模型後（特別是 Teachable Machine 的 PoseNet 設定有變），請再跑一次 `npm run vendor`。
- 腳本在 `tools/vendor.mjs`，不需要安裝任何套件；下載失敗會顯示原因並以錯誤碼結束。

---

## 單元測試

```bash
npm test
```

用 Node.js 內建的 `node --test` 執行 `tests/` 裡的測試（遊戲邏輯、平滑化等不需要瀏覽器的純邏輯模組）。改了 `js/game/` 或 `js/detection/` 的邏輯後請跑一次。

---

## 資料夾結構

```
.
├── index.html              頁面＋函式庫載入（vendor/ 優先，否則 CDN）
├── css/style.css           版面（畫布等比縮放）
├── js/
│   ├── config.js           ★ 所有數值與文字：動作、門檻、時間、關卡、素材路徑
│   ├── events.js           EventBus（模組之間用事件溝通）
│   ├── main.js             進入點：p5、把模組接起來、全域按鍵、URL 參數
│   ├── detection/          動作辨識（Teachable Machine／鍵盤模擬／平滑化）
│   ├── game/               狀態機、關卡流程、計分、老闆同事排程、結局判定
│   ├── ui/                 畫面繪製、HUD、右上角選單、素材載入（缺圖時畫佔位圖）
│   └── audio/              音效（缺檔時用 WebAudio 合成）
├── model/                  Teachable Machine 匯出的 model.json / metadata.json / weights.bin
├── assets/
│   ├── images/             背景、老闆、同事、結局圖（見 README）
│   └── sounds/             音效（見 README）
├── tests/                  node --test 單元測試
├── tools/vendor.mjs        npm run vendor：下載離線用函式庫與 PoseNet 權重
├── vendor/                 （自動產生，不進 Git）
├── docs/                   ARCHITECTURE / TRAINING / TASKS
└── .vscode/                Live Server 設定、建議擴充功能
```

---

## 分工

| 組別 | 負責資料夾 | 主要工作 |
|---|---|---|
| **動作辨識組** | `js/detection/`、`model/` | 錄訓練資料、訓練與匯出模型、調整 `MODEL.confidenceThreshold`、`SMOOTHING.holdMs` |
| **遊戲邏輯組** | `js/game/` | 狀態機、關卡流程、計分、老闆／同事排程、結局判定；實測調整 `RULES`、`NPC` |
| **畫面音效組** | `js/ui/`、`js/audio/`、`assets/` | 畫面與 HUD、特效、繪製圖片、收集音效 |
| 共用 | `index.html`、`css/`、`js/config.js`、`js/events.js`、`js/main.js`、`docs/` | 需要全組討論後再改 |

模組之間不互相 import（只 import `config.js`），全靠 `main.js` 傳入的參數與 `bus` 事件溝通，所以各組可以分開開發。介面規格見 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)；待辦清單見 [docs/TASKS.md](docs/TASKS.md)。

---

## Git 協作

- **一個功能一個分支**，從最新的 `main` 開：

  ```bash
  git switch main
  git pull
  git switch -c detection/smoothing   # 命名：組別/功能，例如 game/npc-scheduler、ui/ending-screen
  ```

- **只改自己組的資料夾**。這樣合併時幾乎不會衝突。
- **共用檔案**（`js/config.js`、`js/main.js`、`js/events.js`、`index.html`）要先在群組講好再改，改的時候盡量小、一次只改一件事。只是調數值也請在 commit 訊息寫清楚改了什麼、為什麼。
- 開 Pull Request 前：`git pull origin main` 合併最新版本 → 用 Live Server 實際玩一次 → `npm test` 通過。
- **不要 commit** `vendor/`、`node_modules/`（已在 `.gitignore`）。`model/` 的模型檔要 commit，大家才會用同一份模型。
- 換行統一用 LF（`.vscode/settings.json` 已設定 `files.eol`）。Windows 上建議執行一次 `git config --global core.autocrlf input`，避免整個檔案因為換行符號被標成已修改。

---

## 常見問題

| 問題 | 解法 |
|---|---|
| 雙擊 `index.html` 一片黑／一直「載入中…」 | 不能用 `file://` 開啟，請用 Live Server 或 `npm start` |
| PowerShell 顯示「因為這個系統上已停用指令碼執行」 | 改用 `npm.cmd start`，或在 VS Code 終端機右上角改用 **Command Prompt**；也可以執行 `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| `npm` 不是內部或外部命令 | 還沒安裝 Node.js，或安裝後沒有重開 VS Code |
| 攝影機打不開 | 檢查瀏覽器權限、是否被其他程式佔用、網址是否為 `localhost`／`127.0.0.1` |
| 主控台出現 `model/model.json 404` | 還沒放模型，或多包了一層資料夾；遊戲會自動改成鍵盤模式 |
| 沒有聲音 | 先按任一鍵或點一下畫面；檢查是否按了 `M` 靜音 |
| 動作一直辨識錯誤、閃來閃去 | 見 [docs/TRAINING.md](docs/TRAINING.md) 的疑難排解 |
| 改了程式但畫面沒變 | 按 `Ctrl+F5` 強制重新整理（`npm start` 已關閉快取） |
