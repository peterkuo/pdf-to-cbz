# 專案交接（`pdf-to-cbz`）

> 狀態：**已完成本機交付與驗收（`v001 · Beta`），待 GH 發布員統一建倉發布**（最後更新：2026-12-26）

## 目標與使用情境
- 純本機零上傳的 PDF 逐頁轉圖與 CBZ 漫畫包製作器（slug: `pdf-to-cbz`）。
- 支援拖放 PDF 轉為 WebP / PNG / JPEG（1× / 1.5× / 2×倍率、品質滑桿、頁碼範圍、密碼保護 PDF 本機解鎖），逐頁渲染預覽縮圖，一鍵下載免壓縮 Store-ZIP（method 0）標準 `.cbz`（相容 BlinkView 與各類漫畫閱讀器）或圖片 `.zip`。
- 同時支援「多張圖片直接打包成 `.cbz`」（自然排序、拖曳或按鍵調序、指定封面、封面對齊 `000_cover`、保留原檔或統一轉檔）。

## 使用者已確認的偏好、專案例外及原因
- 使用者全權授權免中途詢問直接完成 MVP、本機 `git commit`、登記 Local 清單、釋放鎖並自動歸檔。
- 嚴守新 App 首發 GH 單線解耦原則：未執行 `gh repo create`、`git push` 或 Pages 啟用，統一交由「GH 發布員」排隊建倉發布。
- Beta `v001` 操作介面先提供完整 `en` 與 `zh-TW`（置於 `ui-locales.js`，其餘語系回退英文）；`locales.js` 與 `tools/directory-names.json` 已填齊全 18 語。
- R053 分享二分：純個人零上傳工具，分享鍵收在「？」說明頁頂端，底部低調保留許願箱連結 `https://peterkuo.github.io/webApps/feedback/?app=pdf-to-cbz&v=v001&lang=...`。

## 檔案分工、資料保存、版本與快取機制
- `index.html` / `style.css` / `app.js` / `ui-locales.js`：主介面、響應式 Muji 紙感工具樣式、核心轉換／預覽／打包狀態機、中英 UI 字典。
- `zip.js`：零依賴 PKZIP Store (method 0) 打包器（UTF-8 `0x0800`、IEEE CRC-32、自然排序、頁碼範圍解析、封面對齊、4GB 上限檢查）。
- `pdfjs-worker.js` / `pdfjs.js`：內嵌 Mozilla PDF.js `3.11.174`（Apache-2.0），置於根目錄以相容 `catalog.mjs`（`:4417`）、`preview.mjs`、`sw.js`、`offline.html`（`file://`）與 CSP 封存檔。
- `version.js`：`const RELEASE = 'v001';`（頁首顯示 `v001 · Beta` 與 `by TaiOne`）。
- `localStorage`：僅保存 `pdf-to-cbz.language` 與 `pdf-to-cbz.prefs`（皆包 `try/catch`，不存檔案內容）。
- `sw.js`：雙快取隔離（`browser` / `manual`），含全套根目錄靜態資源與 `THIRD_PARTY.txt`。

## 單檔離線版產生與驗收、授權和素材來源
- `tools/offline.mjs` 產生完整獨立單檔 `offline.html`（含內嵌 PDF.js 並以 `<!-- third-party:... -->` 區隔、MIT LICENSE 與 `THIRD_PARTY.txt`）。
- `tools/history.mjs` 支援嚴格 CSP 隔離封存，僅略過驗證後的 PDF.js 區塊。
- 授權紀錄見 `docs/RIGHTS.md` 與 `THIRD_PARTY.txt`。

## 本次更新的通用偏好與範本同步狀態
- 依據 `C:\projects\webApp\AGENTS.md`、`webapp-kit/AGENTS.md`、`publishing.md`、`docs/TASTE.md`（2026-12-26 查核）建立，`.webapp-kit` 已保存基準雜湊與 `docs/WEBAPP-RULES.md` 快照。

## 共用 webApps.html 與 GitHub 公開 webApps 目錄各自的登記及驗收狀態
- **Local 清單（`catalog.mjs`）**：已完成 `--add pdf-to-cbz "PDF 轉 CBZ"` 登記。
- **GitHub 公開目錄（`webApps`）**：尚未建立遠端倉、尚未投遞 `directory-queue`，待 GH 發布員統一發布後收錄。`tools/directory-names.json` 18 語已填齊並通過驗證。

