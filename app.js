'use strict';

const el = id => document.getElementById(id);
const LANG_KEY = 'pdf-to-cbz.language';
const PREFS_KEY = 'pdf-to-cbz.prefs';
const FEEDBACK_BASE = 'https://peterkuo.github.io/webApps/feedback/';
const MIME_BY_FORMAT = {
  webp: 'image/webp',
  png: 'image/png',
  jpeg: 'image/jpeg'
};

const languageSelect = el('language');
const helpDialog = el('helpDialog');
const previewDialog = el('previewDialog');
const toast = el('toast');
let toastTimer = 0;

const state = {
  mode: 'pdf',           // 'pdf' | 'images'
  formatPdf: 'webp',     // 'webp' | 'png' | 'jpeg'
  formatImages: 'original', // 'original' | 'webp' | 'png' | 'jpeg'
  scale: 1.5,            // 1 | 1.5 | 2
  quality: 0.88,         // 0.6 .. 1.0
  coverAlign: true,
  rangeText: '',
  renderedSettings: null,
  loadingPdf: false,
  pdfDoc: null,
  pdfBytes: null,
  pdfName: '',
  pdfSize: 0,
  pdfPageCount: 0,
  pdfPages: [],          // { id, pageNum, width, height, bytes, mime, url, excluded, isCover }
  imageItems: [],        // { id, name, width, height, rawBytes, rawMime, rawUrl, widthRaw, heightRaw, bytes, mime, url, excluded, isCover, date }
  rendering: false,
  cancelRequested: false,
  packing: false,
  clearArmed: false,
  clearTimer: 0,
  nextId: 1,
  previewIndex: -1,
  dragItemId: null,
  webpSupported: null
};

let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
try { choice ||= matchLanguage(localStorage.getItem(LANG_KEY)); } catch {}

function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return;
    if (saved.mode === 'pdf' || saved.mode === 'images') state.mode = saved.mode;
    if (['webp', 'png', 'jpeg'].includes(saved.formatPdf)) state.formatPdf = saved.formatPdf;
    if (['original', 'webp', 'png', 'jpeg'].includes(saved.formatImages)) state.formatImages = saved.formatImages;
    if ([1, 1.5, 2].includes(Number(saved.scale))) state.scale = Number(saved.scale);
    const q = Number(saved.quality);
    if (Number.isFinite(q) && q >= 0.6 && q <= 1) state.quality = q;
    if (typeof saved.coverAlign === 'boolean') state.coverAlign = saved.coverAlign;
  } catch {}
}

function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({
      mode: state.mode,
      formatPdf: state.formatPdf,
      formatImages: state.formatImages,
      scale: state.scale,
      quality: state.quality,
      coverAlign: state.coverAlign
    }));
  } catch {}
}

function currentLang() {
  return choice || detectLanguage(navigator.languages, navigator.language);
}

function tUi(key, vars) {
  const dict = getUiDict(currentLang());
  let text = Object.hasOwn(dict, key) ? dict[key] : (uiMessages.en[key] ?? key);
  if (vars) {
    for (const [k, v] of Object.entries(vars)) text = text.replaceAll('{' + k + '}', String(v));
  }
  return text;
}

function showToast(message, durationMs = 2000) {
  if (!toast) return;
  clearTimeout(toastTimer);
  toast.textContent = String(message ?? '');
  if (typeof toast.showPopover === 'function') {
    try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
    try { toast.showPopover(); } catch {}
  }
  toast.classList.add('show');
  toastTimer = setTimeout(() => {
    toast.classList.remove('show');
    if (typeof toast.hidePopover === 'function') {
      try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
    }
  }, durationMs);
}

function revokeUrl(url) {
  if (url && typeof url === 'string' && url.startsWith('blob:')) {
    try { URL.revokeObjectURL(url); } catch {}
  }
}

function formatVersionLabel() {
  return RELEASE + ' · Beta';
}

function translate() {
  const code = currentLang();
  const base = messages[code];
  document.documentElement.lang = code;
  document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
  document.title = tUi('appTitle');
  languageSelect.options[0].textContent = base.auto;
  languageSelect.value = choice || 'auto';
  for (const id of ['language', 'help', 'close']) el(id).setAttribute('aria-label', base[id]);
  el('previewClose').setAttribute('aria-label', base.close);
  el('previewPrev').setAttribute('aria-label', tUi('previewPrev'));
  el('previewNext').setAttribute('aria-label', tUi('previewNext'));
  for (const node of document.querySelectorAll('[data-text]')) {
    node.textContent = base[node.dataset.text];
  }
  for (const node of document.querySelectorAll('[data-ui]')) {
    node.textContent = tUi(node.dataset.ui);
  }
  el('pageRange').placeholder = tUi('rangePlaceholder');
  el('pdfPassword').placeholder = tUi('pdfPasswordPlaceholder');
  el('archiveName').placeholder = tUi('packNamePlaceholder');
  el('version').textContent = formatVersionLabel();
  const fb = el('feedback');
  if (fb) {
    const params = new URLSearchParams({ app: 'pdf-to-cbz', v: RELEASE, lang: code });
    fb.setAttribute('href', FEEDBACK_BASE + '?' + params.toString());
  }
  syncControlsUI();
  renderGallery();
  updateStatusAndExport();
  if (previewDialog.open) updatePreviewDialog();
}

