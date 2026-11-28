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

/** Build once and inline JS/CSS; `net` toggles the "play with a friend" menu. */
async function buildInlined(net: boolean) {
  await build({
    root,
    logLevel: 'warn',
    define: { __NET_ENABLED__: String(net) },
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
  return { html, js, css };
}

const scriptTag = /<script type="module"[^>]*src="[^"]+"><\/script>\s*/;
const cssTag = /<link rel="stylesheet"[^>]*href="\.\/assets\/[^"]+\.css">\s*/;

// Full page with online play: for Vercel / any static host, or to send as a file.
const withNet = await buildInlined(true);
if (!scriptTag.test(withNet.html) || !cssTag.test(withNet.html)) throw new Error('Could not find asset tags in built index.html');
const full = withNet.html
  .replace(cssTag, () => `<style>\n${withNet.css}\n</style>\n`)
  .replace(scriptTag, '')
  .replace('</body>', () => `<script type="module">\n${withNet.js}\n</script>\n</body>`);

// Fragment for hosts that add their own <html>/<head>/<body> skeleton and block WebRTC (no online play).
const noNet = await buildInlined(false);
const html = noNet.html;
const title = html.match(/<title>[^<]*<\/title>/)![0];
const fontLinks = (html.match(/<link[^>]*https:\/\/fonts\.[^>]*>/g) ?? []).join("\n");
const body = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>')).replace(scriptTag, '').trim();
const fragment = `${title}\n<meta name="description" content="2D-рогалик в реальном времени про стихийных существ и тренера-бота.">\n${fontLinks}\n<style>\n${noNet.css}\n</style>\n${body}\n<script type="module">\n${noNet.js}\n</script>\n`;

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'uzy-stihiy.html'), full);
writeFileSync(join(out, 'artifact.html'), fragment);
rmSync(tmp, { recursive: true, force: true });
const kb = (s: string) => `${Math.round(Buffer.byteLength(s) / 1024)} KB`;
console.log(`dist-single/uzy-stihiy.html  ${kb(full)}`);
console.log(`dist-single/artifact.html    ${kb(fragment)}`);
