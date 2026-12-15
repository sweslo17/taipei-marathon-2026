# 圖片計畫

每一篇有 1 張 16:9 封面和 2~4 張內文圖。圖片放在 `articles/images/`。文章的 Markdown 已經用相對路徑 `images/<檔名>` 引用所有圖片。

來源類型：

- **(a) 截圖**：之後從網站或 3D 試跑擷取。3D 試跑還在完成中，**現在不要擷取**。
- **(b) SVG 圖表**：現在已經由 `articles/tools/charts.mjs` 產生（不用任何套件的 Node 程式）。
- **(c) AI 生成圖**：用下面的提示詞產生。

## 狀態總表

| 檔名 | 文章 | 類型 | 狀態 |
|---|---|---|---|
| cover-01.png | 01 | (c) | 待生成 |
| elevation-sections.svg | 01 | (b) | 已產生 |
| pace-curve-330.svg | 01 | (b) | 已產生 |
| wind-sections-330.svg | 01 | (b) | 已產生 |
| cover-02.png | 02 | (c) | 待生成 |
| aid-stations.svg | 02 | (b) | 已產生 |
| abc-checkpoints-330.svg | 02 | (b) | 已產生 |
| cover-03.png | 03 | (c) | 待生成 |
| screenshot-site-summary.png | 03 | (a) | 網站上線後擷取 |
| screenshot-wristband.png | 03 | (a) | 網站上線後擷取 |
| screenshot-sim-viaduct.png | 03 | (a) | 3D 試跑完成後擷取 |
| tables/*.html → 表格截圖 | 01~03 | 表格 | HTML 已產生，待截圖 |

## 重新產生 (b) 圖表與表格

天氣或模型更新後，依序執行：

```
node articles/tools/plan-numbers.mjs   # 模型數字 → articles/tools/plan-numbers.md
node articles/tools/charts.mjs         # 5 張 SVG → articles/images/
node articles/tools/tables.mjs         # 每個 Markdown 表格 → articles/tables/*.html
node articles/tools/count.mjs          # 各篇字數
```

SVG 用系統的中文字型。Medium 不接受 SVG 上傳：發布到 Medium 前，先用瀏覽器開啟 SVG 並截圖成 PNG（寬 1600 px 以上），或用 `rsvg-convert -w 1600 x.svg -o x.png`。

---

## 統一的美術方向（三張封面共用）

**English art direction (prefix for every prompt):**
"Flat editorial illustration, muted palette of slate blue, warm grey and a single coral accent, soft dawn light, gentle paper grain texture, simple geometric shapes, calm and unhurried mood, wide 16:9 composition with clear negative space on the left third for a title overlay. No text, no letters, no numbers, no logos, no brand marks, no recognizable real people, no faces in detail, no race bibs."

中文說明：扁平的雜誌插畫風格。灰藍、暖灰為主，只用一個珊瑚色當重點。清晨柔光、紙張紋理、簡單幾何形狀，氣氛平靜。左側三分之一留白，方便放標題。不出現文字、數字、商標、可辨認的真人或號碼布。

---

## 第 1 篇：賽道篇

### cover-01.png（封面，c）

- 位置：標題下方。
- 替代文字：臺北馬賽道示意插畫：清晨的市區道路、高架橋與河濱
- 圖說：無（封面）。
- 提示詞 1："[art direction] A wide city avenue at dawn curving toward a long elevated viaduct, beyond it a calm riverside path lined with low trees, small silhouetted runners as simple shapes spread along the road, distant hills under a pale sky."
- 提示詞 2："[art direction] Bird's-eye view of a stylised route line in coral winding from a dense city grid, over an elevated highway, and along a river embankment, with tiny abstract runner figures, morning mist over the water."
- 中文說明：清晨的市區大道延伸到高架橋，再到河濱。跑者是小剪影。或用鳥瞰：一條珊瑚色的路線從市區、高架到河岸。

### elevation-sections.svg（內文，b，已產生）

- 位置：「一、賽道全貌」開頭。
- 替代文字：高度剖面與五個路段
- 圖說：圖 1：高度剖面與五個路段。三段上坡都在 13~23 km。資料：2025 官方標高圖讀值，上下坡位置由 2021 跑者軌跡推算，示意圖。

### pace-curve-330.svg（內文，b，已產生）

- 位置：「四、配速表」的表 2 之後。
- 替代文字：目標 3:30 的逐公里配速
- 圖說：圖 2：目標 3:30 的逐公里配速。中山橋 5:12、環東匝道那一公里 5:20、第二段上坡 5:17。最快的公里是 4:53，不快於全程平均 2%。

### wind-sections-330.svg（內文，b，已產生）

- 位置：「四、配速表」最後。
- 替代文字：風對五段配速的影響
- 圖說：圖 3：如果吹東北風 5 m/s，模型會把更多時間放在環東（3:30 從 +4.8 秒變成 +8.9 秒），市區和終點段相對變快。風的參數信心度低，這張圖只說明方向。

### 表格截圖（第 1 篇）

| HTML | 內容 |
|---|---|
| tables/01-table-01.html | 五個路段 |
| tables/01-table-02.html | 表 1：五段平均配速（3:15~4:00） |
| tables/01-table-03.html | 表 2：各段終點累計晶片時間 |

---

## 第 2 篇：補給與應變篇

### cover-02.png（封面，c）

- 位置：標題下方。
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

### 表格截圖（第 2 篇）

| HTML | 內容 |
|---|---|
| tables/02-table-01.html | 補給站表 |
| tables/02-table-02.html | 每小時碳水分級 |
| tables/02-table-03.html | 吃膠時程（3:15~4:00） |
| tables/02-table-04.html | 意外狀況決策表（欄位多，建議截圖寬 1200 px） |
| tables/02-table-05.html | 3:30 的 A／B／C 檢查點 |
| tables/02-table-06.html | 比賽早晨時程 |
| tables/02-table-07.html | 天氣預報（每次更新天氣後重新產生） |

---

## 第 3 篇：工具篇

### cover-03.png（封面，c）

- 位置：標題下方。
- 替代文字：配速工具示意插畫：手腕上的紙手環、手機上的配速曲線與遠方的高架橋
- 圖說：無（封面）。
- 提示詞 1："[art direction] A runner's wrist seen from above wearing a thin plain paper band with abstract tick marks, next to a phone showing an abstract coral line graph with no readable text, a faint elevated highway in the background."
- 提示詞 2："[art direction] A simple low-poly 3D map of a riverside city at dawn, grey block buildings, a raised viaduct and a coral route ribbon running along it, one small abstract runner marker on the ribbon."
- 中文說明：俯看手腕上的紙手環，旁邊的手機顯示抽象的配速曲線（不可有可讀文字）。或是灰色方塊建築的低多邊形 3D 地圖，一條珊瑚色路線沿著高架。

### screenshot-site-summary.png（內文，a，網站上線後擷取）

- 位置：「它做什麼」開頭。
- 替代文字：網站首頁：輸入目標時間後的摘要
- 圖說：圖 1：輸入目標時間 3:30:00 後的摘要區。
- 網址：`https://sweslo17.github.io/taipei-marathon-2026/?t=3:30:00#summary`
- 視窗：1280 × 800，桌面版。截輸入區下緣到摘要區結束。
- 擷取前：清掉瀏覽器的 localStorage，確認其他輸入是預設值，天氣是最新預報。

### screenshot-wristband.png（內文，a，網站上線後擷取）

- 位置：「它做什麼」第 3 點之前。
- 替代文字：配速手環列印頁：關鍵點大字版
- 圖說：圖 2：配速手環的列印頁，依手腕圍調整長度，附 100 mm 校正線。
- 網址：`https://sweslo17.github.io/taipei-marathon-2026/?t=3:30:00&wrist=170&style=key-points&view=band`
- 視窗：1280 × 900。截一條手環加上校正線。也可以印出來拍照，但不要出現號碼布或個人資料。

### screenshot-sim-viaduct.png（內文，a，3D 試跑完成後擷取）

- 位置：「它做什麼」第 4 點之後。
- 替代文字：3D 試跑：環東高架上坡段
- 圖說：圖 3：3D 試跑停在約 22.8 km，環東第二段上坡前。畫面是示意地圖，不是實景。
- 網址：`https://sweslo17.github.io/taipei-marathon-2026/sim/index.html?target=3:30:00&view=chase&km=22.8`（部署路徑請在網站上線後確認）
- 視窗：1280 × 720，跟跑視角，暫停狀態，字幕要在畫面中。
- 也可以用專案的截圖程式：`node scripts/shoot-sim.mjs --km 22.8 --width 1280 --height 720 --view chase --query target=3:30:00`
- 備選：`--km 20.5`（環東匝道）或 `--km 36`（河濱北端），可以換成第 1 篇的補充圖。

### 表格截圖（第 3 篇）

| HTML | 內容 |
|---|---|
| tables/03-table-01.html | 證據與估計 |

---

## 圖片的使用規則

- 不使用大會的路線圖、標高圖、供應表圖片或標誌。圖表都是由數字重新繪製。
- 截圖中不可出現真人、號碼布或個人資料。
- AI 圖片不可有文字、商標、可辨認的真人。生成後檢查有沒有出現假文字，有的話重新生成或裁掉。
- 每張圖的圖說要寫清楚資料來源和「示意圖」等限制。