el('version').textContent = formatVersionLabel();
languageSelect.add(new Option('', 'auto'));
for (const [code, text] of Object.entries(messages)) languageSelect.add(new Option(text.name, code));
languageSelect.onchange = () => {
  choice = matchLanguage(languageSelect.value);
  try {
    if (choice) localStorage.setItem(LANG_KEY, choice);
    else localStorage.removeItem(LANG_KEY);
  } catch {}
  if (location.protocol !== 'file:') {
    const url = new URL(location.href);
    url.searchParams.delete('lang');
    history.replaceState(null, '', url);
  }
  translate();
};
window.addEventListener('languagechange', () => { if (!choice) translate(); });

// Load preferences and apply initial language
loadPrefs();
el('qualitySlider').value = String(Math.round(state.quality * 100));
el('qualityValue').textContent = Math.round(state.quality * 100) + '%';
el('coverAlign').checked = state.coverAlign;

function activeItems() {
  return state.mode === 'pdf' ? state.pdfPages : state.imageItems;
}

function activeFormat() {
  return state.mode === 'pdf' ? state.formatPdf : state.formatImages;
}

function includedItems() {
  return activeItems().filter(item => !item.excluded && item.bytes);
}

function totalIncludedBytes() {
  return includedItems().reduce((sum, item) => sum + (item.bytes?.byteLength || 0), 0);
}

function showError(msg) {
  const banner = el('errorBanner');
  if (!msg) {
    banner.hidden = true;
    banner.textContent = '';
  } else {
    banner.textContent = msg;
    banner.hidden = false;
  }
}

function resetClearArm() {
  state.clearArmed = false;
  clearTimeout(state.clearTimer);
  const btn = el('clearBtn');
  btn.classList.remove('armed');
  btn.textContent = tUi('clearBtn');
}

function getParsedRange() {
  if (!state.pdfPageCount) return { pages: [], error: null };
  return CbzPacker.parsePageRange(state.rangeText, state.pdfPageCount);
}

