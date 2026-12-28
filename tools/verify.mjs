import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { fixedHTML } from './history.mjs';
import { offlineHTML } from './offline.mjs';
import { isAllowedPreviewFile } from './preview.mjs';
import { validateDirectoryNames } from './directory-names.mjs';

const req = createRequire(import.meta.url);
const { messages, detectLanguage } = req('../locales.js');
const { uiMessages, getUiDict } = req('../ui-locales.js');
const CbzPacker = req('../zip.js');
const read = file => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');

function stripVerifiedVendorBlocks(html) {
  let out = html;
  for (const file of ['pdfjs-worker.js', 'pdfjs.js']) {
    const marker = '<!-- third-party:' + file + ' -->\n<script>\n' + read(file) + '</script>\n<!-- /third-party:' + file + ' -->';
    assert.ok(out.includes(marker), 'offline.html must embed exact byte-for-byte ' + file);
    out = out.replace(marker, '');
  }
  return out;
}

test('manual update instructions require a visible update control', () => {
  const page = read('index.html');
  assert.match(page, /id="update"[^>]*hidden[^>]*>[^<]*<\/button>\s*<p data-text="browserUpdates"/);
  assert.match(read('style.css'), /#update\[hidden\]\s*\{\s*display:\s*none/);
  assert.match(page, /id="offline"[\s\S]*?<\/a>\s*<p data-text="downloadHelp"/);
  assert.doesNotMatch(read('offline.html'), /data-text="(?:updates|browserUpdates|downloadHelp)"/);
});

test('18 base languages complete and Beta en/zh-TW UI dictionary complete', () => {
  assert.equal(Object.keys(messages).length, 18);
  for (const [lang, t] of Object.entries(messages)) {
    assert.equal(detectLanguage([lang]), lang);
    for (const field of Object.keys(messages.en)) assert.ok(t[field]?.trim(), lang + ' ' + field);
    for (const [, field] of read('index.html').matchAll(/data-text="([^"]+)"/g)) assert.ok(t[field], field);
  }
  assert.equal(detectLanguage(['pl-PL', 'pt-BR']), 'en');
  assert.equal(detectLanguage(['zh-Hant-CN']), 'zh-TW');
  assert.equal(detectLanguage(['zh-Hans-HK']), 'zh-CN');
  assert.equal(detectLanguage([], 'fr-CA'), 'fr');

  const enKeys = Object.keys(uiMessages.en);
  assert.ok(enKeys.length > 40);
  for (const lang of ['en', 'zh-TW']) {
    const dict = uiMessages[lang];
    for (const k of enKeys) assert.ok(dict[k]?.trim(), 'ui ' + lang + ' ' + k);
    for (const [, field] of read('index.html').matchAll(/data-ui="([^"]+)"/g)) {
      assert.ok(dict[field]?.trim(), 'missing data-ui=' + field + ' in ' + lang);
    }
  }
  assert.equal(getUiDict('ja'), uiMessages.en);
  assert.equal(getUiDict('zh-TW'), uiMessages['zh-TW']);
});

