# 2026 臺北馬拉松賽前指南｜工具篇：我用 AI 做了一個配速計算器、配速手環和 3D 試跑

**副標：輸入目標時間，得到逐公里配速、逐站補給、合手腕尺寸的配速手環，還可以在 3D 地圖上先「跑」一次。哪些是研究，哪些是估計，一次說清楚。**

![配速工具示意插畫：手腕上的紙手環、手機上的配速曲線與遠方的高架橋（AI 生成）](images/cover-03.png)

**系列文章：2026 臺北馬拉松賽前指南**

1. [賽道篇：42.195 公里逐段攻略與配速](【連結待補：第 1 篇網址】)
2. [補給與應變篇：吃什麼、喝什麼、出狀況怎麼辦](【連結待補：第 2 篇網址】)
3. 工具篇：我用 AI 做了一個配速計算器、配速手環和 3D 試跑（本篇）

**重點先看**

- 網址：https://sweslo17.github.io/taipei-marathon-2026/ 。免費、不用帳號，輸入的數字只存在你的瀏覽器。
- 輸入目標時間，就會得到逐公里配速、逐站補給、可列印的配速手環和 3D 試跑。
- 配速依坡度、風、起跑擁擠和「計畫後半慢一點」計算，最後解到剛好等於你的目標時間。
- 坡度和補給的依據比較強；風、起跑擁擠和三檔目標的間距是估計值。網頁的資料來源區列出參數的信心度和已知缺口。

*本工具是跑者的獨立作品，與賽事主辦單位無關。*

---

## 它做什麼

![圖 1：輸入目標時間 3:30:00 後的摘要區。](images/screenshot-site-summary.png)

1. **逐公里配速表。** 每一公里的公里牌配速、手錶配速、累計晶片時間和大會時間。
2. **逐站補給計畫。** 15 個官方水站，每站喝水或運動飲料、要不要吃膠、大會提供什麼，以及預計到站的時鐘時間。
3. **配速手環。** 輸入手腕圍（140～220 mm），印出來剛好繞一圈。有三種現成版型，例如「關鍵點大字」和「每公里完整版」。也可以自訂，選要哪些公里、哪些欄位。頁面附一條 100 mm 的校正線，印完量一下就知道比例對不對。
4. **3D 試跑。** 在 3D 地圖上照你的配速從起點跑到終點，可以加速播放。畫面標出地標、水站和吃膠點，下方字幕會提醒「現在」和「下一個」要注意的事，例如上坡、急彎、檢查點。
5. **意外狀況、天氣和賽前時程。** 和前兩篇的內容相同，但數字會跟著你的目標時間改變。

![圖 2：配速手環的列印頁，依手腕圍調整長度，附 100 mm 校正線。](images/screenshot-wristband.png)

## 配速怎麼算出來的

用白話說，計算有五步：

1. **把賽道切成 100 m 一段。** 每段有坡度和行進方向。
2. **算每段有多「貴」。** 上坡依 Minetti 2002 的能量成本公式變慢；下坡只拿回公式的一半，因為實測跑者下坡拿不到那麼多。
3. **風只在夠大時才算。** 預報風速低於 4 m/s 時，風的影響當作零（實驗在這個風速以下測不出差異）。風夠大時，依你每段的方向算逆風或順風。
4. **加上起跑和疲勞。** 第 1 km 加上擁擠成本，前 5 km 再慢 1%，整場計畫後半比前半慢 1%。
5. **解到目標時間。** 找出一組配速，讓所有段的時間加起來剛好等於你的目標，誤差 1 秒內，而且任何一公里都不快於平均配速 2%。

網頁、手環和 3D 試跑讀的是同一份計畫，所以三個地方的數字一致。

## 哪些是證據，哪些是估計

