# 06 技術可行性研究：Garmin 手錶、配速手環、3D 路線飛覽

- 研究日期：2026-12-15。比賽日：2026-12-20（日）06:30，臺北市政府前廣場起跑。
- 前提：主產品是純 HTML + JavaScript 的靜態頁，沒有 server。
- 標記說明：
  - 【已查證】＝本次直接讀到官方文件或原始碼。
  - 【論壇】＝只有使用者回報，沒有官方文件。
  - 【未查證】＝本次沒有找到可靠來源，或只憑既有知識。實作前要自己測。
- 文內程式片段都沒有執行過。它們依 `@garmin/fitsdk` 21.223.0 的原始碼與 Garmin 官方文件寫成。

---

## A. 把配速計畫放進 Garmin 手錶

### A0. 結論先看

| 方案 | 能否精確帶入每公里配速 | 要寫程式嗎 | 5 天內風險 | 跑者比賽時看到什麼 |
|---|---|---|---|---|
| 1. PacePro | 可以，但要手動改每個 split | 不用 | 低 | 本段目標配速、本段實際配速、本段剩餘距離、整體領先/落後時間 |
| 2. Course + course points | 不帶配速，只帶路線與補給點 | 不用（或產生 GPX） | 低 | 地圖、轉彎、下一個補給點距離（Up Ahead） |
| 3. Workout FIT（每公里一步） | 可以，完全自動產生 | 要 | 中 | 本步目標配速區間、本步剩餘距離、超出區間警示 |
| 5. Connect IQ data field | 多數只吃「目標完賽時間」 | 不用 | 低到中 | 修正後距離、平均配速、預估完賽時間 |
| 6. 內建補給提醒 | 不適用 | 不用 | 低 | 每 N 分鐘或 N 公里震動一次 |

### A0.1 手錶確定是 Forerunner 265：逐項確認

來源主要是 Forerunner 265 Series Owner's Manual（PDF，2025-06 版，132 頁），本次下載後全文檢索。以下各小節（A1–A6）的通用說明仍然成立。這裡只列 FR265 的結論。

| 項目 | FR265 的結論 | 依據 |
|---|---|---|
| PacePro | **支援**。手冊有「PacePro Training」「Downloading a PacePro Plan from Garmin Connect」「Starting a PacePro Plan」「Creating a PacePro Plan on Your Watch」四節 | 【已查證，FR265 手冊 p.50–51】 |
| PacePro 從 course 建立 | 可以。Garmin Connect：Training & Planning → PacePro Pacing Strategies。手錶：Hold UP → Navigation → Courses → 選 course → PacePro → Create New → Goal Pace / Goal Time | 【已查證，FR265 手冊】 |
| PacePro 自訂每個 split | 這是 Garmin Connect 的功能，和錶款無關。可以改單一 split 的 goal pace（2:28–12:25 min/km）。不能改 split 距離，不能匯入。Slider 兩個（split 策略、uphill effort） | 【論壇 + DC Rainmaker】 |
| PacePro 比賽畫面 | Target split pace、Current split pace、split 完成進度、split 剩餘距離、Overall ahead/behind。選 Use Plan 時會同時啟用 course navigation | 【已查證，FR265 手冊】 |
| Course 導航 | 支援 course。FR265 沒有內建地圖，只有路線線條（breadcrumb）與轉彎提示 | 【DC Rainmaker 評測】 |
| Course points | 支援 | 【已查證，手冊在 Up Ahead 一行提到 upcoming course points】 |
| **Up Ahead** | **有**。手冊原文：「Select Up Ahead to turn on or off information about upcoming course points」。路徑：Hold UP → Navigation → Data Screens → Up Ahead | 【已查證，FR265 手冊「Customizing Navigation Data Screens」】 |
| Up Ahead 注意事項 | 只顯示「自己加的 course point」。要用 Do Course 啟動才會出現。同系列 FR255 有 Up Ahead 資料缺漏的回報 | 【論壇，FR955 / FR255】 |
| Workout 步數上限 | 手冊沒有寫。Garmin Connect builder 上限 50 步。自製 FIT 超過 50 步在 FR265 上能否運作：【未查證】。本專案最多 43 步，不受影響 | 【論壇】 |
| Workout 中的 lap 鍵 | FR265 的 lap 鍵是 **BACK（右下）**。手冊原文：「Press BACK to record laps ... or advance to the next workout step」。所以 workout 中按 BACK 會跳步 | 【已查證，FR265 手冊】 |
| USB 檔案匯入 | FR265 預設走 MTP。手冊有設定：System → USB Mode：「mass storage mode or Garmin mode」。把 `.fit` 放進 `GARMIN/NewFiles`，拔線後手錶匯入。手冊沒有寫 NewFiles，這是 Garmin FIT cookbook 與論壇的做法 | 【USB Mode 已查證；NewFiles 流程為論壇 + FIT cookbook】 |
| macOS | macOS 的 Finder 不會掛載 MTP 裝置。需要 OpenMTP 之類的工具。Android File Transfer 已停止提供。Windows 可直接在檔案總管看到 | 【論壇，FR265 討論串】 |
| Connect IQ | 支援。API level **5.2**。FR265 是 416 x 416 圓形 AMOLED。FR265S 是 360 x 360 圓形 AMOLED | 【已查證，Garmin Connect IQ Compatible Devices】 |
| Connect IQ data field | Race Screen、Peter's (Race) Pacer 這類 data field 可以裝。AMOLED 機型上淺色底的 data field 較耗電，也可能被系統調暗。各 data field 是否列 FR265 為相容機型：【未逐一查證】，請在 Connect IQ Store 的 Compatible Devices 確認 | 【部分未查證】 |
| 補給提醒 | 沒有 Eat / Drink 專用或 Smart 補給提醒。有 Time、Distance 的 recurring alert。另有一種 alert 可以「select an existing message or create a custom message」，可做成「每 30 分鐘顯示 GEL」。既有訊息清單是否含 Eat / Drink：【未查證】 | 【已查證，FR265 手冊 Activity Alerts 表】 |
| 不等距的補給提醒 | 用 course point + Up Ahead。接近 course point 時有提示 | 【Up Ahead 已查證；接近提示的距離未查證】 |
| Fenix 8 / FR970 的新功能（Course Planner 等） | 不會下放到 FR265。DC Rainmaker 報導 Garmin 表示沒有計畫 | 【第三方報導】 |

FR265 的操作鍵（和通用說明的差異）：
- 開始 / 結束：START（右上）。
- Lap：BACK（右下）。
- 活動中叫出選單：長按 UP（左中）。
- 觸控螢幕在活動中可以關閉，避免汗水誤觸。【預設值未查證】

來源：
- https://www8.garmin.com/manuals/webhelp/GUID-F41EAFB3-6CC9-42DE-9C6C-9E358DBB0671/EN-US/Forerunner_265_OM_EN-US.pdf
- https://www8.garmin.com/manuals-apac/webhelp/forerunner265series/EN-SG/GUID-AB2BEE00-5112-413D-8DEA-03C621602142-6671.html
- https://developer.garmin.com/connect-iq/compatible-devices/
- https://dcrainmaker.com/2023/03/garmin-forerunner-review-amoled.html
- https://forums.garmin.com/sports-fitness/running-multisport/f/forerunner-955-series/309385/up-ahead-activated-but-not-shown-while-navigating
- https://forums.garmin.com/sports-fitness/running-multisport/f/forerunner-255-series/412236/up-ahead---don-t-works-correctly
- https://forums.garmin.com/sports-fitness/running-multisport/f/forerunner-265-series/378408/how-to-make-a-backup
- https://dcrainmaker.com/2025/05/garmin-clarifies-which-existing-watches-will-get-new-forerunner-970-features.html

### A1. PacePro

