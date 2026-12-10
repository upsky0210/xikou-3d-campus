---
name: record-campus-video
description: 錄溪口國小 3D 校園的影片——防災演練（地震疏散）、劇本（新生入學等）的自動播放錄成 mp4，含片頭、鐘聲／警報音效。只要使用者說「錄影片」「試錄」「錄一支」「打樣影片」「防災演練影片」「劇本影片」，或要重錄、改影片裡的鏡頭和動作，就用這個 skill。重點：一律用 GPU、先快速預覽再整支錄、動作要真人做得出來。
---

# 錄校園影片（溪口國小 3D 校園）

回覆一律台灣正體中文。專案在 `C:/AI/Claude/3Dmap/site`（別台電腦換成那台的路徑）。

## 0. 規則（每一條都有理由）

- **一律用 GPU（顯示卡）**。`tools/record-drill.mjs` 預設就開 GPU（`--use-angle=d3d11`），**不要設 `GPU=0`**；只有沒有顯示卡的電腦才關。2.5 分鐘的影片用 GPU 約 8 分鐘錄完，軟體算圖要 1 小時以上。
  - 理由：老師反映一支影片等了快 30 分鐘，要求把 GPU 寫進規則。
- **先預覽、再整支錄，整支盡量只錄一次**。多花的時間通常是錄完才發現問題、又重錄。
- **動作要是真人做得出來的**。
  - 學生方塊人手腳的 `rotation.x`：**正的＝往前**（臉在 -Z），負的＝往後。
  - 學生有膝蓋 `limbs.shinL/shinR`。坐椅子：大腿 `+1.5`、小腿 `-1.5`、手 `+0.75`。
  - NPC 老師（makeBlockNPC）沒有膝蓋。
- **劇本寫什麼，畫面就要是什麼**。寫「女生」主角就要是女生，story.js 會暫時換造型。只放照片和現場真的有的東西。
- **影片放 `3Dmap/影片/`**。這個資料夾不上傳 GitHub，影片裡也不能出現真實全名。

## 1. 指令

```bash
cd C:/AI/Claude/3Dmap/site
# 防災演練：教室門牌（例如 406、413）
node tools/record-drill.mjs 406 <輸出資料夾>
# 劇本（js/story.js）
STORY=newstudent node tools/record-drill.mjs newstudent <輸出資料夾>
```

輸出資料夾用 scratchpad，最後把 mp4 複製到 `3Dmap/影片/<中文檔名>.mp4`。

環境變數：

| 變數 | 作用 |
|---|---|
| `STRIDE=10` | 快速預覽：每 10 格截一張、不做影片，約 1 分鐘 |
| `MAXF=1500` | 只錄前 N 格 |
| `FOLLOW=me` | 鏡頭跟主角。防災演練預設跟帶隊導師 |
| `GPU=0` | 關 GPU（不要用） |

## 2. 流程

1. 改好程式後，先跑 `node --check` 檢查要用的 js。
2. 用 `STRIDE=10` 跑預覽，再用 ffmpeg 把 frames 拼成縮圖表，用 Read 看。
   - 拼縮圖表：`-vf "select='not(mod(n\,8))',scale=320:-1,tile=6x10"`
   - **動作、鏡頭要放大看**：用 PIL 裁切重點畫面，例如坐姿、洗手、跌倒、樓梯。
   - 檢查這幾件事：
     - 手腳朝向對不對；
     - 有沒有穿牆或卡在牆裡；
     - 主角性別、服裝對不對；
     - 字幕和卡片是否被擋住。
3. 預覽沒問題，才整支錄（不加 STRIDE）。錄完檢查三件事：
   - 縮圖表；
   - 片長，用 `ffprobe`；
   - 聲音波形：`showwavespic`，確認鐘聲、警報有出現，而且沒有疊在一起。
4. 有改到網站程式，就照專案流程上線：
   1. `node tools/bump-version.mjs`
   2. `node tools/check.mjs`
   3. commit，然後 push
   4. `node tools/check.mjs --live`
   5. 寫 `docs/交接.md` 和 `3Dmap/工作紀錄.md`
5. 用 SendUserFile 傳影片（`display: attach`）。回報時要寫：
   - 內容大綱；
   - 片長；
   - 實際錄製時間；
   - 沒有聽過或沒有截圖確認的部分，要明講。

## 3. 常見問題

- **畫面快轉**：頁面的 rAF 沒凍住。錄影工具用 `window.__rafHold` 凍住，新程式不要自己另開計時器。
- **音效疊在一起**：排在未來時間播的音（鐘聲），錄影工具會照排程時間記錄。新音效請用 `AudioScheduledSourceNode.start(when)`。
- **樓梯鏡頭卡牆**：跟主角時，鏡頭固定在轉角平台；劇本可以走到全程九成多就轉場。
- **劇本鏡頭穿牆、穿人、被樹擋住**（12-10 新生入學重錄學到的）：
  - 走路用 story.js 的跟拍 `setShot(chase)`：鏡頭放在主角**剛走過的路**上，不會在牆裡。不要用一般第三人稱鏡頭。
  - 樓梯用 `stairShot`：鏡頭在她走的那一道上方，不要放在兩道中間（扶手會擋）。
  - 站著講話的場景用固定機位 `fixed()`。位置先用無畫面 Chrome 從幾個方向試拍、挑沒擋到的，比一直重跑預覽快。
  - 路上站著的老師 NPC 要藏起來：判斷距離要算到**路線的線段**，只算轉角點會漏掉。
  - 溜滑梯這類設施有自己的鏡頭：用 `useSpot(..., cam)` 指定，滑完那一格就接回劇本鏡頭。
- **錄影前要藏起來的東西**：樓梯指示牌、房間名牌、實景相機圖示、F 提示都要藏。天氣固定中午、不下雨。

## 4. 這份 skill 有兩份，改了要同步

- 使用中的：`3Dmap/.claude/skills/record-campus-video/`
- 備份：`site/docs/skills/record-campus-video/`。備份是公開的，不能寫 email、電話、金鑰。

改了使用中的那份，在 `3Dmap` 資料夾執行下面這行，再 commit：

```bash
cp -r .claude/skills/record-campus-video site/docs/skills/
```
