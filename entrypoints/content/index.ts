import './style.css';

export default defineContentScript({
  matches: ['*://www.facebook.com/*', '*://web.facebook.com/*'],
  runAt: 'document_idle',
  main() {
    // Phase 4 wires the DOM observer, matcher, and live storage listeners.
  },
});
