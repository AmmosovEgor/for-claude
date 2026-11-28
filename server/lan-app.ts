/**
 * "Узы Стихий — игра по сети": a double-click program for playing over a home
 * network. It serves the game page and the match server on one port, opens
 * the browser, and shows the address to give a friend. The friend only opens
 * that address in a browser.
 *
 * Built with Bun into standalone executables: `npm run build:lan`.
 */
import { exec } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { networkInterfaces } from 'node:os';
import { WebSocketServer } from 'ws';
// The whole game as one HTML file (built by `npm run build:single`).
import page from '../dist-single/uzy-stihiy.html' with { type: 'text' };
import { attachMatchServer } from './matchServer';

const FIRST_PORT = 8787;

function lanAddresses(port: number): string[] {
  const out: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const i of list ?? []) {
      if (i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.')) out.push(`http://${i.address}:${port}`);
    }
  }
  // Home networks first.
  return out.sort((a, b) => Number(!a.includes('://192.168.')) - Number(!b.includes('://192.168.')));
}

function listen(server: Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const onErr = (e: NodeJS.ErrnoException) => {
      server.off('error', onErr);
      if (e.code === 'EADDRINUSE' && port < FIRST_PORT + 20) resolve(listen(server, port + 1));
      else reject(e);
    };
    server.once('error', onErr);
    server.listen(port, '0.0.0.0', () => {
      server.off('error', onErr);
      resolve(port);
    });
  });
}

function openBrowser(url: string) {
  const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
  exec(cmd, () => {});
}

let addresses: string[] = [];
const server = createServer((req, res) => {
  const path = (req.url ?? '/').split('?')[0];
  if (path === '/' || path === '/index.html') {
    // Tell the page it is served by this program: the lobby then offers local play and the friend's address.
    const flag = `<script>window.__LAN__=${JSON.stringify({ addresses })};</script>`;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end((page as string).replace('<head>', `<head>${flag}`));
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

const port = await listen(server, FIRST_PORT);
addresses = lanAddresses(port);
const wss = new WebSocketServer({ server });
attachMatchServer(wss, (s) => console.log(`  ${new Date().toTimeString().slice(0, 8)} ${s}`));

console.log('');
console.log('  УЗЫ СТИХИЙ — игра по локальной сети');
console.log('  ====================================');
console.log('');
console.log('  Игра открыта в браузере. Если нет, откройте сами:');
console.log(`      http://localhost:${port}`);
console.log('');
if (addresses.length) {
  console.log('  Другу (в той же сети) откройте в браузере:');
  for (const a of addresses) console.log(`      ${a}`);
} else {
  console.log('  Сеть не найдена: подключите компьютер к Wi-Fi или кабелю.');
}
console.log('');
console.log('  Дальше у обоих: «Игра с другом» → «Подключиться» → «Готов к бою».');
console.log('  Если Windows спросит про брандмауэр, разрешите доступ в частной сети.');
console.log('  Чтобы выключить игру, закройте это окно.');
console.log('');
openBrowser(`http://localhost:${port}`);
