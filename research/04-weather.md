# 04 比賽日天氣：2026 臺北馬拉松

- 抓取時間：**2026-12-15 10:44（UTC+8）**（= 2026-12-15T02:44Z），距比賽 5 天。
- 比賽：**2026-12-20（日）06:30** 臺北市政府前廣場起跑（新聞報導已確認，見來源 S1）。3:30 跑者約 10:00 完賽。
- 關注時段：05:30–10:30。
- 機器可讀資料：`data/weather.json`
- 所有數字都是實際抓到的值。沒抓到的來源在文中註明，沒有補數字。

---

## 結論（先看這段）

| 項目 | 目前預報（12/15 版） | 信心 |
|---|---|---|
| 氣溫 | 起跑約 16°C，完賽約 15°C，**比賽中緩降** | 中（各模式 14.7–18.1°C） |
| 濕度 / 露點 | RH 91–96%，露點 14–15°C | 中 |
| 風 | 北到東北風，平均 6–9 km/h，陣風約 20 km/h | 風向高，風速中 |
| 雨 | **很可能下雨**，06–10 時累積約 2–10 mm | 有雨：高。雨量：低 |
| 雲 | 全陰（100%） | 高 |
| 天氣型態 | 12/19（六）下半天鋒面通過，12/20 東北季風增強或大陸冷氣團南下 | 中 |

主要風險：**濕冷與下雨**（濕衣服加北風造成失溫、路面濕滑、鞋襪進水）。熱不是風險。風速不大，風是次要因素。

---

## Part A：比賽日預報

### A1. 主要來源：open-meteo best_match（逐時）

請求座標 25.04N 121.56E。API 回傳的格點是 25.06N 121.52E，海拔 10 m。風向是「風的來向」。降水量是前一小時累積。

| 時間 | 氣溫 °C | 體感 °C | RH % | 露點 °C | 風速 km/h | 風向 | 陣風 km/h | 降雨機率 % | 雨量 mm | 雲量 % |
|---|---|---|---|---|---|---|---|---|---|---|
| 05:00 | 16.4 | 18.1 | 96 | 15.7 | 1.7 | 221° SW | 8.3 | 98 | 0.3 | 100 |
| 06:00 | 16.1 | 17.6 | 96 | 15.4 | 2.0 | 355° N | 11.2 | 98 | 1.2 | 100 |
| 07:00 | 15.8 | 16.4 | 93 | 14.7 | 6.4 | 8° N | 15.8 | 96 | 1.2 | 100 |
| 08:00 | 15.5 | 15.5 | 92 | 14.2 | 9.3 | 9° N | 19.4 | 94 | 1.2 | 100 |
| 09:00 | 15.2 | 15.2 | 92 | 13.9 | 8.8 | 4° N | 20.2 | 92 | 3.2 | 100 |
| 10:00 | 15.0 | 15.1 | 91 | 13.6 | 7.1 | 351° N | 19.4 | 90 | 3.2 | 100 |
| 11:00 | 15.0 | 15.1 | 90 | 13.4 | 6.2 | 343° NNW | 19.4 | 88 | 3.2 | 100 |

- 06:00–10:00 累積雨量（07–10 時四筆相加）：**8.8 mm**。12/20 全日 16.8 mm。
- 雨量每三小時數值相同（1.2、1.2、1.2），表示這個時效的模式資料是 3 小時解析度。逐時的雨量分配不可靠，只能看 3 小時總量。
- 風在 05:00–06:00 由西南轉北，表示這個模式把冷空氣前緣放在起跑前後。到達時間誤差幾小時就會改變起跑時的風向與氣溫。
- 12/19（六）同一來源：白天最高 27.4°C（12:00），15:00 轉西風 12 km/h，18:00 後轉西北到北風並開始降溫降雨。這與「週六下半天鋒面通過」一致。

### A2. 各模式比較（open-meteo `models=` 參數，同一格點）

06:00 與 10:00 的值，以及 06–10 時累積雨量：

