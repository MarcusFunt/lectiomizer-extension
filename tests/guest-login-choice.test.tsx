// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ sendMessage: vi.fn(), create: vi.fn().mockResolvedValue({ incognito: true }) }));
vi.mock('@/lib/settings', () => ({ useSettings: () => ({ update: vi.fn() }) }));
vi.mock('@/lib/platform', () => ({ isMobile: false, platformHost: () => null }));
vi.mock('@/lib/storage', () => ({
  isExtension: true,
  extApi: {
    runtime: { getManifest: () => ({ incognito: 'split' }), getURL: (name: string) => 'chrome-extension://fake/' + name, sendMessage: mocks.sendMessage },
    extension: { isAllowedIncognitoAccess: async () => true },
    windows: { create: mocks.create },
  },
}));
import { LoginGate } from '@/app/Onboarding';

describe('the guest choice on login', () => {
  it('disables the normal login before opening a separate incognito window', async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const target = document.createElement('div');
    document.body.append(target);
    const root = createRoot(target);
    try {
      await act(async () => root.render(<LoginGate school={{ id: '123', name: 'Test school' }} onCheck={vi.fn()} />));
      const checkbox = target.querySelector<HTMLInputElement>('input[type=checkbox]')!;
      const normal = [...target.querySelectorAll('button')].find((b) => b.textContent?.includes('Ja, log ind igen'))!;
      expect(checkbox.checked).toBe(true);
      expect(normal.disabled).toBe(false);
      await act(async () => checkbox.click());
      expect(normal.disabled).toBe(true);
      normal.click();
      expect(mocks.sendMessage).not.toHaveBeenCalled();
      const guest = [...target.querySelectorAll('button')].find((b) => b.textContent?.includes('Fortsæt som gæst'))!;
      await act(async () => guest.click());
      expect(mocks.create).toHaveBeenCalledExactlyOnceWith({ incognito: true, url: 'chrome-extension://fake/guest.html', focused: true });
      expect(mocks.sendMessage).not.toHaveBeenCalled();
    } finally {
      await act(async () => root.unmount());
      target.remove();
    }
  });
});
