// "Egen API-nøgle": the assistant against any OpenAI-compatible Chat
// Completions API (OpenAI, OpenRouter, Gemini, Anthropic, Mistral, Groq,
// Ollama …). runTurn keeps its history in Responses format and understands
// Responses events, so this file translates both ways: history → chat
// `messages`, and the chat stream → the same synthetic Responses events that
// agent.ts's responses() yields. Pure functions plus fetch, so it runs in the
// app page and in tests.
import { ChatGPTError, readEvents } from './openai.js';
import { CHAT_SPECS } from './tool-specs.js';
import { retrying } from './agent';
import { http } from '../http';

export interface Provider {
  id: string;
  name: string;
  baseUrl: string;
}

/** Presets for the settings page; "Anden" lets the student type any address. */
export const PROVIDERS: Provider[] = [
  { id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1' },
  { id: 'openrouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1' },
  { id: 'gemini', name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai' },
  { id: 'anthropic', name: 'Anthropic', baseUrl: 'https://api.anthropic.com/v1' },
  { id: 'mistral', name: 'Mistral', baseUrl: 'https://api.mistral.ai/v1' },
  { id: 'groq', name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1' },
  { id: 'ollama', name: 'Ollama (på din computer)', baseUrl: 'http://localhost:11434/v1' },
];
export const CUSTOM_PROVIDER = 'custom';

export const providerOf = (baseUrl: string) => PROVIDERS.find((p) => p.baseUrl === baseUrl)?.id || CUSTOM_PROVIDER;

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);
export const isLocalUrl = (baseUrl: string) => {
  try {
    return LOCAL_HOSTS.has(new URL(baseUrl).hostname);
  } catch {
    return false;
  }
};

export type CheckedUrl = { ok: true; baseUrl: string; origin: string; host: string; local: boolean } | { ok: false; message: string };

/**
 * Validates the address the student typed and returns the base URL and the
 * host permission pattern to ask for. Synchronous, because the settings page
 * must call permissions.request before its first await. Plain http only for
 * this computer: the key would otherwise travel unencrypted, and the
 * extension only declares http for localhost and 127.0.0.1.
 */
export function checkBaseUrl(value: string): CheckedUrl {
  const text = String(value || '').trim();
  if (!text) return { ok: false, message: 'Skriv udbyderens adresse.' };
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { ok: false, message: 'Adressen er ikke gyldig. Den skal starte med https://.' };
  }
  const local = LOCAL_HOSTS.has(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return { ok: false, message: 'Adressen skal starte med https:// (http:// kun for localhost og 127.0.0.1).' };
  if (url.username || url.password) return { ok: false, message: 'Skriv nøglen i nøglefeltet, ikke i adressen.' };
  if (url.search || url.hash) return { ok: false, message: 'Adressen må ikke indeholde ? eller #.' };
  // Students paste the whole endpoint; the base is what comes before it.
  const path = url.pathname.replace(/\/+$/, '').replace(/\/(chat\/completions|models)$/, '');
  // Match patterns ignore the port, so localhost:11434 is covered by http://localhost/*.
  return { ok: true, baseUrl: `${url.origin}${path}`, origin: `${url.protocol}//${url.hostname}/*`, host: url.host, local };
}

/** What the UI may show of a key. */
export const keyHint = (key: string) => (!key ? '' : key.length >= 12 ? `…${key.slice(-4)}` : '••••');

const hostOf = (baseUrl: string) => {
  try {
    return new URL(baseUrl).hostname;
  } catch {
    return '';
  }
};

/** Request headers for a provider. */
export function keyHeaders(baseUrl: string, key: string): Record<string, string> {
  const headers: Record<string, string> = {};
  if (key) headers.Authorization = `Bearer ${key}`;
  if (hostOf(baseUrl) === 'api.anthropic.com' && key) {
    // Anthropic refuses requests with an Origin header (ours: the extension)
    // unless they opt in; its own model list wants x-api-key and a version.
    headers['x-api-key'] = key;
    headers['anthropic-version'] = '2023-06-01';
    headers['anthropic-dangerous-direct-browser-access'] = 'true';
  }
  return headers;
}

// ------------------------------------------------------------------ errors

// The error object in whatever shape a provider sends it: OpenAI-style
// { error: { message, code } }, Gemini's [{ error }], Ollama's { error: "…" },
// or a bare { message } / { detail }.
function findError(body: any): { message: string; code: string } {
  const root = Array.isArray(body) ? body[0] : body;
  const error = root?.error ?? root;
  if (typeof error === 'string') return { message: error, code: '' };
  const raw = error?.message ?? root?.message ?? root?.detail ?? '';
  const message = typeof raw === 'string' ? raw : raw ? JSON.stringify(raw) : '';
  return { message, code: String(error?.code ?? error?.type ?? error?.status ?? '') };
}

/** Maps a failed request (HTTP status, parsed body) to an error the chat can show. Provider-neutral wording. */
export function completionsError(status: number, body: any = {}) {
  const { message: raw, code } = findError(body);
  const detail = raw.slice(0, 300);
  const said = detail ? ` Udbyderen svarede: ${detail}` : '';
  // A stream error carries no HTTP status, sometimes a numeric code instead.
  const effective = status || (/^\d{3}$/.test(code) ? Number(code) : 0);
  const [kind, message] =
    effective === 401 || effective === 403 ? ['denied', `API-nøglen blev afvist. Tjek nøglen og adressen under Indstillinger.${said}`]
    : effective === 429 ? ['limit', `Udbyderen afviste forespørgslen: for mange forespørgsler, eller der er ikke flere penge på kontoen.${said}`]
    : effective >= 500 ? ['retry', 'Udbyderen er ikke tilgængelig lige nu. Prøv igen om lidt.']
    : effective === 404 ? ['other', `Udbyderen kender ikke modellen eller adressen.${said}`]
    : effective === 400 || effective === 422 ? ['unsupported', `Udbyderen kunne ikke bruge forespørgslen.${said}`]
    : ['other', detail ? `Udbyderen svarede: ${detail}` : `Udbyderen svarede ${effective || 'med en fejl'} uden forklaring.`];
  return new ChatGPTError(message, { kind, status: effective, code: /^\d{3}$/.test(code) ? '' : code, detail });
}

async function failedResponse(response: Response) {
  const text = await response.text().catch(() => '');
  let body: any = {};
  try {
    body = JSON.parse(text);
  } catch {
    body = { detail: text.slice(0, 200) };
  }
  const error = completionsError(response.status, body);
  (error as any).requestId = response.headers?.get?.('x-request-id') || '';
  return error;
}

const unreachable = (baseUrl: string) =>
  new ChatGPTError(
    isLocalUrl(baseUrl)
      ? `Kunne ikke nå ${new URL(baseUrl).host}. Kører serveren (fx Ollama) på din computer?`
      : `Kunne ikke nå ${hostOf(baseUrl) || 'udbyderen'}. Tjek adressen og din forbindelse.`,
    { kind: 'retry' },
  );

// ------------------------------------------------------------------ models

// Models on api.openai.com that can't chat (or can't use tools).
const NOT_CHAT = /embed|tts|whisper|dall-e|moderation|image|audio|realtime|transcribe|search|davinci|babbage|sora|computer-use/i;

/** A /models response → models to pick from: newest first where the provider says when. */
export function modelsFrom(baseUrl: string, body: any): Array<{ slug: string; name: string; images?: boolean }> {
  const list: any[] = Array.isArray(body?.data) ? body.data : Array.isArray(body?.models) ? body.models : Array.isArray(body) ? body : [];
  const openai = hostOf(baseUrl) === 'api.openai.com';
  return list
    .map((m) => {
      // OpenRouter lists what each model takes.
      const modalities = m?.architecture?.input_modalities;
      return { id: String(m?.id ?? m?.name ?? ''), name: String(m?.display_name || m?.name || m?.id || ''), created: Number(m?.created) || 0, images: Array.isArray(modalities) ? modalities.includes('image') : undefined };
    })
    // Embedding models can't chat anywhere; the rest of the list is only known for OpenAI.
    .filter((m) => m.id && !/embed/i.test(m.id) && !(openai && NOT_CHAT.test(m.id)))
    .sort((a, b) => b.created - a.created)
    .map((m) => ({ slug: m.id, name: m.name.replace(/^models\//, ''), ...(m.images === undefined ? {} : { images: m.images }) }));
}

export async function listKeyModels({ fetch = globalThis.fetch, baseUrl, key }: { fetch?: typeof globalThis.fetch; baseUrl: string; key: string }) {
  let response: Response;
  try {
    response = await http(`${baseUrl}/models`, { credentials: 'omit', headers: keyHeaders(baseUrl, key) });
  } catch {
    throw unreachable(baseUrl);
  }
  if (!response.ok) throw await failedResponse(response);
  return modelsFrom(baseUrl, await response.json().catch(() => ({})));
}

/** Only OpenAI's reasoning models are known to take reasoning_effort; others may reject it. */
export const supportsEffort = (baseUrl: string, model: string) => hostOf(baseUrl) === 'api.openai.com' && /^(o\d|gpt-5)/.test(model);

// ------------------------------------------------------------------ request

// The strict schemas in tool-specs (every property required, optional ones
// nullable, no extra properties) are what OpenAI's strict mode wants, but
// several providers reject type arrays or additionalProperties. Without
// strict, optional properties can simply be left out; the tools treat a
// missing value like null.
function portable(schema: any): any {
  if (!schema || typeof schema !== 'object') return schema;
  const { additionalProperties, ...rest } = schema;
  const out: any = { ...rest };
  if (Array.isArray(rest.type)) {
    const types = rest.type.filter((t: string) => t !== 'null');
    out.type = types.length === 1 ? types[0] : types;
  }
  if (rest.properties) {
    out.properties = Object.fromEntries(Object.entries(rest.properties).map(([k, v]) => [k, portable(v)]));
    out.required = (rest.required || []).filter((k: string) => !(Array.isArray(rest.properties[k]?.type) && rest.properties[k].type.includes('null')));
  }
  if (rest.items) out.items = portable(rest.items);
  return out;
}

/** The tools as Chat Completions takes them: flat, no namespace. */
export const CHAT_TOOLS = CHAT_SPECS.map((t: any) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: portable(t.parameters) } }));

const FILE_NOTE = (name: string) => `(The file${name ? ` ${name}` : ''} could not be sent: only images work with this provider.)`;

/** Responses content parts (or a string) → chat content: text, images, and a note for other files. */
function chatContent(content: any): any {
  if (!Array.isArray(content)) return content ?? '';
  const parts = content.map((part: any) => {
    if (part.type === 'input_image') return { type: 'image_url', image_url: { url: part.image_url } };
    if (part.type === 'input_file') return { type: 'text', text: FILE_NOTE(part.filename) };
    return { type: 'text', text: part.text ?? part.refusal ?? '' };
  });
  return parts.every((p: any) => p.type === 'text') ? parts.map((p: any) => p.text).join('') : parts;
}

/** A tool result for a `tool` message (text only) and the images to send after it. */
function toolResult(output: any): { text: string; images: string[] } {
  if (!Array.isArray(output)) return { text: typeof output === 'string' ? output : JSON.stringify(output ?? ''), images: [] };
  const text: string[] = [];
  const images: string[] = [];
  for (const part of output) {
    if (part.type === 'input_text') text.push(part.text);
    else if (part.type === 'input_image') images.push(part.image_url);
    else if (part.type === 'input_file') text.push(FILE_NOTE(part.filename));
  }
  if (images.length) text.push('(The image follows in the next message.)');
  return { text: text.join('\n'), images };
}

/**
 * The Responses history runTurn keeps → chat messages. Consecutive
 * function_calls become one assistant message with tool_calls, followed
 * straight away by their tool messages (the API requires that order, and
 * runTurn may have put other items in between when a turn was cut short).
 * Images from tools go in a user message after them: tool messages only
 * take text with most providers.
 */
export function toMessages(instructions: string, input: any[]): any[] {
  const outputs = new Map(input.filter((i) => i?.type === 'function_call_output').map((i) => [i.call_id, i.output]));
  const messages: any[] = instructions ? [{ role: 'system', content: instructions }] : [];
  let group: any = null;
  const flush = () => {
    if (!group) return;
    const images: string[] = [];
    for (const call of group.tool_calls) {
      const result = toolResult(outputs.has(call.id) ? outputs.get(call.id) : 'Afbrudt.');
      messages.push({ role: 'tool', tool_call_id: call.id, content: result.text });
      images.push(...result.images);
    }
    if (images.length) messages.push({ role: 'user', content: [{ type: 'text', text: 'Images returned by the tool calls above:' }, ...images.map((url) => ({ type: 'image_url', image_url: { url } }))] });
    group = null;
  };
  for (const item of input) {
    if (item?.type === 'function_call') {
      if (!group) {
        // Text the model wrote just before calling tools belongs to the same message.
        const last = messages.at(-1);
        group = last?.role === 'assistant' && !last.tool_calls ? last : (messages.push({ role: 'assistant', content: null }), messages.at(-1));
        group.tool_calls = [];
      }
      group.tool_calls.push({ id: item.call_id, type: 'function', function: { name: item.name, arguments: item.arguments || '{}' } });
      continue;
    }
    flush();
    if (item?.type === 'function_call_output') continue;
    if (item?.type === 'message' || (item?.role && !item.type)) {
      const role = item.role === 'developer' ? 'system' : item.role || 'assistant';
      const content = chatContent(item.content);
      if (role === 'assistant' && !content) continue;
      messages.push({ role, content: role === 'assistant' && Array.isArray(content) ? content.map((p: any) => p.text || '').join('') : content });
    }
    // Anything else (reasoning items from a ChatGPT turn) has no chat equivalent.
  }
  flush();
  return messages;
}

export function completionsBody({ model, effort, instructions, input, baseUrl, allowTools }: CompletionsRequest & { baseUrl: string }) {
  return {
    model,
    messages: toMessages(instructions, input),
    ...(allowTools === false ? {} : { tools: CHAT_TOOLS }),
    stream: true,
    ...(effort && supportsEffort(baseUrl, model) ? { reasoning_effort: effort } : {}),
  };
}

// ------------------------------------------------------------------ stream

const randomId = (prefix: string) => `${prefix}${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`;

/**
 * Chat Completions chunks → the Responses events runTurn understands.
 * Tool calls arrive in pieces keyed by `index`: id and name first, the
 * arguments in chunks.
 */
export async function* eventsFromChunks(chunks: AsyncIterable<any>): AsyncGenerator<any> {
  const id = randomId('msg_');
  let text = '';
  let started = false;
  let finish = '';
  let usage: any = null;
  const calls = new Map<number, { call_id: string; name: string; arguments: string; announced: boolean }>();
  for await (const chunk of chunks) {
    if (chunk?.error) throw completionsError(0, chunk);
    if (chunk?.usage) usage = chunk.usage;
    const choice = chunk?.choices?.[0];
    if (!choice) continue;
    const delta = choice.delta || choice.message || {};
    // Some models (Qwen in LM Studio) send blank lines before a tool call;
    // a message only starts with visible text, so no empty bubble shows.
    if (typeof delta.content === 'string' && (started ? delta.content : delta.content.trim())) {
      if (!started) {
        started = true;
        yield { type: 'response.output_item.added', item: { type: 'message', id, role: 'assistant' } };
      }
      const piece = text ? delta.content : delta.content.trimStart();
      text += piece;
      yield { type: 'response.output_text.delta', item_id: id, delta: piece };
    }
    for (const piece of delta.tool_calls || []) {
      // Some providers send each call whole, without an index.
      const index = typeof piece.index === 'number' ? piece.index : piece.id ? [...calls.entries()].find(([, c]) => c.call_id === piece.id)?.[0] ?? calls.size : calls.size;
      let call = calls.get(index);
      if (!call) calls.set(index, (call = { call_id: '', name: '', arguments: '', announced: false }));
      if (piece.id && !call.call_id) call.call_id = piece.id;
      if (piece.function?.name && !call.name) call.name = piece.function.name;
      const args = piece.function?.arguments;
      if (typeof args === 'string') call.arguments += args;
      else if (args && typeof args === 'object') call.arguments = JSON.stringify(args);
      if (call.name && !call.announced) {
        call.announced = true;
        yield { type: 'response.output_item.added', item: { type: 'function_call', name: call.name } };
      }
    }
    if (choice.finish_reason) finish = choice.finish_reason;
  }
  if (!started && !calls.size && !finish) throw new ChatGPTError('Svaret fra udbyderen blev afbrudt. Prøv igen.', { kind: 'retry' });
  if (started) yield { type: 'response.output_item.done', item: { type: 'message', id, role: 'assistant', content: [{ type: 'output_text', text }] } };
  for (const [, call] of [...calls.entries()].sort(([a], [b]) => a - b)) {
    if (!call.name) continue;
    yield { type: 'response.output_item.done', item: { type: 'function_call', call_id: call.call_id || randomId('call_'), name: call.name, arguments: call.arguments || '{}' } };
  }
  // No finish_reason means the stream stopped early; 'length' and filters cut the answer.
  if (finish !== 'stop' && finish !== 'tool_calls' && finish !== 'function_call') yield { type: 'response.incomplete' };
  yield { type: 'response.completed', usage };
}

export interface KeyCredentials {
  ok: boolean;
  baseUrl?: string;
  key?: string;
  kind?: string;
  message?: string;
}
export type GetKey = () => Promise<KeyCredentials>;

type CompletionsRequest = { allowTools?: boolean; model: string; effort?: string; instructions: string; input: any[] };

async function* streamOnce(request: CompletionsRequest, signal: AbortSignal | undefined, getKey: GetKey): AsyncGenerator<any> {
  const credentials = await getKey();
  if (!credentials.ok || !credentials.baseUrl) throw new ChatGPTError(credentials.message || 'Tilføj din API-nøgle under Indstillinger.', { kind: credentials.kind || 'reconnect' });
  const { baseUrl, key = '' } = credentials;
  let response: Response;
  try {
    response = await http(`${baseUrl}/chat/completions`, {
      method: 'POST',
      credentials: 'omit',
      signal,
      // Built here: the body depends on the provider (reasoning_effort).
      body: JSON.stringify(completionsBody({ ...request, baseUrl })),
      headers: { ...keyHeaders(baseUrl, key), 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw unreachable(baseUrl);
  }
  if (!response.ok) throw await failedResponse(response);
  yield* eventsFromChunks(readEvents(response.body!, signal));
}

/**
 * A Chat Completions request as Responses events, with the same retries as
 * responses(): busy servers and dropped connections are retried while
 * nothing has been shown.
 */
export function completions(request: CompletionsRequest, signal: AbortSignal | undefined, getKey: GetKey) {
  return retrying(() => streamOnce(request, signal, getKey), signal, 'Kunne ikke nå udbyderen. Tjek din forbindelse og prøv igen.');
}
