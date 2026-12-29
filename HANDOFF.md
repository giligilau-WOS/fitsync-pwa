# FitSync 交接文件

最後更新：2026-12-29。給接手開發的人或 AI（例如 Antigravity）看，請先讀完再改程式。

## 目前狀態

- 已修好 7 個會弄丟或記錯資料的問題（commit `684f876`），已合併到 `main`。
- 推到 `main` 會由 `.github/workflows/deploy.yml` 自動部署到 GitHub Pages。這個流程只建置、不跑測試，推之前請自己跑。
- 26 個測試通過，也用模擬 iPhone 瀏覽器（台灣時區）走過主要操作。
- **還沒驗證：** Google 同步只用模擬回應測過，沒有連過真實試算表。

```bash
npm ci && npm test && npm run build
```

## 已修好的 7 個問題

| # | 原本的問題 | 現在的做法 | 主要檔案 |
|---|---|---|---|
| 1 | 早上 8 點前，「今天」變成昨天（用了 UTC） | 用裝置當地日期，過午夜自動換日 | `src/utils/localDate.ts` |
| 2 | 飲食頁停在最近有紀錄的那天，喝水記到過去 | 預設今天，手動選了才停在其他日期 | `src/pages/DietPage.tsx` |
| 3 | 按「更新資料」後，未上傳的紀錄從畫面消失 | 拉取後把待上傳紀錄疊回去；CSV 匯入也會排入待上傳 | `src/services/pendingMerge.ts`、`src/App.tsx` |
| 4 | 上傳失敗後重試會重複寫入；上傳會把剛改的設定改回舊值 | 寫入成功就移出清單，上傳前先略過試算表已有的紀錄；設定從 localStorage 重讀 | `src/App.tsx`、`src/components/SettingsModal.tsx` |
| 5 | 重訓記到一半切換分頁，內容不見 | 草稿存在 localStorage，重新整理也保留 | `src/pages/WorkoutPage.tsx`、`src/services/localStore.ts` |
| 6 | 「清空本機紀錄」沒有確認 | 先確認，並提醒未上傳的筆數 | `src/components/SettingsModal.tsx` |
| 7 | 手動輸入體重時，其他數值抄上一筆 | 沒填就留空；BMI、脂肪重等只由當次輸入推算 | `src/pages/ScaleAndScanPage.tsx`、`src/types/fitness.ts` |

### 後續：「待同步」一直消不掉

原因有四種，都已用模擬回應重現並修正：沒填 Client ID、登入視窗被擋或關閉後卡住、登入過期、紀錄其實已在試算表。另外錯誤訊息原本顯示在手機畫面外。

- 登入加上 `error_callback` 和過期處理；打開設定時先載入登入模組，降低彈出視窗被擋的機會。
- 拉取時會自動移除試算表已有的待同步紀錄。
- 設定視窗會列出待同步的紀錄，可個別選「不上傳」；同步結果顯示在按鈕正下方。
- **上傳一定要有 Google OAuth Client ID**，只設定公開連結只能讀取。

新增的測試在 `src/__tests__/sync.test.ts`。

## 改程式時要遵守的規則

- **日期：** 「今天」一律用 `localDateString()`、`useToday()` 或 `useDateFollowingToday()`，不要用 `new Date().toISOString().slice(0, 10)`。
- **體組成數值 0 代表「沒量」：**
  - 寫入試算表時會變成空白，畫面顯示「--」。
  - 取最新值用 `latestMeasured()`，算差值用 `measuredDelta()`（缺值回傳 `null`）。不要直接拿最後一筆相減或平均。
  - 不要用舊紀錄補值。
- **待上傳清單（`fitsync_pending_sync_v1`）：**
  - 本機新增的紀錄都要進清單，否則下次更新就會消失。
  - 飲水（同一天）和體重（同日期時間）只保留最新一筆。
  - 寫入成功後立刻用 `removePendingSync()` 移除該筆，不要最後才整批清空。
- **體重比對用 `bodyKey()`**（日期 + 時:分），因為試算表可能把 `06:30` 回傳成 `6:30`。
- **`parseOkokRow()` 接受 3 欄的列：** Sheets API 會省略尾端空白，只有體重的列可能只剩 3 欄。
- **專案是公開的：** 不要提交真實健康資料、試算表 ID、Client ID 或金鑰。

## 還沒修的項目

### 分析數字會誤導（建議先做）

- [ ] TDEE、每週速率和達標日只比較頭尾兩天的體重。最後一天差 1 kg，TDEE 就差約 550 kcal，應改用趨勢線（`advancedMetrics.ts`、`crossDomainInsights.ts`）。
- [ ] 肌群恢復天數從「最後一次運動」起算，不是今天（`computeTrainingFatigueAndRecovery` 沒收到今天的日期）。
- [ ] 一天只記一餐會算成進食 0 小時並「達標」（`computeEatingWindowAnalysis`）。

### 同步

- [ ] 飲食、飲水、有氧、重訓的日期沒有補零（`2026/5/7` 變成 `2026-5-7`），會對不到日期。應改用 `normalizeDate()`。
- [ ] 免登入讀取 CSV 時沒有檢查表頭。若缺少分頁而 Google 回傳第一張表，體重會被當成飲食或飲水。Google 的實際行為尚未驗證。
- [ ] 更正同一時間的體重後再上傳，試算表會留下新舊兩列，因為目前只會新增列、不會修改。

### 功能

- [ ] 紀錄不能修改或刪除，也不能補登沒有紀錄的日期。
- [ ] 備份只能匯出，不能匯入。
- [ ] 「今日總覽」沒有今天的熱量、蛋白質和飲水。
- [ ] 組間休息倒數在切換分頁後會歸零。

### 需要使用者自己處理

- [ ] 修正前手動輸入的體重，可能帶著抄來的體組成數值，程式無法分辨，要人工檢查試算表。
- [ ] 上線後先記一筆喝水並上傳，確認試算表只多一列。
