// Cloudflare Turnstile for votes. The extension shows website/verify.html in a frame,
// gets a Turnstile token and trades it here (POST /v1/session) for a session that is
// valid for SESSION_MS. Each session may vote as only a couple of students, so making
// up elev-ids means solving Turnstile again for every few of them.
// Nothing is stored: the session is signed with the PEPPER and checked by its signature.
import { hmac, safeEqual } from './keys.ts';

export const SESSION_HEADER = 'X-Lectiomizer-Session';
export const SESSION_MS = 60 * 60_000;
/** The action set on the widget in website/verify.html. */
export const TURNSTILE_ACTION = 'vote';
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** off: no Turnstile. optional: a session is checked when sent (for testing and old extensions). required: no vote without one. */
export type TurnstileMode = 'off' | 'optional' | 'required' | 'unavailable';
export const turnstileMode = (value: string | undefined, secret: string | undefined): TurnstileMode =>
  value === 'required' ? (secret?.trim() ? 'required' : 'unavailable')
    : value === 'optional' && secret?.trim() ? 'optional' : 'off';

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function makeSession(pepper: string, now = Date.now()) {
  const expiresAt = now + SESSION_MS;
  const nonce = base64url(crypto.getRandomValues(new Uint8Array(16)));
  return { session: `${expiresAt}.${nonce}.${await hmac(pepper, `session:${expiresAt}:${nonce}`)}`, expiresAt };
}

/** The session's nonce (its id for the per-session limits), or null when it is malformed, forged or expired. */
export async function checkSession(pepper: string, value: string, now = Date.now()): Promise<string | null> {
  const parts = value.split('.');
  if (parts.length !== 3) return null;
  const [exp, nonce, mac] = parts as [string, string, string];
  if (!/^\d{13}$/.test(exp) || !/^[A-Za-z0-9_-]{22}$/.test(nonce)) return null;
  const expiresAt = Number(exp);
  if (expiresAt <= now || expiresAt > now + SESSION_MS) return null;
  return safeEqual(mac, await hmac(pepper, `session:${expiresAt}:${nonce}`)) ? nonce : null;
}

/** Asks Cloudflare whether the token is real, unused, from our page and for voting. */
export async function verifyTurnstile(secret: string, token: string, ip: string | null, hostname: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  const form = new FormData();
  form.set('secret', secret);
  form.set('response', token);
  if (ip) form.set('remoteip', ip);
  const response = await fetcher(SITEVERIFY, { method: 'POST', body: form });
  if (!response.ok) return false;
  const result = (await response.json().catch(() => null)) as { success?: unknown; hostname?: unknown; action?: unknown } | null;
  return result?.success === true && result.hostname === hostname && result.action === TURNSTILE_ACTION;
}
