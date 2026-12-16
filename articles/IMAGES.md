# 圖片計畫

每一篇有三種圖片：

- **封面（`cover-0N.png`）**：Medium 文章最上方的第一張圖。純圖片，沒有文字。
- **社群圖卡（`card-0N.png`）**：帶標題文字的圖。用在 Facebook 貼文和運動視界的文章縮圖。
- **內文圖**：截圖、圖表和表格圖。

圖片放在 `articles/images/`。文章用相對路徑 `images/<檔名>.png` 引用圖片，而且只引用 PNG。

**3 張封面（`cover-0N.png`）和 3 張文末插畫（`closing-0N.png`）都已經完成。** 社群圖卡已經有程式產生的版本（見「社群圖卡」），作者可以用 AI 工具另做一版來取代。

來源類型：

- **(a) 截圖**：從已上線的網站（https://sweslo17.github.io/taipei-marathon-2026/）擷取，已完成。
- **(b) 圖表**：由 `articles/tools/charts.mjs` 產生 SVG，旁邊有同名的 PNG（不用任何套件的 Node 程式）。
- **(c) AI 生成圖**：用下面的提示詞產生。
- **(d) 程式產生**：表格圖由 `tables.mjs` 產生，社群圖卡由 `cards.mjs` 產生。

## 狀態總表

| 檔名 | 文章 | 類型 | 狀態 |
|---|---|---|---|
| cover-01.png | 01 | (c) | 已完成（作者用 AI 工具生成，1672 × 941） |
| scene-01-city.png、scene-01-viaduct.png、scene-01-riverside.png | 01 | (c) | 已完成（作者用 AI 工具生成的路段意境圖） |
| card-01.png | 01 | (c) 或 (d) | 已有程式版本（1200 × 630）。AI 版本待作者決定 |
| elevation-sections.svg / .png | 01 | (b) | 已完成（PNG 1600 px 寬） |
| pace-curve-330.svg / .png | 01 | (b) | 已完成（PNG 1600 px 寬） |
| wind-sections-330.svg / .png | 01 | (b) | 已完成（PNG 1600 px 寬） |
| cover-02.png | 02 | (c) | 已完成（作者用 AI 工具生成，1672 × 941） |
| card-02.png | 02 | (c) 或 (d) | 已有程式版本（1200 × 630）。AI 版本待作者決定 |
| aid-stations.svg / .png | 02 | (b) | 已完成（PNG 1600 px 寬） |
| abc-checkpoints-330.svg / .png | 02 | (b) | 已完成（PNG 1600 px 寬） |
| cover-03.png | 03 | (c) | 已完成（作者用 AI 工具生成，1672 × 941） |
| card-03.png | 03 | (c) 或 (d) | 已有程式版本（1200 × 630）。AI 版本待作者決定 |
| screenshot-site-summary.png | 03 | (a) | 已完成（1280 px 寬，淺色主題） |
| screenshot-wristband.png | 03 | (a) | 已完成（一條手環加校正線，2× 解析度） |
| screenshot-sim-viaduct.png | 03 | (a) | 已完成（1600 × 900，km 22.8，不顯示控制列） |
| images/tables/\<NN\>-\<名稱\>.png | 01～03 | (d) | 來源是 `articles/tables-src/\<NN\>-\<名稱\>.md`。執行 `tables.mjs` 產生 |

## 重新產生

天氣或模型更新後，依序執行：

```
node articles/tools/plan-numbers.mjs   # 模型數字 → articles/tools/plan-numbers.md
node articles/tools/charts.mjs         # 5 張 SVG → articles/images/
node articles/tools/charts-png.mjs      # 每張 SVG → 同名 PNG（寬 1600 px）
node articles/tools/tables.mjs         # articles/tables-src/*.md → articles/images/tables/*.png
node articles/tools/cards.mjs          # 3 張社群圖卡 → articles/images/card-0N.png
node articles/tools/render.mjs         # 3 篇文章 → articles/paste/*.html（貼到 Medium 用的頁面）
node articles/tools/count.mjs          # 各篇字數
```