test('one portable file with same version, full licenses and zero unauthorized external refs', () => {
  const html = read('offline.html');
  assert.equal(html, offlineHTML(), 'Rebuild with node tools/offline.mjs');
  assert.ok(html.includes(read('LICENSE').trimEnd().replaceAll('&', '&amp;').replaceAll('<', '&lt;')));
  assert.ok(html.includes('Mozilla PDF.js (pdfjs-dist 3.11.174)'));
  assert.match(read('version.js').trim(), /^const RELEASE = 'v(?:\d{3}|[1-9]\d{3,})';$/);
  assert.ok(html.includes(read('version.js').trim()));
  const withoutVendor = stripVerifiedVendorBlocks(html);
  const stripped = withoutVendor.replace(
    /<a id="feedback" href="https:\/\/peterkuo\.github\.io\/webApps\/feedback\/\?[^"]*" target="_blank" rel="noopener noreferrer" data-text="feedback">[^<]*<\/a>/g,
    ''
  );
  const markupOnly = stripped
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
  const scriptsOnly = [...stripped.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]).join('\n');
  assert.doesNotMatch(markupOnly, /(?:href|src)\s*=|goatcounter|google-site-verification/i);
  assert.doesNotMatch(scriptsOnly, /goatcounter|google-site-verification|serviceWorker|\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket/i);
  assert.doesNotMatch(scriptsOnly, /http:\/\/(?!www\.w3\.org\/2000\/svg)|https:\/\/(?!peterkuo\.github\.io\/(?:webApps\/feedback\/|pdf-to-cbz\/))/i);
  assert.match(html, /id="feedback" href="https:\/\/peterkuo\.github\.io\/webApps\/feedback\/\?app=pdf-to-cbz&amp;v=v\d{3,}&amp;lang=en"/);
  assert.doesNotMatch(read('style.css'), /@import\b|url\(/i);
  assert.match(read('index.html'), /href="\.\/offline\.html" download="pdf-to-cbz\.html"/);
});

test('keyboard shortcuts trigger the download link', () => {
  let keydown, calls = 0;
  runInNewContext(read('download.js'), {
    document: {
      addEventListener(type, fn) { if (type === 'keydown') keydown = fn; },
      getElementById(id) { assert.equal(id, 'offline'); return { click() { calls++; } }; }
    }
  });
  for (const [ctrlKey, metaKey] of [[false, true], [true, false], [false, false]]) {
    keydown({ ctrlKey, metaKey, key: 's', cancelable: true, preventDefault() {} });
  }
  assert.equal(calls, 2);
});

test('cache and home screen assets are local', () => {
  const files = new Set();
  const self = { registration: { scope: 'https://example.org/project/' }, addEventListener() {} };
  runInNewContext(read('sw.js') + '\nfor (const f of files) seen.add(f);',
    { self, seen: files, importScripts() {}, RELEASE: 'test' });
  for (const f of files) assert.ok(f.startsWith('./') && existsSync(f), f);
  for (const [, url] of read('index.html').matchAll(/(?:href|src)="(\.\/[^"]+)"/g)) assert.ok(files.has(url), url);
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.scope, './');
  assert.equal(manifest.start_url, './');
  for (const icon of manifest.icons) assert.ok(files.has(icon.src), icon.src);
});