## 本機預覽、測試、建置及發布指令
```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```
（共用庫：`node C:\projects\webApp\webapp-kit\tools\stability-lint.mjs pdf-to-cbz`、`node C:\projects\webApp\webapp-kit\tools\stability-smoke.mjs pdf-to-cbz`）

## GitHub 儲存庫、分支、Pages 來源、正式網址
- 本機分支：`main`（已完成乾淨初始 commit，尚無遠端 `origin`）。
- 預計遠端：`peterkuo/pdf-to-cbz`（公開、`main` 根目錄部署 Pages）。
- 預計正式網址：`https://peterkuo.github.io/pdf-to-cbz/`。

## 如何查核線上版本與本機待發布內容
- 尚未首發推送；GH 發布員建倉後可比對 `git ls-remote origin refs/heads/main` 與正式站 `version.js`（`v001`）。

## 統計、搜尋驗證及索引狀態
- GoatCounter 已預埋於 `site.js`（僅在 `https://peterkuo.github.io/pdf-to-cbz/` 線上可見時送出一次，路徑 `/pdf-to-cbz/`）。尚未上線，尚未有後台入帳紀錄。
- Google Search Console 尚未設定（待首發後評估）。

## 已測項目與結果、實機待測項目
- `node tools/prepare-preview.mjs`：PASS（`Preview v001`，同步重建 `offline.html`）
- `node --test tools/verify.mjs`：PASS（19/19 通過，含 18 語系 `directory-names.json`、中英 `ui-locales.js`、Store-ZIP 二進位與 CRC-32 驗證、自然排序／頁碼範圍／封面對齊、PDF.js 離線區塊逐位元完整性、`#feedback` 白名單、孤兒控件檢查）
- `node C:\projects\webApp\webapp-kit\tools\stability-lint.mjs pdf-to-cbz`：PASS（0 error(s), 0 warn(s)）
- `node C:\projects\webApp\webapp-kit\tools\stability-smoke.mjs pdf-to-cbz`：PASS（5/5 gates，含 concurrency-gate 排隊）
- 無頭 Edge 端到端實測（搭配 concurrency-gate）：PASS（離線模式 3 頁 PDF 轉 WebP `.cbz` 驗證 method 0 與 CRC-32；頁碼範圍 `1, 3` 轉 PNG `.zip` 與燈箱預覽；多圖 `10/2/1` 自然排序 + `000_cover.png` 無損對齊 + JPEG 重編碼；`1280×800` / `390×844` / `844×390` × `en`/`zh-TW`/`de`/`ar` RTL 零溢位與 Hit-Test 全過；R053 分享鍵位於 `?` 說明頁且 `#feedback` 參數正確；`file://` 實開 `offline.html` 完整跑完 PDF→`.cbz`，0 錯誤、0 外部請求）
- 實機待測：iPhone Safari／Android Chrome 選檔、多頁高倍率記憶體表現與加入主畫面圖示名稱。

## 已知限制與下一步
- **已知限制**：標準 PKZIP32 上限 4 GB；未內嵌 CID/CMap 字型的特殊 PDF 會安全回退系統字型（不外連字型 CDN）；Beta `v001` 操作區為中英雙語。
- **下一步**：
  1. GH 發布員排隊建立 `peterkuo/pdf-to-cbz`、推送 `main`、啟用 Pages、線上驗收並投遞 `directory-queue`。
  2. iPhone Safari 與 Android Chrome 實機驗證拖放／選檔、大檔渲染記憶體表現與加入主畫面圖示名稱。
  3. 日後轉正（移除 `Beta` 標記）前補齊 18 語操作區並執行 5 角色黑盒假人驗貨（Persona QA）。

## GitHub 發布紀錄（GH 發布員）
- **發布時間**：2026-12-26T18:05:38.765Z
- **GitHub 儲存庫**：https://github.com/peterkuo/pdf-to-cbz（Public，分支 `main`）
- **Pages 來源**：`main` 根目錄（`/`）
- **正式網址**：https://peterkuo.github.io/pdf-to-cbz/
- **發布版號**：v001
- **公關佇列**：已透過 `publish-app.mjs pdf-to-cbz --sync --queue` 投遞至 `webApps` 待合批收錄。
