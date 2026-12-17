# 臺北馬配速策略工具 實作計畫

> **給代理：** 逐項執行。每個步驟用 `- [ ]` 追蹤。先讀 `docs/design.md`。

**目標：** 一個靜態網頁，輸入目標時間後產生逐公里配速、補給計畫、意外處理和可列印的配速手環。

**架構：** 三層，相依方向是 畫面 → 領域 → 資料。領域層是純函式，不碰 DOM。`buildPlan()` 的輸出是唯一的計畫物件，所有畫面只讀它。

**技術：** 純 JavaScript ES 模組。Node 25 內建測試（`node --test`）。沒有相依套件。圖表用內嵌 SVG。

**規格：** `docs/design.md`。研究資料在 `research/`。

## 全域限制

- 沒有相依套件，沒有 `package.json` 相依項目。
- 領域層（`src/domain/`）不得使用 `document`、`window`、`fetch`。
- 計畫以公里牌距離為準（42.195 km）。手錶配速 = 公里牌配速 ÷ 1.008。
- 畫面文字是繁體中文。
- 每個模型參數在 `data/params.json` 有 `value`、`source`、`confidence`（高／中／低）。
- 這個專案不是 git 儲存庫。不要執行 `git init`，不要提交。
- Garmin 匯出、賽道幾何、3D 模擬不在本計畫內。

## 審查重點

1. 目標時間在範圍外（低於 3:00、高於 4:30、空白、非數字）：畫面顯示錯誤訊息，不產生 NaN。
2. 起跑延遲是 0 或很大（600 秒）：大會時間正確，晶片時間不變。
3. 風速高（8 m/s）且風向任意：逐公里時間總和仍等於目標時間，沒有任何一公里快於平均 2%。
4. 體重空白：咖啡因和肝醣超補顯示「請輸入體重」，其他數字正常。
5. `weather.json` 的欄位是 null：氣溫提醒顯示「無資料」，計畫照常產生。

每一項在對應任務的測試裡都有一個測試。

---

## 任務 1：資料檔和領域層（Opus）

**檔案**

- 建立：`data/course.json`、`data/params.json`、`data/contingency.json`
- 建立：`src/domain/time.js`、`course.js`、`weather-effect.js`、`predictor.js`、`pace-model.js`、`fuel-model.js`
- 測試：`tests/*.test.js`（每個領域模組一個）

**資料來源**

- `course.json`：`research/02-course.md` 第 2.2、3.2、3.3、4.3、5.2、6 節。欄位：`segments[]`（`fromKm`、`toKm`、`road`、`headingDeg`、`gradePct`、`notes`、`flags`）、`elevation[]`（`km`、`m`）、`aidStations[]`（`km`、`place`、`water`、`sports`、`sponge`、`gel`、`salt`、`food[]`、`toilet`、`medical`）、`cutoffs[]`、`sections[]`（`id`、`name`、`fromKm`、`toKm`，五段：0~10、10~20.4、20.4~26.5、26.5~38.6、38.6~42.195。id 依序是 city、north、viaduct、river、finish）、`bottlenecks[]`。
- `params.json`：`research/01-pacing-science.md` 的參數表，以及 `research/05-fueling-contingency.md` 的「可參數化的補給規則」。
- `contingency.json`：`research/05-fueling-contingency.md` 的「意外狀況決策表」，加上冷雨和手錶失效。欄位：`id`、`situation`、`signs`、`action`、`paceChange`、`stopIf`、`confidence`。

**介面（後面的任務依賴這些名稱）**

