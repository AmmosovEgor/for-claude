import { App } from './game/app';
import { initTooltips } from './ui/dom';

initTooltips();
const app = new App();
app.start();
// Handy for debugging in the console.
(window as unknown as { app: App }).app = app;
