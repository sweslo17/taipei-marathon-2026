# 2026 臺北馬拉松賽前指南：發布說明

三篇文章，給 Medium 和運動視界。比賽日：2026-12-20（日）06:30 起跑。

| 檔案 | 內容 | 漢字數（正文） |
|---|---|---|
| 01-course-and-pacing.md | 賽道篇 | 約 3,450 |
| 02-fueling-and-contingency.md | 補給與應變篇 | 約 3,450 |
| 03-the-tool.md | 工具篇 | 約 1,350 |
| IMAGES.md | 圖片計畫、AI 提示詞、截圖規格 | — |
| images/*.svg、images/*.png | 5 張圖表（SVG 與 1600 px 寬的 PNG）、5 張截圖 | — |
| images/cover-0N.png | Medium 封面（純圖片，沒有文字。**待生成**） | — |
| images/card-0N.png | 社群圖卡（有標題文字，1200 × 630）：Facebook 貼文和運動視界縮圖 | — |
| tables-src/*.md | 要做成圖片的表格（來源）：一行 `<!-- caption: ... -->` 加一個 Markdown 表格 | — |
| images/tables/*.png | 表格圖（Medium 用，由 `tables.mjs` 從 `tables-src/` 產生） | — |
| paste/*.html | 貼到 Medium 用的頁面（由 `render.mjs` 產生，建置網站時也會產生） | — |
| tools/*.mjs | 產生數字、圖表、表格圖、圖卡、貼上頁面與字數的程式 | — |

字數用 `node articles/tools/count.mjs` 計算，不含網址、圖片與參考資料。

## 1. 發布順序與日期

| 日期 | 文章 | 原因 |
|---|---|---|
| 12/16（三） | 第 1 篇 賽道篇 | 和天氣無關，最早發，讓讀者有時間準備配速 |
| 12/17（四） | 第 3 篇 工具篇 | 讀者看完第 1 篇後，可以自己算 |
| 12/18（五） | 第 2 篇 補給與應變篇 | 天氣段落最依賴預報，最晚發。12/17 晚上更新天氣後再發 |

第 2 篇發布後，在 12/19 晚上再更新一次天氣段落（Medium 和運動視界都可以編輯已發布的文章）。

每篇發布後，回到前面已發布的文章，把「系列文章」框中的 `【連結待補：第 N 篇網址】` 換成實際網址。

## 2. 各平台的標題、副標與標籤

### 第 1 篇

- **Medium 標題：** 2026 臺北馬拉松賽前指南｜賽道篇：42.195 公里逐段攻略與配速
- **Medium 副標：** 環東高架和河濱北端最花時間。附 3:15、3:30、3:45、4:00 的分段配速表。
- **Medium 標籤：** Marathon、Running、Taipei、Pacing、Sports Science
- **運動視界標題：** 臺北馬拉松怎麼配速？逐段攻略：環東與河濱北端是兩大關卡
- **運動視界摘要：** 整理研究與近四屆賽記，拆解 42.195 公里的五個路段、三段上坡和配速策略，附 3:15～4:00 分段配速表。
- **運動視界標籤：** 臺北馬拉松、馬拉松、配速、路跑、賽道攻略

### 第 2 篇

- **Medium 標題：** 2026 臺北馬拉松賽前指南｜補給與應變篇：吃什麼、喝什麼、出狀況怎麼辦
- **Medium 副標：** 大會能量膠只在 20、30 km。水站對齊的吃膠時程、意外狀況決策表、A／B／C 目標與比賽日天氣。
- **Medium 標籤：** Marathon、Running、Sports Nutrition、Taipei、Race Day
- **運動視界標題：** 臺北馬拉松補給怎麼吃？能量膠時程、抽筋與撞牆應變、雨天準備一次看
- **運動視界摘要：** 2026 官方補給站整理、每小時碳水與補水建議、對齊水站的吃膠時程，以及抽筋、撞牆、冷雨等狀況的應變表。
- **運動視界標籤：** 臺北馬拉松、馬拉松補給、能量膠、運動營養、路跑

### 第 3 篇

- **Medium 標題：** 2026 臺北馬拉松賽前指南｜工具篇：我用 AI 做了一個配速計算器、配速手環和 3D 試跑
- **Medium 副標：** 輸入目標時間，得到逐公里配速、逐站補給、合手腕尺寸的配速手環和 3D 試跑。
- **Medium 標籤：** Marathon、Running、AI、Side Project、Data Visualization
- **運動視界標題：** 臺北馬配速計算器：輸入目標時間，自動排出配速、補給和配速手環
- **運動視界摘要：** 一個免費的網頁工具，依坡度、風和起跑擁擠計算臺北馬的逐公里配速，並產生補給計畫、可列印手環和 3D 試跑。
- **運動視界標籤：** 臺北馬拉松、配速表、配速手環、跑步工具、AI

## 3. 貼到 Medium

文章已經做成可以貼上的網頁。頁面只用 Medium 保留的元素（標題、段落、粗體、斜體、連結、引用、清單、圖片、分隔線），圖片網址是完整的網址，Medium 貼上時會自己下載。

**前提：** 網站已經部署到 GitHub Pages（`node scripts/build.mjs --strict` 沒有錯誤），圖片網址才打得開。 建置會為還不存在的圖片檔印出警告（`--strict` 也只警告，不會失敗）。發布前確認沒有這類警告。

1. 開啟 https://sweslo17.github.io/taipei-marathon-2026/articles/01.html （第 2、3 篇是 `02.html`、`03.html`）。
2. 按頁面上方的「複製全文」。按鈕只複製文章本文，不含上方的說明列。
3. 在 Medium 開新文章（New story），貼上。
4. 檢查圖片都有進來。有圖片沒進來時，從 `articles/images/` 把同名的 PNG 拖到對應的位置。
5. 把 `cover-0N.png` 上傳成文章的第一張圖（Medium 頭圖）。
6. 檢查標題、副標和標籤（見第 2 節），再發布。

**另一個做法：** 在 Medium 選「Import a story」，貼上同一個網址（例如 `.../articles/01.html`）。Medium 會讀取頁面內容。匯入後同樣檢查圖片，再上傳 `cover-0N.png`。

**運動視界：** 編輯器也用同一個頁面。按「複製全文」，貼到編輯器。

**哪張圖放哪裡：**

| 圖片 | 用在哪裡 |
|---|---|
| `cover-0N.png` | Medium 文章最上方的第一張圖（純圖片，沒有文字） |
| `card-0N.png` | Facebook 貼文的圖片，和運動視界的文章縮圖（有標題文字） |

**改過文章之後：**

- 執行 `node articles/tools/render.mjs --check`，確認文章還在 Markdown 子集裡（沒有表格、沒有巢狀清單、標題不深過 `###`、沒有半形波浪號、圖片都是 PNG）。有問題時，工具會指出檔名和行號。
- 執行 `node articles/tools/render.mjs`，更新 `articles/paste/` 裡的頁面，在本機打開確認。
- 部署時用 `node scripts/build.mjs --strict`。文章不合格時，建置會失敗（不加 `--strict` 只印警告，並略過貼上頁面）。
- 貼上頁面加了 `noindex`，不會和 Medium 上發布的文章競爭搜尋排名。

## 4. 作者要補的地方

搜尋 `【作者補充` 和 `【連結待補` 和 `【發布前更新`。

| 文章 | 位置 | 要補什麼 |
|---|---|---|
| 01 | 「為什麼寫這篇」 | 你跑過幾次臺北馬、這次的目標、為什麼做這份整理 |
| 01 | 「3. 環東高架」最後 | 你自己在環東的經驗 |
| 01 | 「4. 折返與河濱」最後 | 你在河濱北端 35～38 km 的經驗 |
| 02 | 「二、吃多少」碳水段落後 | 你平常長跑怎麼吃膠、用哪一款 |
| 02 | 「四、出狀況怎麼辦」表格後 | 你在比賽中遇過的狀況與處理 |
| 02 | 天氣段落之後 | 你在雨天或冷天跑臺北馬的經驗與穿著 |
| 02 | 天氣段落最後 | 最新預報時間與數字 |
| 03 | 「哪些是證據」表格後 | 你和 AI 協作時印象最深的一個決定或修正 |
| 03 | 「怎麼用在你自己的目標」最後 | 你自己會怎麼用（手環版型、戴在哪一手） |
| 全部 | 系列文章框 | 其他兩篇的網址 |

不想補的地方，直接刪掉那一行。不要用編造的經驗填。

## 5. 發布前要再確認的事實

1. **天氣段落（第 2 篇）。** 目前是 2026-12-15 10:44 的預報。12/17 晚上和 12/19 晚上更新：
   - 只替換 `<!-- WEATHER:START -->` 和 `<!-- WEATHER:END -->` 之間的內容，並改標題中的預報時間。
   - 如果平均風速升到 4 m/s 以上，模型會開始加入風的影響：重新執行 `plan-numbers.mjs`、`charts.mjs`，依 `plan-numbers.md` 更新 `tables-src/` 裡的數字，再執行 `tables.mjs`。並核對第 1 篇的表 1、表 2、圖 2 圖說和第 2 篇的檢查點表。
   - 如果預報轉熱（例如 20°C 以上、有日照），第 2 篇「重點先看」的最後一點和雨具段落要改寫。
2. **起跑分區。** 第 1 篇寫「3:30 跑者在哪一區，我沒有找到官方規則，推測 B 或 C 區」。秩序冊或號碼布公布後確認並修改。
3. **水杯。** 官方供應表註記請跑者自備水杯，是否提供紙杯未確認。第 2 篇「一、2026 官方補給站」和清單有寫到。秩序冊公布後修改。
4. **配速員。** 2026 各配速列車的時間尚未確認（第 1 篇第五節）。
5. **補給站。** 對照 2026 秩序冊的最終版本，特別是大會能量膠的位置（20、30 km）。如果有變，`data/course.json` 也要更新，再重跑工具。
6. **網站與 3D 試跑網址。** 網站在 https://sweslo17.github.io/taipei-marathon-2026/ ，3D 試跑在 https://sweslo17.github.io/taipei-marathon-2026/sim/ ，2026-12-15 已確認可以開啟，截圖也已擷取。天氣或模型更新後，截圖裡的數字可能過時：發布前再看一次 `screenshot-site-summary.png` 和 `screenshot-wristband.png`，數字不同就重新擷取（做法見 `IMAGES.md`）。
7. **Medium 表格。** Medium 會把 Markdown 表格變成純文字，所以文章裡沒有 Markdown 表格。留下來的表格是圖片：來源在 `tables-src/<NN>-<名稱>.md`，PNG 在 `images/tables/`，由 `tables.mjs` 產生。`tables-src/` 裡的數字不會自動更新：天氣或模型更新後，先依 `plan-numbers.md` 改數字，再重跑 `tables.mjs`。

## 6. 研究與資料之間的矛盾（文章已依下列方式處理）

| # | 矛盾 | 文章的處理 |
|---|---|---|
| 1 | `docs/design.md` 說補給資料來自 2025 秩序冊，`data/course.json` 是 2026 官方表。2025 表的大會膠在 20、25、30 km，2026 只有 20、30 km | 用 2026 表，並註明 2025 的差異 |
| 2 | `research/05` 的 7 包（5～35 km）假設用大會膠。模型也是每 5 km 一包、共 7 包，預設全部自備 | 用模型的數字。寫出 20、30 km 可以改拿大會膠，以及沒練過的人改用 30～45 g/h |
| 3 | 水杯：`course.json` 和 `research/02` 寫自備水杯，`research/03` 的賽記說有紙杯且沒有缺 | 寫「是否提供紙杯未確認」 |
| 4 | 高架下 GPS 偏移：`research/02` 估計 28.2～31.3 km，`research/03` 沒有賽記提到，`strategy.json` 寫成事實 | 寫成「可能不準」，不寫成事實 |
| 5 | `strategy.json` 寫「約 80 篇賽記說環東每公里慢 5～13 秒」。`research/03` 中 80 是點名環東的篇數，5～13 秒只來自少數賽記 | 兩個數字分開寫 |
| 6 | 過去比賽日氣溫：`research/03`（新聞與賽記）和 `research/04`（ERA5 格點）不同，例如 2024 年 14～16°C 對 12.6°C | 文章不引用歷年氣溫 |
| 7 | A／B／C：`research/05` 用 A 3:25、B 3:30 的例子；模型是 B = A +2%、C = A +4% | 用模型的定義 |
| 8 | 路段名稱：`course.json`「起跑與古城」，`strategy.json`「市區繞圈」 | 文章用「市區」 |
| 9 | 配速員晶片時間：`strategy.json` 3:27～3:28，`research/02` 3:28～3:29 | 用 3:27～3:28（`research/03` 的 C 區延遲推算），並註明是推論 |

## 7. 重新產生的指令

```
node articles/tools/plan-numbers.mjs   # 模型數字
node articles/tools/charts.mjs         # 5 張 SVG（PNG 要另外重做，見 IMAGES.md）
node articles/tools/tables.mjs         # tables-src/*.md → images/tables/*.png
node articles/tools/cards.mjs          # 社群圖卡 → images/card-0N.png（封面做好後再跑一次）
node articles/tools/render.mjs         # 文章 → paste/*.html（--check 只檢查）
node articles/tools/count.mjs          # 各篇字數
```

所有程式只讀 `data/`、`src/domain/` 和文章，只寫 `articles/` 之下的檔案。`tables.mjs` 和 `cards.mjs` 需要本機有 Chrome（或用環境變數 `CHROME` 指定路徑）。

## 8. 聲明

- 每篇都有一行「本文是跑者的獨立整理，與賽事主辦單位無關」。
- 第 2 篇有「一般運動科學資訊，不是個人醫療建議」。
- 文章沒有使用大會的路線圖、供應表圖片或標誌。補給站圖是由數字重新繪製。

## 9. 圖片清單

文章只引用 PNG。圖表有 SVG 和同名的 PNG。表格圖在 `images/tables/`，來源在 `tables-src/`。還沒有的圖片是 3 張封面（提示詞在 `IMAGES.md`）。社群圖卡已有程式版本，`IMAGES.md` 也有 AI 提示詞。

| 圖片 | 文章 | 位置 |
|---|---|---|
| images/cover-01.png | 01 | 標題下方，Medium 頭圖（**待生成**） |
| images/card-01.png | 01 | Facebook 貼文圖、運動視界縮圖 |
| images/elevation-sections.svg / .png | 01 | 「一、賽道全貌」開頭 |
| images/screenshot-sim-start.png | 01 | 「三、逐段攻略」「1. 市區」標題後 |
| images/screenshot-sim-riverside.png | 01 | 「三、逐段攻略」「4. 折返與河濱」標題後 |
| images/pace-curve-330.svg / .png | 01 | 「四、配速表」表 2 之後 |
| images/wind-sections-330.svg / .png | 01 | 「四、配速表」最後 |
| images/tables/01-*.png | 01 | 配速表（表 1、表 2） |
| images/cover-02.png | 02 | 標題下方，Medium 頭圖（**待生成**） |
| images/card-02.png | 02 | Facebook 貼文圖、運動視界縮圖 |
| images/aid-stations.svg / .png | 02 | 「一、2026 官方補給站」開頭 |
| images/abc-checkpoints-330.svg / .png | 02 | 「五、A／B／C 目標」開頭 |
| images/tables/02-*.png | 02 | 文章裡留下來的表格圖 |
| images/cover-03.png | 03 | 標題下方，Medium 頭圖（**待生成**） |
| images/card-03.png | 03 | Facebook 貼文圖、運動視界縮圖 |
| images/screenshot-site-summary.png | 03 | 「它做什麼」開頭 |
| images/screenshot-wristband.png | 03 | 「它做什麼」第 3 點之前 |
| images/screenshot-sim-viaduct.png | 03 | 「它做什麼」第 4 點之後 |
| images/tables/03-*.png | 03 | 文章裡留下來的表格圖 |
