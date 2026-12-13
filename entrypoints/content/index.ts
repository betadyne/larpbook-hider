import './style.css';
import { startContentEngine } from '../../lib/dom/engine';

export default defineContentScript({
  matches: ['*://www.facebook.com/*', '*://web.facebook.com/*'],
  runAt: 'document_idle',
  main(ctx) {
    void startContentEngine(ctx);
  },
});