**能不能從匯入的 GPX course 建立？** 可以。【已查證】
- 路徑：Garmin Connect（web 或 app）→ Training & Planning → PacePro Pacing Strategies → Create。選一條 course，再輸入 Goal Time 或 Goal Pace。存檔後 Send to Device。
- 也可以在手錶上建立：Navigate → Courses → 選 course → PacePro → Create New → Goal Pace / Goal Time。
- 不載 course 也能建。那時它假設平路，只用距離 + 目標時間。

**能調什麼？**
- 兩個 slider：pacing strategy（negative / positive split）與 uphill effort。【已查證，DC Rainmaker】
- Split 切法：每公里、每英里、依 elevation changes。【已查證】
- 可以改單一 split 的 goal pace。【論壇】改一格，系統會重算其他格，畫面會跳回最上面。可輸入範圍只有 2:28–12:25 min/km。
- 不能改 split 的距離，不能新增或刪除 split。【論壇】
- 沒有任何「匯入每公里配速」的功能或檔案格式。【未找到；視為不支援】

所以要把網頁算出的 42 格配速帶進 PacePro，只能手動輸入 42 次。比較實際的做法：用 slider 調到接近網頁的計畫形狀，只手動改差異大的幾格。

**跑者比賽時看到什麼？**【已查證，Forerunner 570 手冊】
- Target split pace、Current split pace、本段完成進度、本段剩餘距離、Overall time ahead/behind。
- 每段結束有震動與提示音。

**和公里牌、手動 lap 的關係**
- 有載 course 時，PacePro 依「你在 course 上的 GPS 位置」判斷進度，不是依手錶累計距離。【第三方報導，Outside】這點對市區 GPS 漂移有利。
- 比賽中按 LAP 會不會跳到下一個 split：【未查證】。請在賽前試跑確認，不要假設。
- 載 course 才有位置對齊。Course 畫錯或偏離實際路線，split 會跟著錯。

**哪些手錶支援？**
- 手冊中有 PacePro 章節的型號【已查證】：Forerunner 55、165、245、255、265、570、745、945、965；Fenix 6 以後；tactix 7、Instinct 3 AMOLED、Venu 4、Descent Mk3/G2、MARQ。
- Forerunner 970、Fenix 8：【未查證手冊，但屬同級產品，幾乎確定支援】。
- 很舊的型號（Forerunner 45/235/935、vívoactive 3）：不支援或【未查證】。

來源：
- https://www8.garmin.com/manuals-apac/webhelp/forerunner570/EN-SG/GUID-271E4801-99B1-4503-A72F-67ABE63B05E4-3031.html
- https://www8.garmin.com/manuals-apac/webhelp/forerunner55/EN-SG/GUID-8ACA7B9F-0256-4476-A8CA-557943946905-7209.html
- https://dcrainmaker.com/2019/11/garmin-rollout-pacepro.html
- https://forums.garmin.com/apps-software/mobile-apps-web/f/garmin-connect-web/308122/feature-request-would-like-to-be-able-to-edit-split-distances-and-manually-add-remove-individual-splits-when-creating-a-pacepro-strategy
- https://forums.garmin.com/apps-software/mobile-apps-web/f/garmin-connect-web/347356/pacepro-custom-split-restrictions
- https://forums.garmin.com/apps-software/mobile-apps-web/f/garmin-connect-web/376047/pace-pro-splits-edit-jumps-always-back-to-the-top
- https://www.outsideonline.com/health/running/gear/tech/how-to-stay-on-pace-in-the-new-york-city-marathon-even-when-your-gps-doesnt

### A2. Course（GPX/FIT）與 course points

**補給站、能量膠提醒能不能做成 course point？** 可以。
- FIT profile 的 `course_point` type 目前有這些值【已查證，`@garmin/fitsdk` 21.223.0 的 `profile.js`】：
  `generic, summit, valley, water, food, danger, left, right, straight, firstAid, ... , aidStation(28), restArea, generalDistance(30, "Used with UpAhead"), service, energyGel(32), sportsDrink(33), mileMarker(34), checkpoint, shelter, meetingSpot, overlook, toilet(39), ..., alert(52), info(53)`。
- 舊手錶認不認得新的 type（`aidStation`、`energyGel`、`sportsDrink`）：【未查證】。保守做法是只用 `water`、`food`、`danger`、`generic`、`firstAid`。
- Garmin Connect 的 course 編輯器可以在路線上手動加 course point。2026 年初的更新另外加入 Course Planner，可以放 aid station 與 cut-off time。【第三方報導，僅新款手錶】

**名稱長度限制**：【未查證】。FIT 的 `name` 是字串欄位，規格沒有寫上限。實務上手錶畫面只顯示十來個字元。建議名稱用 10 個以內的英數字，例如 `GEL 15K`、`WATER 20K`。中文名稱在非亞太版韌體可能顯示不出來。【未查證】

**數量限制**：
- 舊限制是每條 course 50 個 course point（Instinct、舊 Forerunner）。Fenix/Forerunner 9xx 是約 200 個。【論壇 + DC Rainmaker】
- 馬拉松補給點約 20–30 個，在限制內。但 Garmin Connect 自動產生的轉彎提示也算 course point。匯入時請關掉 turn-by-turn，或保持總數在 50 以下。

**Up Ahead**：
- 功能：一個資料頁，列出前方每個 course point 的類型、名稱、剩餘距離。
- 確認有的型號：Fenix 7 系列、Forerunner 955。【論壇】Fenix 8、Forerunner 965/970、Enduro、Epix：【未逐一查證，應該有】。Forerunner 255/265/165：【未查證】。
- 已知問題【論壇】：從第三方 GPX 匯入的 waypoint 常常不出現在 Up Ahead。原因是 course point 沒有「沿路線距離」。解法是在 Garmin Connect 的 course 編輯器裡重新加點。
- 沒有 Up Ahead 的手錶，接近 course point 時仍會跳出名稱提示。【未查證各型號】

**Course 能不能帶目標時間或 Virtual Partner？**
- FIT course 的 `record.speed` 欄位官方說明是「Target speed for this point of the course. Used with Virtual Partner and similar features」。`record` 的 timestamp 也定義了虛擬對手的時間軸。【已查證，FIT 文件】
- 但跑錶上跟著 course 跑時，是否顯示 Virtual Partner 領先/落後：【未查證】。這是 Edge 車錶的主要功能。跑錶請改用 PacePro。

**匯入路徑的現況（重要）**
- Garmin Connect web：Training & Planning → Courses → Import。接受 GPX、TCX、FIT。
- 2026-07 有詳細 bug 回報：經 Garmin Connect（web 與 iOS app）匯入的 FIT course，同步到 Edge 1040 後顯示「Invalid course」。同一條路線用 TCX 匯入正常，但 course point 會被丟掉。目前是否修好：【未查證】。
- 所以這週不要依賴「FIT course 經 Garmin Connect 匯入」。用 GPX 匯入路線，再在 Connect 裡手動加補給點。或用 USB 直接把 FIT course 複製到手錶的 `GARMIN/NewFiles`（不經過 Connect）。

來源：
- https://developer.garmin.com/fit/file-types/course/
- https://developer.garmin.com/fit/cookbook/encoding-course-files/
- https://github.com/garmin/fit-javascript-sdk/blob/main/src/profile.js
- https://www.dcrainmaker.com/2023/10/garmin-removes-course-point-limitation.html
- https://forums.garmin.com/outdoor-recreation/outdoor-recreation/f/fenix-7-series/369450/is-garmin-going-to-ever-fix-a-glaring-bug-with-garmin-connect-gpx-course-import-which-results-in-up-ahead-simply-not-working/1959478
- https://forums.garmin.com/outdoor-recreation/outdoor-recreation/f/fenix-7-series/292042/up-ahead-bug-fenix-7x-complains-about-exceeding-200-course-points-but-i-ve-added-only-10-course-points-to-a-course/1410275
- https://forums.garmin.com/apps-software/mobile-apps-web/f/garmin-connect-web/439629/bug-report-garmin-connect-fit-course-import-creates-corrupt-courses-invalid-course-on-device
- https://the5krunner.com/garmin-features/performance/course-planner/ （本次無法抓取全文，只看到搜尋摘要）

