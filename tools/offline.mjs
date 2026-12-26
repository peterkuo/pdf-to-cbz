import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const read = file => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const VENDOR_FILES = new Set(['pdfjs-worker.js', 'pdfjs.js']);

// Package the original markup with vendored PDF.js marked clearly for integrity checks.
export function offlineHTML() {
  const source = read('index.html');
  const scriptList = [...source.matchAll(/<script defer src="\.\/([^"]+)"><\/script>/g)]
    .map(match => match[1])
    .filter(file => !['site.js', 'download.js', 'versions.js'].includes(file));

  const scripts = scriptList.map(file => {
    const code = read(file);
    if (/<\/script/i.test(code)) throw Error('Unsafe inline script in ' + file);
    if (VENDOR_FILES.has(file)) {
      return '<!-- third-party:' + file + ' -->\n<script>\n' + code + '</script>\n<!-- /third-party:' + file + ' -->';
    }
    return '<script>\n' + code + '</script>';
  });

  const notice = read('LICENSE').trimEnd().replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  const thirdParty = read('THIRD_PARTY.txt').trimEnd().replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  return source
    .replace(/<!-- web:head -->[\s\S]*?<!-- \/web:head -->/, () =>
      '<meta name="robots" content="noindex">\n  <style>\n' + read('style.css') + '</style>')
    .replace(/ *<!-- web:install -->[\s\S]*?<!-- \/web:install -->\n/, '    <p data-text="fixedVersion"></p>\n')
    .replace(/<a href="\.\/LICENSE" dir="ltr">([^<]+)<\/a>/, (_, label) =>
      '<details dir="ltr" lang="en"><summary>' + label + '</summary><pre>' + notice + '</pre></details>\n' +
      '        <details dir="ltr" lang="en"><summary>PDF.js · Apache-2.0</summary><pre>' + thirdParty + '</pre></details>')
    .replace('</body>', () => scripts.join('\n') + '\n</body>');
}

export function buildOffline() {
  writeFileSync('offline.html', offlineHTML());
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) buildOffline();