- **文章裡只用 PNG。** Medium 不接受 SVG。`charts.mjs` 只寫 SVG，所以重新產生 SVG 之後，要把同名的 PNG 也重做：用瀏覽器載入 SVG，視窗寬 1600 px，截整張圖。`rsvg-convert -w 1600 -b white x.svg -o x.png` 也可以，但中文字型要用該機器有的字型。
- **表格圖來自 `articles/tables-src/`。** 每個檔案有一行 `<!-- caption: 標題 -->` 和一個 Markdown 表格。`tables.mjs` 為每個檔案產生 `images/tables/<NN>-<名稱>.png`：2× 解析度，寬度貼合表格，字夠大。圖片在 Medium 顯示約 700 px 寬時，表格內文仍有 15 px 以上。來源資料夾是空的時，`tables.mjs` 什麼都不做，並印出說明。
- **文章裡不放 Markdown 表格。** 要放表格就新增一個 `tables-src/` 檔案，再在文章用圖片引用它。
- **貼上用的頁面。** `render.mjs` 把每篇文章做成 `articles/paste/0N.html`。建置網站時（`node scripts/build.mjs`）會用同樣的程式做出這些頁面，放在 `dist/articles/`。步驟見 `README.md` 的「貼到 Medium」。
- 加上 `--check`（`node articles/tools/render.mjs --check`）只檢查文章，不寫檔。文章有表格、巢狀清單、比 `###` 更深的標題、半形波浪號（範圍請用全形的 ～）或不是 PNG 的圖片時，會指出檔名和行號。

重新產生截圖的做法見下方「截圖規格」。

---

## 統一的美術方向（三張封面共用）

封面是 Medium 文章最上方的純圖片：**沒有任何文字，構圖完整、左右平衡。** 不留放標題的空位。要有標題文字的圖，看下一節的社群圖卡。

**English art direction (prefix for every cover prompt):**
"Flat editorial illustration, muted palette of slate blue, warm grey and a single coral accent, soft dawn light, gentle paper grain texture, simple geometric shapes, calm and unhurried mood, wide 16:9 composition, full and balanced, the whole frame used. No text, no letters, no numbers, no logos, no brand marks, no recognizable real people, no faces in detail, no race bibs."

中文說明：扁平的雜誌插畫風格。灰藍、暖灰為主，只用一個珊瑚色當重點。清晨柔光、紙張紋理、簡單幾何形狀，氣氛平靜。構圖完整、左右平衡，整個畫面都有內容。不出現文字、數字、商標、可辨認的真人或號碼布。

---

## 社群圖卡（card-01/02/03.png）

**用途：** 每篇一張，**有標題文字**。`card-0N.png` 用在兩個地方：

1. Facebook 貼文的圖片。
2. 運動視界的文章縮圖。

Medium 的封面是另一張純圖片（`cover-0N.png`），不放文字。

**規格：** 1200 × 630 px，橫式 1.91:1，PNG。重要文字放在中央的安全區，離每個邊緣至少 60 px，因為 Facebook 和運動視界會裁切縮圖。標題至少 64 px，文字和背景要有高對比。

### 做法 A：用 AI 圖片工具（建議先試）

下面每個提示詞都是完整的，可以直接複製。英文版在上，中文版在下，兩個版本的內容相同。

#### card-01.png：賽道篇

英文提示詞：

```
A 1200 × 630 px landscape social card (1.91:1). Flat editorial illustration, muted palette of slate blue, warm grey and a single coral accent, soft dawn light, gentle paper grain texture, simple geometric shapes, calm and unhurried mood. Scene: a wide city road at dawn leading toward a long elevated highway, with a calm riverside path and low trees beyond it, a few small runner silhouettes drawn as simple shapes. Text in Traditional Chinese, rendered exactly as written inside the quotation marks. A small label at the top: "2026 臺北馬拉松賽前指南". Under it, a large bold title: "賽道篇". Under the title, one smaller line: "42.195 公里逐段攻略與配速". A small line at the bottom: "12/20（日）06:30 起跑". Use a clean bold sans-serif Traditional Chinese typeface and render every character exactly as written. No other text, letters or numbers anywhere in the image. Keep all text inside a central safe area with wide margins, at least 60 px from every edge, left-aligned. Make the text high contrast: put a dark slate gradient or a solid dark panel behind the text, so it is easy to read. No logos, no brand marks, no race bibs, no detailed faces, no recognizable real people.
```

中文提示詞：