test('Help distinguishes browser and installed updates from fixed offline files', () => {
  const page = read('index.html');
  const file = stripVerifiedVendorBlocks(read('offline.html'));
  assert.match(page, /id="update".*data-text="checkUpdate"/);
  assert.match(page, /id="update"[\s\S]*?data-text="browserUpdates"[\s\S]*?id="offline"[\s\S]*?data-text="downloadHelp"/);
  assert.match(file, /data-text="fixedVersion"/);
  assert.doesNotMatch(file, /data-text="updates"|serviceWorker|location\.reload|id="offline"|id="update"|\bfetch\(/);
  for (const t of Object.values(messages)) {
    for (const key of ['checking', 'latest', 'updated', 'updateFailed', 'checkUpdate']) assert.ok(t[key]?.trim());
    assert.ok(t.updates.includes(t.checkUpdate) && t.downloadHelp.includes('HTML'));
    assert.ok(t.updates && t.browserUpdates && t.updates !== t.browserUpdates && t.fixedVersion.includes('HTML'));
  }
  assert.equal(messages['zh-TW'].checkUpdate, '檢查更新並安裝');
  assert.match(page, /<dialog\b(?:(?!<\/dialog>)[\s\S])*id="update"/);
  assert.match(messages['zh-TW'].fixedVersion, /即使連網也不會自動更新/);
});

test('a download keeps the blank HTML for the displayed release', async () => {
  const file = read('offline.html');
  for (const match of [true, false]) {
    const link = { href: './offline.html' };
    const urls = [];
    runInNewContext(read('version.js') + '\n' + read('download.js'), {
      document: { getElementById: () => link, addEventListener() {} },
      installedMode: true, window: { caches: {} },
      navigator: { serviceWorker: { ready: Promise.resolve({ scope: 'https://example.org/app/' }) } },
      caches: {
        match: async (url, options) => {
          assert.equal(options.cacheName, 'webapp:https://example.org/app/:manual');
          return new Response(match ? file : file.replace(read('version.js').trim(), "const RELEASE = 'other';"));
        }
      },
      URL: { createObjectURL(blob) { urls.push(blob); return 'blob:snapshot'; } }
    });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(link.href, match ? 'blob:snapshot' : './offline.html');
    if (match) assert.equal(await urls[0].text(), file);
  }
});

test('opening and worker replacement keep the installed release until a manual request', async () => {
  const events = {}, calls = [], replies = [];
  let online = 2, installed = 2;
  const version = n => new Response("const RELEASE = 'v00" + n + "';");
  const cache = {
    match: async () => version(installed),
    addAll: async requests => {
      calls.push('install');
      assert.ok(requests.length > 10);
      if (online === 4) throw Error('incomplete download');
      installed = online;
    }
  };
  const self = {
    registration: { scope: 'https://example.org/app/' },
    addEventListener(type, fn) { events[type] = fn; }, skipWaiting() {}, clients: { claim() {} }
  };
  runInNewContext(read('sw.js'), {
    self, Request: class {},
    caches: { open: async () => cache, keys: async () => ['webapp:https://example.org/other/:manual'] },
    fetch: async url => { calls.push(url); return version(online); }
  });
  let ready;
  const event = { waitUntil(p) { ready = p; }, ports: [{ postMessage: n => replies.push(n) }] };
  for (const stage of ['install', 'activate']) {
    events[stage](event);
    await ready;
  }
  assert.deepEqual(calls, []);
  for (online of [2, 3, 4]) {
    events.message({ ...event, data: 'check-and-update' });
    await ready;
  }
  assert.deepEqual(calls, ['./version.js', './version.js', 'install', './version.js', 'install']);
  assert.deepEqual(replies, [2, 3, null]);
  assert.equal(installed, 3);
});

test('only a click checks for updates and work in progress prevents a reload', async () => {
  for (const busy of [false, true]) {
    let checks = 0, reloads = 0;
    const hint = { dataset: { text: 'browserUpdates' } };
    const elements = {
      update: {}, updateStatus: { dataset: {} }, language: { addEventListener() {} }
    };
    const document = {
      documentElement: { lang: 'en' }, visibilityState: 'visible',
      getElementById: id => elements[id],
      querySelector: q => q === '[data-text="browserUpdates"]' ? hint : q === '#helpDialog' ? { open: true } : null
    };
    const active = {
      postMessage(message, [port]) {
        assert.equal(message, 'check-and-update');
        checks++;
        port.postMessage(10);
      }
    };
    const navigator = { standalone: true, serviceWorker: { controller: active, register: async () => ({}), ready: Promise.resolve({ active }) } };
    const busyState = { rendering: false, packing: false, pdfDoc: busy ? {} : null, pdfPages: [], imageItems: [] };
    runInNewContext(read('site.js'), {
      document, navigator, messages, RELEASE: 'v009', state: busyState,
      matchLanguage: () => null, URLSearchParams, MessageChannel, setTimeout, clearTimeout,
      location: { protocol: 'https:', search: '', reload: () => reloads++ }
    });
    assert.equal(hint.dataset.text, 'updates');
    assert.equal(hint.textContent, messages.en.updates);
    assert.equal(checks, 0);
    await elements.update.onclick();
    assert.equal(checks, 1);
    assert.equal(reloads, busy ? 0 : 1);
    assert.equal(elements.updateStatus.textContent, messages.en.updated);
  }
});

test('reserve extra space below the top inset', () => {
  assert.match(read('index.html'), /viewport-fit=cover/);
  const css = read('style.css');
  assert.match(css, /calc\(env\(safe-area-inset-top,\s*0px\) \+ var\(--top-gap\)\)/);
  assert.match(css, /--top-gap:\s*[1-9]\d*px/);
});

test('all 18 localized public directory names are valid', () => {
  const names = JSON.parse(read('tools/directory-names.json'));
  assert.deepEqual(Object.keys(names).sort(), Object.keys(messages).sort());
  validateDirectoryNames(names, 'pdf-to-cbz');
});

test('browser launches advance independently from installed windows, including offline retries', async () => {
  const scope = 'https://example.org/app/';
  const events = {}, state = { manual: 1, browser: 1 };
  let online = 2, checks = 0, broken = false;
  const version = n => new Response("const RELEASE = 'v00" + n + "';");
  const mode = key => key.split(':').at(-1);
  const caches = {
    open: async key => ({
      match: async () => version(state[mode(key)]),
      addAll: async () => { if (broken) throw Error('offline'); state[mode(key)] = online; }
    }),
    match: async (file, { cacheName }) => new Response('<head></head><script src="./app.js"></script>' + state[mode(cacheName)])
  };
  const self = { registration: { scope }, addEventListener(k, fn) { events[k] = fn; } };
  runInNewContext(read('sw.js'), {
    self, caches, Request: class {}, Response, URL, setTimeout, clearTimeout,
    fetch: async () => { checks++; return version(online); }
  });
  async function open(search) {
    let result;
    events.fetch({ request: { url: scope + search, mode: 'navigate', method: 'GET' }, respondWith(p) { result = p; } });
    return (await result).text();
  }
  assert.match(await open('?lang=ja'), /navigator.standalone/);
  assert.match(await open('?__launch=installed'), /__assets=installed.*1$/);
  assert.equal(checks, 0);
  assert.match(await open('?__launch=browser'), /__assets=browser.*2$/);
  assert.equal(checks, 1);
  online = 3; broken = true;
  assert.match(await open('?__launch=browser'), /__assets=browser.*2$/);
  assert.equal(checks, 2);
  broken = false;
  assert.match(await open('?__launch=installed'), /__assets=installed.*1$/);
  assert.equal(checks, 2);
  assert.match(await open('?__launch=browser'), /__assets=browser.*3$/);
  assert.deepEqual(state, { manual: 1, browser: 3 });
});

test('one public GoatCounter visit, isolated from private URLs and offline use', () => {
  const entry = 'https://peterkuo.github.io/pdf-to-cbz/';
  const code = read('site.js').split('// Count public page visits only.')[1].split('// End page count.')[0];
  function simulate(url, online = true, frame = false) {
    const hits = [], handlers = new Set();
    const document = {
      visibilityState: 'hidden', title: 'private',
      addEventListener: (_, fn) => handlers.add(fn),
      removeEventListener: (_, fn) => handlers.delete(fn)
    };
    const self = {};
    runInNewContext(code.slice(code.indexOf('\n')), {
      location: new URL(url), navigator: { onLine: online }, window: { self, top: frame ? {} : self },
      document, fetch: (u, options) => { hits.push([new URL(u), options]); return Promise.reject(Error('blocked')); }
    });
    assert.equal(hits.length, 0);
    document.visibilityState = 'visible';
    for (let i = 0; i < 2; i++) for (const fn of handlers) fn();
    return hits;
  }
  for (const suffix of ['?lang=ja&room=private#private', 'index.html']) {
    const hits = simulate(entry + suffix);
    assert.equal(hits.length, 1);
    const [[u, options]] = hits;
    assert.equal(u.origin + u.pathname, 'https://taione.goatcounter.com/count');
    assert.deepEqual([...u.searchParams.keys()], ['p', 't', 'rnd']);
    assert.equal(u.searchParams.get('p'), '/pdf-to-cbz/');
    assert.equal(u.searchParams.get('t'), 'pdf-to-cbz');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'origin');
  }
  for (const addr of ['file:///pdf-to-cbz/index.html', 'http://localhost/pdf-to-cbz/',
    'https://example.org/pdf-to-cbz/', entry + 'other.html', entry + 'offline.html', entry + 'nested/']) {
    assert.equal(simulate(addr).length, 0);
  }
  assert.equal(simulate(entry, false).length, 0);
  assert.equal(simulate(entry, true, true).length, 0);
});

