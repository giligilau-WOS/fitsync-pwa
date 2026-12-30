# FitSync 交接文件

最後更新：2026-12-30。給接手開發的人或 AI（例如 Antigravity）看，請先讀完再改程式。

## 目前狀態

- **介面改版實作中：** 使用者選定**合併版**，也同意開始做進正式 app。分三階段，每一階段都先給使用者看過才能合併到 `main`。
  1. **主畫面：** 使用者 2026-12-30 同意上線，已合併到 `main`。做法見「第六批」。
  2. **重訓與超級組：** 使用者 2026-12-30 同意上線，已合併到 `main`。做法見「第七批」。
  3. **大字的進階數據：** 已寫好並通過檢查，還沒合併到 `main`，等使用者試用後同意。做法見「第八批」。
- **給 Antigravity：** 請不要同時改 `src/App.tsx`、`src/pages/TodayPage.tsx`、`src/pages/StrengthPage.tsx`、`src/pages/DataPage.tsx`、`src/components/record/`、`src/components/workout/` 和 `src/components/data/`，會跟進行中的改版衝突。對超級組和進階數據有意見，請寫在 `DESIGN_DISCUSSION.md`。
- 已修好 7 個會弄丟或記錯資料的問題（commit `684f876`），已合併到 `main`。
- 推到 `main` 會由 `.github/workflows/deploy.yml` 自動部署到 GitHub Pages。這個流程只建置、不跑測試，推之前請自己跑。
- 測試全部通過，也用模擬 iPhone 瀏覽器（台灣時區）走過主要操作。
- **還沒驗證：** Google 同步只用模擬回應測過，沒有連過真實試算表。

```bash
npm ci && npm test && npm run build
```

## 已修好的 7 個問題

表格裡的 `DietPage.tsx`、`ScaleAndScanPage.tsx` 已在第八批拿掉，修正都保留在新的畫面裡。

| # | 原本的問題 | 現在的做法 | 主要檔案 |
|---|---|---|---|
| 1 | 早上 8 點前，「今天」變成昨天（用了 UTC） | 用裝置當地日期，過午夜自動換日 | `src/utils/localDate.ts` |
| 2 | 飲食頁停在最近有紀錄的那天，喝水記到過去 | 預設今天，手動選了才停在其他日期 | `src/pages/DietPage.tsx` |
| 3 | 按「更新資料」後，未上傳的紀錄從畫面消失 | 拉取後把待上傳紀錄疊回去；CSV 匯入也會排入待上傳 | `src/services/pendingMerge.ts`、`src/App.tsx` |
| 4 | 上傳失敗後重試會重複寫入；上傳會把剛改的設定改回舊值 | 寫入成功就移出清單，上傳前先略過試算表已有的紀錄；設定從 localStorage 重讀 | `src/App.tsx`、`src/components/SettingsModal.tsx` |
| 5 | 重訓記到一半切換分頁，內容不見 | 草稿存在 localStorage，重新整理也保留 | `src/pages/StrengthPage.tsx`、`src/services/localStore.ts` |
| 6 | 「清空本機紀錄」沒有確認 | 先確認，並提醒未上傳的筆數 | `src/components/SettingsModal.tsx` |
| 7 | 手動輸入體重時，其他數值抄上一筆 | 沒填就留空；BMI、脂肪重等只由當次輸入推算 | `src/pages/ScaleAndScanPage.tsx`、`src/types/fitness.ts` |

### 後續：「待同步」一直消不掉

原因有四種，都已用模擬回應重現並修正：沒填 Client ID、登入視窗被擋或關閉後卡住、登入過期、紀錄其實已在試算表。另外錯誤訊息原本顯示在手機畫面外。

- 登入加上 `error_callback` 和過期處理；打開設定時先載入登入模組，降低彈出視窗被擋的機會。
- 拉取時會自動移除試算表已有的待同步紀錄。
- 設定視窗會列出待同步的紀錄，可個別選「不上傳」；同步結果顯示在按鈕正下方。
- **上傳一定要有 Google OAuth Client ID**，只設定公開連結只能讀取。

### 後續：TDEE 與肌群恢復天數

- **趨勢線：** TDEE、每週速率、減脂比例和達標日改用 `src/utils/trend.ts` 的 `computeTrend()`（近 30 天，Theil–Sen 中位數斜率），單日水分波動幾乎不影響。不要改回頭尾兩天相減。
- **TDEE 的取用期間：** 飲食和有氧只算第一次量體重當天到最後一次量體重的前一天，因為當天早上的體重還沒反映當天吃的東西。需要跨 14 天、至少量 5 天、飲食 7 天。
- **試算表日期：** 讀取時一律用 `normalizeDate()` 補零，時間用 `normalizeTime()`（否則 `9:19` 會排在 `18:04` 後面）。
- **近 7 天、恢復天數、ACWR：** 都從今天起算，不是最後一次運動或量體重的日期。

