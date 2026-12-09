# 待辦清單

依組別分工。完成一項就把 `[ ]` 改成 `[x]` 並 commit（改這個檔案不用事先討論）。數值設定都在 `js/config.js`，素材規格見 `assets/images/README.md`、`assets/sounds/README.md`。

---

## 動作辨識組（`js/detection/`、`model/`）

### 訓練資料與模型

- [ ] 讀完 [TRAINING.md](TRAINING.md)
- [ ] 決定攝影機位置與高度，在地上貼**站位標記**（錄製與展場用同一個位置）
- [ ] 在 Teachable Machine 建立 5 個類別：`伸懶腰`、`偷吃零食`、`打字`、`講電話`、`無動作`
- [ ] 三位組員都錄過每個類別（每類 300～500 張以上；`無動作` 可多一些）
- [ ] 至少再找 2 位非組員錄製（不同身高、體型、衣服）
- [ ] `講電話`、`偷吃零食` 左右手都錄
- [ ] `無動作` 包含過渡姿勢（手舉到一半、放下途中、抓頭、走進走出畫面）
- [ ] 不同光線（開關燈、白天晚上）各錄一些
- [ ] 用 Preview 完成 TRAINING.md 第 9 節的檢查清單
- [ ] 匯出模型放進 `model/`（`model.json`、`metadata.json`、`weights.bin`）並 commit
- [ ] Teachable Machine 專案存檔（Download project to file）放到組的雲端硬碟

### 調整與驗證

- [ ] 按 `D` 開除錯畫面，記錄每個動作在遊戲中的平均機率
- [ ] 調整 `MODEL.confidenceThreshold`（預設 0.8）
- [ ] 調整 `SMOOTHING.holdMs`（預設 400，建議 300～600）
- [ ] 實測「伸懶腰 → 打字」「偷吃零食 → 講電話」切換所需時間，確認在 2.5 秒（`NPC.warningMs + NPC.graceMs`）內綽綽有餘
- [x] 辨識輸入與 Teachable Machine 一致：置中裁成正方形並鏡像後才送進 PoseNet（`MODEL.squareCrop`、`MODEL.mirrorInput`、`MODEL.inputSize`）
- [x] 離線 PoseNet 權重：`vendor/posenet/` 有檔案時改讀本機，否則連 Google（`MODEL.posenetMirrorPrefix`）
- [ ] 測試離線：執行 `npm run vendor` → **拔掉網路**（或 DevTools → Network → Offline）→ `Ctrl+F5` → 模型模式能正常載入，Network 面板中沒有 `storage.googleapis.com` 請求
- [ ] 測試 fallback：刪掉 `vendor/posenet/`、恢復網路 → 仍可從網路載入

---

## 遊戲邏輯組（`js/game/`）

- [ ] 完成狀態機：title → calibration → story → 各關 [levelIntro → level] → ending → title
- [ ] 老闆／同事排程符合 `NPC` 的所有限制（`startBufferMs`、`endBufferMs`、`minGapMs`、停留 2.5～4 秒）
- [ ] 抓包、同事扣分、工作加分、結局判定符合 `docs/ARCHITECTURE.md` 的規則 1～7
- [ ] 用 `?mode=keyboard&speed=4&seed=42` 快速跑完整個流程，三種結局都看過
- [ ] 為計分與 NPC 排程寫單元測試（`npm test`）
- [ ] **多人實測調整 `RULES.masterThreshold`**（預設 500）：至少 5 人用身體實際玩，記錄每人分數；目標約 3～4 成的人能拿到「摸魚大師」
- [ ] 依實測調整 `NPC.warningMs`、`NPC.graceMs`（與動作辨識組一起看延遲）、`RULES.coworkerPenalty`
- [ ] 確認被老闆抓包時直接進入「慘遭開除」結局，不會卡在關卡中

---

## 畫面音效組（`js/ui/`、`js/audio/`、`assets/`）

### 圖片（放在 `assets/images/`，檔名見 `config.ASSETS.images`）

缺圖時遊戲會畫佔位圖形，所以可以邊做邊放。詳細規格見 [assets/images/README.md](../assets/images/README.md)。

- [ ] `office.png`：辦公室背景，1280×720
- [ ] `boss.png`：老闆，透明背景 PNG，約 400×600
- [ ] `coworker.png`：同事，透明背景 PNG，約 400×600
- [ ] `ending-master.png`：「摸魚大師」結局圖，1280×720
- [ ] `ending-normal.png`：「普通員工」結局圖，1280×720
- [ ] `ending-fired.png`：「慘遭開除」結局圖，1280×720
- [ ] 圖片放進遊戲後實際檢查：背景上的玩家影像、HUD 文字是否看得清楚

### 音效（放在 `assets/sounds/`，檔名見 `config.ASSETS.sounds`）

缺檔時會用 WebAudio 合成替代音。可以自己錄，或從 [Freesound](https://freesound.org/)、[Pixabay](https://pixabay.com/sound-effects/) 找（注意授權，CC0 或 Pixabay License 最省事；需要標示出處的請記在 `assets/sounds/README.md`）。

- [ ] `footsteps.mp3`：老闆／同事接近的腳步聲（約 1.5 秒，配合 `NPC.warningMs`）
- [ ] `caught.mp3`：被老闆抓包
- [ ] `score.mp3`：得分
- [ ] `penalty.mp3`：被同事扣分
- [ ] `level-start.mp3`：關卡開始
- [ ] `ending-good.mp3`：好結局（摸魚大師／普通員工）
- [ ] `ending-bad.mp3`：壞結局（慘遭開除）
- [ ] 音量統一（同一台喇叭聽起來差不多大聲），檔案頭尾的空白剪掉

### 畫面

- [ ] 玩家影像水平鏡像（`VIDEO.mirror`）
- [ ] HUD：分數、關卡名稱與目標、剩餘時間、目前動作
- [ ] 老闆／同事預警提示（腳步聲＋畫面提示）、出現、離開
- [ ] 飄字特效（+10、-30）、被抓包閃紅
- [x] 動作測試畫面：四個動作各維持 0.6 秒才打勾，全部通過才進下一步（`state.calibration*`、`CALIBRATION`）
- [ ] 除錯畫面（`D`）：FPS、辨識機率、骨架、目前模式
- [ ] 在投影機／大螢幕上檢查字體大小

---

## 全組：展場準備

- [ ] 展場電腦執行 `npm run vendor`，**拔網路實際玩一輪**（含模型模式）
- [ ] 展場電腦裝好 Chrome／Edge、VS Code＋Live Server（或 Node.js），事先允許攝影機權限
- [ ] 地上貼**站位標記**（腳印膠帶），旁邊放一張動作示意圖（五個動作的姿勢）
- [ ] **光線**：玩家正面打光、不要背對窗戶；帶一盞補光燈備用
- [ ] **背景**：攝影機拍不到排隊的人（調整角度或用屏風／牆）
- [ ] 喇叭／耳機音量測試；開場先按一下鍵盤解鎖音效
- [ ] 按 `F` 全螢幕；準備一個鍵盤模式（`?mode=keyboard`）的書籤當作攝影機出問題時的備案
- [ ] 準備延長線、備用網路攝影機
- [ ] 展場前一天在現場（或相似環境）用新的人實測，必要時補錄訓練資料
