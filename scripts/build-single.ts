/**
 * Builds the game into ONE self-contained HTML file you can send to a friend:
 * no install, no server, just open it in a browser (Chrome, Edge, Firefox).
 *
 *   npm run build:single
 *   -> dist-single/uzy-stihiy.html      full page, open by double-click
 *   -> dist-single/artifact.html        same game as a page fragment (for hosting)
 */
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from 'vite';

const root = resolve('.');
const out = join(root, 'dist-single');
const tmp = join(out, 'tmp');

await build({
  root,
  logLevel: 'warn',
  define: { __NET_ENABLED__: 'false' },
  build: {
    outDir: tmp,
    emptyOutDir: true,
    sourcemap: false,
    modulePreload: false,
    cssCodeSplit: false,
    assetsInlineLimit: 1e9,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});

const html = readFileSync(join(tmp, 'index.html'), 'utf8');
const assets = join(tmp, 'assets');
const files = readdirSync(assets);
const jsFiles = files.filter((f) => f.endsWith('.js'));
const cssFiles = files.filter((f) => f.endsWith('.css'));
if (jsFiles.length !== 1 || cssFiles.length !== 1) throw new Error(`Expected one JS and one CSS file, got ${files.join(', ')}`);
// "</script" inside the bundle would close the inline tag early.
const js = readFileSync(join(assets, jsFiles[0]), 'utf8').replace(/<\/script/gi, '<\\/script');
const css = readFileSync(join(assets, cssFiles[0]), 'utf8');

const scriptTag = /<script type="module"[^>]*src="[^"]+"><\/script>\s*/;
const cssTag = /<link rel="stylesheet"[^>]*href="\.\/assets\/[^"]+\.css">\s*/;
if (!scriptTag.test(html) || !cssTag.test(html)) throw new Error('Could not find asset tags in built index.html');

const full = html
  .replace(cssTag, () => `<style>\n${css}\n</style>\n`)
  .replace(scriptTag, '')
  .replace('</body>', () => `<script type="module">\n${js}\n</script>\n</body>`);

// Fragment for hosts that add their own <html>/<head>/<body> skeleton.
const title = html.match(/<title>[^<]*<\/title>/)![0];
const fontLinks = (html.match(/<link[^>]*https:\/\/fonts\.[^>]*>/g) ?? []).join("\n");
const body = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>')).replace(scriptTag, '').trim();
const fragment = `${title}\n<meta name="description" content="2D-рогалик в реальном времени про стихийных существ и тренера-бота.">\n${fontLinks}\n<style>\n${css}\n</style>\n${body}\n<script type="module">\n${js}\n</script>\n`;

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'uzy-stihiy.html'), full);
writeFileSync(join(out, 'artifact.html'), fragment);
rmSync(tmp, { recursive: true, force: true });
const kb = (s: string) => `${Math.round(Buffer.byteLength(s) / 1024)} KB`;
console.log(`dist-single/uzy-stihiy.html  ${kb(full)}`);
console.log(`dist-single/artifact.html    ${kb(fragment)}`);