新增的測試在 `src/__tests__/sync.test.ts` 和 `src/__tests__/trend.test.ts`。

## 改程式時要遵守的規則

- **日期：** 「今天」一律用 `localDateString()`、`useToday()` 或 `useDateFollowingToday()`，不要用 `new Date().toISOString().slice(0, 10)`。
- **體組成數值 0 代表「沒量」：**
  - 寫入試算表時會變成空白，畫面顯示「--」。
  - 取最新值用 `latestMeasured()`，算差值用 `measuredDelta()`（缺值回傳 `null`）。不要直接拿最後一筆相減或平均。
  - 不要用舊紀錄補值。
- **待上傳清單（`fitsync_pending_sync_v1`）：**
  - 本機新增的紀錄都要進清單，否則下次更新就會消失。
  - 體重（同日期時間）只保留最新一筆。
  - 飲水每按一次就是一筆（`WaterTap`：時間、份量），上傳時加到試算表最新的總量上，不要改回直接寫入本機總量，否則其他裝置的紀錄會被蓋掉。
- **`Water_Log` 欄位：** `date, total_ml, notes, entry_id, time, amount_ml, undo_of`。`total_ml` 是當天累計，以最後一列為準；`entry_id` 避免重試時重複加；刪除已上傳的紀錄是新增一列負值並填 `undo_of`。只有前三欄的列是舊資料，或由外部（例如 Gemini）寫入的當天總量。
  - 寫入成功後立刻用 `removePendingSync()` 移除該筆，不要最後才整批清空。
- **體重比對用 `bodyKey()`**（日期 + 時:分），因為試算表可能把 `06:30` 回傳成 `6:30`。
- **`parseOkokRow()` 接受 3 欄的列：** Sheets API 會省略尾端空白，只有體重的列可能只剩 3 欄。
- **專案是公開的：** 不要提交真實健康資料、試算表 ID、Client ID 或金鑰。

## 第五批：補完剩餘項目

- 餐點、體重、有氧、重訓都能修改與刪除，飲食頁可選任何日期補登。
- 待同步項目多了 `op`（`update`／`delete`）和 `before`（試算表上原本的版本）。`enqueueRecordChange` 會把還沒上傳的變更合併成一筆；`applyRecordChanges` 寫入前先找到對應列，直接修改、新增或由下往上刪除。
- 更正同一時間的體重會改原本那列，不再多一列；沒量的欄位保留舊值（`mergeBody`、`buildBodyEntry`）。
- 免登入讀取會核對表頭；缺少的分頁會列在 `missingTabs`，不會覆蓋本機資料，也不會把體重當成飲食。
- 進食視窗不計今天，也不計只有一個用餐時間的日子。
- 備份可匯入（`src/services/backup.ts`），只補這台沒有的紀錄。
- 設定視窗在 iPhone 上可以拉到最底：標題固定、只捲動內容，並避開底部橫條（`sheet-max-h`、`sheet-scroll`）。
- 組間休息改存結束時間，切換分頁不會歸零。
- `UpdateBanner` 負責換新版：剛開啟時自動重新載入，使用中則顯示「立即更新」。版本時間顯示在設定標題下方。更早的版本不會自己重新載入，由 `public/sw-replace-old-app.js` 在接手時幫它們重新載入。不要改成 `registerType: 'prompt'`，舊版 app 不會送出更新指令，會卡在舊版。

## 第六批：新主畫面（介面改版第一階段）

- **畫面結構（`src/App.tsx`）：** 上方切換「每日紀錄｜進階數據」。左側選單和底部五個分頁已拿掉，`DashboardPage` 由 `TodayPage` 取代。
- **過渡做法：** 進階數據裡暫時放「分析、體重、飲食、運動」四個舊頁面，功能都還在，第三階段再換掉。
- **主畫面（`src/pages/TodayPage.tsx`）：** 依時間排的紀錄、三個還差多少的數字、一行提示、底部四個按鈕。計算都在 `src/utils/today.ts`，是純函式，有測試。
- **記錄視窗（`src/components/record/`）：** 體重、餐點、喝水、運動各一個，共用 `Sheet.tsx`。
- **復原：** 新增、修改、刪除後都能復原 8 秒。還原已刪除的紀錄用 `enqueueRestore()`。
- **同步：** 更新和上傳都經過 `runExclusive()`，一次只跑一個，避免同一筆寫兩列。
  - 打開 app、切回來、恢復連線時會自動更新，最多一分鐘一次，而且**不會跳出登入視窗**。只有使用者按下按鈕才會登入。
  - 上傳中的項目用 `setUploading()` 標記，這時的修改或復原會另外排一筆，不會合併進正在上傳的那筆。之後由 `settleQueue()` 對照試算表整理。