| 模式 | 06:00 氣溫 | 10:00 氣溫 | 06:00 RH | 06:00 風 | 10:00 風 | 最大陣風 | 06–10 雨量 mm |
|---|---|---|---|---|---|---|---|
| ECMWF IFS 0.25° | 16.6 | 15.5 | 95 | 1.6 km/h 297° WNW | 4.9 km/h 343° NNW | 19.8 | 10.3 |
| GFS | 15.8 | 15.5 | 87 | 6.5 km/h 19° NNE | 7.4 km/h 39° NE | 16.2 | 3.4 |
| ICON | 16.7 | 16.4 | 90 | 2.3 km/h 309° NW | 5.8 km/h 360° N | 18.7 | 5.6 |
| JMA | 18.1 | 17.7 | 94 | 6.7 km/h 16° NNE | 5.4 km/h 37° NE | 無資料 | 4.8 |
| UKMO | 17.7 | 17.9 | 91 | 7.2 km/h 27° NNE | 11.9 km/h 25° NNE | 31.0 | 2.2 |
| GEM（加拿大） | 15.0 | 14.7 | 98 | 13.7 km/h 6° N | 14.0 km/h 16° NNE | 38.5 | 4.0 |

CMA 與 Météo-France 在這個時效回傳 null。

系集（open-meteo ensemble API，ECMWF 51 成員 + GEFS 31 成員，共 82 成員）：

| 時間 | 氣溫 最低 / p10 / 中位 / p90 / 最高 °C | 風速 中位 / p90 / 最大 km/h | 有雨成員（≥0.1 mm/h） | 雨 ≥1 mm/h 成員 | 風向在 NW–N–E 的成員 |
|---|---|---|---|---|---|
| 06:00 | 12.2 / 14.0 / 16.0 / 17.0 / 18.4 | 6.7 / 19.1 / 23.8 | 78 / 82 | 20 / 82 | 40 / 82 |
| 08:00 | 11.7 / 14.2 / 15.9 / 17.0 / 18.0 | 7.1 / 17.7 / 23.3 | 78 / 82 | 20 / 82 | 53 / 82 |
| 10:00 | 11.9 / 14.0 / 15.9 / 17.0 / 18.1 | 8.1 / 17.5 / 24.7 | 76 / 82 | 17 / 82 | 71 / 82 |

系集的讀法：80% 的成員把比賽時段氣溫放在 14–17°C。超過九成成員有雨。06:00 只有約一半成員已轉北風，10:00 有 87% 已轉北風。所以**風向轉變的時間點是目前最大的不確定**。

### A3. 中央氣象署 CWA（鄉鎮一週預報，12/15 05:00 發布）

| 行政區 | 12/20 白天 | 氣溫 °C | 體感 °C | RH | 風 | 12/20 晚上 |
|---|---|---|---|---|---|---|
| 信義區 | 陰短暫陣雨 | 15–18 | 13–18 | 83% | 東北風 2 級，3 m/s（約 11 km/h） | 多雲時陰短暫雨，14–15°C |
| 中山區 | 陰短暫陣雨 | 15–18 | 14–18 | 80% | 偏北風 2 級，3 m/s | 多雲時陰短暫雨，14–15°C |
| 松山區 | 陰短暫陣雨 | 14–17 | 13–18 | 85% | 偏北風 3 級，4 m/s（約 14 km/h） | 多雲時陰短暫陣雨，14°C |

- 臺北市縣市預報：12/19 白天 20–24°C，12/20 白天 15–18°C，12/21 白天 14–17°C。
- CWA 只給未來 3 天的降雨機率，12/20 的降雨機率欄目前是「-」。12/18 之後會出現。
- CWA 逐 3 小時預報目前只到 12/18，12/18 起才涵蓋比賽時段。

### A4. timeanddate（CustomWeather，12/15 03:42 更新）

| 時間 | 氣溫 °C | RH % | 風速 km/h | 風向 | 降雨機率 % | 雨量 mm |
|---|---|---|---|---|---|---|
| 05:00 | 16 | 81 | 9 | 10° N | 31 | 0.7 |
| 06:00 | 16 | 79 | 9 | 10° N | 31 | 0.7 |
| 07:00 | 15 | 78 | 9 | 10° N | 32 | 0.8 |
| 08:00 | 15 | 78 | 9 | 10° N | 32 | 1.0 |
| 09:00 | 16 | 75 | 10 | 10° N | 32 | 1.4 |
| 10:00 | 16 | 73 | 11 | 10° N | 36 | 1.8 |
| 11:00 | 16 | 71 | 12 | 20° NNE | 36 | 1.9 |

全日：17 / 15°C，「Heavy rain. Overcast.」，降雨機率 76%，雨量 24.3 mm。逐時降雨機率（約 31–36%）與全日 76% 的定義不同，不能直接比較。