### A3. Structured workout（FIT workout，每公里或每段一步）

**步數上限**
- Garmin Connect 的 workout builder 上限 50 步。Repeat 展開後也算。【論壇】
- 這是 builder 的限制，不是 FIT 格式的限制。有人把 54 步的 FIT 放進 Fenix 6、77 步放進 Venu 2 Plus，都能跑完。【論壇】
- Edge 1050 有人回報超過 50 步會被截斷。【論壇】
- 全馬每公里一步是 42 步 + 最後 0.195 km 一步 = 43 步。低於 50，安全。

**怎麼放進手錶**
- Garmin Connect（web 與 app）不能匯入 workout 的 `.fit` 或 `.tcx`。【論壇，2024】2026 年是否已開放：【未查證】。
- 可行方法一：USB 接電腦，把 `.fit` 複製到手錶的 `GARMIN/NewFiles`。拔線後手錶會自動移到 `GARMIN/Workouts`。【已查證，Garmin FIT cookbook 寫的是 NewFiles】
- 新款手錶用 MTP，不是隨身碟模式。Windows 可直接看到。macOS 需要 MTP 工具（例如 OpenMTP）。【未查證細節】
- 可行方法二：Garmin Connect Training API。它需要申請 developer program 與 OAuth 後端。靜態頁做不到，5 天內也來不及。
- 可行方法三：第三方瀏覽器外掛或 script 把 JSON 寫進 Garmin Connect。非官方，不建議。
- 手錶上查看：選 Run → 長按 menu → Training → My Workouts → 選 workout → Review。【已查證】

**比賽時的行為**
- 手錶顯示 workout 專用頁：本步目標配速區間、目前配速、本步剩餘距離。
- 配速超出 `custom_target_speed_low/high` 區間時，手錶會震動並提示太快或太慢。【未查證手冊，屬常見行為】區間太窄會一直響。建議區間寬度 ±5–8 秒/公里。
- 距離型的步會在手錶累計距離到達時自動換步。它用的是 GPS 距離，不是公里牌。GPS 多算 1–2% 時，到後段每步會比公里牌提早 400–800 m。
- Workout 進行中按 LAP 一定是「跳到下一步」，不能當一般手動 lap 用。【論壇】Lap Key 關掉也沒用，workout 中會自動打開。誤按一次，後面全部錯位。
- Auto Lap 開著時，一個 workout 步內可以再被切成多個 lap，但 lap 不會跨步。【論壇】
- 所以每步型態只能二選一：
  - `duration_type = distance`：全自動，不按鍵，但會漂移。
  - `duration_type = open`：每到公里牌按一次 LAP，不漂移，但要按 42 次，漏按就錯位。
- 折衷：不要每公里一步。改成網頁計畫的「配速段」（例如 0–5 km 暖身段、5–30 km 巡航段、30–42 km），5–10 步。漂移的影響小很多。

**Workout 和 course 能不能同時跑？** 可以。【論壇，Fenix 7、Forerunner 745/945】
- 做法：先選 course（Do Course，但先不要按 start），再選 workout（Do Workout），然後按 start。
- 或是活動開始後長按 UP → Navigation → Courses 加入導航。
- Forerunner 945 LTE 有「選了 course 就把 workout 取消」的 bug 回報。順序要試。
- PacePro 和 workout 能否同時用：【未查證，推測不行】。

來源：
- https://developer.garmin.com/fit/file-types/workout/
- https://developer.garmin.com/fit/cookbook/encoding-workout-files/
- https://forums.garmin.com/apps-software/mobile-apps-web/f/garmin-connect-web/303108/50-step-workout-limit
- https://forums.garmin.com/apps-software/mobile-apps-web/f/garmin-connect-web/390954/how-can-i-import-future-workouts
- https://forums.garmin.com/sports-fitness/running-multisport/f/forerunner-955-series/325720/warning-to-anyone-using-workouts-the-lap-button-is-on-even-if-you-turn-it-off
- https://forums.garmin.com/sports-fitness/running-multisport/f/forerunner-955-series/387945/how-to-keep-laps-inside-a-garmin-coach-step
- https://forums.garmin.com/outdoor-recreation/outdoor-recreation/f/fenix-7-series/342469/can-do-both-a-workout-and-a-course-on-the-same-training
- https://forums.garmin.com/sports-fitness/running-multisport/f/forerunner-745/256527/how-do-i-navigate-a-course-and-do-the-suggested-workout-at-the-same-time-i-tried-butt-only-ended-up-lap-pressing-or-ending-the-navigation

### A4. 在瀏覽器或 Node 產生 FIT 檔

**官方 `@garmin/fitsdk` 現在有 Encoder。**【已查證】
- npm 最新版 21.223.0（2026-12-01 發布）。README 有 `## Encoder` 章節。
- API：`new Encoder()`、`encoder.onMesg(mesgNum, mesg)`、`encoder.writeMesg({mesgNum, ...})`、`encoder.close()` 回傳 `Uint8Array`。
- 純 ES module，沒有 Node 專用相依。瀏覽器可用 bundler 或 ESM CDN 載入。【未實測】
- 授權是 Garmin 的 FIT SDK license（npm 上標示 `SEE LICENSE IN LICENSE.txt`），不是 MIT。公開發佈前請讀一次。

**兩個容易錯的地方**（讀 `encoder.js` 與 `profile.js` 得知）：
1. Encoder 會忽略 subfield。README 原文：「Subfield values in the message will be ignored by the Encoder」。所以不能寫 `durationDistance` 或 `customTargetSpeedLow`。要寫主欄位 `durationValue`、`customTargetValueLow`、`customTargetValueHigh`。
2. 主欄位的 scale 是 1。所以要自己換成原始單位：
   - 距離：公分。1 km = `100000`。（subfield `durationDistance` 的 scale 是 100，單位 m。）
   - 速度：mm/s。5:00/km = 3.333 m/s = `3333`。（subfield `customTargetSpeedLow` 的 scale 是 1000，單位 m/s。）
   - `targetValue` 設 0，代表用自訂區間而不是 zone。
   - `Low` 是較慢的速度，`High` 是較快的速度。

**(a) Workout 檔：每公里一步、帶配速區間**（未執行）

```js
import { Encoder, Profile } from "@garmin/fitsdk";

// plan: [{ name: "KM 1", meters: 1000, paceSecPerKm: 330 }, ...]
function encodeWorkout(plan, tolSec = 6) {
  const enc = new Encoder();
  const now = new Date();

  enc.onMesg(Profile.MesgNum.FILE_ID, {
    type: "workout",              // file type 5
    manufacturer: "development",
    product: 0,
    serialNumber: Math.floor(now.getTime() / 1000),
    timeCreated: now,
  });

  enc.onMesg(Profile.MesgNum.WORKOUT, {
    wktName: "TPE Marathon Plan",
    sport: "running",
    numValidSteps: plan.length,
  });

  plan.forEach((s, i) => {
    const slow = 1000 / (s.paceSecPerKm + tolSec);   // m/s
    const fast = 1000 / (s.paceSecPerKm - tolSec);   // m/s
    enc.onMesg(Profile.MesgNum.WORKOUT_STEP, {
      messageIndex: i,
      wktStepName: s.name,                       // keep it short, ASCII
      intensity: "active",
      durationType: "distance",
      durationValue: Math.round(s.meters * 100), // centimetres
      targetType: "speed",
      targetValue: 0,                            // 0 = use custom range
      customTargetValueLow: Math.round(slow * 1000),  // mm/s
      customTargetValueHigh: Math.round(fast * 1000), // mm/s
    });
  });

  return enc.close(); // Uint8Array -> new Blob([bytes]) -> download as .fit
}
```

訊息順序必須是 `file_id` → `workout` → `workout_step[1..n]`。【已查證】

**(b) Course 檔：路線 + course points**（未執行）