test('history stays on demand, separate from offline files and automatic upgrades', () => {
  const page = read('index.html'), worker = read('sw.js');
  assert.match(page, /<dialog\b[^>]*aria-labelledby="guide"[\s\S]*?id="versions"[\s\S]*?<\/dialog>/);
  assert.match(page, /src="\.\/versions\.js"/);
  assert.ok(worker.includes("'./versions.js'"));
  assert.doesNotMatch(worker, /\.\/history\//);
  assert.doesNotMatch(read('offline.html'), /id="versions"|\.\/history\/|src="\.\/versions\.js"/);
  for (const t of Object.values(messages)) {
    for (const key of ['pastTitle', 'pastCurrent', 'pastHint', 'openPast', 'savePast', 'pastAll',
      'pastLoading', 'pastEmpty', 'pastUnavailable']) assert.ok(t[key]?.trim(), key);
  }
});

test('archive builder produces isolated CSP copy and refuses networked/unlicensed app code', () => {
  const html = read('offline.html'), license = read('LICENSE');
  const version = html.match(/const RELEASE = '(v\d+)';/)[1];
  const archived = fixedHTML(html, version, license);
  assert.match(archived, /Content-Security-Policy/);
  assert.ok(archived.includes('archive:pdf-to-cbz:' + version + ':'));
  assert.throws(() => fixedHTML(html + 'fetch(url)', version, license));
  assert.throws(() => fixedHTML(html, version, ''));
  assert.throws(() => fixedHTML(html + 'localStorage.clear()', version, license));
});

test('preview server allows every local asset referenced by index.html and sw.js', () => {
  const files = new Set();
  const self = { registration: { scope: 'https://example.org/project/' }, addEventListener() {} };
  runInNewContext(read('sw.js') + '\nfor (const f of files) seen.add(f);',
    { self, seen: files, importScripts() {}, RELEASE: 'test' });
  for (const [, url] of read('index.html').matchAll(/(?:href|src)="(\.\/[^"]+)"/g)) files.add(url);
  for (const f of files) {
    if (f === './') continue;
    const rel = f.replace(/^\.\//, '');
    assert.ok(isAllowedPreviewFile(rel), 'preview.mjs must allow ' + rel);
  }
});

test('interactive controls with ids in index.html are wired in scripts', () => {
  const html = read('index.html');
  const scripts = ['app.js', 'site.js', 'download.js', 'versions.js'].map(read).join('\n');
  const dialogFormCloseIds = new Set(
    [...html.matchAll(/<form[^>]*method="dialog"[^>]*>[\s\S]*?<\/form>/gi)]
      .flatMap(m => [...m[0].matchAll(/<button\b[^>]*\bid="([^"]+)"/gi)].map(b => b[1]))
  );
  for (const [, tag, id] of html.matchAll(/<(button|select|input)\b[^>]*\bid="([^"]+)"/gi)) {
    if (dialogFormCloseIds.has(id)) continue;
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const wired = new RegExp(`(['"\`#])${escaped}\\b`).test(scripts);
    assert.ok(wired, `Orphan <${tag} id="${id}"> in index.html is never referenced by any script`);
  }
});

test('zip.js builds valid Store-ZIP (method 0) with UTF-8 flag, CRC-32 and deduplicated names', () => {
  const payloadA = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 1, 2, 3]);
  const payloadB = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 10, 20, 30]);
  const zip = CbzPacker.buildStoreZip([
    { name: '000_cover.png', data: payloadA },
    { name: '001.jpg', data: payloadB },
    { name: '001.jpg', data: payloadB }
  ]);
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  // Check EOCD signature at end
  const eocdOffset = zip.byteLength - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50);
  assert.equal(view.getUint16(eocdOffset + 10, true), 3);

  // Parse local entries back and verify method=0, CRC-32, exact bytes
  let off = 0;
  const parsedNames = [];
  for (let i = 0; i < 3; i++) {
    assert.equal(view.getUint32(off, true), 0x04034b50);
    assert.equal(view.getUint16(off + 6, true), 0x0800); // UTF-8 flag
    assert.equal(view.getUint16(off + 8, true), 0);      // Store method 0
    const crc = view.getUint32(off + 14, true);
    const compSize = view.getUint32(off + 18, true);
    const uncompSize = view.getUint32(off + 22, true);
    assert.equal(compSize, uncompSize);
    const nameLen = view.getUint16(off + 26, true);
    const extraLen = view.getUint16(off + 28, true);
    const name = new TextDecoder().decode(zip.subarray(off + 30, off + 30 + nameLen));
    const data = zip.subarray(off + 30 + nameLen + extraLen, off + 30 + nameLen + extraLen + compSize);
    assert.equal(CbzPacker.crc32(data), crc);
    parsedNames.push(name);
    off += 30 + nameLen + extraLen + compSize;
  }
  assert.deepEqual(parsedNames, ['000_cover.png', '001.jpg', '001_2.jpg']);
  assert.equal(off, view.getUint32(eocdOffset + 16, true));
});

