// Cloudflare Turnstile before a vote. Turnstile only runs on a real web page, so the verify
// page lives on the votes server (website/verify.html) and is shown here in a frame. It is
// invisible unless Cloudflare wants a click; then a small card slides up in the corner.
import { VOTES_API } from './votes-host';

const FRAME = `${VOTES_API}/verify`;
const MESSAGE = 'lectiomizer-turnstile';
const STYLE_ID = 'lz-turnstile-style';

type FrameMessage = { type: typeof MESSAGE; token?: string; interactive?: boolean; error?: boolean };

// The app's own tokens (src/styles/app.css), with fallbacks for pages without them.
const CSS = `
.lz-ts {
  position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;
  width: 332px; max-width: calc(100vw - 32px); box-sizing: border-box;
  padding: 16px; border-radius: var(--radius-xl, 16px);
  background: var(--color-surface, #fff); color: var(--color-fg, #131b26);
  border: 1px solid var(--color-border, #d6e1ed);
  box-shadow: var(--shadow-pop, 0 12px 32px -8px rgba(0,0,0,.18), 0 2px 6px rgba(0,0,0,.06));
  font: 14px/1.45 var(--font-sans, system-ui, sans-serif);
  opacity: 0; transform: translateY(12px) scale(.98); pointer-events: none;
  transition: opacity .2s ease-out, transform .25s cubic-bezier(.2,.9,.3,1.2);
}
.lz-ts[data-open] { opacity: 1; transform: none; pointer-events: auto; }
.lz-ts-head { display: flex; gap: 12px; align-items: flex-start; margin-bottom: 12px; }
.lz-ts-icon {
  flex: none; display: grid; place-items: center; width: 36px; height: 36px; border-radius: 999px;
  background: var(--color-accent-soft, #dcedff); color: var(--color-accent-soft-fg, #0a4ba0);
}
.lz-ts-title { margin: 0; font-size: 14.5px; font-weight: 600; line-height: 1.3; }
.lz-ts-text { margin: 2px 0 0; font-size: 13px; color: var(--color-fg-muted, #4f5966); }
.lz-ts-close {
  flex: none; margin: -4px -4px 0 auto; width: 28px; height: 28px; border: 0; border-radius: var(--radius-md, 8px);
  display: grid; place-items: center; background: transparent; color: var(--color-fg-subtle, #5f6772); cursor: pointer;
}
.lz-ts-close:hover { background: var(--color-surface-2, #eef4fb); color: var(--color-fg, #131b26); }
.lz-ts-close:focus-visible { outline: 2px solid var(--color-accent, #156cdd); outline-offset: 1px; }
.lz-ts-frame { display: block; border: 0; width: 300px; max-width: 100%; height: 65px; margin: 0 auto; color-scheme: normal; }
@media (prefers-reduced-motion: reduce) { .lz-ts { transition: opacity .15s linear; transform: none; } }
`;

const SHIELD =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg>';
const CLOSE =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

function addStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.append(style);
}

/** A one-use Turnstile token, or an error when it fails, is closed or takes longer than `timeoutMs`. */
export function turnstileToken(timeoutMs = 90_000): Promise<string> {
  return new Promise((resolve, reject) => {
    addStyle();
    // Laid out but hidden (so the widget runs) until Cloudflare asks for a click.
    const card = document.createElement('div');
    card.className = 'lz-ts';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-labelledby', 'lz-ts-title');
    card.setAttribute('aria-hidden', 'true');
    card.innerHTML = `
      <div class="lz-ts-head">
        <span class="lz-ts-icon">${SHIELD}</span>
        <div>
          <p class="lz-ts-title" id="lz-ts-title">Bekræft, at det er dig</p>
          <p class="lz-ts-text">Et hurtigt tjek mod snyd med stemmerne.</p>
        </div>
        <button type="button" class="lz-ts-close" aria-label="Luk">${CLOSE}</button>
      </div>`;
    const frame = document.createElement('iframe');
    frame.className = 'lz-ts-frame';
    // The widget follows the app's light/dark theme.
    frame.src = `${FRAME}?theme=${document.documentElement.classList.contains('dark') ? 'dark' : 'light'}`;
    frame.title = 'Bekræftelse fra Cloudflare';
    card.append(frame);

    const finish = (done: () => void) => {
      clearTimeout(timer);
      removeEventListener('message', onMessage);
      card.removeAttribute('data-open');
      setTimeout(() => card.remove(), 200);
      done();
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow || event.origin !== VOTES_API) return;
      const data = event.data as FrameMessage | null;
      if (data?.type !== MESSAGE) return;
      if (data.interactive) {
        card.setAttribute('data-open', '');
        card.removeAttribute('aria-hidden');
      } else if (typeof data.token === 'string' && data.token) finish(() => resolve(data.token!));
      else if (data.error) finish(() => reject(new Error('Turnstile fejlede')));
    };
    card.querySelector('button')!.addEventListener('click', () => finish(() => reject(new Error('Turnstile: lukket'))));
    const timer = setTimeout(() => finish(() => reject(new Error('Turnstile: tiden løb ud'))), timeoutMs);
    addEventListener('message', onMessage);
    // The page only answers an extension page that says hello first.
    frame.addEventListener('load', () => frame.contentWindow?.postMessage(MESSAGE, VOTES_API));
    document.body.append(card);
  });
}
