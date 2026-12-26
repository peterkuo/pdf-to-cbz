# Rights & Third-Party Inventory (`pdf-to-cbz`)

- **Author pen name**: TaiOne (existing trademark clearance reused per workspace `legal.md`).
- **Original application code, icons, CSS, tests, and documentation**: © 2026 TaiOne, licensed under MIT (`LICENSE`).
- **Icons (`icons/app-180.png`, `icons/app-192.png`, `icons/app-512.png`)**: Original geometric PNG artwork generated locally by `tools/icons.mjs`. No external images or fonts.
- **ZIP/CBZ packer (`zip.js`)**: Original zero-dependency PKZIP Store (method 0) implementation with IEEE CRC-32 and UTF-8 flag.
- **Bundled third-party library — Mozilla PDF.js (`pdfjs-dist` 3.11.174)**:
  - Files: `pdfjs.js` (`build/pdf.min.js`) and `pdfjs-worker.js` (`build/pdf.worker.min.js`), unmodified.
  - Upstream: https://github.com/mozilla/pdf.js
  - Rights holder: Mozilla Foundation and contributors.
  - License: Apache License 2.0 (commercial use, modification, redistribution, and offline bundling permitted with copyright/license notice preserved).
  - Full notice: `THIRD_PARTY.txt` (also embedded inside `offline.html` `<details>`).
  - Security mitigation: Invoked with `isEvalSupported: false`, `useSystemFonts: true`, and zero external `cMapUrl` / `standardFontDataUrl` fetches.
  - Checked: 2026-12-26.
- **Analytics**: GoatCounter anonymous online page-view counter (`https://taione.goatcounter.com/count`) strictly scoped to `https://peterkuo.github.io/pdf-to-cbz/` when online and visible; zero user data or file metadata transmitted.
