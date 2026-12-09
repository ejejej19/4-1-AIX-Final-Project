# 音效素材

檔名與路徑由 `js/config.js` 的 `ASSETS.sounds` 決定。**檔案不存在時遊戲會用 WebAudio 合成簡單的替代音**，不會出錯，所以可以做好一個放一個。

| 名稱（程式內） | 檔案 | 什麼時候播放 | 建議長度 |
|---|---|---|---|
| `footsteps` | `footsteps.mp3` | 老闆／同事即將出現的預警 | 約 1.5 秒（對應 `NPC.warningMs = 1500`） |
| `caught` | `caught.mp3` | 被老闆抓包 | 1～2 秒 |
| `score` | `score.mp3` | 得分 | 0.3 秒以內（會頻繁播放，要短而不吵） |
| `penalty` | `penalty.mp3` | 被同事看到、扣分 | 0.5～1 秒 |
| `levelStart` | `level-start.mp3` | 關卡開始 | 約 1 秒 |
| `endingGood` | `ending-good.mp3` | 好結局（摸魚大師／普通員工） | 2～5 秒 |
| `endingBad` | `ending-bad.mp3` | 壞結局（慘遭開除） | 2～5 秒 |

## 格式建議

- **MP3**，44.1 kHz，128 kbps 即可；單聲道或立體聲都可以。
- 頭尾的空白剪掉（可用 [Audacity](https://www.audacityteam.org/)），否則會有延遲感。
- 所有音效**音量差不多**（Audacity：效果 → 正規化／Loudness Normalization）。
- 檔名和上表**完全一樣**（小寫、用 `-` 連接）。想改格式（例如 `.wav`／`.ogg`）要同時修改 `js/config.js` 的 `ASSETS.sounds`（共用檔，先跟組員說）。
- 瀏覽器規定使用者互動後才能播放聲音：遊戲開始前要先按一下鍵盤或點一下畫面。

## 去哪裡找

- [Freesound](https://freesound.org/)：需要註冊才能下載。注意每個音效的授權：**CC0** 可直接用；**CC BY** 要標示作者；**CC BY-NC** 限非商業用途（課堂作品可用，也要標示）；授權不明的不要用。
- [Pixabay 音效](https://pixabay.com/sound-effects/)：Pixabay License，可免費使用、不強制標示出處。
- 自己錄：手機錄音也可以（腳步聲、「欸！」等），錄完用 Audacity 剪輯、降噪。

## 素材來源

使用他人素材請記錄在這裡（CC BY 授權必須標示）。

| 檔案 | 作者／來源網址 | 授權 |
|---|---|---|
| | | |