```js
import { Encoder, Profile } from "@garmin/fitsdk";

const semi = (deg) => Math.round(deg * (2 ** 31 / 180)); // degrees -> semicircles

// pts: [{ lat, lon, ele, dist, t }]  dist = metres from start, t = seconds from start (plan time)
// cps: [{ lat, lon, dist, t, type: "water" | "food" | "generic", name: "GEL 15K" }]
function encodeCourse(pts, cps, name = "TPE Marathon") {
  const enc = new Encoder();
  const t0 = new Date();
  const at = (sec) => new Date(t0.getTime() + sec * 1000);
  const first = pts[0], last = pts[pts.length - 1];

  enc.onMesg(Profile.MesgNum.FILE_ID, {
    type: "course", manufacturer: "development", product: 0,
    serialNumber: Math.floor(t0.getTime() / 1000), timeCreated: t0,
  });
  enc.onMesg(Profile.MesgNum.COURSE, { name, sport: "running" });
  enc.onMesg(Profile.MesgNum.LAP, {
    timestamp: at(last.t), startTime: t0,
    totalElapsedTime: last.t, totalTimerTime: last.t, totalDistance: last.dist,
    startPositionLat: semi(first.lat), startPositionLong: semi(first.lon),
    endPositionLat: semi(last.lat), endPositionLong: semi(last.lon),
  });
  enc.onMesg(Profile.MesgNum.EVENT, { timestamp: t0, event: "timer", eventType: "start" });

  for (const p of pts) {
    enc.onMesg(Profile.MesgNum.RECORD, {
      timestamp: at(p.t),
      positionLat: semi(p.lat), positionLong: semi(p.lon),
      distance: p.dist,          // metres; the encoder applies the x100 scale
      altitude: p.ele,           // metres; the encoder applies scale 5, offset 500
    });
  }
  for (const c of cps) {
    enc.onMesg(Profile.MesgNum.COURSE_POINT, {
      timestamp: at(c.t),
      positionLat: semi(c.lat), positionLong: semi(c.lon),
      distance: c.dist, type: c.type, name: c.name,
    });
  }
  enc.onMesg(Profile.MesgNum.EVENT, { timestamp: at(last.t), event: "timer", eventType: "stopAll" });
  return enc.close();
}
```

- 官方規定的順序：`file_id` → `course` → `lap` → `event(timer start)` → `record[1..n]` → `course_point[0..n]` → `event(timer stop)`。Course point 也可以依 timestamp 穿插在 record 之間。【已查證】
- `record` 的 timestamp 必須遞增。用計畫的累計時間當 timestamp，course 就自帶計畫節奏。
- JS Encoder 的 `altitude` / `enhancedAltitude` 有 bug 回報（Garmin 論壇 414788）。寫完後請用 SDK 的 Decoder 讀回來檢查。
- Course point 要帶 `distance`，否則 Up Ahead 可能不顯示。【論壇】

**替代方案**
- `fit-encoder`（npm，MIT，tihawk/fit-encoder）：TypeScript，0.1.5，最後更新 2023-02。可用但已不維護。
- `fit-file-writer`：npm 上查無此套件。【已查證 registry 回 Not found】
- `fit-encoder-js`：npm 上查不到有效資料。【未查證】
- Python：官方 `garmin-fit-sdk` 21.223.0 也有 Encoder。`fit-tool` 0.10.0（shaonianche/python_fit_tool）是社群版。Python 不適合靜態頁，適合離線產檔。
- **Course 用 GPX 最省事**。GPX 是純文字，字串樣板就能產生。Garmin Connect 直接匯入。缺點是 waypoint 轉成 course point 不可靠（見 A2）。TCX 的 `<CoursePoint>` 有 `PointType`（Generic、Water、Food、Danger、First Aid 等），但本次看到 TCX 匯入會丟 course point 的回報。
- **Workout 沒有純文字的捷徑**。Garmin Connect 不收 workout 檔。只有 FIT + USB 這條路。

來源：
- https://github.com/garmin/fit-javascript-sdk （README 的 Encoder 章節；`src/encoder.js`、`src/profile.js`）
- https://www.npmjs.com/package/@garmin/fitsdk
- https://github.com/garmin/fit-javascript-sdk/blob/main/test/encode-activity-recipe.test.js
- https://forums.garmin.com/developer/fit-sdk/f/discussion/414788/javascript-sdk-encoder-and-altitude-enhanced-altitude-maybe-bug
- https://github.com/tihawk/fit-encoder
- https://github.com/shaonianche/python_fit_tool
- https://pypi.org/project/garmin-fit-sdk/

### A5. 現成的 Connect IQ data field

| 名稱 | 狀態 | 計畫怎麼輸入 | 重點 |
|---|---|---|---|
| Race Screen（dp0750） | 免費，50 萬+ 下載，4.3 分 | 在 app 設定填 race distance 與 target time | 在公里牌按 LAP，把距離四捨五入到整公里並修正平均配速。15 秒內連按兩次取消修正。要關 Auto Lap。只吃「一個目標時間」，不吃逐公里計畫。 |
| Peter's (Race) Pacer | 免費，老牌 | Garmin Connect Mobile 或 Garmin Express 填 target pace / finish time、距離 | 一樣是 LAP 修正距離。顯示領先/落後。舊機記憶體不夠。作者建議比賽前先練過。 |
| Race Band（Pietro42K） | 免費，2026-11 上架，下載數很少 | 【未查證】 | 自稱「digital marathon pace band」。LAP 在 400 m 內對齊最近的整公里。太新，沒有口碑。 |
| PaceMaker Race Field + racepacemaker.com | 免費，2026 新品，約 100 下載 | 網站產生帶地形/風的 Garmin FIT workout，data field 讀 workout 裡的資料 | 和本專案的 A3 做法相同，可當參考實作。太新。 |
| PACEMARK、RACEWISE、Adaptive Race Pacer | 付費或很新 | 目標時間 | 都不吃逐公里自訂計畫。 |

- 結論：現成 data field 幾乎都只吃「目標完賽時間 + 距離」。它們的價值是「在公里牌按 LAP 修正 GPS 距離」。這剛好補 PacePro 與 workout 的弱點。
- 注意：Race Screen 類 data field 靠 LAP 鍵。Workout 進行中 LAP 會跳步。兩者不能一起用。
- 自己寫一個 data field 的工作量：Monkey C 語言、Connect IQ SDK、模擬器、每個機型要測記憶體（data field 常見上限 32–128 KB）、上架審核要數天。計畫資料只能經 app settings 字串傳入。估 3–5 個工作天再加審核。5 天內不可行。

來源：
- https://apps.garmin.com/apps/6a30651b-ca67-41a5-96dc-60634983fc93 （Race Screen）
- https://racescreen.org
- https://starttorun.info/peters-race-pacer/
- https://apps.garmin.com/apps/ddddfb8f-0b09-42ed-9b5e-ae49ec3aa59a （Race Band）
- https://apps.garmin.com/apps/43ce7511-3e54-4aa5-b046-c85a097c2b5c （PaceMaker Race Field）
- https://racepacemaker.com
- https://dcrainmaker.com/2016/12/pacing-races-garmin.html
- https://www.tomsguide.com/wellness/smartwatches/ive-run-14-marathons-heres-how-i-set-up-my-garmin-watch-to-help-me-pace-them

### A6. 手錶內建的補給提醒

- 所有現行跑錶都有 Activity Alerts。Time 與 Distance 可以設成 recurring。【已查證，tactix 7 / Fenix 7 同系列手冊】例：每 30 分鐘或每 5 km 震動一次。設定路徑：Run → Settings → Alerts → Add New。
- 手冊的 alert 類型表裡沒有獨立的「Eat / Drink」類型。有些型號在設定 Time/Distance alert 時可以選顯示文字（Eat、Drink、自訂）。【未查證】
- Smart Eat / Drink alerts（依氣溫、強度估算）是 Edge 車錶的功能。2025-11 的「Smart fueling alerts」也只列 Edge 540/840/1050。跑錶沒有看到。【已查證 Garmin 公告摘要】
- Recurring alert 只能等間隔。不能設「15、25、32 km 各吃一包」這種不等距計畫。不等距要用 course point（A2）或 workout 步名（A3，例如步名寫 `KM15 GEL`）。

