# 2026 臺北馬拉松：配速與策略、3D 試跑

跑者自製的賽前工具，給 2026-12-20 的臺北馬拉松全馬和半馬。輸入目標完賽時間，得到逐公里配速、分段策略、補給時程和可列印的配速手環。再用同一份計畫在 3D 地圖上跑一遍全程。兩個頁面上方都有「全馬｜半馬」切換鈕。

**線上版本：<https://sweslo17.github.io/taipei-marathon-2026/>**

這是獨立跑者的作品，與賽事主辦單位沒有關係。

## 內容

網站有兩個頁面，共用同一份輸入。每個頁面都可以切換全馬和半馬。

| 頁面 | 網址 | 內容 |
|---|---|---|
| 配速與策略 | `index.html` | 輸入、摘要、逐公里配速、五個路段的策略、補給、意外狀況、天氣、賽前時程、資料來源，以及配速手環（三種現成版型加自訂，可列印） |
| 3D 試跑 | `sim/index.html` | 沿著賽道在 3D 地圖上跑一遍：路況提醒、水站、加油區、小地圖，可從任一公里開始 |

- 組別由網址參數 `race=half` 決定。沒有參數時用瀏覽器記住的上一個組別（`taipei-marathon-2026:race:v1`），再沒有就是全馬。全馬不寫進網址。
- 輸入存在瀏覽器和網址上，兩個頁面讀同一份。每個組別各自保存：全馬 `taipei-marathon-2026:inputs:v1`，半馬 `taipei-marathon-2026:inputs:half:v1`。換頁時網址會帶著目前的輸入，所以瀏覽器擋掉儲存時也一樣。
- 3D 頁面接受 `?km=20.4`（起點公里）、`?view=chase|overview|low`（視角）、`?target=3:27:30`、`?speed=`、`?mode=tour`、`?play=1`。
- 手環列印：在「配速與策略」頁按「列印手環」。
- 手環的版型和自訂設定也存在網址上：`style`、`style2`（`key-points`、`every-km`、`minimal`、`custom`）、`wrist`（手腕圍 mm），以及自訂版的 `rows`（`km`、`5k`、`key`、`gel`、`list`）、`list`（公里清單，用 `_` 隔開）、`cols`（欄位字母 `k`、`a`、`b`、`p`、`g`、`n`）、`bw`（`28` 或 `40` mm）。不認得的值會改用預設值。

## 在本機使用

需要 Node.js 22 以上（開發時用 25）。沒有任何套件要安裝。

```bash
npm run build            # 產生 dist/，就是要部署的整個網站
npm run serve            # 以 dist/ 為根目錄開伺服器，預設 http://127.0.0.1:8080/
npm test                 # 單元測試和建置測試（node --test tests/）
npm run weather          # 更新比賽日天氣預報，見下方
```

- `node scripts/serve.mjs --root dist --port 8090` 換連接埠。預覽的內容和 GitHub Pages 上的一樣。
- `npm run serve:source` 直接服務原始碼：開 `/sim/index.html` 看 3D 頁面（不經建置），`/src/index.html` 看資訊頁面。
- `dist/index.html` 是單一檔案，可以直接用 `file://` 開啟，列印手環不需要伺服器。3D 頁面需要伺服器，也需要網路（MapLibre 和地圖圖磚）。

### 建置結果

```
dist/
  index.html          資訊頁面：CSS、JS 和資料全部內嵌的單一檔案
  sim/index.html      3D 頁面
  sim/sim.js          3D 頁面的全部程式和資料（打包成一支）
  sim/sim.css
  data/*.json         3D 頁面執行時讀取的路線、地標、加油區（全馬）
  data/half/*.json    同上（半馬）
  articles/0N.html    三篇文章的貼上頁面（貼到 Medium 用），和 articles/index.html
  articles/images/    文章用的 PNG 圖片（只有 PNG）
  404.html, .nojekyll
```

所有網址都是相對路徑，所以網站可以放在子路徑（`https://<user>.github.io/<repo>/`）。`docs/`、`research/`、`tests/`、`scripts/`、`out/` 不會進 `dist/`。`articles/` 只有貼上頁面和 PNG 圖片進 `dist/articles/`，文章原稿、SVG 和工具不會進去。

貼上頁面由文章的 Markdown 在建置時產生。文章不合格時（有表格、巢狀清單、`###` 以下的標題、半形波浪號或不是 PNG 的圖片），建置只印警告並略過這些頁面。部署用 `node scripts/build.mjs --strict`：有警告就失敗。細節見 `articles/README.md`。

### 部署

把 `dist/` 的內容發佈到 GitHub Pages。`dist/` 在 `.gitignore` 裡，需要在 CI 先跑 `npm run build`。

### 更新天氣

```bash
node scripts/update-weather.mjs --dry-run   # 只看新預報，不寫檔
npm run weather                             # 改寫 data/weather.json
```

腳本向 open-meteo 取比賽日 05:00 至 11:00 的逐時預報（best_match 模型，25.04 N、121.56 E），只改 `data/weather.json` 的 `hourly` 和 `fetched_at`。其他欄位（模式比較、系集、中央氣象署、氣候、歷屆）是研究筆記，照 `research/04-weather.md` 的 D 部分手動更新。比賽日 16 天以前 open-meteo 不給預報，腳本會報錯並保持檔案不變。

### 錄製 3D 影片

```bash
node scripts/record-sim.mjs --out out/flythrough.mp4     # 需要 Google Chrome 和 ffmpeg
node scripts/shoot-sim.mjs --km 14,41.5 --out out/shots  # 在指定公里截圖
node scripts/check-sim-interaction.mjs                   # 3D 頁面的互動檢查
```

錄製時網址帶 `?record=1`：隱藏所有控制項和站台列，畫面固定。選項見各腳本開頭的說明。

## 專案結構

```
data/        賽道、補給站、參數（附來源與信心度）、策略文字、天氣、3D 用的路線
data/half/   半馬的賽道、路線、策略、應變表，和與全馬不同的參數
src/domain/  配速模型、補給模型、輸入規格（純函式，沒有 DOM）
src/views/   頁面區塊和手環版型（只負責格式，不算配速）
src/         組裝入口 main.js、網站地圖 site.js、儲存 persist.js
sim/         3D 頁面。sim/core 是純函式，其餘是瀏覽器程式
scripts/     建置、伺服器、錄影、路線產生
tests/       node --test
research/    研究筆記（配速科學、賽道、跑者賽記、天氣、補給、手環、半馬）
articles/    系列文章原稿
docs/        計畫與設計文件
```

分層：views 呼叫 domain，domain 讀 data。所有配速和補給的數字都由 `buildPlan` 和 `buildFuelPlan` 算出，頁面不自己算。

## 資料來源與致謝

- 地圖資料 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，底圖 [OpenFreeMap](https://openfreemap.org/)，3D 顯示 [MapLibre GL JS](https://maplibre.org/)。
- 賽道幾何由 2021 年一份公開的跑者 GPS 軌跡推導。
- 補給站依主辦單位公布的 2026 供應表。現場實際擺設可能不同，以大會公告為準。
- 配速與補給的公式、證據和信心度見 `research/` 與 `data/params.json`。
- 天氣預報來自 [open-meteo](https://open-meteo.com/)，並對照中央氣象署。

## 免責聲明

一般運動科學資訊，不是個人醫療建議。計畫是估算，不保證成績。身體不適時請停下來，並依大會醫護人員指示。

## 授權

作者尚未選擇授權。在選定之前，保留所有權利。
