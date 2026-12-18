import { BrowserPlatform } from './platform/browser/BrowserPlatform.js';

const root = document.getElementById('app');
const platform = new BrowserPlatform(root);
platform.start().catch((err) => {
  console.error('[MagicEngine] Fatal startup error:', err);
});
