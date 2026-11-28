/**
 * Builds "play over a home network" programs that start with a double click:
 *   npm run build:lan            (all platforms)
 *   npm run build:lan -- windows (just one)
 * -> dist-lan/*.zip for Windows, macOS (Apple Silicon and Intel) and Linux.
 * Uses Bun to pack the runtime, the match server and the game into one file.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const BUN = 'bun@1.4.4';
const root = resolve('.');
const out = join(root, 'dist-lan');
if (!existsSync(join(root, 'dist-single', 'uzy-stihiy.html'))) throw new Error('Run `npm run build:single` first');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const only = process.argv.slice(2);
const targets = [
  { target: 'bun-windows-x64', dir: 'uzy-stihiy-windows', file: 'Uzy-Stihiy-LAN.exe' },
  { target: 'bun-darwin-arm64', dir: 'uzy-stihiy-mac-apple-silicon', file: 'uzy-stihiy-lan' },
  { target: 'bun-darwin-x64', dir: 'uzy-stihiy-mac-intel', file: 'uzy-stihiy-lan' },
  { target: 'bun-linux-x64', dir: 'uzy-stihiy-linux', file: 'uzy-stihiy-lan' },
].filter((t) => !only.length || only.some((o) => t.target.includes(o)));

for (const t of targets) {
  const dir = join(out, t.dir);
  mkdirSync(dir, { recursive: true });
  const exe = join(dir, t.file);
  console.log(`→ ${t.target}`);
  execFileSync('npx', ['--yes', BUN, 'build', 'server/lan-app.ts', '--compile', '--minify', `--target=${t.target}`, '--outfile', exe], { stdio: 'inherit', cwd: root });
  execFileSync('zip', ['-rq9', `${t.dir}.zip`, t.dir], { cwd: out });
  console.log(`  ${t.dir}.zip  ${(statSync(join(out, `${t.dir}.zip`)).size / 1e6).toFixed(1)} MB`);
}