來源：
- https://www8.garmin.com/manuals/webhelp/GUID-AC520B63-3C82-4266-90F6-6E9F22D5F76E/EN-US/GUID-E9B4413D-28EB-4054-8622-5CCD3F4571D2.html
- https://www8.garmin.com/manuals/webhelp/edge1030/EN-US/GUID-E5AEF3C5-2139-42FF-8E5E-069D09D1D80D.html
- https://www.garmin.com/en-AU/blog/garmin-rolls-out-new-feature-updates-for-select-smartwatches-and-cycling-computers/

### A 建議做法（針對 Forerunner 265）

**主方案：PacePro + GPX course + course points（Up Ahead）。不寫 FIT，走官方流程。**
1. 網頁加一個「下載 GPX course」按鈕。GPX 是純文字，風險低。
2. 在 Garmin Connect web 匯入 GPX 成為 course。
3. 在 course 編輯器手動加補給站與吃膠點的 course point。名稱短、用英數字，例如 `GEL 15K`。
4. 建 PacePro strategy：選這條 course → 輸入目標時間 → split 選每公里 → 用 slider 調到接近網頁計畫 → 只手動改差異大的幾格。
5. 把 course 與 PacePro plan 都 Send to Device，同步手錶。
6. 手錶：Hold UP → Navigation → Data Screens → 打開 Up Ahead。
7. 手錶：Run → Settings → Alerts → 加一個 recurring Time alert（或自訂訊息的 alert）當補給保險。
8. 比賽當天：START → Run → Hold UP → Training → PacePro Plans → 選 plan → Use Plan（會同時啟用 course navigation）→ START。
9. 賽前至少試跑一次 2–3 km。確認 PacePro 頁、Up Ahead 頁、提示音都正常。順便試按一次 BACK，看 PacePro 的 split 有沒有被影響。

理由：
- FR265 手冊確認支援 PacePro、course、Up Ahead。三者可以同時用。
- 不需要 USB、不需要 macOS 的 MTP 工具。
- 有 course 時依位置判斷進度，受 GPS 距離漂移影響較小。
- 比賽時畫面資訊最完整（本段目標、整體領先/落後、下一個補給點距離）。
- 5 天內沒有時間除錯二進位檔。

**備援方案：網頁產生 workout `.fit`，USB 複製到 `GARMIN/NewFiles`。**
- 用 `@garmin/fitsdk` Encoder。每個「配速段」一步（5–10 步），不要每公里一步。
- 步型用 `distance`。跑者全程不按 BACK（FR265 的 lap 鍵）。
- 吃膠點可以寫進步名，例如 `KM15 GEL`。
- Mac 使用者要先裝 OpenMTP，或把 System → USB Mode 改成 mass storage 再試。
- 這條路可以完全照網頁計畫，適合當網頁的進階下載功能。但一定要在這支 FR265 上先測。
- 若 PacePro 手動輸入太花時間，或想要完全照網頁的配速，才改用這條。

**第三選項（不寫程式）：Race Screen data field + 紙本手環。** 在 Race Screen 設定 race distance 42.195 km 與 target time。每個公里牌按 BACK 修正距離。它不能和 workout 一起用。先在 Connect IQ Store 確認 FR265 在相容清單。

**最後保險：紙本配速手環（B 節）。** 它不會沒電，也不會漂移。

### A 風險

- 2026 年臺北馬路線若和 GPX 不同，PacePro 的 split 位置會錯。GPX 來源見 C 節。
- PacePro 手動改 split 很花時間，也可能改不到和網頁完全一樣。
- 市區高樓、基隆路地下道、高架段的 GPS 誤差。PacePro 的整體領先/落後可能跳動。
- Workout 方案：誤按 BACK（lap）會跳步。距離型步會隨 GPS 漂移偏離公里牌。macOS 複製檔案需要 MTP 工具。FR265 是否接受自製 FIT workout 沒有實測。
- Garmin Connect 的 FIT course 匯入在 2026-07 有 bug 回報。這週避開。
- FR265 的 Up Ahead 已由手冊確認存在。但 FR255 / FR955 有「不顯示」或「資料缺漏」的回報。Course point 要在 Garmin Connect 裡手動加，並用 Do Course 或 PacePro 的 Use Plan 啟動。
- 新的 course point 類型（`aidStation`、`energyGel`）在 FR265 上的顯示沒有查證。
- PacePro 進行中按 BACK 的行為沒有查證。
- FR265 沒有地圖。偏離路線時只看得到線條。
- 本節多項行為只有論壇來源。賽前實測是唯一的確認方式。

---

## B. 可列印的配速手環（配速手環 / pace band）

### B1. 尺寸

- 成人手腕圍約 150–200 mm。
- FindMyMarathon 的成品：固定尺寸以 0.5 inch（12.7 mm）為級距，尺寸就是手環圍長。One-size 黏貼款適用 6.5–10 inch（165–254 mm）。【已查證】
- RunBundle 產生器提供 3 種手環尺寸，可選 A4 或 Letter，最多 80 個 split。小尺寸放得下的 split 較少，放不下會分成多條。【已查證】沒有公布 mm 數字。
- 手環寬度沒有找到公開標準。【未查證】常見自製寬度是 25–30 mm。寬於 35 mm 會卡手錶與手腕骨。
- **建議規格**：
  - 印刷區長 200 mm，另加 30–50 mm 的黏貼尾端。總長 230–250 mm。A4 長邊 297 mm 放得下，直向排版。
  - 寬 28 mm（單欄）或 40 mm（雙欄）。
  - 提供 S / M / L 三種長度（180 / 200 / 220 mm 印刷區）讓使用者選。

### B2. 版面

- 傳統英里版：26 行。200 mm ÷ 26 ≈ 7.7 mm 一行，很寬鬆。
- 公里版 42 行 + 起終點：200 mm ÷ 43 ≈ 4.6 mm 一行。字高只有約 3 mm。跑步中勉強可讀。
- FindMyMarathon 的大字版做法：把一半的 split 印在手環一面，另一半印在另一面（或另一段）。【已查證】
- 可選的三種版型：
  1. **每公里版，雙段**：km 1–21 一段、km 22–42 一段，並排成 40 mm 寬，或做成兩條。行高約 9 mm。最好讀。
  2. **每 5 km + 關鍵點版**：5、10、15、20、半程、25、30、35、40、終點，共 10–12 行。行高 15 mm 以上，字可以很大。大多數休閒跑者實際只看這些。
  3. **混合版**：每 5 km 粗體大字，中間每公里小字。
- 每行內容（由左到右）：`km`｜`累計時間`｜`該段配速`｜`記號`。
- 字的方向：行與手環長邊垂直。手腕轉向自己時是正的。

### B3. 字體與可讀性

沒有找到有數據的字級研究。【未查證】以下是設計建議：
- 累計時間用 11–12 pt 粗體（字高約 3–3.2 mm）。不要低於 9 pt。
- 每 5 km 那行用 14 pt 以上，或反白底。
- 數字用等寬：`font-variant-numeric: tabular-nums`。字體選無襯線、數字開口大的（例如 Inter、Roboto、Noto Sans）。
- 黑字白底對比最高。上膠後反光會降低對比，所以不要用淺灰字。
- 色帶只當輔助（例如上坡段淡紅底）。黑白列印也要能讀。記號用形狀，不只靠顏色。
- 累計時間到小時用 `h:mm:ss`。不要省略秒，因為對公里牌看的是秒。

### B4. 休閒跑者覺得有用的資訊