```
1200 × 630 像素的橫式社群圖卡（1.91:1）。扁平的雜誌插畫風格，灰藍、暖灰為主，只用一個珊瑚色當重點，清晨柔光，淡淡的紙張紋理，簡單的幾何形狀，氣氛平靜。畫面：清晨的寬闊市區道路，通往一條長長的高架道路，遠處是安靜的河濱步道和低矮的樹，路上有幾個用簡單形狀畫成的跑者剪影。文字用繁體中文，照引號裡的字原樣寫出：最上方一行小字標籤「2026 臺北馬拉松賽前指南」；標籤下方是大而粗的標題「賽道篇」；標題下方有一行較小的字「42.195 公里逐段攻略與配速」；最下方一行小字「12/20（日）06:30 起跑」。字體用乾淨的粗黑體繁體中文，每個字都要和引號裡的完全一樣。畫面中不要有其他文字、字母或數字。所有文字放在中央安全區，離每個邊緣至少 60 像素，靠左對齊。文字要高對比：在文字後面放深灰藍的漸層或實心深色底板，讓文字清楚好讀。不要商標、品牌標誌、號碼布、細緻的臉部，也不要可辨認的真人。
```

#### card-02.png：補給與應變篇

英文提示詞：

```
A 1200 × 630 px landscape social card (1.91:1). Flat editorial illustration, muted palette of slate blue, warm grey and a single coral accent, soft dawn light, gentle paper grain texture, simple geometric shapes, calm and unhurried mood. Scene: a riverside aid table in light rain at dawn, rows of plain paper cups and small gel packets with no printing on them, thin rain streaks, a few runner silhouettes in translucent rain ponchos passing by as simple shapes. Text in Traditional Chinese, rendered exactly as written inside the quotation marks. A small label at the top: "2026 臺北馬拉松賽前指南". Under it, a large bold title: "補給與應變篇". Under the title, one smaller line: "吃什麼、喝什麼、出狀況怎麼辦". A small line at the bottom: "12/20（日）06:30 起跑". Use a clean bold sans-serif Traditional Chinese typeface and render every character exactly as written. No other text, letters or numbers anywhere in the image. Keep all text inside a central safe area with wide margins, at least 60 px from every edge, left-aligned. Make the text high contrast: put a dark slate gradient or a solid dark panel behind the text, so it is easy to read. No logos, no brand marks, no race bibs, no detailed faces, no recognizable real people.
```

中文提示詞：

```
1200 × 630 像素的橫式社群圖卡（1.91:1）。扁平的雜誌插畫風格，灰藍、暖灰為主，只用一個珊瑚色當重點，清晨柔光，淡淡的紙張紋理，簡單的幾何形狀，氣氛平靜。畫面：清晨小雨中的河濱補給桌，桌上排著沒有任何印刷的紙杯和小包能量膠，有幾道細細的雨絲，幾個穿透明雨衣的跑者剪影用簡單的形狀畫出，從旁邊經過。文字用繁體中文，照引號裡的字原樣寫出：最上方一行小字標籤「2026 臺北馬拉松賽前指南」；標籤下方是大而粗的標題「補給與應變篇」；標題下方有一行較小的字「吃什麼、喝什麼、出狀況怎麼辦」；最下方一行小字「12/20（日）06:30 起跑」。字體用乾淨的粗黑體繁體中文，每個字都要和引號裡的完全一樣。畫面中不要有其他文字、字母或數字。所有文字放在中央安全區，離每個邊緣至少 60 像素，靠左對齊。文字要高對比：在文字後面放深灰藍的漸層或實心深色底板，讓文字清楚好讀。不要商標、品牌標誌、號碼布、細緻的臉部，也不要可辨認的真人。
```

#### card-03.png：工具篇

英文提示詞：

```
A 1200 × 630 px landscape social card (1.91:1). Flat editorial illustration, muted palette of slate blue, warm grey and a single coral accent, soft dawn light, gentle paper grain texture, simple geometric shapes, calm and unhurried mood. Scene: a runner's wrist seen from above wearing a thin plain paper pace band with abstract tick marks, next to a phone that shows only an abstract coral pace curve with no readable text or numbers, and a faint elevated road far away in the background. Text in Traditional Chinese, rendered exactly as written inside the quotation marks. A small label at the top: "2026 臺北馬拉松賽前指南". Under it, a large bold title: "工具篇". Under the title, one smaller line: "配速計算器、手環與 3D 試跑". A small line at the bottom: "12/20（日）06:30 起跑". Use a clean bold sans-serif Traditional Chinese typeface and render every character exactly as written. No other text, letters or numbers anywhere in the image. Keep all text inside a central safe area with wide margins, at least 60 px from every edge, left-aligned. Make the text high contrast: put a dark slate gradient or a solid dark panel behind the text, so it is easy to read. No logos, no brand marks, no race bibs, no detailed faces, no recognizable real people.
```