- **顏色：** 淺色和深色都定義在 `src/index.css` 的 CSS 變數，預設跟著手機，可在設定固定。`white`、`slate`、`amber`、`cyan` 也會跟著主題變，要固定白色請用 `onFill`。圖表用 `rgb(var(--名稱))`，不要寫死色碼。
- **字級：** 內文至少 16 px，輔助文字至少 13 px，按鈕至少 44 px。舊頁面只放大了字，按鈕還沒全部調整。
- **空白的餐別：** 從試算表讀到沒有餐別的餐點時，用時間推算（`mealTypeAt()`）。

## 第七批：重訓與超級組（介面改版第二階段）

- **使用者的要求：** 開始超級組時，自己選要哪兩個動作。所以入口是「做超級組」，挑兩個動作就開始，不必先排課表。任何兩個動作都能配，相反肌群只是排在前面的建議。
- **畫面（`src/pages/StrengthPage.tsx`）：** 開始、課表、訓練中、結束四個畫面。挑動作在 `src/components/workout/ExercisePicker.tsx`。
- **規則（`src/utils/workout.ts`）：** 純函式，有測試。一份訓練由 `WorkoutBlock` 組成，一個 block 有一個動作，或兩個交替做的動作。
  - 做完第一個動作不休息，兩個都做完才倒數。
  - 中途換動作時，做過的組數留在原本的動作，剩下的輪數用新動作接著做。
- **紀錄：** 沿用 `Strength_Log`，沒有新增欄位。同一次訓練、`notes` 有同樣的 `超級組A`（或 B、C…）就是一對。只做了其中一個動作時不標記。
- **草稿：** `loadWorkoutDraft()` 用 `readDraft()` 讀取，舊版做到一半的草稿也能接著做。每做一組就存，不要改成最後才存。
- **編號：** 每次儲存都產生新的 `id`，`session_id` 則固定是開始時間。這樣「復原後再存一次」不會和正在刪除的舊列撞號。
- **過去的日期：** 在主畫面切到前幾天再按重訓，會記在那一天，而且不倒數。
- **相反肌群：** `src/data/exercises.ts` 的 `MOVEMENTS` 依動作方向分類，不是只看肌群。新增內建動作時要一起加進去。
- **彈出視窗：** `Sheet` 和 `ExercisePicker` 用 `createPortal` 放在頁面最外層，否則「復原」提示會蓋住按鈕。

## 第八批：大字的進階數據（介面改版第三階段）

- **使用者的要求：** 原本的進階數據太小。字級照 `DESIGN_DISCUSSION.md` 的「共用：進階數據」。
- **畫面（`src/pages/DataPage.tsx`）：** 重點、身體、飲食、訓練四頁。重點頁點一句結論，會跳到對應的那一項。
- **結論（`src/utils/insights.ts`）：** 純函式，有測試。`buildInsights()` 把 `advancedMetrics.ts` 和 `crossDomainInsights.ts` 的結果寫成白話，不另外算一套。
  - 資料不夠時回傳 `waiting`，標題寫還差幾天，畫面顯示進度條。不要顯示 `--`。
  - 每日消耗是估計值，顯示到 10 大卡，而且「平均吃＋每天少」要剛好等於消耗。
  - `pickAdvice()` 依序挑出「這週可以調整的一件事」：訓練太多、減太快、蛋白質不足、體重沒往下、推拉不平均、肌群太少練、進食時間太長。
- **圖（`src/components/data/TimeChart.tsx`）：** 自己畫的 SVG，`recharts` 已移除。
  - 一張圖只放一種單位。體重和運動量是上下兩張，日期對齊。
  - 橫軸是每一天，沒量體重的運動日也會出現。
  - 縱軸依資料範圍決定，不從 0 開始。
- **修改紀錄：** 進階數據只負責看。點一筆會打開那一天的每日紀錄，在那裡修改或刪除。重訓的每一組在每日紀錄直接點（`SetSheet.tsx`）。水分和基礎代謝在體重視窗裡展開就能填。
- **已拿掉的舊頁面：** `CrossAnalysisPage`、`ScaleAndScanPage`、`DietPage`、`WorkoutPage`、`WorkoutHistory`。原本的功能都有新位置。
- **肌群名稱：** `calculateEffectiveSets()` 會略過 app 不認得的肌群，不再出現 NaN。

## 還沒修的項目

- [ ] 修改與刪除只用模擬的 Google 回應測過，還沒有寫入真實試算表。
- [ ] 新主畫面、重訓畫面和進階數據還沒在真的 iPhone 上測過，只用模擬手機尺寸的瀏覽器看過。
- [ ] Google 登入在重新打開 app 後不會保留，要按一次按鈕登入才會上傳。
- [ ] 部署流程不會自動跑測試，推上 `main` 前要自己跑 `npx vitest run`。

### 需要使用者自己處理

- [ ] 修正前手動輸入的體重，可能帶著抄來的體組成數值，要人工檢查試算表。
- [ ] 所有裝置都要更新到新版；舊版仍可能蓋掉飲水總量。
