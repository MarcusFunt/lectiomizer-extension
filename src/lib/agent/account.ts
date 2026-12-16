// Chat settings, the account state the UI shows (Sign in with ChatGPT or the
// student's own API key), and saved conversations. Tokens and the API key are
// not here: only the background reads them (session.ts, api-key.ts). Shared
// by the background, the app and the settings page.
import { extApi, getItem, isExtension, itemKeys, removeItems, setItem } from '../storage';

export const USAGE_URL = 'https://chatgpt.com/settings/usage';
/** Hosts the sign-in and the Responses API need, asked for when the student connects. */
export const CHAT_ORIGINS = ['https://auth.openai.com/*', 'https://api.openai.com/*'];
/** Firefox's built-in data consent: Lectio content goes to OpenAI. */
// websiteContent is a required permission (granted at install), so only this one is requested.
export const CHAT_DATA = ['personalCommunications'];

export interface Model {
  slug: string;
  name: string;
  /** Takes images; undefined when the provider doesn't say (only OpenRouter does). */
  images?: boolean;
}

export type ChatMode = 'chatgpt' | 'key';

export interface ChatAccount {
  /** Which way the assistant answers: Sign in with ChatGPT, or the student's own API key. */
  mode: ChatMode;
  connected: boolean;
  email: string;
  planEnabled: boolean;
  models: Model[];
  modelsAt: number;
  model: string;
  effort: '' | 'low' | 'medium' | 'high';
  /** Asked to sign in again (tokens expired or revoked). */
  reconnect: boolean;
  message: string;
  pending: boolean;
  // Own API key (Chat Completions). The key itself is in api-key.ts's storage.
  keyProvider: string;
  keyBaseUrl: string;
  /** A key (or a keyless local server) is saved. */
  keySaved: boolean;
  /** The key's last characters, for the settings page. */
  keyHint: string;
  keyModels: Model[];
  keyModelsAt: number;
  /** The model id; may be one the provider didn't list (typed by the student). */
  keyModel: string;
  keyMessage: string;
}

export const ACCOUNT_KEY = 'chatAccount';
export const ACCOUNT_DEFAULTS: ChatAccount = {
  mode: 'chatgpt', connected: false, email: '', planEnabled: false, models: [], modelsAt: 0, model: '', effort: '', reconnect: false, message: '', pending: false,
  keyProvider: '', keyBaseUrl: '', keySaved: false, keyHint: '', keyModels: [], keyModelsAt: 0, keyModel: '', keyMessage: '',
};

export const loadAccount = async (): Promise<ChatAccount> => ({ ...ACCOUNT_DEFAULTS, ...(await getItem<Partial<ChatAccount>>(ACCOUNT_KEY, {})) });
export async function saveAccount(patch: Partial<ChatAccount>): Promise<ChatAccount> {
  const next = { ...(await loadAccount()), ...patch };
  await setItem(ACCOUNT_KEY, next);
  return next;
}

export const EFFORTS = [
  { value: '', label: 'Standard' },
  { value: 'low', label: 'Hurtig' },
  { value: 'high', label: 'Grundig' },
] as const;

/**
 * The model the student picked, if the plan still offers it, else the plan's
 * first. With an own key, a typed model counts even if the provider didn't list it.
 */
export function modelOf(account: ChatAccount): Model | null {
  if (account.mode === 'key') {
    const typed = account.keyModel.trim();
    return account.keyModels.find((m) => m.slug === typed) || (typed ? { slug: typed, name: typed } : account.keyModels[0] || null);
  }
  return account.models.find((m) => m.slug === account.model) || account.models[0] || null;
}

/** The assistant can answer: signed in with plan access, or a key is saved. */
export const chatReady = (account: ChatAccount) => (account.mode === 'key' ? account.keySaved : account.connected && account.planEnabled);

/** Host permissions (and Firefox data consent). Must run in a click handler. */
export async function requestChatPermissions(): Promise<boolean> {
  if (!isExtension) return true;
  try {
    return await extApi.permissions.request({ origins: CHAT_ORIGINS, data_collection: CHAT_DATA });
  } catch {
    // Chrome, and Firefox without built-in data consent, don't know data_collection.
    try {
      return await extApi.permissions.request({ origins: CHAT_ORIGINS });
    } catch {
      return false;
    }
  }
}

/**
 * The provider's host (a pattern like https://openrouter.ai/*) and Firefox
 * data consent. Must be the first await in a click handler: Firefox drops the
 * user gesture after any other await.
 */
export async function requestKeyPermissions(origin: string): Promise<boolean> {
  if (!isExtension) return true;
  try {
    return await extApi.permissions.request({ origins: [origin], data_collection: CHAT_DATA });
  } catch {
    // Chrome, and Firefox without built-in data consent, don't know data_collection.
    try {
      return await extApi.permissions.request({ origins: [origin] });
    } catch {
      return false;
    }
  }
}

