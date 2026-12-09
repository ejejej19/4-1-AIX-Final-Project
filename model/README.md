# model/ — Teachable Machine 動作模型

把 Teachable Machine 匯出的姿勢模型放在這個資料夾。**沒有這些檔案時，遊戲會自動改用鍵盤模式**（1 伸懶腰／2 偷吃零食／3 打字／4 講電話／0 無動作），不會壞掉。

## 匯出步驟

1. 到 [Teachable Machine](https://teachablemachine.withgoogle.com/) 建立 **Pose Project（姿勢專案）**。
2. 建立以下類別並錄製樣本（類別名稱要能對應到 `js/config.js` 的 `MODEL.labelMap`）：

   | 遊戲動作 | 建議類別名稱（擇一） | 動作說明 |
   |---|---|---|
   | stretch | `stretch` 或 `伸懶腰` | 雙手舉過頭 |
   | snack | `snack`、`偷吃零食` 或 `吃零食` | 手靠近嘴巴 |
   | typing | `typing` 或 `打字` | 雙手平放在前方同一高度 |
   | phone | `phone` 或 `講電話` | 單手貼在耳邊 |
   | idle | `idle`、`無動作` 或 `none` | 自然站好（也請錄一些過渡姿勢） |

   名稱比對不分大小寫、會忽略前後空白；**沒有列在 labelMap 的類別一律當成 idle**（瀏覽器 console 會提示）。想用別的名稱，就在 `labelMap` 加一行對應。
3. 訓練完成後按 **Export Model → Tensorflow.js → Download**（不要選 Upload），解壓縮。
4. 把下面 3 個檔案直接放進 `model/`：

   ```
   model/
   ├── model.json
   ├── metadata.json
   └── weights.bin
   ```

## 確認是否成功

用本機伺服器開啟遊戲（`npm start` 或 VS Code Live Server），開啟瀏覽器 console：

- 看到 `[detection] model loaded, classes: ...` → 使用模型辨識
- 看到「改用鍵盤模式」的警告 → 檔案缺少或路徑錯誤，請檢查上面 3 個檔案

網址加上 `?mode=model` 可強制使用模型（載入失敗會顯示錯誤）；`?mode=keyboard` 則完全不載入模型。模型模式下仍可按 1～4 暫時覆寫動作（除錯用），按 0 回到模型辨識。

## 可調整的參數（`js/config.js`）

- `MODEL.confidenceThreshold`：最高機率低於此值時視為 idle（預設 0.8）
- `MODEL.predictIntervalMs`：辨識頻率（預設 100ms ≈ 10 次／秒）
- `MODEL.squareCrop` / `MODEL.mirrorInput` / `MODEL.inputSize`：辨識前把攝影機畫面「置中裁成正方形、左右鏡像、縮成 257×257」，和 Teachable Machine 錄製樣本時的畫面一致。用 TM 網頁內建攝影機錄的模型請保持預設（true / true / 257）
- `MODEL.posenetMirrorPrefix`：PoseNet 權重的本機鏡像位置（預設 `vendor/posenet/`，由 `npm run vendor` 下載）；找不到時自動改從 Google 下載，展場離線前記得先跑一次
- `SMOOTHING.holdMs`：動作要連續維持多久才算數（預設 400ms）