中文提示詞：

```
1200 × 630 像素的橫式社群圖卡（1.91:1）。扁平的雜誌插畫風格，灰藍、暖灰為主，只用一個珊瑚色當重點，清晨柔光，淡淡的紙張紋理，簡單的幾何形狀，氣氛平靜。畫面：俯看跑者的手腕，戴著一條有抽象刻度的薄紙配速手環，旁邊的手機只顯示一條抽象的珊瑚色配速曲線，沒有任何可讀的文字或數字，遠處有一條淡淡的高架道路。文字用繁體中文，照引號裡的字原樣寫出：最上方一行小字標籤「2026 臺北馬拉松賽前指南」；標籤下方是大而粗的標題「工具篇」；標題下方有一行較小的字「配速計算器、手環與 3D 試跑」；最下方一行小字「12/20（日）06:30 起跑」。字體用乾淨的粗黑體繁體中文，每個字都要和引號裡的完全一樣。畫面中不要有其他文字、字母或數字。所有文字放在中央安全區，離每個邊緣至少 60 像素，靠左對齊。文字要高對比：在文字後面放深灰藍的漸層或實心深色底板，讓文字清楚好讀。不要商標、品牌標誌、號碼布、細緻的臉部，也不要可辨認的真人。
```

**生成後要做的事：** 逐字檢查成品。AI 工具常把中文字寫錯。如果有任何一個字寫錯，執行 `node articles/tools/cards.mjs`，用同一組文字做出卡片（做法 B）。工具產生的尺寸不是 1200 × 630 時，裁切或縮放成 1200 × 630，再存成 `articles/images/card-0N.png`。

### 做法 B：用程式產生（AI 寫錯字時的備案）

```
node articles/tools/cards.mjs
```

- 輸出 `articles/images/card-01.png`、`card-02.png`、`card-03.png`，每張剛好 1200 × 630 px。另外輸出 `card-0N@2x.png`（2400 × 1260 px），想要更細緻的圖時用。
- 文字和做法 A 的提示詞相同：系列標籤、大標題、一行副標、起跑日期。程式版另外在右下角印網站網址。
- 配色是灰藍、暖灰加一個珊瑚色。沒有封面時，背景用專案的真實高度剖面畫成大的剪影，每篇的珊瑚色重點不同：第 1 篇標出三段上坡，第 2 篇標出 15 個補給站（大會能量膠的 2 站用珊瑚色），第 3 篇是配速手環的刻度和配速曲線。
- **封面做好之後，再執行一次 `node articles/tools/cards.mjs`。** 如果 `articles/images/cover-0N.png` 存在，程式會把封面放在文字後面（鋪滿，上面蓋一層深色漸層，文字仍然清楚），不再畫剪影。
- 文字內容在 `articles/tools/card-content.mjs`（標題與副標）和 `articles/tools/card-html.mjs`（系列標籤）。

---

## 第 1 篇：賽道篇

### cover-01.png（封面，c）

- 位置：文章最上方的第一張圖（Medium 頭圖）。純圖片，沒有文字。
- 替代文字：臺北馬賽道示意插畫：清晨的市區道路、高架橋與河濱
- 圖說：無（封面）。
- 提示詞 1："[art direction] A wide city avenue at dawn curving toward a long elevated viaduct, beyond it a calm riverside path lined with low trees, small silhouetted runners as simple shapes spread along the road, distant hills under a pale sky."
- 提示詞 2："[art direction] Bird's-eye view of a stylised route line in coral winding from a dense city grid, over an elevated highway, and along a river embankment, with tiny abstract runner figures, morning mist over the water."
- 中文說明：清晨的市區大道延伸到高架橋，再到河濱。跑者是小剪影。或用鳥瞰：一條珊瑚色的路線從市區、高架到河岸。

### elevation-sections.svg（內文，b，已產生）

- 位置：「一、賽道全貌」開頭。
- 替代文字：高度剖面與五個路段
- 圖說：圖 1：高度剖面與五個路段。三段上坡都在 13～23 km。資料：2025 官方標高圖讀值，上下坡位置由 2021 跑者軌跡推算，示意圖。

### pace-curve-330.svg（內文，b，已產生）

