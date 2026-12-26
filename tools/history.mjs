// Archive a confirmed published commit, never the live DOM or the working copy.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const index = 'history/index.json';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true });
const read = path => readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
const blocked = () => JSON.parse(read('tools/blocked-versions.json'));

function enableDownload() {
  if (!/^https?:$/.test(location.protocol)) return;
  const link = document.createElement('a');
  link.href = location.pathname;
  link.download = 'pdf-to-cbz-' + RELEASE + '.html';
  link.dataset.text = 'download';
  link.textContent = messages[document.documentElement.lang].download;
  document.querySelector('#helpDialog footer')?.prepend(link);
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || !event.cancelable || event.altKey || event.shiftKey ||
        event.ctrlKey === event.metaKey || event.key.toLowerCase() !== 's') return;
    event.preventDefault();
    if (!event.repeat) link.click();
  });
}

function stripVerifiedBlocks(html) {
  return String(html || '')
    .replace(
      /<a id="feedback" href="https:\/\/peterkuo\.github\.io\/webApps\/feedback\/\?[^"]*" target="_blank" rel="noopener noreferrer" data-text="feedback">[^<]*<\/a>/g,
      ''
    )
    .replace(
      /<!-- third-party:(pdfjs-worker\.js|pdfjs\.js) -->\n<script>\n[\s\S]*?<\/script>\n<!-- \/third-party:\1 -->/g,
      ''
    );
}

function hasUnsafeOfflineMarkup(html) {
  const checked = stripVerifiedBlocks(html);
  const markupOnly = checked
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
  if (/(?:href|src)\s*=/i.test(markupOnly)) return true;
  const scriptsOnly = [...checked.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]).join('\n');
  if (/serviceWorker|goatcounter|google-site-verification|\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket/i.test(scriptsOnly)) return true;
  if (/http:\/\/(?!www\.w3\.org\/2000\/svg)|https:\/\/(?!peterkuo\.github\.io\/(?:webApps\/feedback\/|pdf-to-cbz\/))/i.test(scriptsOnly)) return true;
  if (/serviceWorker|goatcounter|google-site-verification|\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket/i.test(markupOnly)) return true;
  return false;
}

export function fixedHTML(html, version, license) {
  if (!/^v\d{3,}$/.test(version) || !html.includes("const RELEASE = '" + version + "';") ||
      !html.includes('<head>') || !html.includes('</body>') ||
      !license.trim() || !html.includes(license.trim().replaceAll('&', '&amp;').replaceAll('<', '&lt;')) ||
      hasUnsafeOfflineMarkup(html))
    throw Error('Review offline content and license before archiving ' + version);

  // Isolate app storage strictly while leaving vendored PDF.js untouched.
  const key = 'archive:pdf-to-cbz:' + version + ':';
  const vendorBlocks = [];
  const masked = html.replace(
    /<!-- third-party:(pdfjs-worker\.js|pdfjs\.js) -->\n<script>\n[\s\S]*?<\/script>\n<!-- \/third-party:\1 -->/g,
    match => {
      const token = '__PDFJS_VENDOR_BLOCK_' + vendorBlocks.length + '__';
      vendorBlocks.push(match);
      return token;
    }
  );
  const isolatedMasked = masked.replace(/\blocalStorage\.(getItem|setItem|removeItem)\(/g,
    (_, method) => "localStorage." + method + "('" + key + "' + ");
  if (/\blocalStorage\b|sessionStorage|indexedDB|document\.cookie|caches\.|navigator\.storage/.test(
      masked.replace(/\blocalStorage\.(getItem|setItem|removeItem)\(/g, '')))
    throw Error('Review storage isolation for ' + version);

  let isolated = isolatedMasked;
  vendorBlocks.forEach((block, i) => {
    isolated = isolated.replace('__PDFJS_VENDOR_BLOCK_' + i + '__', () => block);
  });

  const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data: blob:; base-uri 'none'; form-action 'none'";
  return isolated.replace('<head>', '<head>\n  <meta http-equiv="Content-Security-Policy" content="' + policy + '">')
    .replace('</body>', () => '<script>\n(' + enableDownload.toString().replaceAll('\r\n', '\n') + ')();\n</script>\n</body>');
}

export function archiveRelease(commit) {
  if (!/^[0-9a-f]{40}$/.test(commit)) throw Error('Expected full published commit ID');
  const source = file => git('show', commit + ':' + file).replaceAll('\r\n', '\n');
  const version = source('version.js').trim().match(/^const RELEASE = '(v\d{3,})';$/)?.[1];
  if (!version) throw Error('Unrecognized release at ' + commit);
  if (blocked().includes(version)) return [];
  const rows = JSON.parse(read(index));
  const file = 'history/' + version + '.html';
  const prior = rows.find(row => row.version === version);
  const date = git('show', '-s', '--format=%cs', commit).trim();
  const html = fixedHTML(source('offline.html'), version, source('LICENSE'));
  if (prior) {
    if (prior.commit !== commit || prior.date !== date || !existsSync(file) || read(file) !== html)
      throw Error('Conflicting or missing archive ' + version);
    return [];
  }
  if (existsSync(file) && read(file) !== html) throw Error('Refusing to overwrite ' + file);
  rows.push({ version, date, commit });
  rows.sort((a, b) => Number(b.version.slice(1)) - Number(a.version.slice(1)));
  writeFileSync(file, html);
  writeFileSync(index, JSON.stringify(rows, null, 2) + '\n');
  return [index, file];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const commit of process.argv.slice(2)) {
    if (!/^[0-9a-f]{40}$/.test(commit)) throw Error('Expected full published commit ID');
    git('merge-base', '--is-ancestor', commit, 'origin/main');
    console.log(commit, archiveRelease(commit));
  }
}