function syncControlsUI() {
  const isPdf = state.mode === 'pdf';
  el('tabPdf').classList.toggle('active', isPdf);
  el('tabPdf').setAttribute('aria-selected', String(isPdf));
  el('tabImages').classList.toggle('active', !isPdf);
  el('tabImages').setAttribute('aria-selected', String(!isPdf));

  el('fmtOriginal').hidden = isPdf;
  const fmt = activeFormat();
  for (const btn of document.querySelectorAll('[data-format]')) {
    btn.classList.toggle('active', btn.dataset.format === fmt);
    btn.setAttribute('aria-pressed', String(btn.dataset.format === fmt));
  }
  for (const btn of document.querySelectorAll('[data-scale]')) {
    const active = Number(btn.dataset.scale) === state.scale;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  el('scaleGroup').hidden = !isPdf;
  el('rangeGroup').hidden = !isPdf;
  el('imagesToolsGroup').hidden = isPdf;
  el('renderActionGroup').hidden = !isPdf;
  el('qualityGroup').hidden = fmt === 'png' || fmt === 'original';

  // Source bar vs empty dropzone
  const hasSource = isPdf ? Boolean(state.pdfDoc) : state.imageItems.length > 0;
  el('dropZone').classList.toggle('has-source', hasSource);
  el('dropEmpty').hidden = hasSource;
  el('sourceBar').hidden = !hasSource;
  el('dropTitle').textContent = isPdf ? tUi('dropPdfTitle') : tUi('dropImagesTitle');
  el('dropSub').textContent = isPdf ? tUi('dropPdfSub') : tUi('dropImagesSub');
  el('chooseFileBtn').textContent = isPdf ? tUi('choosePdf') : tUi('chooseImages');
  el('addMoreBtn').textContent = isPdf ? tUi('replacePdf') : tUi('chooseImages');

  if (hasSource) {
    if (isPdf) {
      el('sourceName').textContent = state.pdfName;
      el('sourceMeta').textContent = `${state.pdfPageCount} ${tUi('pdfPagesUnit')} · ${CbzPacker.formatBytes(state.pdfSize)}`;
    } else {
      const totalRaw = state.imageItems.reduce((s, it) => s + (it.rawBytes?.byteLength || 0), 0);
      el('sourceName').textContent = `${state.imageItems.length} ${tUi('pdfPagesUnit')}`;
      el('sourceMeta').textContent = CbzPacker.formatBytes(totalRaw);
    }
  }

  if (!state.clearArmed) el('clearBtn').textContent = tUi('clearBtn');

  // Range hint & error
  const rangeErr = el('rangeError');
  const rangeHint = el('rangeHint');
  if (isPdf && state.pdfPageCount > 0) {
    const parsed = getParsedRange();
    if (parsed.error === 'invalid-range') {
      rangeErr.textContent = tUi('rangeInvalid');
      rangeErr.hidden = false;
      rangeHint.textContent = '';
    } else if (parsed.error === 'out-of-range') {
      rangeErr.textContent = tUi('rangeOutOfBounds', { max: state.pdfPageCount });
      rangeErr.hidden = false;
      rangeHint.textContent = '';
    } else {
      rangeErr.hidden = true;
      rangeHint.textContent = state.rangeText.trim()
        ? tUi('rangeCountHint', { n: parsed.pages.length })
        : tUi('rangeAllHint', { n: state.pdfPageCount });
    }
    el('renderBtn').disabled = state.loadingPdf || state.rendering || Boolean(parsed.error);
  } else {
    rangeErr.hidden = true;
    rangeHint.textContent = '';
    el('renderBtn').disabled = true;
  }

  el('renderBtn').hidden = state.rendering;
  el('renderBtn').querySelector('span').textContent = state.pdfPages.length > 0 ? tUi('rerenderBtn') : tUi('renderBtn');
  el('stopBtn').hidden = !state.rendering;
  el('naturalSortBtn').disabled = state.rendering || state.imageItems.length < 2;
  el('passwordPanel').hidden = !(isPdf && state.pdfBytes && !state.pdfDoc && state.awaitingPassword);
}

// A thumbnail belongs to the PDF and settings captured at render start.
// Gallery order and exclusions remain independent of the encoded pixels.
function pdfSettings() {
  return JSON.stringify([state.rangeText.trim(), state.formatPdf, state.scale,
    state.formatPdf === 'png' ? null : state.quality]);
}

function stalePdf() {
  return state.mode === 'pdf' && (state.loadingPdf ||
    (state.pdfPages.length && (!state.pdfDoc || state.renderedSettings !== pdfSettings())));
}

function updateStatusAndExport(customText, progressRatio) {
  const items = activeItems();
  const included = includedItems();
  const bytes = totalIncludedBytes();
  const statusEl = el('statusText');
  const fill = el('progressFill');

  if (customText !== undefined) {
    statusEl.textContent = customText;
  } else if (state.mode === 'pdf') {
    if (stalePdf()) statusEl.textContent = tUi('statusRerender');
    else if (!state.pdfDoc) statusEl.textContent = tUi('statusIdlePdf');
    else if (!items.length) {
      const parsed = getParsedRange();
      statusEl.textContent = parsed.error ? '' : tUi('statusReadyToRender', { n: parsed.pages.length });
    } else {
      statusEl.textContent = tUi('statusDone', {
        included: included.length,
        total: items.length,
        size: CbzPacker.formatBytes(bytes)
      });
    }
  } else {
    if (!items.length) statusEl.textContent = tUi('statusIdleImages');
    else {
      statusEl.textContent = tUi('statusDone', {
        included: included.length,
        total: items.length,
        size: CbzPacker.formatBytes(bytes)
      });
    }
  }

  if (typeof progressRatio === 'number') {
    fill.style.width = Math.max(0, Math.min(100, Math.round(progressRatio * 100))) + '%';
  } else {
    fill.style.width = items.length ? '100%' : '0%';
  }

  const canExport = !stalePdf() && !state.rendering && !state.packing && included.length > 0;
  el('downloadCbzBtn').disabled = !canExport;
  el('downloadZipBtn').disabled = !canExport;
}

function detectWebpSupport() {
  if (state.webpSupported !== null) return state.webpSupported;
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    const url = c.toDataURL('image/webp');
    state.webpSupported = url.startsWith('data:image/webp');
  } catch {
    state.webpSupported = false;
  }
  return state.webpSupported;
}

function canvasToBlob(canvas, format, quality) {
  let targetFmt = format;
  if (targetFmt === 'webp' && !detectWebpSupport()) {
    targetFmt = 'png';
    showToast(tUi('webpFallback'), 2600);
  }
  const mime = MIME_BY_FORMAT[targetFmt] || 'image/png';
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve({ blob, mime: blob.type || mime });
      else reject(new Error('Image encoding failed'));
    }, mime, targetFmt === 'png' ? undefined : quality);
  });
}

function clearPdfPages() {
  for (const page of state.pdfPages) revokeUrl(page.url);
  state.pdfPages = [];
  state.renderedSettings = null;
}

function clearPdfAll() {
  clearPdfPages();
  if (state.pdfDoc) {
    try { state.pdfDoc.destroy(); } catch {}
  }
  state.pdfDoc = null;
  state.pdfBytes = null;
  state.pdfName = '';
  state.pdfSize = 0;
  state.pdfPageCount = 0;
  state.awaitingPassword = false;
  el('pdfPassword').value = '';
  el('passwordError').hidden = true;
}

function clearImageItems() {
  for (const item of state.imageItems) {
    revokeUrl(item.rawUrl);
    if (item.url !== item.rawUrl) revokeUrl(item.url);
  }
  state.imageItems = [];
}

function setArchiveNameFromSource(name) {
  el('archiveName').value = CbzPacker.sanitizeArchiveName(name, 'comic-pack');
}