- 位置：「四、配速表」的表 2 之後。
- 替代文字：目標 3:30 的逐公里配速
- 圖說：圖 2：目標 3:30 的逐公里配速。中山橋 5:12、環東匝道那一公里 5:20、第二段上坡 5:17。最快的公里是 4:53，不快於全程平均 2%。

### wind-sections-330.svg（內文，b，已產生）

- 位置：「四、配速表」最後。
- 替代文字：風對五段配速的影響
- 圖說：圖 3：如果吹東北風 5 m/s，模型會把更多時間放在環東（3:30 從 +4.8 秒變成 +8.9 秒），市區和終點段相對變快。風的參數信心度低，這張圖只說明方向。

### screenshot-sim-city.png（補充，a，已完成）

- 位置：「三、逐段攻略」的「1. 市區（0～10 km）：忍住」標題之後、第一個重點之前。
- 替代文字：3D 試跑：起跑後 0.3 km 的擁擠人群
- 圖說：3D 試跑停在 0.3 km，仁愛路四段。起跑後的前幾百公尺就是這麼擠。畫面是示意地圖，人物是方塊示意，不是實景。
- 網址：`https://sweslo17.github.io/taipei-marathon-2026/sim/?t=3:30:00&view=chase&km=0.3`
- 視窗：1600 × 900，跟跑視角，km 9.6。指令：`node scripts/shoot-sim.mjs --km 9.6 --width 1600 --height 900 --record 1 --swing --query "target=3:30:00"`。
- Markdown：`![3D 試跑：起跑後 0.3 km 的擁擠人群](images/screenshot-sim-city.png)`

### screenshot-sim-riverside.png（補充，a，已完成）

- 位置：「三、逐段攻略」的「4. 折返與河濱（26.5～38.6 km）：比賽從這裡開始」標題之後、第一個重點之前。
- 替代文字：3D 試跑：觀山河濱 36 km 的自行車道
- 圖說：3D 試跑停在 36 km，觀山河濱。河濱自行車道窄，掉速的跑者會擋路。畫面是示意地圖，不是實景。
- 網址：`https://sweslo17.github.io/taipei-marathon-2026/sim/?t=3:30:00&view=chase&km=36`
- 視窗：1600 × 900，跟跑視角，km 37.4。指令同上，改 `--km 37.4`。
- Markdown：`![3D 試跑：觀山河濱 36 km 的自行車道](images/screenshot-sim-riverside.png)`

### 表格圖（第 1 篇）

來源在 `tables-src/01-*.md`，PNG 在 `images/tables/01-*.png`。

---

## 第 2 篇：補給與應變篇

### cover-02.png（封面，c）

- 位置：文章最上方的第一張圖（Medium 頭圖）。純圖片，沒有文字。
- 替代文字：臺北馬補給與雨天插畫：河濱補給桌與雨中的跑者剪影
- 圖說：無（封面）。
- 提示詞 1："[art direction] A roadside aid table under light rain at dawn, rows of plain paper cups and unlabeled small gel packets, a blurred runner silhouette in a translucent rain poncho passing by, wet pavement reflections."
- 提示詞 2："[art direction] Close, calm still life of running essentials laid out on a bench before a rainy race: plain unbranded energy gel packets, a folded clear rain poncho, a cap, a paper wristband strip, soft grey light through a window."
- 中文說明：清晨小雨中的補給桌，紙杯和沒有品牌的膠，跑者穿透明雨衣經過。或是賽前的裝備靜物：膠、雨衣、帽子、紙手環。

### aid-stations.svg（內文，b，已產生）

- 位置：「一、2026 官方補給站」開頭。
- 替代文字：2026 官方補給站內容
- 圖說：圖 1：15 個補給站各有什麼，以及目標 3:30 的自備膠位置。資料由 2026 官方供應表的圖示判讀，非官方圖表。
- 注意：這張圖是重新繪製的資料表，不是官方圖片。不要改用官方供應表或路線圖的原圖。

### abc-checkpoints-330.svg（內文，b，已產生）

- 位置：「五、A／B／C 目標」開頭。
- 替代文字：A/B/C 三檔目標的檢查點
- 圖說：圖 2：目標 3:30 的 A／B／C 檢查點。30 km 是決定點。

### 表格圖（第 2 篇）

來源在 `tables-src/02-*.md`，PNG 在 `images/tables/02-*.png`。欄位多的表格，`tables.mjs` 會讓文字換行，圖片寬度最多 1000 px（2× 之後 2000 px）。

---

## 第 3 篇：工具篇