### A5. 沒抓到的來源

| 來源 | 結果 |
|---|---|
| weather.com | HTTP 404 與空白內容，自動抓取被擋。沒有數字。 |
| AccuWeather | HTTP 403 Access Denied。沒有數字。 |
| Windy | 純 JavaScript 頁面，無法抓取。Windy 預設顯示 ECMWF，A2 的 ECMWF IFS 列是同一個模式的資料。 |

### A6. 來源一致性

| 項目 | 一致程度 | 說明 |
|---|---|---|
| 氣溫 | 高 | open-meteo 15.0–16.1、CWA 15–18、timeanddate 15–16。模式範圍 14.7–18.1°C，JMA 與 UKMO 偏暖 2°C。 |
| 風向 | 高（10:00）／中（06:00） | 所有來源在比賽後半都是北到東北風。ECMWF 與 ICON 在 06:00 仍是弱西北風。 |
| 風速 | 中 | 多數 5–10 km/h。GEM 14 km/h、陣風 38 km/h 是上限。CWA 11–14 km/h。 |
| 有沒有雨 | 高 | 6 個模式全部有雨，系集 76–78 / 82 成員有雨，CWA「陰短暫陣雨」，timeanddate 有雨。 |
| 雨量 | 低 | 06–10 時 2.2 mm（UKMO）到 10.3 mm（ECMWF）。 |
| 濕度 | 中 | open-meteo 91–96%，CWA 80–85%（白天平均），timeanddate 73–81%。 |

### A7. 5 天預報的可靠度

- 氣溫：5 天預報的誤差通常在 ±2°C 左右。本次系集 p10–p90 是 14–17°C，與此相符。
- 天氣型態（鋒面後轉東北季風、轉涼）：5 天時效通常可信。
- 鋒面與冷空氣的到達時間：5 天時效常有 6–12 小時誤差。本次冷空氣前緣正好落在起跑前後，所以起跑時的風向與氣溫對這個誤差很敏感。
- 雨的時間與雨量：5 天時效不可靠。只能相信「當天有雨」這件事。
- 媒體引述的預報員說法也指出，是否達到「大陸冷氣團」等級仍屬模式後期，還會調整。
- 建議：12/17 晚與 12/19 晚各重跑一次（見 Part D）。12/18 起改用 CWA 逐 3 小時預報核對。

### A8. 綜觀天氣型態

- 12/14–12/16：一波東北季風，北部濕涼。
- 12/17–12/19 白天：東北季風減弱，轉偏東到偏南風，回暖。臺北 12/19 白天高溫 24°C（CWA），open-meteo 給 27°C。
- 12/19（六）下半天：鋒面通過，轉北風，開始降雨降溫。
- 12/20（日）：東北季風增強，有機會達到今年入冬首波大陸冷氣團等級。北部愈晚愈冷，晚間低溫 14°C，空曠地區 12–13°C。冷空氣持續到 12/22 清晨。
- 對比賽的含義：比賽時段在冷空氣剛到的前段，氣溫還沒到最低點，但是雨與濕度最高。

---

## Part B：氣候平均（12/15–12/25，06:00–10:00）

資料：open-meteo archive API（ERA5 再分析），2016–2025 共 10 年、110 天、550 個逐時值。這是格點再分析資料，不是臺北測站觀測值。CWA 臺北站氣候月報本次沒有取用。

| 項目 | 平均 | 最低 | p10 | 中位 | p90 | 最高 |
|---|---|---|---|---|---|---|
| 氣溫 °C | 16.7 | 7.0 | 12.9 | 16.6 | 20.8 | 25.8 |
| 相對濕度 % | 80.8 | 47 | 64 | 83 | 94 | 100 |
| 露點 °C | 13.3 | 0.5 | 7.7 | 13.6 | 18.0 | 22.1 |
| 風速 km/h | 10.7 | 0.0 | 2.9 | 10.8 | 18.4 | 25.1 |
| 陣風 km/h | 23.6 | 3.2 | 9.0 | 23.4 | 38.2 | 55.1 |

逐時平均：

| 時間 | 氣溫 °C | RH % | 風速 km/h |
|---|---|---|---|
| 06:00 | 15.4 | 85 | 8.5 |
| 07:00 | 15.4 | 85 | 9.0 |
| 08:00 | 16.6 | 82 | 10.1 |
| 09:00 | 17.7 | 77 | 12.2 |
| 10:00 | 18.5 | 74 | 13.7 |