async function openPdfBytes(bytes, name, size, password) {
  showError('');
  el('passwordError').hidden = true;
  if (typeof window.pdfjsLib === 'undefined') {
    showError(tUi('pdfEngineMissing'));
    return;
  }
  // Keep global worker inline (no external workerSrc fetch so file:// & CSP work identically).
  try {
    if (window.pdfjsLib.GlobalWorkerOptions) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = '';
    }
  } catch {}

  let loadingTask;
  try {
    loadingTask = window.pdfjsLib.getDocument({
      data: bytes.slice(),
      password: password || undefined,
      isEvalSupported: false,
      useSystemFonts: true,
      disableFontFace: false,
      verbosity: 0
    });
    const doc = await loadingTask.promise;
    clearPdfAll();
    state.pdfDoc = doc;
    state.pdfBytes = bytes;
    state.pdfName = name;
    state.pdfSize = size;
    state.pdfPageCount = doc.numPages;
    state.awaitingPassword = false;
    setArchiveNameFromSource(name);
    state.rangeText = '';
    el('pageRange').value = '';
    syncControlsUI();
    renderGallery();
    updateStatusAndExport();
  } catch (err) {
    if (loadingTask) {
      try { loadingTask.destroy(); } catch {}
    }
    const errName = err?.name || '';
    if (errName === 'PasswordException') {
      state.pdfBytes = bytes;
      state.pdfName = name;
      state.pdfSize = size;
      state.awaitingPassword = true;
      if (err?.code === 2) {
        el('passwordError').textContent = tUi('pdfPasswordWrong');
        el('passwordError').hidden = false;
      }
      syncControlsUI();
      el('pdfPassword').focus();
      return;
    }
    state.awaitingPassword = false;
    showError(tUi('pdfLoadError'));
    syncControlsUI();
  }
}

async function handlePdfFile(file) {
  if (!file) return;
  resetClearArm();
  const isPdfLike = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!isPdfLike) {
    showError(tUi('pdfLoadError'));
    return;
  }
  if (state.loadingPdf || state.rendering || state.packing) return;
  state.loadingPdf = true;
  syncControlsUI();
  updateStatusAndExport();
  try {
    const buf = await file.arrayBuffer();
    await openPdfBytes(new Uint8Array(buf), file.name, file.size);
  } finally {
    state.loadingPdf = false;
    syncControlsUI();
    updateStatusAndExport();
  }
}

async function renderPdfPages() {
  if (!state.pdfDoc || state.loadingPdf || state.packing || state.rendering) return;
  const parsed = getParsedRange();
  if (parsed.error || !parsed.pages.length) {
    syncControlsUI();
    return;
  }
  showError('');
  clearPdfPages();
  state.rendering = true;
  state.cancelRequested = false;
  syncControlsUI();
  renderGallery();

  const targetPages = parsed.pages;
  const source = state.pdfDoc;
  const settings = pdfSettings();
  const fmt = state.formatPdf;
  const scale = state.scale;
  const quality = state.quality;
  let totalBytes = 0;

  for (let i = 0; i < targetPages.length; i++) {
    if (state.cancelRequested) {
      updateStatusAndExport(
        tUi('statusStopped', { done: i, total: targetPages.length, size: CbzPacker.formatBytes(totalBytes) }),
        i / targetPages.length
      );
      break;
    }
    const pageNum = targetPages[i];
    updateStatusAndExport(
      tUi('statusRendering', { done: i + 1, total: targetPages.length, size: CbzPacker.formatBytes(totalBytes) }),
      i / targetPages.length
    );

    const canvas = document.createElement('canvas');
    try {
      const page = await source.getPage(pageNum);
      const viewport = page.getViewport({ scale });
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d', { alpha: false });
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport, background: 'rgb(255,255,255)' }).promise;
      page.cleanup?.();

      const { blob, mime } = await canvasToBlob(canvas, fmt, quality);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const url = URL.createObjectURL(blob);
      totalBytes += bytes.byteLength;
      if (source !== state.pdfDoc) { revokeUrl(url); break; }
      state.pdfPages.push({
        id: state.nextId++,
        pageNum,
        name: 'page-' + String(pageNum).padStart(3, '0'),
        width: canvas.width,
        height: canvas.height,
        bytes,
        mime,
        url,
        excluded: false,
        isCover: false,
        date: new Date()
      });
      renderGallery();
      updateStatusAndExport(
        tUi('statusRendering', { done: i + 1, total: targetPages.length, size: CbzPacker.formatBytes(totalBytes) }),
        (i + 1) / targetPages.length
      );
    } catch {
      showError(tUi('pdfLoadError'));
      break;
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
    await new Promise(r => requestAnimationFrame(() => r()));
  }

  if (source === state.pdfDoc && state.pdfPages.length === targetPages.length) {
    state.renderedSettings = settings;
  }
  state.rendering = false;
  state.cancelRequested = false;
  syncControlsUI();
  renderGallery();
  updateStatusAndExport();
}

function readImageDimensions(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error('Invalid image'));
    img.src = url;
  });
}