- **上坡變慢多少**：依據 Minetti 2002 公式。信心：中。
- **每小時 55 g 碳水**：依據運動營養研究的建議範圍 50～60 g。信心：高。
- **補給站內容**：依據 2026 官方供應表，由圖示判讀。信心：中高。
- **計畫後半慢 1%**：研究建議 0～3%，取 1%。信心：中。
- **手錶多量 0.8%**：依據賽記中的手錶距離。信心：中。
- **下坡只拿回一半**：經驗取值。信心：低。
- **風的成本**：研究之間相差約 3 倍，取保守值。信心：低。
- **第 1 km 擁擠成本**：經驗取值。信心：低。
- **B、C 目標各慢 2%、4%**：經驗取值。信心：低。

研究筆記和每個參數的出處都放在 GitHub 的 `research/` 資料夾。

【作者補充：你和 AI 協作的過程中，印象最深的一個決定或修正】

## 限制

![圖 3：3D 試跑停在約 22.8 km，環東第二段上坡上。畫面是示意地圖，不是實景。](images/screenshot-sim-viaduct.png)

- **3D 是示意圖，不是街景。** 建築是方塊，賽道附近的建築高度有刻意壓低，避免鏡頭穿進大樓。高架和橋是簡化的橋面和橋墩，不是真實的結構。
- **路線幾何來自 2021 年一位跑者的 GPS 軌跡。** 0～38.6 km 依 5 個官方里程點校正，誤差約 ±0.1 km；38.6 km 之後是依地圖推算。
- **天氣是預報。** 比賽前 5 天的預報，風向和氣溫還會變。賽前一天請重新載入網頁。
- **它不是教練。** 它不知道你的訓練狀況。目標時間要你自己決定；有填半馬成績和週跑量的話，網頁會用 Vickers 2016 的模型提醒目標是否偏積極。

## 怎麼用在你自己的目標

1. 打開網站，輸入目標時間（晶片時間）。如果在意大會時間，把起跑延遲改成你預估的秒數。
2. 想算咖啡因和肝醣超補，就填體重。
3. 填你那款能量膠每包的碳水克數，補給表會重排。
4. 量手腕圍，選手環版型，用 A4、100% 比例列印，量校正線，再用透明膠帶封好。
5. 打開 3D 試跑，用快速播放看一次環東和河濱北端。
6. 12/19 晚上再開一次，確認天氣更新後的數字。

![圖 4：約 36 km、河濱北端的 3D 試跑畫面。示意地圖，不是實景。](images/screenshot-sim-riverside.png)

【作者補充：你自己會怎麼用它，例如手環選哪一版、戴在哪一手】

---

**網站：** https://sweslo17.github.io/taipei-marathon-2026/

**程式碼與研究筆記：** https://github.com/sweslo17/taipei-marathon-2026

![示意插畫：沿著河岸的高架賽道（AI 生成，不是實景）](images/closing-03.png)

## 參考資料

- Minetti AE et al. (2002). Energy cost of walking and running at extreme uphill and downhill slopes. https://journals.physiology.org/doi/full/10.1152/japplphysiol.01177.2001
- Townshend AD et al. (2010). Spontaneous pacing during overground hill running. https://pubmed.ncbi.nlm.nih.gov/20010117/
- Yamashita N et al. (2024). Air speed and direction affect metabolic and thermoregulatory responses during walking and running. https://pubmed.ncbi.nlm.nih.gov/38867667/
- Jeukendrup AE (2014). Carbohydrate intake during exercise. https://pmc.ncbi.nlm.nih.gov/articles/PMC4008807/
- Deaner RO et al. (2015). Men are more likely than women to slow in the marathon. https://pmc.ncbi.nlm.nih.gov/articles/PMC4289124/
- Vickers AJ, Vertosick EA (2016). An empirical study of race times in recreational endurance runners. https://pmc.ncbi.nlm.nih.gov/articles/PMC5000509/
- 地圖與 3D：MapLibre GL JS https://maplibre.org/ 、OpenFreeMap https://openfreemap.org/ 、OpenStreetMap https://www.openstreetmap.org/
- 2021 臺北馬拉松跑者 GPS 軌跡（健行筆記）：https://hiking.biji.co/index.php?q=trail&act=gpx_detail&id=1166554
