# PDF to CBZ

Live tool: https://peterkuo.github.io/pdf-to-cbz/ *(pending first publish)*

Public directory: https://peterkuo.github.io/webApps/

**PDF to CBZ** (`v001 · Beta`) converts PDF pages to WebP, PNG, or JPEG and packs PDFs or image sets into standard Store-ZIP (method 0) `.cbz` comic archives or `.zip` image packs—100% locally in your browser with zero uploads.

## Features

- **PDF → CBZ**: Drop a PDF, pick output format (`WebP`, `PNG`, `JPEG`), resolution scale (`1×`, `1.5×`, `2×`), quality, and optional page range (for example `1-5, 8`). Supports password-protected PDFs locally.
- **Images → CBZ**: Drop multiple PNG, JPEG, WebP, GIF, BMP, or AVIF images, keep originals lossless or re-encode, sort naturally (`2` before `10`), reorder manually, pin any image as the cover, and enable **Align cover (`000_cover`)** so dual-page spreads stay paired in comic readers.
- **Store-ZIP (method 0) packing**: Writes uncompressed PKZIP with UTF-8 flags and IEEE CRC-32 for fast export and full compatibility with BlinkView and standard comic viewers.
- **Preview & select**: Thumbnail grid with full-size lightbox preview, skip/include toggles, and keyboard navigation (`←`, `→`, `Esc`).
- **Offline & private**: Zero server uploads, zero external CDNs, and a single-file portable offline HTML download (`Ctrl+S` / `⌘S`).

## Platforms & Install

Works in modern desktop and mobile browsers (Chrome, Edge, Safari, Firefox).

- **iPhone / iPad (Safari)**: Share → Add to Home Screen → Add.
- **Android (Chrome)**: ⋮ menu → Install or Add to Home screen.

## Languages

Beta `v001` provides complete English (`en`) and Traditional Chinese (`zh-TW`) tool controls with English fallback for other languages. The Help/Install/Update/History/Author shell and public directory names cover all 18 languages.

## Limitations

- Standard PKZIP32 archives are capped at 4 GB; lower scale or split large volumes.
- Very complex PDFs relying on external CID/CMap fonts not embedded in the document fall back to system fonts because no external font URLs are fetched.
- Offline HTML files never auto-update; re-download for newer versions.

## Privacy & Analytics

- PDFs, images, passwords, and exported archives never leave your device.
- Preferences (mode, format, scale, quality, cover alignment, language) are stored only in local `localStorage`.
- When hosted at `https://peterkuo.github.io/pdf-to-cbz/` online, one anonymous page-view count is sent to GoatCounter (`taione.goatcounter.com`) without URL parameters, file data, or offline/local tracking.

## Author & License

Written under the pen name **TaiOne**, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

- App code: [MIT License](./LICENSE) (© 2026 TaiOne)
- Bundled third-party engine: Mozilla PDF.js (`pdfjs-dist` 3.11.174), [Apache License 2.0](./THIRD_PARTY.txt)

## Development

```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```