async function reencodeImageItem(item, format, quality) {
  if (format === 'original') {
    if (item.url !== item.rawUrl) revokeUrl(item.url);
    item.bytes = item.rawBytes;
    item.mime = item.rawMime;
    item.url = item.rawUrl;
    item.width = item.widthRaw;
    item.height = item.heightRaw;
    return;
  }
  const img = new Image();
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = reject;
    img.src = item.rawUrl;
  });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, img.naturalWidth);
  canvas.height = Math.max(1, img.naturalHeight);
  try {
    const ctx = canvas.getContext('2d', { alpha: format !== 'jpeg' });
    if (format === 'jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, 0, 0);
    const { blob, mime } = await canvasToBlob(canvas, format, quality);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const newUrl = URL.createObjectURL(blob);
    if (item.url !== item.rawUrl) revokeUrl(item.url);
    item.bytes = bytes;
    item.mime = mime;
    item.url = newUrl;
    item.width = canvas.width;
    item.height = canvas.height;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

async function reencodeAllImagesIfNeeded() {
  if (!state.imageItems.length || state.rendering) return;
  const fmt = state.formatImages;
  if (fmt === 'original') {
    for (const item of state.imageItems) await reencodeImageItem(item, 'original', state.quality);
    renderGallery();
    updateStatusAndExport();
    return;
  }
  state.rendering = true;
  syncControlsUI();
  let bytesSum = 0;
  for (let i = 0; i < state.imageItems.length; i++) {
    const item = state.imageItems[i];
    try {
      await reencodeImageItem(item, fmt, state.quality);
      bytesSum += item.bytes.byteLength;
    } catch {
      showToast(tUi('imageDecodeError', { name: item.name }), 2400);
    }
    updateStatusAndExport(
      tUi('statusConverting', { done: i + 1, total: state.imageItems.length, size: CbzPacker.formatBytes(bytesSum) }),
      (i + 1) / state.imageItems.length
    );
  }
  state.rendering = false;
  syncControlsUI();
  renderGallery();
  updateStatusAndExport();
}

async function handleImageFiles(fileList) {
  if (!fileList || !fileList.length) return;
  resetClearArm();
  showError('');
  const files = [...fileList].filter(f =>
    f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name)
  );
  if (!files.length) return;
  files.sort((a, b) => CbzPacker.naturalCompare(a.name, b.name));

  const hadItems = state.imageItems.length > 0;
  for (const file of files) {
    const rawBytes = new Uint8Array(await file.arrayBuffer());
    const rawMime = file.type || ('image/' + CbzPacker.extFromMime('', file.name));
    const blob = new Blob([rawBytes], { type: rawMime });
    const rawUrl = URL.createObjectURL(blob);
    try {
      const dims = await readImageDimensions(rawUrl);
      const item = {
        id: state.nextId++,
        name: file.name,
        rawBytes,
        rawMime,
        rawUrl,
        widthRaw: dims.width,
        heightRaw: dims.height,
        bytes: rawBytes,
        mime: rawMime,
        url: rawUrl,
        width: dims.width,
        height: dims.height,
        excluded: false,
        isCover: false,
        date: file.lastModified ? new Date(file.lastModified) : new Date()
      };
      state.imageItems.push(item);
    } catch {
      revokeUrl(rawUrl);
      showToast(tUi('imageDecodeError', { name: file.name }), 2400);
    }
  }

  // Keep overall list naturally sorted when importing fresh batch
  if (!hadItems && state.imageItems.length > 0) {
    state.imageItems.sort((a, b) => CbzPacker.naturalCompare(a.name, b.name));
    const stem = state.imageItems[0].name.replace(/\.[^.]+$/, '').replace(/[_-]?\d+$/, '');
    setArchiveNameFromSource(stem || 'comic-pack');
  }
  if (state.formatImages !== 'original') await reencodeAllImagesIfNeeded();
  syncControlsUI();
  renderGallery();
  updateStatusAndExport();
}

function moveItem(index, delta) {
  const list = activeItems();
  const next = index + delta;
  if (index < 0 || next < 0 || index >= list.length || next >= list.length) return;
  const [moved] = list.splice(index, 1);
  list.splice(next, 0, moved);
  renderGallery();
  updateStatusAndExport();
}

function sortImagesNaturally() {
  if (!state.imageItems.length) return;
  const cover = state.imageItems.find(it => it.isCover);
  state.imageItems.sort((a, b) => CbzPacker.naturalCompare(a.name, b.name));
  if (cover && state.coverAlign) {
    const idx = state.imageItems.indexOf(cover);
    if (idx > 0) {
      state.imageItems.splice(idx, 1);
      state.imageItems.unshift(cover);
    }
  }
  renderGallery();
  updateStatusAndExport();
  showToast(tUi('sortedToast'));
}

function toggleCover(itemId) {
  const list = activeItems();
  const target = list.find(it => it.id === itemId);
  if (!target) return;
  const nextState = !target.isCover;
  for (const it of list) it.isCover = false;
  target.isCover = nextState;
  if (nextState) {
    target.excluded = false;
    const idx = list.indexOf(target);
    if (idx > 0) {
      list.splice(idx, 1);
      list.unshift(target);
    }
  }
  renderGallery();
  updateStatusAndExport();
}

function toggleExclude(itemId) {
  const list = activeItems();
  const target = list.find(it => it.id === itemId);
  if (!target) return;
  target.excluded = !target.excluded;
  if (target.excluded) target.isCover = false;
  renderGallery();
  updateStatusAndExport();
}

function iconSvg(kind) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '15');
  svg.setAttribute('height', '15');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.9');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');

  const path = d => {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  };
  if (kind === 'check') path('M20 6 9 17l-5-5');
  else if (kind === 'skip') path('M18 6 6 18M6 6l12 12');
  else if (kind === 'cover') path('M6 4h12v16l-6-4-6 4z');
  else if (kind === 'left') path('m15 18-6-6 6-6');
  else if (kind === 'right') path('m9 18 6-6-6-6');
  return svg;
}

