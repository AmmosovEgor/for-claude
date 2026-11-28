/**
 * Play over a local network (no internet needed):
 *   npm run lan
 * Starts the game page and the match server on this computer and prints the
 * address the other computer should open.
 */
import { networkInterfaces } from 'node:os';
import { createServer } from 'vite';

const PORT = 5173;

const vite = await createServer({ server: { host: true, port: PORT, strictPort: false } });
await vite.listen();
await import('../server/index');

const port = vite.config.server.port ?? PORT;
const ips = Object.values(networkInterfaces())
  .flat()
  .filter((i): i is NonNullable<typeof i> => !!i && i.family === 'IPv4' && !i.internal)
  .map((i) => i.address);

console.log('\n  Узы Стихий: игра по локальной сети');
console.log('  ─────────────────────────────────');
if (ips.length) {
  console.log('  Откройте на обоих компьютерах:');
  for (const ip of ips) console.log(`    http://${ip}:${port}`);
} else {
  console.log(`  Сеть не найдена. Локально: http://localhost:${port}`);
}
console.log('  Затем: «Игра с другом» → «По локальной сети» → «Подключиться» → «Готов к бою».');
console.log('  Если Windows спросит про брандмауэр, разрешите доступ в частной сети.');
console.log('  Остановить: Ctrl+C\n');
