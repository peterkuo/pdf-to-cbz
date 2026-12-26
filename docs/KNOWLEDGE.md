# 專案知識庫（`pdf-to-cbz`）

## 🎯 願景、憲法與真人原話
- 「純本機零上傳的 PDF 逐頁轉圖與 CBZ 漫畫包製作器。」
- 「一鍵打包下載為標準 `.cbz`（免壓縮 Store ZIP，相容所有漫畫看圖器與 BlinkView）或圖片 `.zip`；同時支援『多張圖片直接打包成 `.cbz`』（含自然排序與封面對齊）。」
- 「嚴格遵守 `TASTE.md`（明快實體工具美學、零廉價 emoji 按鈕、等寬數字防抖動、80/20 主頁克制、手機單手直覺、100% 本機零上傳、離線單檔完整可用）。」
- 依 R053 分享二分與全站許願箱規範：純個人工具分享鈕收進「？」說明頁頂端，底部低調連往 `https://peterkuo.github.io/webApps/feedback/?app=pdf-to-cbz&v=v001&lang=...`。

## 💡 給人看的技術真相與決策依據
- **為何把 PDF.js 放根目錄並以主執行緒 fake worker 執行**：`webapp-kit/tools/catalog.mjs` 只會服務根目錄符合 `[\w-]+\.js` 且在 `index.html` 以 `<script>` 引入的檔案（不掃描 `vendor/` 或 `sw.js` 內的 Worker 字串）；同時 `offline.html` 在 `file://` 與歷史封存嚴格 CSP（`default-src 'none'`）下無法從外部檔或 `blob:` 啟動 Worker。採用 `pdfjs-worker.js`（置於 `pdfjs.js` 前）可讓 `:4417`、`preview.mjs`、`sw.js`、`offline.html` 與 `history/*.html` 行為 100% 一致、零 CORS 錯誤。
- **為何 `.cbz` 與 `.zip` 都採 Store (method 0)**：WebP/JPEG/PNG 本身已壓縮，二次 Deflate 既慢又幾乎不省體積；免壓縮 PKZIP32 + UTF-8 flag (`0x0800`) + IEEE CRC-32 速度最快且相容 BlinkView 與所有常見漫畫看圖器。
- **為何選 `pdfjs-dist@3.11.174` 而非 v4/v5**：v3.11.174 為經典非 ESM 單檔 UMD，不含 `import.meta.url` 或動態 `import()`，可直接內嵌 `<script>` 進 `offline.html`；搭配 `isEvalSupported: false` 可避開 CVE-2024-4367，且不設 `cMapUrl`／`standardFontDataUrl` 確保零外網請求。

## ⭐ 核心決策與踩坑解法
- **檔名禁止多點**：`pdf.worker.js` 不符 `catalog.mjs` 的 `/^[\w-]+\.js$/` 規則，故改名為 `pdfjs-worker.js` 與 `pdfjs.js`。
- **Beta 中英雙語與 `stability-lint` 相容**：若把專屬翻譯塞進 `locales.js` 的 `en`/`zh-TW`，`stability-lint` 會對其他 16 語報 `i18n-missing-key` 錯誤。解法是 `locales.js` 維持範本全 18 語，`ui-locales.js` 專放 Beta 操作區 `en`/`zh-TW`（其餘語系回退 `en`）。
- **離線版 PDF.js 區塊完整性校驗**：`offline.mjs` 用 `<!-- third-party:pdfjs-worker.js -->` 與 `<!-- third-party:pdfjs.js -->` 標記，`verify.mjs` 逐位元比對原檔後再對其餘所有應用碼執行嚴格零外連檢查。

## 📥 近期收件區
- 2026-12-26：完成 `v001 · Beta` 本機開發、打包與驗收，待 GH 發布員統一首發建倉。
