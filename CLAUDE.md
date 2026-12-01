@AGENTS.md

# 健康列車 Healthy Train

臺式復古、手帳風的健康小工具網站。首頁是「健康列車」landing page，用路線導覽圖串起四個「站」：營養計算、午餐抽籤、健康集章站、餐點健康快評。

## 溝通與工作習慣
- 一律用**繁體中文（台灣用語）**回覆，使用者用英文發問也一樣。
- 改完 UI 一定要檢查響應式：320／375／768／1024／1280／1440 各寬度都不能出現橫向捲動、文字不能太小、版面不能擠壓變形。文字印在圖上的寬幅 banner，手機版要另外裁切（`<picture>` + `getImageProps`）。
- commit 訊息用中文，簡短描述改了什麼（參考 `git log`）。

## 技術
- Next.js 16（App Router，`cacheComponents`、`partialPrefetching` 開啟）、React 19、TypeScript、Tailwind CSS 4（透過 `@tailwindcss/turbopack`）。
- 這版 Next.js 有破壞性變更，寫程式前先看 `node_modules/next/dist/docs/`（見 AGENTS.md）。
- 指令：`npm run dev`（http://localhost:3000）、`npm run build`、`npm run lint`。
- 原始碼都在 `src/`；路徑別名 `@/` 指向 `src/`。

## 頁面（`src/app/`）
- `/` 首頁 landing（`page.tsx`、`HomeStory.tsx`）：Banner、四站入口、介紹與故事區（風景背景多層視差，見 `components/Parallax.tsx`、`lib/parallax.ts`）。
- `/nutrition` 每日營養計算：筆記本表單、211 餐盤（`Plate211.tsx`）。進頁直接顯示雙欄、欄位預設全空。
- `/lunch` 午餐抽籤：轉盤，可快速加入預設菜單，進頁隨機三個選項。
- `/stamps` 健康集章站：三種籤筒抽每日任務籤、蓋章、集章本月曆、手帳風成就徽章。
- `/meal-check` 餐點健康快評（標示 NEW）：聊天式對話，可上傳照片辨識，AI 最多追問 2 題後給評語。
- `/api/dietitan`：餐點健康快評的 API（注意路徑拼法是 `dietitan`，不要「順手修正」，前端都在呼叫這個路徑）。

## 重要檔案
- `src/lib/storage.ts`：所有 localStorage 儲存鍵集中在 `STORAGE_KEYS`（前綴 `hbe:`，結構有破壞性變更時版本號 +1）。之後接資料庫只要換這個檔案的實作。
- `src/lib/dietitian.ts`：快評前後端共用的型別、模型清單（含價格、是否支援照片）、固定文字。不能放伺服器專用的東西。
- `src/lib/nutrition.ts`、`meals.ts`、`missions.ts`：營養計算、預設餐點、任務籤資料。
- `src/components/widgets/NutritionCalculatorClassic.tsx`：舊版「先填資料」計算機。首頁路線導覽圖第 1 站用它的 `variant="quick"`，填完會透過 sessionStorage（`hbe:nutrition-handoff:v1`，見 `lib/nutritionHandoff.ts`）一次性帶入 `/nutrition`。**改首頁快捷計算機時改這個檔案的 quick 分支，不要另外重寫。**
- `src/components/StationBoard.tsx`：站牌看板元件，目前保留備用。

## 資料與金鑰（BYOK）
- 沒有後端資料庫，所有使用者資料都存在使用者自己的瀏覽器（localStorage）。
- 餐點健康快評用使用者自己的 OpenAI API key：存在 localStorage，呼叫 API 時放在 `x-openai-key` header；伺服器只轉發該次請求，**不儲存、不記錄**。不要改成把 key 存到伺服器或寫進程式碼。

## 視覺風格
- 臺式復古紙感：米色紙底＋斑點質感、雙線框紙卡（`.retro-card`）、磚紅標題（`--brick`）、橘色強調（`--accent`）、海綠（`--sea`）、芥末黃（`--mustard`）、葉綠（`--leaf`）。顏色定義在 `src/app/globals.css`。
- 字體：標題 jf 粉圓 Huninn（`font-display`）、內文思源黑體 Noto Sans TC（`font-sans`），另有 Chiron GoRound TC。
- 圖片素材在 `public/images/`（餐點圖、吉祥物表情、icon、banner）。
- 設計參考圖在 `reference-design/`，**已被 .gitignore 排除**，換電腦時這個資料夾不會跟著同步。