- 每個公里牌或每 5 km 的**累計時間**。這是手環的核心。公里牌是固定的，GPS 會漂。
- 半程時間、30 km、35 km、40 km。
- 補給站記號（水、運動飲料）與吃膠點。
- 上坡、下坡、橋、地下道記號。
- 目標完賽時間與平均配速，印在最上面。
- 關門時間（若接近關門）。
- 一句提醒：晶片時間與鳴槍時間不同。請過起跑線才按錶。後段出發區過起跑線可能要 1–2 分鐘。
- 選配：B 計畫的一欄（例如慢 5 分鐘完賽的累計時間）。

### B5. 列印與防水

- MarathonGuide 的自製說明：剪下後，用透明膠帶沿長邊貼正面、背面與側邊，修邊，繞手腕後用膠帶固定。【已查證】
- RunBundle 的建議：把印好的手環護貝（laminate）。【已查證】
- 市售品用防水合成紙（類似號碼布材質，比 Tyvek 厚），不需要護貝。【已查證】
- 實作建議：
  1. 用一般 A4 紙或 100–120 g 紙列印。雷射印表機較耐汗。噴墨一定要封膠。
  2. 沿裁切線剪下。
  3. 用 48 mm 寬的透明封箱膠帶，正反面各貼一條，四邊多留 2–3 mm 互黏，完全包住紙。
  4. 修邊，角剪圓，避免刮手。
  5. 繞手腕，尾端重疊 20–30 mm，用膠帶黏成環。留一指寬，方便轉動。
  6. 護貝機做法：用 80 micron 的膠膜。太厚（125 micron 以上）會太硬，不好彎。【未查證厚度建議】
- 戴在沒戴手錶的那隻手，或戴在手錶上方。
- 賽前泡水、搓揉測試一次。

### B6. CSS 列印技術

```css
@page { size: A4 portrait; margin: 10mm; }

@media print {
  body { margin: 0; }
  .no-print { display: none !important; }
  .band {
    width: 28mm; height: 240mm;          /* physical size */
    box-sizing: border-box;
    border: 0.2mm dashed #000;            /* cut line */
    break-inside: avoid;
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;    /* keep background colours */
    font: 700 11pt/1 "Inter", "Noto Sans TC", sans-serif;
    font-variant-numeric: tabular-nums;
  }
  .band .row { height: 9mm; display: flex; align-items: center; }
  .ruler { width: 100mm; border-top: 0.3mm solid #000; }  /* calibration line */
}
```

- 用 `mm`、`pt` 這類絕對單位。CSS 定義 1 in = 96 px = 25.4 mm。列印時瀏覽器會照物理尺寸輸出。
- `@page { size: A4; margin: … }` 在 Chrome、Edge、Firefox 有效。Safari 對 `@page size` 的支援較弱。【未查證最新版】建議頁面註明用 Chrome 列印。
- 列印對話框的「縮放」必須是 100%（實際大小）。不能選「符合頁面大小」。這是尺寸跑掉的最常見原因。
- 頁面上印一條 100 mm 的校正線。使用者用尺量一下就知道比例對不對。
- `print-color-adjust: exact` 讓底色與色帶印出來。使用者不用勾「背景圖形」。
- 關掉頁首頁尾：`@page` 的 margin 設小就會擠掉，或請使用者取消勾選。
- 一頁放 2–3 條（主計畫、B 計畫、備份）。
- 另一條路是用 jsPDF 產生 PDF。尺寸最穩，但多一個相依套件。先用純 CSS。

來源：
- https://findmymarathon.com/faq-paceband.php
- https://findmymarathon.com/pacebandresult-blank-km.php
- https://runbundle.com/tools/pace-band-generator
- https://marathonguide.com/images/pacebands/PaceBand_1h50m_13.1_Miles.pdf
- https://www.races2remember.com/ （付費客製手環；本次沒有抓到尺寸細節）【未查證】
- https://rundida.com/zh/tools/pace-band-generator/ （中文產生器）
- https://developer.mozilla.org/en-US/docs/Web/CSS/@page
- https://developer.mozilla.org/en-US/docs/Web/CSS/print-color-adjust
- https://developer.mozilla.org/en-US/docs/Web/CSS/font-variant-numeric

### B 建議做法

- 在同一個靜態頁加「列印配速手環」區塊。純 CSS print，不加套件。
- 預設版型：**每 5 km + 關鍵點**（大字），另提供**每公里雙段版**。
- 尺寸：28 mm × 240 mm（印刷區 200 mm）。提供 S/M/L。
- 每行：km、累計時間（粗體）、記號（補給、膠、坡）。
- 頁面印 100 mm 校正線與三步驟封膠說明。
- 一頁印兩條：主計畫與保守計畫。

### B 風險

- 使用者用「符合頁面」列印，尺寸變小。用校正線與說明文字處理。
- 噴墨沒有封好膠，遇汗水或補給站的水會暈開。
- 42 行單欄版字太小，跑步中讀不到。所以不當預設。
- Safari 與手機瀏覽器的列印行為不一致。
- 手環時間以晶片起跑為準。跑者若在鳴槍時按錶，會差 1–2 分鐘。
- 寬度與字級的建議沒有外部數據支持。請實際印一條試戴。

---

## C. 3D 路線飛覽（fly-through）與輸出影片

### C1. 方案比較

| 方案 | 金鑰 / 費用 | 臺北品質 | 能否輸出影片 | 備註 |
|---|---|---|---|---|
| CesiumJS + Google Photorealistic 3D Tiles | Google Cloud 專案 + billing 帳號 + API key。每月前 1,000 次 root tileset request 免費，之後 US$6 / 1,000。每日上限 10,000 次。一次 root request 可用 3 小時 | 最好。實景攝影測量 mesh。官方 coverage 表：Taiwan 的 Map Tiles 2D / 3D 都是 ⬤ | **政策限制**：只允許 30 秒以內、標示 for promotional purposes only 的宣傳影片。禁止離線使用與快取 | 互動瀏覽可以。完整路線影片不合規 |
| Cesium ion（OSM Buildings、World Terrain） | ion 帳號 + token。Community 方案免費，限個人與非商業。含每月 1,000 次 Google P3DT root tile、15 GB streaming | OSM Buildings 是灰白方塊，高度取自 OSM | 可以（OSM 資料，需標示來源） | CesiumJS 本身是 Apache-2.0（1.148.1） |
| **MapLibre GL JS + OpenFreeMap + Mapterhorn** | **全部免金鑰、免註冊** | 方塊建築 + 20 m 地形。風格化，不是實景 | 可以（OSM / ODbL，需標示來源） | MapLibre 6.22.0，BSD-3 |
| Mapbox GL JS + Mapbox Standard | 帳號 + token。每月 50,000 次 map load 免費 | 3D 建築較精緻，有地標模型、光影。臺北地標模型多寡【未查證】 | 條款對離線影片有限制【未查證】 | 有官方 FreeCamera 沿路徑範例 |
| deck.gl / Three.js + OSM 建築（Overpass） | 免金鑰 | 自己決定。可以做第一人稱 | 可以 | 工作量最大 |
| 臺灣官方 3D 建物 | 見 C3 | 全國 LOD1 方塊為主 | 【授權未查證】 | 介接網址本次沒有查到 |
| Google Earth Studio | Google 帳號 + 申請存取，只支援 Chrome | 同 Google Earth，最好 | 可以輸出影格。必須全程顯示 Google Earth 與資料提供者的標示。不提供商業授權 | 不是可嵌入網頁的方案 |
| Relive 等 | 帳號，免費版有限制【未查證】 | 衛星圖 + 地形，無 3D 建築 | 可以 | 需要帶時間的活動紀錄，不適合賽前 |

### C2. 各方案重點