function computeDisplayLabels(items) {
  const labels = new Map();
  let seq = 1;
  const alignCover = state.coverAlign;
  const hasCover = items.some(it => !it.excluded && it.isCover);
  const digits = Math.max(3, String(items.length).length);
  for (const it of items) {
    if (it.excluded) {
      labels.set(it.id, tUi('badgeExcluded'));
    } else if (it.isCover && alignCover) {
      labels.set(it.id, tUi('badgeCover'));
    } else if (hasCover && alignCover) {
      labels.set(it.id, String(seq++).padStart(digits, '0'));
    } else {
      labels.set(it.id, String(seq++).padStart(digits, '0'));
    }
  }
  return labels;
}

function renderGallery() {
  const grid = el('thumbGrid');
  const hint = el('emptyGridHint');
  const items = activeItems();
  grid.textContent = '';
  hint.hidden = items.length > 0;
  if (!items.length) return;

  const labels = computeDisplayLabels(items);
  const allowReorder = state.mode === 'images';
  const frag = document.createDocumentFragment();

  items.forEach((item, idx) => {
    const card = document.createElement('article');
    card.className = 'page-card';
    if (item.isCover) card.classList.add('is-cover');
    if (item.excluded) card.classList.add('is-excluded');
    card.dataset.id = String(item.id);

    if (allowReorder) {
      card.draggable = true;
      card.addEventListener('dragstart', e => {
        state.dragItemId = item.id;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(item.id));
      });
      card.addEventListener('dragover', e => {
        if (state.dragItemId === null || state.dragItemId === item.id) return;
        e.preventDefault();
        card.classList.add('drag-target');
      });
      card.addEventListener('dragleave', () => card.classList.remove('drag-target'));
      card.addEventListener('drop', e => {
        e.preventDefault();
        card.classList.remove('drag-target');
        const fromId = state.dragItemId;
        state.dragItemId = null;
        if (fromId === null || fromId === item.id) return;
        const fromIdx = items.findIndex(x => x.id === fromId);
        const toIdx = items.findIndex(x => x.id === item.id);
        if (fromIdx === -1 || toIdx === -1) return;
        const [moved] = items.splice(fromIdx, 1);
        items.splice(toIdx, 0, moved);
        renderGallery();
        updateStatusAndExport();
      });
      card.addEventListener('dragend', () => {
        state.dragItemId = null;
        for (const c of grid.querySelectorAll('.drag-target')) c.classList.remove('drag-target');
      });
    }

    const thumbBtn = document.createElement('button');
    thumbBtn.type = 'button';
    thumbBtn.className = 'thumb-frame';
    thumbBtn.setAttribute('aria-label', `${tUi('actionPreview')} ${labels.get(item.id)}`);
    thumbBtn.onclick = () => openPreview(idx);
    const img = document.createElement('img');
    img.src = item.url;
    img.alt = item.name || ('Page ' + (idx + 1));
    img.loading = 'lazy';
    const badge = document.createElement('span');
    badge.className = 'thumb-badge num';
    badge.textContent = labels.get(item.id);
    thumbBtn.append(img, badge);

    const meta = document.createElement('div');
    meta.className = 'card-meta num';
    const dims = document.createElement('span');
    dims.textContent = `${item.width}×${item.height}`;
    const size = document.createElement('span');
    size.textContent = CbzPacker.formatBytes(item.bytes?.byteLength || 0);
    meta.append(dims, size);

    const nameRow = document.createElement('div');
    nameRow.className = 'card-name';
    nameRow.dir = 'auto';
    nameRow.title = item.name;
    nameRow.textContent = state.mode === 'pdf' ? `PDF p.${item.pageNum}` : item.name;

    const actions = document.createElement('div');
    actions.className = 'card-actions';

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'icon-btn' + (item.excluded ? '' : ' active');
    toggleBtn.setAttribute('aria-label', item.excluded ? tUi('actionInclude') : tUi('actionExclude'));
    toggleBtn.title = item.excluded ? tUi('actionInclude') : tUi('actionExclude');
    toggleBtn.appendChild(iconSvg(item.excluded ? 'skip' : 'check'));
    toggleBtn.onclick = () => toggleExclude(item.id);
    actions.appendChild(toggleBtn);

    const coverBtn = document.createElement('button');
    coverBtn.type = 'button';
    coverBtn.className = 'icon-btn' + (item.isCover ? ' active' : '');
    coverBtn.setAttribute('aria-label', item.isCover ? tUi('actionUnsetCover') : tUi('actionSetCover'));
    coverBtn.title = item.isCover ? tUi('actionUnsetCover') : tUi('actionSetCover');
    coverBtn.appendChild(iconSvg('cover'));
    coverBtn.onclick = () => toggleCover(item.id);
    actions.appendChild(coverBtn);

    if (allowReorder) {
      const leftBtn = document.createElement('button');
      leftBtn.type = 'button';
      leftBtn.className = 'icon-btn';
      leftBtn.disabled = idx === 0;
      leftBtn.setAttribute('aria-label', tUi('actionMoveLeft'));
      leftBtn.title = tUi('actionMoveLeft');
      leftBtn.appendChild(iconSvg('left'));
      leftBtn.onclick = () => moveItem(idx, -1);

      const rightBtn = document.createElement('button');
      rightBtn.type = 'button';
      rightBtn.className = 'icon-btn';
      rightBtn.disabled = idx === items.length - 1;
      rightBtn.setAttribute('aria-label', tUi('actionMoveRight'));
      rightBtn.title = tUi('actionMoveRight');
      rightBtn.appendChild(iconSvg('right'));
      rightBtn.onclick = () => moveItem(idx, 1);

      actions.append(leftBtn, rightBtn);
    }

    card.append(thumbBtn, meta, nameRow, actions);
    frag.appendChild(card);
  });

  grid.appendChild(frag);
}