- 盛行風向：ENE 34%、E 18%、NE 16%、NNE 6%。**NNE 到 E 合計 74%**。
- 06:00 氣溫分布（110 天）：低於 12°C 有 9 天，12–15°C 有 36 天，15–18°C 有 48 天，18°C 以上有 17 天。
- 06–10 時降雨：有雨（≥0.1 mm）47 / 110 天（43%）。≥1 mm 只有 9 天（8%）。≥5 mm 是 0 天，最大 3.9 mm。

與本次預報比較：氣溫接近平均。正常情況氣溫在比賽中上升約 3°C，本次反而下降。雨量預報（2–10 mm）高於這 10 年同時段的最大值（3.9 mm），所以本次屬於偏濕的情況。風向比氣候平均偏北（N 而不是 ENE）。

---

## Part C：歷屆比賽日實際天氣（2019–2025）

資料：同一個 archive API 格點。06–10 時的風是向量平均風向與平均風速。雨量是 06:00–10:00 累積。

| 日期 | 06:00 °C | 08:00 °C | 10:00 °C | RH 06:00 → 10:00 | 06:00 露點 °C | 風（06–10 平均） | 最大陣風 km/h | 雨量 mm | 雲量 % |
|---|---|---|---|---|---|---|---|---|---|
| 2019-12-15 | 17.8 | 20.1 | 22.6 | 83 → 68 | 14.8 | 17.0 km/h 103° ESE | 40.3 | 0.0 | 3 |
| 2020-12-20 | 15.5 | 16.1 | 16.7 | 86 → 82 | 13.1 | 14.7 km/h 65° ENE | 34.2 | 0.4 | 100 |
| 2021-12-19 | 14.3 | 15.4 | 18.1 | 59 → 47 | 6.4 | 13.9 km/h 80° E | 42.1 | 0.0 | 77 |
| 2022-12-18 | 8.3 | 8.4 | 8.7 | 58 → 62 | 0.5 | 14.0 km/h 24° NNE | 32.4 | 0.0 | 99 |
| 2023-12-17 | 11.7 | 12.1 | 13.7 | 81 → 74 | 8.5 | 15.9 km/h 65° ENE | 40.0 | 0.1 | 98 |
| 2024-12-15 | 12.6 | 13.3 | 15.2 | 91 → 61 | 11.2 | 7.9 km/h 52° NE | 30.2 | 0.0 | 100 |
| 2025-12-21 | 18.9 | 19.0 | 20.1 | 89 → 80 | 17.1 | 9.5 km/h 57° ENE | 30.2 | 1.1 | 98 |

- 日期確認：2020、2023、2024、2025 由新聞報導確認。2019、2021、2022 是 12 月第三個週日（賽事慣例），本次沒有找到逐年的報導來確認。
- 7 屆的起跑氣溫範圍是 8.3–18.9°C。2026 預報 16°C 落在中間偏暖。
- 7 屆的風全部來自 NNE 到 ESE，平均風速 8–17 km/h。2026 預報風速（6–9 km/h）偏小。
- 7 屆沒有一屆 06–10 時雨量超過 1.1 mm。**2026 可能是 2019 年以來最濕的一屆**。
- 最接近的類比是 2020-12-20（15.5°C、全陰、RH 86%、ENE 風、微雨），但是 2026 的雨更多、風更弱。

---

## Part D：如何在 2 分鐘內更新

### 步驟

1. 執行下面的 curl 指令，讀 2026-12-20 的 05:00–11:00 七列。
2. 比對 A1 表格。看這四項：06:00 氣溫、06:00 風向、06–10 時雨量、最大陣風。
3. 執行第二個指令，看各模式是否收斂。
4. 12/18 起，打開 CWA 信義區頁面，讀逐 3 小時預報的 12/20 06:00 與 09:00 欄，以及降雨機率。
5. 把新數字寫回 `data/weather.json` 的 `hourly`，並更新 `fetched_at`。

### 主要指令（open-meteo best_match）