**Google Photorealistic 3D Tiles**【已查證】
- 計費單位是 root tileset request。之後 renderer 抓的 tile 不另計費。
- 政策原文：「The promotional video must be no more than 30 seconds in length」「must be clearly marked, for promotional purposes only」。另禁止 pre-fetch、cache、offline use。
- 需要顯示 Google 標誌與資料來源。
- 結論：適合「網頁上互動看一下」，不適合「輸出完整路線影片」。而且要綁信用卡。
- 來源：
  - https://developers.google.com/maps/documentation/tile/3d-tiles
  - https://developers.google.com/maps/documentation/tile/usage-and-billing
  - https://developers.google.com/maps/billing-and-pricing/pricing
  - https://developers.google.com/maps/documentation/tile/policies
  - https://developers.google.com/maps/documentation/tile/coverage
  - https://cesium.com/platform/cesium-ion/pricing/

**MapLibre GL JS（建議）**【已查證】
- 底圖與 3D 建築：OpenFreeMap。Style URL `https://tiles.openfreemap.org/styles/liberty`。官方說明：公開服務完全免費，沒有請求上限、不用註冊、沒有 API key。資料是 OpenMapTiles schema，`building` layer 帶 `render_height`，用 `fill-extrusion` 拉高。MapLibre 官方範例就是用 OpenFreeMap 做 3D 建築。
- 地形：Mapterhorn。TileJSON `https://tiles.mapterhorn.com/tilejson.json`。MapLibre 官方 3D Terrain 範例目前就用它。全球 30 m，**Taiwan country-wide 20 m**。開放資料，需依 https://mapterhorn.com/attribution 標示。
- 相機 API：
  - `map.calculateCameraOptionsFromTo(from, altitudeFrom, to, altitudeTo)`：給相機位置與注視點，回傳 `CameraOptions`。再用 `map.jumpTo()` 套用。這就是 MapLibre 版的「FreeCamera」。
  - `map.calculateCameraOptionsFromCameraLngLatAltRotation(...)`、`setCenterElevation`、`centerClampedToGround`、`setVerticalFieldOfView`、`setRoll`、`setSky`、`queryTerrainElevation` 都在 Map class 文件裡。
- 做法：把路線轉成每公尺的累計距離表。每一格影格算出「跑者位置」與「相機位置（跑者後方 150–300 m、高 80–150 m）」。呼叫 `calculateCameraOptionsFromTo` + `jumpTo`。路線用 line layer，跑者用 marker 或圓點，公里牌與補給站用 symbol layer。
- 品質預期：
  - 建築是單色方塊。有 OSM 高度標籤的才準。臺北市中心建築外框覆蓋率不錯，但很多沒有高度，會用預設高度。【未查證覆蓋率】臺北 101 只是一個高方塊。
  - 沒有實景貼圖、沒有樹、沒有高架橋與地下道的立體結構。高架段路線會貼在地面上。
  - 臺北馬路線幾乎是平的（2024 GPX 高程 1–28.5 m）。地形起伏在畫面上不明顯。遠方的山會有輪廓。
  - 整體像「乾淨的 3D 示意地圖」，不是 Google Earth。
- Protomaps（PMTiles）是另一個免金鑰選擇。可以自己切一塊臺北的 PMTiles 放在靜態主機，連外部 tile server 都不用。
- 來源：
  - https://maplibre.org/maplibre-gl-js/docs/API/classes/Map/
  - https://maplibre.org/maplibre-gl-js/docs/examples/3d-terrain/
  - https://maplibre.org/maplibre-gl-js/docs/examples/3d-buildings/
  - https://maplibre.org/maplibre-gl-js/docs/examples/set-center-point-above-ground/
  - https://openfreemap.org/ 與 https://openfreemap.org/quick_start/
  - https://mapterhorn.com/
  - https://docs.protomaps.com/

**Mapbox GL JS**
- 需要帳號與 token。Mapbox GL JS map loads 每月 50,000 次以內免費。【已查證】
- 官方範例「Animate the camera along a path」用 FreeCamera API 沿路徑飛過 3D 地形。【已查證】
- Mapbox Standard style 有 3D 地標、光影、樹。品質比 OSM 方塊好。
- Mapbox GL JS v2 以後不是開源授權。影片輸出與離線使用要看服務條款。【未查證】
- 來源：
  - https://www.mapbox.com/pricing
  - https://docs.mapbox.com/mapbox-gl-js/example/free-camera-path/
  - https://docs.mapbox.com/mapbox-gl-js/guides/styles/

**deck.gl / Three.js 自建場景**
- 用 Overpass API 抓路線兩側 200–300 m 內的 `building` footprint 與 `height` / `building:levels`。轉成 extruded mesh。
- 優點：真正的第一人稱視角（視線高度 1.6 m）、完全離線、完全掌控風格。
- 缺點：要自己處理投影、地面、道路、天空、LOD。Overpass 公開伺服器會限流（本次測試回 502「server at capacity」）。資料要預先抓好存成靜態 GeoJSON。
- 估計 3–5 天以上。這週不建議。
- 來源：https://wiki.openstreetmap.org/wiki/Overpass_API 、https://deck.gl/docs/api-reference/core/first-person-view 、https://threejs.org/docs/

### C3. 臺灣官方 3D 建物資料

- 內政部國土測繪中心（NLSC）在 108 年完成全國三維建物模型，之後持續更新。成果在「多維度國家空間資訊服務平臺」 https://3dmaps.nlsc.gov.tw/ 瀏覽。【已查證網站存在】
- NLSC 2023 年的說明文件寫：融合版 3D Tiles 自 112-05-26 起供應，並提供「免申請之 OGC I3S 及 3D Tiles 介接服務」。【第三方轉載的官方文件】
- 實際的 `tileset.json` 網址、使用條款、是否允許跨網域（CORS）、是否允許錄影：【未查證】。平臺首頁是 JavaScript 應用，本次抓不到服務清單。
- 臺北市：地政局有「臺北市多維度測繪管理系統」 https://3d.land.gov.taipei 。它是查詢系統。臺北市資料開放平臺上是否有可下載的 3D Tiles：【未查證，本次沒有找到】。
- 結論：官方資料可能可用，而且可以直接掛進 CesiumJS 或 MapLibre（官方有「Add 3D Tiles」範例）。但 5 天內不要把它當成必要條件。
- 來源：
  - https://3dmaps.nlsc.gov.tw/
  - https://landoffice.chcg.gov.tw/files/內政部國土測繪中心%20111%20年度三維建物模型更新及精進%20作業內容及執行成果重點說明_127_1120531.pdf
  - https://3d.land.gov.taipei

### C4. 現成工具

- **Google Earth Studio**【已查證 FAQ】：要 Google 帳號並填表申請。只支援 Chrome。輸出影格序列。必須全程顯示「Google Earth」與影像提供者標示。官方說目前不提供 Google Earth 影像的商業授權。有正確標示時，可用於研究、教育、影片、非營利。可匯入 KML 路線。【未查證】畫質最好，但它是桌面工作流程，不能放進靜態頁。
  - https://www.google.com/earth/studio/faq/
- **Relive**：需要帳號與一筆帶時間的活動。適合賽後。【未查證免費版限制】 https://www.relive.com/
- **FATMAP**：已被 Strava 併購並關閉獨立服務。【未查證現況】
- **GPX Animator**（開源桌面工具）：2D 動畫，沒有 3D。 https://gpx-animator.app/
- **maplibre-gl-video-export**（開源外掛）：直接在瀏覽器把 MapLibre 動畫輸出成 WebM（VP9/VP8）或 MP4。用 WebCodecs。支援 waypoints。需要 MapLibre GL JS 5.11.0 以上。約 44 顆星，很小的專案。 https://github.com/bjperson/maplibre-gl-video-export

### C5. 錄成影片

| 方法 | 是否逐格確定 | 輸出 | 評語 |
|---|---|---|---|
| Playwright / Puppeteer 逐格截圖 + ffmpeg | 是 | PNG 序列 → MP4 | 最穩。離線跑。不受機器效能影響。建議 |
| WebCodecs `VideoEncoder` + mp4-muxer / webm-muxer | 是 | 瀏覽器內直接出 MP4 / WebM | 可以做成網頁上的「下載影片」按鈕。Chrome、Edge 支援最好 |
| `canvas.captureStream()` + `MediaRecorder` | 否，即時錄 | WebM（部分瀏覽器可 MP4） | 最簡單，但 tile 載入慢時會掉格、卡頓 |
| 螢幕錄影（QuickTime、OBS） | 否 | MP4 | 零程式。當保底 |
| Playwright 內建 `recordVideo` | 否 | WebM，畫質低 | 不建議 |