function openPreview(index) {
  const items = activeItems();
  if (index < 0 || index >= items.length) return;
  state.previewIndex = index;
  updatePreviewDialog();
  if (!previewDialog.open) previewDialog.showModal();
}

function updatePreviewDialog() {
  const items = activeItems();
  if (!items.length || state.previewIndex < 0 || state.previewIndex >= items.length) {
    if (previewDialog.open) previewDialog.close();
    return;
  }
  const item = items[state.previewIndex];
  el('previewTitle').textContent = tUi('previewCounter', { i: state.previewIndex + 1, total: items.length });
  el('previewImage').src = item.url;
  el('previewImage').alt = item.name || '';
  el('previewMeta').textContent = `${item.width}×${item.height} · ${CbzPacker.formatBytes(item.bytes?.byteLength || 0)}`;
  el('previewPrev').disabled = state.previewIndex === 0;
  el('previewNext').disabled = state.previewIndex === items.length - 1;
}

el('previewPrev').onclick = () => {
  if (state.previewIndex > 0) { state.previewIndex--; updatePreviewDialog(); }
};
el('previewNext').onclick = () => {
  const items = activeItems();
  if (state.previewIndex < items.length - 1) { state.previewIndex++; updatePreviewDialog(); }
};
previewDialog.addEventListener('keydown', e => {
  if (e.key === 'ArrowLeft') el('previewPrev').click();
  else if (e.key === 'ArrowRight') el('previewNext').click();
});

async function packAndDownload(ext) {
  if (state.packing || state.rendering || stalePdf()) return;
  const mode = state.mode;
  const active = includedItems();
  if (!active.length) {
    showToast(tUi('noActivePages'));
    return;
  }
  state.packing = true;
  updateStatusAndExport(tUi('statusPacking', { n: active.length }), 1);

  await new Promise(r => requestAnimationFrame(() => r()));
  try {
    // The progress frame yielded to input events. Check again before encoding.
    const current = includedItems();
    if (mode !== state.mode || stalePdf() || current.length !== active.length ||
        current.some((item, i) => item !== active[i])) return;
    const entries = CbzPacker.buildArchiveEntries(
      active.map(it => ({ name: it.name, mime: it.mime, data: it.bytes, isCover: it.isCover, date: it.date })),
      { coverAlign: state.coverAlign }
    );
    const zipBytes = CbzPacker.buildStoreZip(entries);
    const baseName = CbzPacker.sanitizeArchiveName(el('archiveName').value, 'comic-pack');
    const filename = baseName + '.' + ext;
    const mime = ext === 'cbz' ? 'application/vnd.comicbook+zip' : 'application/zip';
    const blob = new Blob([zipBytes], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => revokeUrl(url), 2500);
    showToast(tUi('savedToast', {
      file: filename,
      n: entries.length,
      size: CbzPacker.formatBytes(zipBytes.byteLength)
    }), 2600);
  } catch (err) {
    showToast(tUi('packError', { err: err?.message || String(err) }), 3200);
  } finally {
    state.packing = false;
    updateStatusAndExport();
  }
}

// Event wiring
el('help').onclick = () => helpDialog.showModal();

el('shareBtn').onclick = async () => {
  const shareUrl = location.protocol === 'file:'
    ? 'https://peterkuo.github.io/pdf-to-cbz/'
    : location.href.split('#')[0];
  const title = tUi('appTitle');
  if (typeof navigator.share === 'function' && location.protocol !== 'file:') {
    try {
      await navigator.share({ title, url: shareUrl });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(shareUrl);
    showToast(tUi('shareCopied'));
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = shareUrl;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      showToast(ok ? tUi('shareCopied') : tUi('shareFailed'));
    } catch {
      showToast(tUi('shareFailed'));
    }
  }
};