```js
// time.js
parseTime("3:27:30") -> 12450            // 秒。無效輸入丟出 RangeError
formatTime(12450) -> "3:27:30"
formatPace(295.1) -> "4:55"              // 秒/km

// pace-model.js
buildPlan(inputs, course, params, weather) -> plan
// inputs: { targetSec, startDelaySec=60, secondHalfSlowPct=1, tempC?, windMs?, windFromDeg?,
//           baselineTempC=15, weightKg?, halfSec?, weeklyKm?, carbPerHour?, gelCarbG=22 }
// plan: {
//   inputs, targetSec, avgPaceSec, watchFactor: 1.008,
//   km: [{ km, distKm, paceSec, watchPaceSec, splitSec, cumChipSec, cumGunSec,
//          gradePct, headingDeg, sectionId, flags: [] }],      // 43 筆，最後一筆 distKm = 0.195
//   fiveK: [{ km, cumChipSec, cumGunSec, avgPaceSec }],       // 5,10,...,40, 21.0975, 42.195
//   sections: [{ id, name, fromKm, toKm, avgPaceSec, deltaVsAvgSec }],
//   halves: { firstSec, secondSec },
//   goals: { A: {targetSec, checkpoints:[{km, cumChipSec}]}, B: {...}, C: {...} },  // B +2%，C +4%，檢查點 10、21.0975、25、30、35
//   tempEffect: { raceTempC, baselineTempC, pct, sec, confidence } | null,
//   prediction: { vickersSec, riegelSec } | null,
//   warnings: [string]
// }

// fuel-model.js
buildFuelPlan(plan, course, params) -> fuel
// fuel: { gelCount, gelKm: [number], rhythmKm: [number], fillKm: [number],
//         carbPerHourActual (膠＋運動飲料), carbFromGelsPerHour, carbFromDrinkPerHour, drinkCarbPerStationG,
//         carbTargetPerHour, carbTargetIsDefault,
//         stations: [{ km, place, etaChipSec, clockTime, drink: "water"|"sports", gel: boolean, official: {...} }],
//         caffeineMg: {total, preRace} | null, fluidMlPerHour: [400, 600], sodiumMgPerHour: [300, 600],
//         carbLoadGPerDay: [min, max] | null, breakfastCarbG: [min, max] | null }
```

**演算法**（簽名和測試無法決定的部分）

1. `course.js` 把賽道切成 100 m 小段，每段從 `segments` 取坡度和方位。
2. 每段成本 = 坡度係數 × 風係數 × 起跑係數 × 疲勞係數。
   - 坡度：Minetti `Cr(i)/Cr(0)`。下坡的效益乘 0.5。
   - 風：`windMs < 4` 時是 1。否則依 `params.json` 的公式，用風向和行進方位的夾角算逆風分量。順風效益乘 0.5。
   - 起跑：第 1 公里乘 1.03。0~5 km 乘 1.01。
   - 疲勞：線性，讓後半比前半慢 `secondHalfSlowPct`%。
3. 小段時間 = 基準配速 × 成本 × 長度。用二分法解基準配速，讓總和等於 `targetSec`。
4. 速度上限：每公里配速不低於 `avgPaceSec × 0.98`。超出時固定該公里，重新解其他公里，重複到收斂。
5. 能量膠：固定在 5、10、15…35 km 各一包（`gelEveryKm`）。碳水 = 膠 × `gelCarbG` ＋ 沒吃膠的水站 × `sportsDrinkCarbPerStationG`。低於 `carbPerHour`（留空時用範圍下限 50 g/h）才在其他 5~37.5 km 水站加膠。有能量膠的站 `drink` 是 `"water"`。

- [ ] **步驟 1：** 寫 `data/course.json`、`params.json`、`contingency.json`。
- [ ] **步驟 2：** 寫失敗的測試。必須包含這些斷言：
  - `parseTime("3:27:30") === 12450`。`parseTime("abc")` 丟出 `RangeError`。
  - 目標 3:10、3:27:30、3:45：`plan.km` 的 `splitSec` 總和和 `targetSec` 的差小於 1。
  - `plan.km.length === 43`。最後一筆 `cumChipSec` 和 `targetSec` 的差小於 1。
  - 每公里 `paceSec >= avgPaceSec * 0.98 - 0.01`。
  - `cumGunSec - cumChipSec === startDelaySec`，延遲 0 和 600 都成立。
  - 無風、目標 3:27:30：第 21 公里（含環東匝道 +12 m）比 `avgPaceSec` 慢。第 27 公里（下匝道）比 `avgPaceSec` 快。
  - 風 5 m/s、風向 45°、目標 3:10 和 3:40：21~26 km 的平均配速比 `avgPaceSec` 慢 5~13 秒。
  - 風 8 m/s、任意風向（0、90、180、270）：總和仍吻合，上限仍成立。
  - `secondHalfSlowPct = 1`：`halves.secondSec / halves.firstSec` 在 1.005~1.03 之間。
  - `tempC = null`：`plan.tempEffect === null`，計畫照常產生。
  - `targetSec` 低於 10800 或高於 16200：`buildPlan` 丟出 `RangeError`。
  - 目標 3:27:30、55 g/h、22 g：`fuel.gelCount === 9`。每個 `gelKm` 都是水站公里數，最大值不超過 37.5。
  - `weightKg` 未定義：`fuel.caffeineMg === null`。`weightKg = 68`：`caffeineMg.total === 204`。
  - Vickers：有 `halfSec` 和 `weeklyKm` 時 `prediction.vickersSec` 大於 `riegelSec`。