### cover-03.png（封面，c）

- 位置：文章最上方的第一張圖（Medium 頭圖）。純圖片，沒有文字。
- 替代文字：配速工具示意插畫：手腕上的紙手環、手機上的配速曲線與遠方的高架橋
- 圖說：無（封面）。
- 提示詞 1："[art direction] A runner's wrist seen from above wearing a thin plain paper band with abstract tick marks, next to a phone showing an abstract coral line graph with no readable text, a faint elevated highway in the background."
- 提示詞 2："[art direction] A simple low-poly 3D map of a riverside city at dawn, grey block buildings, a raised viaduct and a coral route ribbon running along it, one small abstract runner marker on the ribbon."
- 中文說明：俯看手腕上的紙手環，旁邊的手機顯示抽象的配速曲線（不可有可讀文字）。或是灰色方塊建築的低多邊形 3D 地圖，一條珊瑚色路線沿著高架。

### screenshot-site-summary.png（內文，a，已完成）

- 位置：「它做什麼」開頭。
- 替代文字：網站首頁：輸入目標時間後的摘要
- 圖說：圖 1：輸入目標時間 3:30:00 後的摘要區。
- 網址：`https://sweslo17.github.io/taipei-marathon-2026/?t=3:30:00#summary`（網站用 `t` 參數帶目標時間，其他參數有 `wrist`、`style`、`style2`）
- 視窗：寬 1280，淺色主題（`prefers-color-scheme: light`），桌面版。圖從「摘要」標題開始，到「開始 3D 試跑」按鈕為止（1x，約 1280 × 676）。
- 擷取前：清掉瀏覽器的 localStorage，確認其他輸入是預設值，天氣是最新預報。

### screenshot-wristband.png（內文，a，已完成）

- 位置：「它做什麼」第 3 點之前。
- 替代文字：配速手環列印頁：關鍵點大字版
- 圖說：圖 2：配速手環的列印頁，依手腕圍調整長度，附 100 mm 校正線。
- 網址：`https://sweslo17.github.io/taipei-marathon-2026/?t=3:30:00&wrist=170&style=key-points&view=band`
- 視窗：1280 × 900，淺色主題。網頁的列印版面有兩條一樣的手環（一條備用）。截圖時把第二條隱藏，只留一條手環加上 100 mm 校正線，裁成 600 px 寬、2× 解析度（1200 × 1700）。
- 目標 3:30:00、手腕圍 170 mm、樣式「關鍵點大字」，手環窄到 28 mm 寬，所以圖是窄長的。

### screenshot-sim-viaduct.png（內文，a，已完成）

- 位置：「它做什麼」第 4 點之後。
- 替代文字：3D 試跑：環東高架上坡段
- 圖說：圖 3：3D 試跑停在約 22.8 km，環東第二段上坡前。畫面是示意地圖，不是實景。
- 網址：`https://sweslo17.github.io/taipei-marathon-2026/sim/?t=3:30:00&view=chase&km=22.8`（3D 試跑也接受 `target=`，兩個參數都可以）
- 視窗：1600 × 900，跟跑視角，km 22.8。指令同上，改 `--km 22.8`。
- 擷取方式：載入頁面後等 `window.sim.ready`，執行 `window.sim.seek(22.8, { animTime: 0.35 })`，再等 3.5 秒讓地圖圖磚載完。
- 也可以用專案的截圖程式在本機擷取：`node scripts/shoot-sim.mjs --km 22.8 --width 1280 --height 720 --view chase --query target=3:30:00`
- 另外兩張（起跑、河濱）用同一組設定，只換 `km`，見第 1 篇。

### 表格圖（第 3 篇）

來源在 `tables-src/03-*.md`，PNG 在 `images/tables/03-*.png`。

---

## 圖片的使用規則

- 不使用大會的路線圖、標高圖、供應表圖片或標誌。圖表都是由數字重新繪製。
- 截圖中不可出現真人、號碼布或個人資料。
- AI 封面不可有文字、商標、可辨認的真人。AI 社群圖卡只可以有提示詞指定的那幾行字，不可有商標或可辨認的真人。生成後逐字檢查，有假文字或錯字就重新生成，或改用 `cards.mjs`。
- 每張圖的圖說要寫清楚資料來源和「示意圖」等限制。
- 圖片的用途：`cover-0N.png` 是 Medium 文章最上方的圖。`card-0N.png` 是 Facebook 貼文圖和運動視界縮圖。