el('tabPdf').onclick = () => {
  if (state.mode === 'pdf') return;
  state.mode = 'pdf';
  resetClearArm();
  showError('');
  savePrefs();
  syncControlsUI();
  renderGallery();
  updateStatusAndExport();
};

el('tabImages').onclick = () => {
  if (state.mode === 'images') return;
  state.mode = 'images';
  resetClearArm();
  showError('');
  savePrefs();
  syncControlsUI();
  renderGallery();
  updateStatusAndExport();
};

const openPicker = () => {
  if (state.mode === 'pdf') el('pdfInput').click();
  else el('imagesInput').click();
};
el('chooseFileBtn').onclick = e => { e.stopPropagation(); openPicker(); };
el('dropEmpty').onclick = openPicker;
el('addMoreBtn').onclick = openPicker;

el('pdfInput').onchange = async e => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (file) await handlePdfFile(file);
};
el('imagesInput').onchange = async e => {
  const files = e.target.files;
  await handleImageFiles(files);
  e.target.value = '';
};

const dropZone = el('dropZone');
dropZone.addEventListener('dragover', e => {
  if (e.dataTransfer?.types?.includes('Files')) {
    e.preventDefault();
    dropZone.classList.add('drag-over');
  }
});
dropZone.addEventListener('dragleave', e => {
  if (!dropZone.contains(e.relatedTarget)) dropZone.classList.remove('drag-over');
});
dropZone.addEventListener('drop', async e => {
  e.preventDefault();
  dropZone.classList.remove('drag-over');
  const files = e.dataTransfer?.files;
  if (!files || !files.length) return;
  if (state.mode === 'pdf') await handlePdfFile(files[0]);
  else await handleImageFiles(files);
});

el('clearBtn').onclick = () => {
  if (!state.clearArmed) {
    state.clearArmed = true;
    el('clearBtn').classList.add('armed');
    el('clearBtn').textContent = tUi('confirmClear');
    clearTimeout(state.clearTimer);
    state.clearTimer = setTimeout(resetClearArm, 4000);
    return;
  }
  resetClearArm();
  if (state.mode === 'pdf') {
    state.cancelRequested = true;
    clearPdfAll();
    state.rangeText = '';
    el('pageRange').value = '';
  } else {
    clearImageItems();
  }
  setArchiveNameFromSource('comic-pack');
  showError('');
  syncControlsUI();
  renderGallery();
  updateStatusAndExport();
  showToast(tUi('clearedToast'));
};

el('unlockPdfBtn').onclick = async () => {
  if (!state.pdfBytes) return;
  const pwd = el('pdfPassword').value;
  await openPdfBytes(state.pdfBytes, state.pdfName, state.pdfSize, pwd);
};
el('pdfPassword').addEventListener('keydown', e => {
  if (e.key === 'Enter') el('unlockPdfBtn').click();
});

for (const btn of document.querySelectorAll('[data-format]')) {
  btn.onclick = async () => {
    const fmt = btn.dataset.format;
    if (state.mode === 'pdf') {
      if (state.formatPdf === fmt) return;
      state.formatPdf = fmt;
      savePrefs();
      syncControlsUI();
      updateStatusAndExport();
    } else {
      if (state.formatImages === fmt) return;
      state.formatImages = fmt;
      savePrefs();
      syncControlsUI();
      await reencodeAllImagesIfNeeded();
    }
  };
}

for (const btn of document.querySelectorAll('[data-scale]')) {
  btn.onclick = () => {
    const s = Number(btn.dataset.scale);
    if (![1, 1.5, 2].includes(s)) return;
    state.scale = s;
    savePrefs();
    syncControlsUI();
    updateStatusAndExport();
  };
}

el('qualitySlider').oninput = () => {
  const val = Number(el('qualitySlider').value);
  state.quality = Math.max(0.6, Math.min(1, val / 100));
  el('qualityValue').textContent = Math.round(state.quality * 100) + '%';
  savePrefs();
  if (state.mode === 'pdf') updateStatusAndExport();
};
el('qualitySlider').onchange = async () => {
  if (state.mode === 'images' && (state.formatImages === 'webp' || state.formatImages === 'jpeg')) {
    await reencodeAllImagesIfNeeded();
  }
};

el('pageRange').oninput = () => {
  state.rangeText = el('pageRange').value;
  syncControlsUI();
  updateStatusAndExport();
};

el('coverAlign').onchange = () => {
  state.coverAlign = el('coverAlign').checked;
  savePrefs();
  renderGallery();
  updateStatusAndExport();
};

el('naturalSortBtn').onclick = sortImagesNaturally;
el('renderBtn').onclick = renderPdfPages;
el('stopBtn').onclick = () => { state.cancelRequested = true; };
el('downloadCbzBtn').onclick = () => packAndDownload('cbz');
el('downloadZipBtn').onclick = () => packAndDownload('zip');

translate();
