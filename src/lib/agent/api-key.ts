// Background side of "Egen API-nøgle": keeps the provider address and key,
// lists the provider's models and hands the credentials to the app's chat.
// Like session.ts's tokens, the key lives under its own storage key that only
// the background reads; the account state (which the UI reads) gets a hint.
// storage.local, never sync: the key stays on this computer. It isn't
// encrypted – anything with access to the browser profile can read it, and
// the settings page says so.
import { loadAccount, saveAccount } from './account';
import { checkBaseUrl, keyHint, listKeyModels, providerOf } from './completions';
import { extApi, accountIsolationEnabled, getItem, setItem, removeItems } from '../storage';

// The extension API; in the phone app the parts used here (storage.local, permissions), see mobile-ext.ts.
const api = () => extApi;

const SECRET = 'chatApiKey';

interface Secret {
  baseUrl: string;
  key: string;
}

const loadSecret = async (): Promise<Secret | null> => accountIsolationEnabled() ? getItem(SECRET, null) : (await api().storage.local.get(SECRET))[SECRET] || null;

async function hasOrigin(origin: string) {
  try {
    return await api().permissions.contains({ origins: [origin] });
  } catch {
    return true;
  }
}

async function fetchModels(secret: Secret) {
  try {
    const keyModels = await listKeyModels({ baseUrl: secret.baseUrl, key: secret.key });
    return { keyModels, keyModelsAt: Date.now(), keyMessage: keyModels.length ? '' : 'Udbyderen sendte ingen modeller. Skriv modellens navn i assistenten.' };
  } catch (error: any) {
    // Some providers don't list models; the student can still type one.
    return { keyModels: [], keyModelsAt: 0, keyMessage: `Kunne ikke hente modellerne: ${error?.message || 'ukendt fejl'} Du kan skrive modellens navn i assistenten.` };
  }
}

/** Saves the address and key (the settings page already asked for the host). An empty key keeps the saved one for the same address. */
export async function saveKey({ baseUrl, key, provider }: { baseUrl?: unknown; key?: unknown; provider?: unknown }) {
  const checked = checkBaseUrl(String(baseUrl || ''));
  if (!checked.ok) return { ok: false, message: checked.message };
  const previous = await loadSecret();
  const typed = String(key || '').trim();
  const secret: Secret = { baseUrl: checked.baseUrl, key: typed || (previous?.baseUrl === checked.baseUrl ? previous.key : '') };
  if (!secret.key && !checked.local) return { ok: false, message: 'Skriv din API-nøgle.' };
  if (!(await hasOrigin(checked.origin))) return { ok: false, message: `Lectiomizer har ikke lov til at kontakte ${checked.host}.` };
  if (accountIsolationEnabled()) await setItem(SECRET, secret);
  else await api().storage.local.set({ [SECRET]: secret });
  const changed = (await loadAccount()).keyBaseUrl !== secret.baseUrl;
  await saveAccount({
    mode: 'key',
    keyProvider: typeof provider === 'string' && provider ? provider : providerOf(secret.baseUrl),
    keyBaseUrl: secret.baseUrl,
    keySaved: true,
    keyHint: keyHint(secret.key),
    ...(changed ? { keyModel: '' } : {}),
    ...(await fetchModels(secret)),
  });
  return { ok: true };
}

/** Forgets the key. Signing out of ChatGPT doesn't touch it, and this doesn't touch ChatGPT. */
export async function removeKey() {
  if (accountIsolationEnabled()) await removeItems([SECRET]);
  else await api().storage.local.remove(SECRET);
  await saveAccount({ keySaved: false, keyHint: '', keyModels: [], keyModelsAt: 0, keyModel: '', keyMessage: '' });
  return { ok: true };
}

export async function refreshKeyModels() {
  const secret = await loadSecret();
  if (!secret) return { ok: false, message: 'Tilføj din API-nøgle under Indstillinger.' };
  const result = await fetchModels(secret);
  // A failed refresh keeps the models we had.
  await saveAccount(result.keyModels.length ? result : { keyMessage: result.keyMessage, keyModelsAt: Date.now() });
  return { ok: !!result.keyModels.length, message: result.keyMessage };
}

/** For the app's chat: { ok, baseUrl, key } or { ok: false, kind, message }. */
export async function keyForApp() {
  const secret = await loadSecret();
  if (!secret || !(await loadAccount()).keySaved) return { ok: false, kind: 'reconnect', message: 'Tilføj din API-nøgle under Indstillinger.' };
  const checked = checkBaseUrl(secret.baseUrl);
  if (!checked.ok) return { ok: false, kind: 'reconnect', message: checked.message };
  if (!(await hasOrigin(checked.origin))) return { ok: false, kind: 'denied', message: `Lectiomizer har ikke lov til at kontakte ${checked.host}. Gem nøglen igen under Indstillinger.` };
  return { ok: true, baseUrl: secret.baseUrl, key: secret.key };
}
