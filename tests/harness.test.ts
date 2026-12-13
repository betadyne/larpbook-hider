import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

describe('Phase 1 test harness', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('provides WxtVitest fakeBrowser storage', async () => {
    await fakeBrowser.storage.local.set({ probe: 'ok' });
    const stored = await fakeBrowser.storage.local.get('probe');
    expect(stored.probe).toBe('ok');
  });

  it('provides happy-dom document environment', () => {
    const el = document.createElement('div');
    el.textContent = 'Larpbook Hider';
    expect(el.textContent).toBe('Larpbook Hider');
  });
});