export async function hasChatPermissions(): Promise<boolean> {
  if (!isExtension) return true;
  try {
    return await extApi.permissions.contains({ origins: CHAT_ORIGINS, data_collection: CHAT_DATA });
  } catch {
    try {
      return await extApi.permissions.contains({ origins: CHAT_ORIGINS });
    } catch {
      return true;
    }
  }
}

// ------------------------------------------------------------ conversations
// Conversations keep what the student and the assistant wrote and which
// Lectio pages and documents were read, never their contents.

export interface ToolPart {
  type: 'tool';
  name: string;
  label: string;
  href: string | null;
  status: 'running' | 'done' | 'error';
}
export interface TextPart {
  type: 'text' | 'notice';
  text: string;
  phase?: string | null;
}
export type Part = ToolPart | TextPart;

export interface UserTurn {
  role: 'user';
  text: string;
  /** Small previews (data URLs) of images the student attached; the full images aren't saved. */
  images?: string[];
  /** Storage keys of bigger copies for the big view (saveImages), in the order of `images`; '' when not saved. Old ones get pruned. */
  imageKeys?: string[];
}
export interface AssistantTurn {
  role: 'assistant';
  parts: Part[];
  stopped?: boolean;
  error?: string;
  errorInfo?: string;
  limit?: boolean;
  retry?: boolean;
}
export type Turn = UserTurn | AssistantTurn;

export interface Conversation {
  id: string;
  title: string;
  created: number;
  updated: number;
  turns: Turn[];
}

export const CONVERSATIONS_KEY = 'chatConversations';
const KEEP = 30;

export const loadConversations = () => getItem<Conversation[]>(CONVERSATIONS_KEY, []);

export async function saveConversation(conversation: Conversation) {
  const list = (await loadConversations()).filter((c) => c.id !== conversation.id);
  list.unshift(conversation);
  await setItem(CONVERSATIONS_KEY, list.slice(0, KEEP));
  await removeImages(list.slice(KEEP).map((c) => c.id));
}

export async function deleteConversation(id: string) {
  await setItem(CONVERSATIONS_KEY, (await loadConversations()).filter((c) => c.id !== id));
  await removeImages([id]);
}

export async function deleteConversations() {
  await setItem<Conversation[]>(CONVERSATIONS_KEY, []);
  await removeItems(await itemKeys(IMAGE_PREFIX));
}

// Bigger copies of attached images, one storage key each, so the list of
// conversations stays small. Only the newest are kept, within a byte budget:
// Chrome gives an extension 10 MB in all, shared with the login, the offline
// pages and the rest. Pruned ones fall back to the preview. A key carries its
// time and size: chatImage:<conversation>:<time>-<n>-<bytes>.
const IMAGE_PREFIX = 'chatImage:';
const IMAGE_BUDGET = 3 * 1024 * 1024;
const imageTime = (key: string) => Number(key.split(':')[2]?.split('-')[0]) || 0;
const imageBytes = (key: string) => Number(key.split(':')[2]?.split('-')[2]) || 300_000;
const ofConversation = (key: string, id: string) => key.startsWith(`${IMAGE_PREFIX}${id}:`);

async function removeImages(ids: string[]) {
  if (!ids.length) return;
  const keys = await itemKeys(IMAGE_PREFIX);
  await removeItems(keys.filter((k) => ids.some((id) => ofConversation(k, id))));
}

/** Saves the images and returns a key for each, in order; '' for one that isn't saved (too big, or no room). */
export async function saveImages(conversationId: string, images: string[]): Promise<string[]> {
  const time = Date.now();
  const keys = images.map((image, i) => (image.length <= IMAGE_BUDGET ? `${IMAGE_PREFIX}${conversationId}:${time}-${i}-${image.length}` : ''));
  const saving = keys.filter(Boolean);
  if (!saving.length) return keys;
  // Newest first; keep what fits beside the new ones.
  const old = (await itemKeys(IMAGE_PREFIX)).sort((a, b) => imageTime(b) - imageTime(a));
  let room = IMAGE_BUDGET - saving.reduce((sum, key) => sum + imageBytes(key), 0);
  await removeItems(old.filter((key) => (room -= imageBytes(key)) < 0));
  try {
    for (let i = 0; i < keys.length; i++) if (keys[i]) await setItem(keys[i], images[i]);
    return keys;
  } catch {
    await removeItems(saving);
    return images.map(() => '');
  }
}

/**
 * Storage is full: drops the big copies of other conversations, or with
 * `all`, this one's too (the previews in the conversation stay).
 */
export async function freeImageSpace(keepId: string, all = false) {
  await removeItems((await itemKeys(IMAGE_PREFIX)).filter((k) => all || !ofConversation(k, keepId)));
}

export const loadImage = (key: string) => getItem<string | null>(key, null);