逐格確定（deterministic frame stepping）的做法：
1. 動畫不要用 `requestAnimationFrame` 的真實時間。改用 `t = frameIndex / fps`。
2. 每格：算相機 → `map.jumpTo(...)` → 等 `map.once('idle')`（所有 tile 載完並畫完）→ 截圖。
3. 截圖方式：Playwright `page.screenshot()`，或讀 WebGL canvas。讀 canvas 需要在建立 map 時開 `preserveDrawingBuffer`。【MapLibre v5 以後的選項名稱未查證】
4. 合成：`ffmpeg -framerate 30 -i f_%05d.png -c:v libx264 -pix_fmt yuv420p -crf 18 out.mp4`。
5. 估算：42 km 路線做 2 分鐘影片，30 fps，共 3,600 格。每格等 0.3–1 秒。總共 20–60 分鐘。
- maplibre-gl-video-export 的 README 說它用 MapLibre 的時間控制 API（`setNow()`）做逐格渲染。本次在 Map class 文件中沒有找到這個方法。【未查證】
- 影片內要保留地圖來源標示（© OpenStreetMap contributors、OpenMapTiles、Mapterhorn 的來源）。
- MP4（H.264）有專利授權議題。個人使用沒有問題。WebM 沒有這個問題。
- 來源：
  - https://playwright.dev/docs/api/class-page#page-screenshot
  - https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API
  - https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder
  - https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/captureStream
  - https://github.com/Vanilagy/mp4-muxer
  - https://ffmpeg.org/ffmpeg.html

### C6. 路線幾何與高程從哪裡來

**路線 GPX**
- 官方網站 https://www.taipeicitymarathon.com/ 的「正式賽路線圖」頁（`place-map.php`）只有 JPG 圖片。沒有 GPX 或 KML。【已查證】補給站頁是 `suppl-station.php`。
- 找到的 GPX：goandrace.com 的 2024 年賽道。
  - 頁面：https://goandrace.com/en/running-events/taipei-marathon-2024-taipei.php
  - 地圖頁：https://goandrace.com/en/map/2024/taipei-marathon-2024-taipei-course-map-1.php
  - 檔案：https://goandrace.com/gpx/2024/12/15/taipei-marathon-2024-taipei-2024-track.gpx
  - 本次下載檢查：690 個 trackpoint，都有高程（1.0–28.5 m），沒有 waypoint。起點 25.03753, 121.56372（市府前），終點 25.0516, 121.55099（臺北田徑場）。用 haversine 累加是 42,877 m，比 42,195 m 長 1.6%。
  - 它是第三方手描的 2024 路線。點很稀疏（平均 62 m 一點）。**2026 路線是否相同沒有查證。** 必須和官方 2026 路線圖逐段比對。
- 不要用的：intervals.icu 與 runningcoach.me 上的是「渣打臺北公益馬拉松」，是另一場比賽。
- 其他可找的來源：Strava、Garmin Connect 上去年完賽者的活動（要登入）；Komoot 使用者路線。【未查證】

**用 routing 重描**
- OSRM（`router.project-osrm.org`）或 Valhalla（`valhalla1.openstreetmap.de`）的公開 demo server 可以免金鑰呼叫。它們是示範用途，有使用政策，不能當正式服務依賴。
- 步行 profile 不會走快速道路與高架（例如環東大道、堤頂大道部分路段、地下道）。要用 driving profile，或那幾段手動描點。單行道方向也會讓 driving profile 繞路。
- 實務建議：以 2024 GPX 為底，在 geojson.io 或 QGIS 對照官方 2026 路線圖修正，加密到每 10–20 m 一點，最後把總長縮放到 42.195 km。成果存成靜態 GeoJSON 放進專案。
- 來源：https://project-osrm.org/docs/v5.24.0/api/ 、https://valhalla.github.io/valhalla/api/ 、https://geojson.io/

**高程**
- Open-Meteo Elevation API：免費、免金鑰。資料是 Copernicus DEM GLO-90，解析度 90 m。需標示 Copernicus。一次可傳多個座標。【已查證；單次座標上限未查證】 https://open-meteo.com/en/docs/elevation-api
- 內政部 20 公尺網格 DTM：政府資料開放平臺，免費，政府資料開放授權條款第 1 版。最新是「2025 年版全臺灣 20 公尺網格數值地形模型 DTM 資料」。 https://data.gov.tw/dataset/176927 。檔案是分幅的網格文字檔，要自己轉換與取樣。
- Mapterhorn 的 Taiwan 20 m 地形 tile 應該就是來自同一份資料。【未查證】可以直接用 `map.queryTerrainElevation()` 在瀏覽器取高程。
- SRTM 30 m：全球可用，但市區高樓區誤差大。
- 注意：DTM 是地表高程。橋、高架、地下道的實際路面高程不在裡面。臺北馬的「坡」主要就是橋與高架引道。這些要手動修正，或直接用完賽者的氣壓計高程。
- 對配速計算而言，臺北馬很平。高程主要是畫面用途。

### C 建議做法

**MapLibre GL JS + OpenFreeMap（3D 建築）+ Mapterhorn（地形），免金鑰。影片用 Playwright 逐格截圖 + ffmpeg。**
1. 路線：以 goandrace 2024 GPX 為底，對照官方 2026 路線圖修正，存成靜態 GeoJSON。
2. 網頁：MapLibre 載入 `liberty` style，加 `fill-extrusion` 建築層與 Mapterhorn terrain。畫路線、公里牌、補給站、吃膠點。
3. 互動：一個 slider 或播放鍵控制「跑者位置」。相機用 `calculateCameraOptionsFromTo` + `jumpTo` 跟在後上方。旁邊同步顯示該公里的目標配速與累計時間。這和主產品的配速表直接連動，是最有價值的部分。
4. 影片：離線用 Playwright 跑同一頁的「影格模式」（URL 參數帶 frame index），等 `idle` 後截圖，ffmpeg 合成。這一步不放進靜態頁。
5. 之後想提升畫質：另做一個 CesiumJS + Google Photorealistic 3D Tiles 的「只限互動瀏覽」版本，使用者自己填 API key。不輸出影片。

品質預期：乾淨的 3D 示意地圖。灰色方塊建築、地形輪廓、清楚的路線與標記。看得出路線經過哪裡、哪裡轉彎、補給在哪。看不到真實街景。互動版 1–2 天可完成。影片再加半天。

優先順序提醒：比賽在 5 天後。A 與 B 直接影響比賽。C 是加分項，可以排在最後，或賽後再做。

### C 風險

- 2026 路線和 2024 GPX 可能不同。路線錯，飛覽就錯，連帶影響 A 節的 course。這是最大的風險。
- OSM 建築高度資料不完整。畫面可能很多一樣高的方塊，辨識度低。
- OpenFreeMap 與 Mapterhorn 是捐款維持的公開服務。沒有 SLA。賽前幾天掛掉就沒有畫面。可以用 PMTiles 自存臺北範圍當備援。
- 高架、橋、地下道沒有立體結構。這些路段畫面會失真。
- 逐格截圖在 headless Chrome 的 WebGL 可能用軟體渲染，很慢或畫面不同。需要 `--use-gl` 相關參數或用有頭模式。【未查證】
- Google 3D Tiles 的影片政策（30 秒、僅宣傳用途）容易被忽略。違反有被停用金鑰的風險。
- 官方 NLSC 3D Tiles 的網址與授權沒有查證。不要排進這週的計畫。
- 公開的 OSRM、Valhalla、Overpass 伺服器會限流。資料要預先抓好存成靜態檔，網頁執行時不要呼叫它們。