test('natural sorting, page range parsing, cover alignment and filename sanitization', () => {
  const names = ['page10.png', 'page2.png', 'page1.png', 'ch2_p1.jpg', 'ch1_p12.jpg', 'ch1_p3.jpg'];
  names.sort(CbzPacker.naturalCompare);
  assert.deepEqual(names, ['ch1_p3.jpg', 'ch1_p12.jpg', 'ch2_p1.jpg', 'page1.png', 'page2.png', 'page10.png']);

  assert.deepEqual(CbzPacker.parsePageRange('', 5), { pages: [1, 2, 3, 4, 5], error: null });
  assert.deepEqual(CbzPacker.parsePageRange('1-3, 5, 2', 6), { pages: [1, 2, 3, 5], error: null });
  assert.deepEqual(CbzPacker.parsePageRange('4–2', 5), { pages: [4, 3, 2], error: null });
  assert.equal(CbzPacker.parsePageRange('0-2', 5).error, 'out-of-range');
  assert.equal(CbzPacker.parsePageRange('1-9', 5).error, 'out-of-range');
  assert.equal(CbzPacker.parsePageRange('abc', 5).error, 'invalid-range');

  const aligned = CbzPacker.buildArchiveEntries([
    { name: 'p1.jpg', mime: 'image/jpeg', data: new Uint8Array([1]), isCover: false },
    { name: 'front.png', mime: 'image/png', data: new Uint8Array([2]), isCover: true },
    { name: 'p2.webp', mime: 'image/webp', data: new Uint8Array([3]), isCover: false }
  ], { coverAlign: true });
  assert.deepEqual(aligned.map(e => e.name), ['000_cover.png', '001.jpg', '002.webp']);

  const unaligned = CbzPacker.buildArchiveEntries([
    { name: 'front.png', mime: 'image/png', data: new Uint8Array([2]), isCover: true },
    { name: 'p1.jpg', mime: 'image/jpeg', data: new Uint8Array([1]), isCover: false }
  ], { coverAlign: false });
  assert.deepEqual(unaligned.map(e => e.name), ['001.png', '002.jpg']);

  assert.equal(CbzPacker.sanitizeArchiveName('My Vol.1: Test?.pdf'), 'My Vol.1 Test');
  assert.equal(CbzPacker.sanitizeArchiveName('...'), 'comic-pack');
});