```bash
curl -s "https://api.open-meteo.com/v1/forecast?latitude=25.04&longitude=121.56&hourly=temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,precipitation_probability,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m,cloud_cover&timezone=Asia%2FTaipei&start_date=2026-12-20&end_date=2026-12-20" \
| python3 -c "
import json,sys
h=json.load(sys.stdin)['hourly']
k=[x for x in h if x!='time']
print('time',*k)
for i in range(5,12): print(h['time'][i][11:],*[h[x][i] for x in k])
"
```

欄位讀法：

| 欄位 | 意義 |
|---|---|
| `temperature_2m` | 氣溫 °C |
| `relative_humidity_2m` | 相對濕度 % |
| `dew_point_2m` | 露點 °C |
| `apparent_temperature` | 體感溫度 °C |
| `precipitation_probability` | 降雨機率 % |
| `precipitation` | 前一小時雨量 mm |
| `wind_speed_10m` | 10 m 風速 km/h |
| `wind_direction_10m` | 風的來向（度）。0 = 北，90 = 東 |
| `wind_gusts_10m` | 陣風 km/h |
| `cloud_cover` | 雲量 % |

### 模式比較指令

```bash
curl -s "https://api.open-meteo.com/v1/forecast?latitude=25.04&longitude=121.56&hourly=temperature_2m,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m&timezone=Asia%2FTaipei&start_date=2026-12-20&end_date=2026-12-20&models=ecmwf_ifs025,gfs_seamless,icon_seamless,jma_seamless,ukmo_seamless,gem_seamless" \
| python3 -c "
import json,sys
h=json.load(sys.stdin)['hourly']
for m in ['ecmwf_ifs025','gfs_seamless','icon_seamless','jma_seamless','ukmo_seamless','gem_seamless']:
    for i in (6,8,10): print(m,h['time'][i][11:],*[h[v+'_'+m][i] for v in ['temperature_2m','precipitation','wind_speed_10m','wind_direction_10m','wind_gusts_10m']])
"
```

### 系集指令（看不確定範圍）

```
https://ensemble-api.open-meteo.com/v1/ensemble?latitude=25.04&longitude=121.56&hourly=temperature_2m,precipitation,wind_speed_10m,wind_direction_10m&timezone=Asia%2FTaipei&start_date=2026-12-20&end_date=2026-12-20&models=ecmwf_ifs025,gfs025
```

### CWA（可用 curl 直接抓的資料片段）

| 內容 | URL |
|---|---|
| 信義區 一週 | https://www.cwa.gov.tw/V8/C/W/Town/MOD/Week/6300200_Week_PC.html |
| 信義區 逐 3 小時（12/18 起涵蓋比賽） | https://www.cwa.gov.tw/V8/C/W/Town/MOD/3hr/6300200_3hr_PC.html |
| 中山區 一週 | https://www.cwa.gov.tw/V8/C/W/Town/MOD/Week/6300400_Week_PC.html |
| 松山區 一週 | https://www.cwa.gov.tw/V8/C/W/Town/MOD/Week/6300100_Week_PC.html |
| 臺北市 一週 | https://www.cwa.gov.tw/V8/C/W/County/MOD/Week/63_Week_PC.html |
| 人看的頁面（信義區） | https://www.cwa.gov.tw/V8/C/W/Town/Town.html?TID=6300200 |

這些片段需要瀏覽器的 User-Agent。範例：

```bash
curl -s -A "Mozilla/5.0" "https://www.cwa.gov.tw/V8/C/W/Town/MOD/3hr/6300200_3hr_PC.html"
```

### 其他

- timeanddate 逐時：https://www.timeanddate.com/weather/taiwan/taipei/hourly?hd=20261220
- Windy（手動看，ECMWF）：https://www.windy.com/25.040/121.560
- 賽後實況（約 5 天後才有）：把 Part C 的 archive URL 日期換成 2026-12-20。

```
https://archive-api.open-meteo.com/v1/archive?latitude=25.04&longitude=121.56&start_date=2026-12-20&end_date=2026-12-20&hourly=temperature_2m,relative_humidity_2m,dew_point_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation,cloud_cover&timezone=Asia%2FTaipei
```

---

## 對比賽的意義

### 氣溫與配速

- 15–16°C、全陰、沒有日照。對 3:30 的配速，氣溫本身接近理想，不需要因為熱而降速。
- 露點 14–15°C，低於一般認為開始影響配速的範圍。濕度 91–96% 是因為下雨，不是悶熱。
- 氣溫在比賽中下降（16 → 15°C），與正常年份相反。後半程不會變熱。

