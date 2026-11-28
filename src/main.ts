import { App } from './game/app';
import type { RunState } from './run/types';
import { initTooltips } from './ui/dom';

initTooltips();
const app = new App();
// Handy for debugging in the console.
(window as unknown as { app: App }).app = app;

// When the page is hosted as a Claude artifact, an update of the page can be
// delivered to open tabs; hand the current run over so nobody loses progress.
type Hot = { snapshot?: (fn: () => unknown) => void; ready?: (fn: (d: unknown) => void) => void; data?: unknown };
const hot = (window as unknown as { claude?: { hot?: Hot } }).claude?.hot;
const boot = (data: unknown) => {
  const run = (data as { run?: RunState } | null)?.run ?? null;
  app.start(run);
};
try {
  hot?.snapshot?.(() => ({ run: app.run && app.run.status === 'active' ? app.run : null }));
} catch {
  /* not hosted, or the hook is unavailable */
}
if (hot?.ready) hot.ready(boot);
else boot(hot?.data ?? null);
