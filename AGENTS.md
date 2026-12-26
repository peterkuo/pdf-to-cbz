# PDF to CBZ (`pdf-to-cbz`) 專案規範與例外

- 通用工具（非硬法規／硬格式地區限定），不標記 `data-region`。
- **目前版本**：`v001 · Beta`（`version.js` 維持 `const RELEASE = 'v001';`，頁首顯示 `v001 · Beta` 與純文字不可點擊的 `by TaiOne`）。
- **語系例外（Beta 期）**：工具操作區完整支援 `en` 與 `zh-TW`（置於獨立 `ui-locales.js`，其餘語系安全回退 `en`）；`locales.js` 與 `tools/directory-names.json` 維持全 18 語系完整，符合 `stability-lint` 零缺鍵。轉正前再補齊 18 語完整操作區並執行 5 角色黑盒假人驗貨。
- **離線 PDF 渲染引擎例外（第三方授權）**：根目錄內嵌 `pdfjs.js` 與 `pdfjs-worker.js`（來源：`pdfjs-dist@3.11.174`，Apache-2.0，全文見 `THIRD_PARTY.txt` 與 `docs/RIGHTS.md`），置於根目錄以同時相容 `catalog.mjs`（`:4417`）、`preview.mjs`、`sw.js`、`offline.html`（`file://`）與嚴格 CSP 歷史封存檔。`offline.mjs` 以 `<!-- third-party:... -->` 區隔，`verify.mjs` 逐位元核驗其與原檔一致，且停用 `isEvalSupported`（`false`）與所有外部 `cMapUrl`/`standardFontDataUrl`。
- **R053 分享二分與許願箱**：屬純個人零上傳離線工具，主頁不放分享鈕；分享鈕置於「？」說明頁頂端，底部低調保留指向 `https://peterkuo.github.io/webApps/feedback/?app=pdf-to-cbz&v=v001&lang=...` 的連結。
- **GH 單線發布解耦**：首發建倉、推送、Pages 啟用與投遞 `directory-queue` 統一由常駐窗口「GH 發布員」處理；本開發對話完成本機乾淨 commit、登記 Local 清單與釋放鎖即可歸檔。

## 常用指令

```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```