### 主要風險：濕冷

- 雨加上北風，濕衣服會持續帶走熱量。體感約 15°C，若 GEM 的情況成真（風 14 km/h、陣風 38 km/h）體感會更低。
- 風險最高的時段是起跑前等待（05:30–06:30）與完賽後。這兩段不產熱。
- 路面濕滑：標線、人孔蓋、河濱自行車道的積水處、轉彎處。

### 起跑前與比賽服裝

1. 起跑區：穿可丟棄的輕便雨衣或舊長袖，鳴槍前才脫。
2. 比賽：短袖或背心加短褲即可。手套與袖套可帶，濕了以後保暖效果有限。
3. 帽子：有帽簷的帽子可擋雨。
4. 防磨：雨天必須加強凡士林（胸、腋下、大腿內側、腳趾）。
5. 鞋襪：選排水快、濕地抓地力好的鞋。襪子選薄的合成纖維。
6. 完賽：寄物袋放整套乾衣物、乾襪與外套。完賽後立刻換。

### 風

- 預期風向：**北到東北風（350°–40°）**，平均 6–9 km/h，陣風約 20 km/h。風速上限情況是 14 km/h、陣風 38 km/h。
- 基隆河河濱段空曠，風比市區明顯。往北或往東北跑的路段是逆風，往南或往西南的路段是順風，東西向路段是側風。
- 逆風段跟在集團後面跑。平均 6–9 km/h 的風對 3:30 配速影響小，不需要為風調整目標。
- 若 12/19 更新後風速升到 15 km/h 以上，再重新評估河濱段的配速。

### 還沒確定的事

- 冷空氣到達時間。早到：起跑時已是 14–15°C 與北風。晚到：起跑時 17–18°C、幾乎無風、較悶。
- 雨量：2–10 mm 的範圍，等於「毛毛雨」到「持續的雨」的差別。
- 兩項都要等 12/18–12/19 的更新。

---

## 來源

| 編號 | 來源 | URL |
|---|---|---|
| S1 | 2026 臺北馬拉松日期與起跑時間（新聞） | https://www.nownews.com/news/6852972 |
| S2 | open-meteo 預報 API | https://api.open-meteo.com/v1/forecast?latitude=25.04&longitude=121.56&hourly=temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,precipitation_probability,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m,cloud_cover&timezone=Asia%2FTaipei&forecast_days=7 |
| S3 | open-meteo 各模式 | 同 S2，加上 `&models=ecmwf_ifs025,gfs_seamless,icon_seamless,jma_seamless,ukmo_seamless,gem_seamless` |
| S4 | open-meteo 系集 API | https://ensemble-api.open-meteo.com/v1/ensemble?latitude=25.04&longitude=121.56&hourly=temperature_2m,precipitation,wind_speed_10m,wind_direction_10m&timezone=Asia%2FTaipei&start_date=2026-12-20&end_date=2026-12-20&models=ecmwf_ifs025,gfs025 |
| S5 | open-meteo archive API（2016–2025 各年 12/15–12/25） | https://archive-api.open-meteo.com/v1/archive?latitude=25.04&longitude=121.56&start_date=YYYY-12-15&end_date=YYYY-12-25&hourly=temperature_2m,relative_humidity_2m,dew_point_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation,cloud_cover&timezone=Asia%2FTaipei |
| S6 | CWA 鄉鎮預報（信義、中山、松山）與臺北市一週預報 | 見 Part D 的 CWA 表 |
| S7 | timeanddate 逐時與 14 天 | https://www.timeanddate.com/weather/taiwan/taipei/hourly?hd=20261220 ， https://www.timeanddate.com/weather/taiwan/taipei/ext |
| S8 | 一週天氣報導（鋒面、冷氣團） | https://ctinews.com/news/items/8knJ7mqEWo ， https://www.peoplenews.tw/articles/lifestyle/73216 ， https://applealmond.com/posts/335584 ， https://www.soft4fun.net/tech/news/weekly-weather-forecast-20261214.htm |
| S9 | 歷屆日期（2025、2024、2023、2020） | https://news.pchome.com.tw/public/taipei/20251220/index-76620302087310126016.html ， https://n.yam.com/Article/20241215616264 ， https://applealmond.com/posts/214018 ， https://news.pts.org.tw/article/505138 |
