# 07 配速手環：其他產品的版面

日期：2026-12-15。目的：看別人怎麼排手環，只學版面做法。不複製任何圖樣、名稱或品牌。
相關：`research/06-tech-feasibility.md` 的 B 節已經談過尺寸、字級和黏貼。這份只補「版面類型」。

## 一、看過的來源

| 來源 | 網址 | 學到什麼 |
|---|---|---|
| FindMyMarathon（FAQ） | https://findmymarathon.com/faq-paceband.php | 每英里或每公里一列。欄位是 Mile、Split、Elapsed。有三種版面：標準、大字、背面放高度圖。材質是防水合成紙。尺寸用手腕圍，以 0.5 英寸為單位 |
| FindMyMarathon（範例結果） | https://findmymarathon.com/pacebandresult.php | 「大字」版把前半程放一面，後半程放另一面，換來更大的字 |
| FindMyMarathon（高度圖） | https://findmymarathon.com/paceband-elevation.php | 賽道高度圖印在背面，或單獨做一條。配速依坡度模型調整，總時間不變 |
| RunBundle | https://runbundle.com/tools/pace-band-generator | 分段距離可自訂。最多 80 列，超過就分成多條。有小、中、大三種寬度。可加標題和一句話 |
| RunDida | https://rundida.com/zh/tools/pace-band-generator/ | 每 5 km、10 km 或每英里一列。小、中、大對應手腕 15、17、19 cm。黏貼邊留 15 mm。背面放補水和補給提醒。有「慢 5 分鐘」的備案版 |
| marathonpacekm | https://marathonpacekm.pages.dev/printable-pace-band | 只有 10 個檢查點，字大。條長 194 mm、寬 38 mm，其中 24 mm 是空白重疊區，膠帶不會蓋到數字。字可以順著條排，或轉 90 度橫排 |
| MarathonGuide | https://marathonguide.com/fitnesscalcs/pacebandcreator.cfm | 每英里、每 5 km 或每 1 km。另外附半馬時間。提醒地形要自己調整 |
| Marathon Ballot | https://www.marathonballot.com/tools/pace-band-generator | 每公里配速依真實海拔調整（Minetti 2002 能量成本模型）。只支援七大賽事 |
| 暫時刺青配速帶 | https://notonthehighstreet.com/artofyoursuccess/product/pacing-temporary-tattoo-marathon-kilometres-kms | 公里版約 141 × 29 mm，防水。這是賣場頁，不是品牌官網。留言說太小的數字在皮膚上會皺起來看不清 |

## 二、沒有打開或找不到的

- the5krunner 的評測：HTTP 403，打不開。
- Races2Remember：首頁能開，但沒有配速手環內容。只有一篇 arXiv 論文（https://ar5iv.arxiv.org/html/1205.0057）提到它的「智慧配速帶」。
- PaceTat 官網：沒有連上。只看到賣場的摘要。
- MarathonGuide 的範例 PDF：404。
- 開源的手環產生器：搜尋沒找到。
- 臺灣或日本專用的產生器：沒找到。RunDida 的日文頁只是翻譯。

## 三、看到的版面做法

1. **列數有兩派。** 每 5 km 或關鍵點，約 10 到 12 列（RunDida、MarathonGuide、marathonpacekm）。或每公里一列（FindMyMarathon、RunBundle，最多 80 列）。
2. **欄位有兩種。** 只放累計時間（多數）。或放分段加累計（FindMyMarathon）。
3. **字要大。** 想要更大的字，就分成兩面（FindMyMarathon 大字版）。或只留 10 個檢查點（marathonpacekm）。
4. **寬度在 28 到 38 mm。** 刺青帶 29 mm。marathonpacekm 38 mm。我們原本是 28 mm。
5. **重疊區留空白，15 到 24 mm。** 膠帶不會蓋到數字。我們是 25 mm。
6. **高度圖放在背面，或用坡度調整配速。** 沒有人把高度圖和列對齊畫在同一面。
7. **背面放補給提醒。** RunDida 放補水和吃膠時間。
8. **顏色只是裝飾。** 每一家都強調高對比、黑白也要清楚。

## 四、對應到我們的版型

跑到一半，跑者只問三件事：這個公里牌手錶該顯示幾點幾分，下一包膠在哪，還跟得上 A 目標還是要改 B。版型只留下能回答這三件事的內容。

| 版型 | 參考的做法 | 我們的取捨 |
|---|---|---|
| 關鍵點大字（28 mm，預設） | 檢查點少、字大（marathonpacekm、RunDida） | 12 列。每列一個大字時間，加公里、備註和吃膠記號。時間字 15～18 pt |
| 每公里完整版（40 mm） | 每公里一列（FindMyMarathon、RunBundle） | 分左右兩欄，共 44 列。時間字 9 pt。每 5 km 加粗。用 40 mm 寬換字級 |
| 極簡大字版（40 mm） | 少數檢查點（marathonpacekm） | 只有 10 km、半程、30 km、40 km、終點五列。時間字 26 pt |
| 自訂（28 或 40 mm） | 各家產生器讓使用者選間隔和欄位（MarathonGuide、FindMyMarathon） | 使用者選列、選欄、選寬度。字級由排版程式算出，並說明跑步時好不好讀 |

自訂版可以選的列：每公里、每 5 km 加半程和終點、關鍵點、只有要吃膠的水站，或自己輸入的公里清單。可以選的欄：公里、A 時間、B 時間、該段配速、吃膠記號、短備註（上坡、檢查）。B 時間是 A 計畫的累計時間乘上 B 目標和 A 目標的比，和計畫物件的 B 目標檢查點是同一個算法。這是「要不要換 B」的唯一答案，所以只有自訂版有這一欄。

已經拿掉的版型：

- 地形圖版。高度圖不回答三個問題中的任何一個。上坡的提醒改成自訂版的短備註「上坡」。
- 分段配速版。每段的配速回答不了「現在該顯示幾點」、「膠在哪」或「用 A 還是 B」，而且大字是配速，跑者反而要自己加時間。要看每段配速，用自訂版選關鍵點列加「配速」欄就有。

舊連結帶 `style=terrain` 或 `style=stretches` 時，頁面改用關鍵點大字，不顯示錯誤。

沒有採用的做法：

- 雙面印刷。家用列印機和膠帶貼法都不方便。改用「一頁印兩種」，讓使用者各剪一條。
- 依海拔重算配速。我們的模型已經有坡度和風的修正，不在手環上另外算。
- 多種顏色。黑白列印最穩定。

## 五、實作上的結論

- 所有版型共用同一個外框、黏貼區、虛線和校正線，也共用同一個排版程式。預設版型是設定好的組合，自訂版是使用者填的組合，兩者走同一條路。
- 排版程式從 26 pt 往下試，選最大而放得下的字級。最小是 7 pt。再小就不印，改說明並建議減少列數或欄位。
- 字級的可讀性提示：14 pt 以上跑步時看得清楚，10～14 pt 要放慢看，10 pt 以下跑步時很難讀。
- 預設版型宣告最小字級。測試會檢查實際版面不低於宣告值。
- 數字全部來自計畫物件。版型只負責排版和格式。