- [ ] **步驟 3：** 執行 `node --test tests/`，確認測試失敗。
- [ ] **步驟 4：** 實作領域模組。
- [ ] **步驟 5：** 執行 `node --test tests/`，預期全部通過。
- [ ] **步驟 6：** 環東檢查沒有通過時，調整 `params.json` 的風參數（它的信心度低），並在該參數的 `note` 欄位記錄原因。

## 任務 2：策略內容（Fable，主對話）

**檔案**

- 建立：`data/strategy.json`

內容：整體策略的重點、五個路段各自的說明（定性文字，不寫死配速數字）、比賽早晨時間表、最後一週、裝備清單（含雨天）。依據是六份研究筆記的結論。

## 任務 3：網頁和建置（Sonnet）

**檔案**

- 建立：`src/views/page/*.js`、`src/views/styles.css`、`src/index.html`、`src/main.js`
- 建立：`scripts/build.mjs`
- 測試：`tests/build.test.js`

**介面**

- 使用：`buildPlan`、`buildFuelPlan`、`formatTime`、`formatPace`、`parseTime`，以及 `data/*.json`。
- `main.js`：讀輸入 → `buildPlan` → `buildFuelPlan` → 每個區塊的 `render(plan, fuel, data)`。輸入存在網址的查詢字串和 `localStorage`。
- `scripts/build.mjs`：把模組、CSS、JSON 合併成 `dist/index.html`。這個檔案用 `file://` 可以直接開啟。

**區塊**（順序依 `docs/design.md` 第 8 節）：輸入和目標檢查、整體策略、高度和配速圖加逐公里表、分段說明、補給逐站表、意外狀況、天氣、賽前時程、資料來源。

- [ ] **步驟 1：** 寫 `tests/build.test.js`：執行建置後 `dist/index.html` 存在、不含 `import ` 陳述式、不含外部網址的 `<script src>`。
- [ ] **步驟 2：** 實作畫面和建置腳本。版面先考慮手機（寬度 390 px）。
- [ ] **步驟 3：** 無效輸入（空白、`abc`、`2:30:00`）顯示錯誤訊息，畫面不出現 `NaN`。
- [ ] **步驟 4：** 用 Playwright 或無頭瀏覽器開啟 `dist/index.html`，截圖手機和桌面寬度，檢查主控台沒有錯誤。

## 任務 4：配速手環（Sonnet）

**檔案**

- 建立：`src/views/wristband/wristband.js`、`wristband.css`
- 修改：`src/main.js`（加上「列印手環」按鈕）

- [ ] **步驟 1：** 版面 28 mm × 240 mm，`@page` 加 `mm` 單位，`print-color-adjust: exact`。一頁印 2 條。
- [ ] **步驟 2：** 內容：每 5 km、半程、環東起點和終點、終點各一列。大字是 A 目標累計晶片時間，小字是 B 目標。能量膠的公里數有標記。一條 100 mm 校正線。
- [ ] **步驟 3：** 用無頭瀏覽器輸出 PDF，確認手環區塊的寬度是 28 mm。

## 任務 5：整體檢查（Fable，主對話）

- [ ] 執行全部測試。
- [ ] 對照 `docs/design.md` 的驗收條件和反目標。
- [ ] 抽查 3 個目標時間的數字是否合理。
