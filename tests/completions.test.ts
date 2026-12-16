// "Egen API-nøgle": the Chat Completions adapter (history → messages, stream
// → Responses events, errors, models, addresses) and the background's key
// storage – against a fake browser and a fake provider.
import { beforeEach, describe, expect, it } from 'vitest';

const local: Record<string, any> = {};
const granted = new Set<string>(['https://openrouter.ai/*', 'https://api.openai.com/*', 'http://localhost/*', 'https://api.anthropic.com/*']);
const area = (store: Record<string, any>) => ({
  get: async (key: string | string[]) => Object.fromEntries(([] as string[]).concat(key).map((k) => [k, store[k]])),
  set: async (values: Record<string, any>) => void Object.assign(store, structuredClone(values)),
  remove: async (key: string | string[]) => {
    for (const k of ([] as string[]).concat(key)) delete store[k];
  },
});
(globalThis as any).browser = {
  runtime: { id: 'test' },
  storage: { local: area(local), session: area({}), onChanged: { addListener() {}, removeListener() {} } },
  permissions: { contains: async ({ origins }: { origins: string[] }) => origins.every((o) => granted.has(o)) },
};

const { CHAT_TOOLS, checkBaseUrl, completions, completionsBody, completionsError, eventsFromChunks, keyHeaders, keyHint, listKeyModels, modelsFrom, supportsEffort, toMessages } = await import(
  '@/lib/agent/completions'
);
const { retry, runTurn, toolOutput, userMessage, withoutFiles } = await import('@/lib/agent/agent');
const { saveKey, removeKey, keyForApp } = await import('@/lib/agent/api-key');
const { loadAccount, saveAccount, modelOf, chatReady } = await import('@/lib/agent/account');
retry.delays = [0, 0, 0];

async function* from<T>(items: T[]) {
  for (const item of items) yield item;
}
const collect = async (events: AsyncIterable<any>) => {
  const out: any[] = [];
  for await (const e of events) out.push(e);
  return out;
};
const sse = (chunks: any[], { done = true } = {}) =>
  new Response(
    new ReadableStream({
      start(c) {
        for (const chunk of chunks) c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(chunk)}\n\n`));
        if (done) c.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
        c.close();
      },
    }),
    { status: 200, headers: { 'content-type': 'text/event-stream' } },
  );
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const textChunks = (text: string, finish = 'stop') => [
  ...text.split(' ').map((w, i) => ({ choices: [{ index: 0, delta: { content: (i ? ' ' : '') + w } }] })),
  { choices: [{ index: 0, delta: {}, finish_reason: finish }] },
];

const requests: Array<[string, any]> = [];
let replies: Array<() => Response | Promise<Response>> = [];
globalThis.fetch = (async (url: string, init: any = {}) => {
  requests.push([url, init]);
  const next = replies.shift();
  if (!next) throw new TypeError('Failed to fetch');
  return next();
}) as any;
beforeEach(() => {
  requests.length = 0;
  replies = [];
});

describe('checkBaseUrl', () => {
  it('accepts https and gives the host pattern to ask for', () => {
    expect(checkBaseUrl(' https://openrouter.ai/api/v1/ ')).toEqual({ ok: true, baseUrl: 'https://openrouter.ai/api/v1', origin: 'https://openrouter.ai/*', host: 'openrouter.ai', local: false });
  });
  it('takes a pasted endpoint as its base', () => {
    expect(checkBaseUrl('https://api.openai.com/v1/chat/completions')).toMatchObject({ ok: true, baseUrl: 'https://api.openai.com/v1' });
    expect(checkBaseUrl('https://api.groq.com/openai/v1/models')).toMatchObject({ ok: true, baseUrl: 'https://api.groq.com/openai/v1' });
  });
  it('allows plain http only on this computer, and ignores the port in the pattern', () => {
    expect(checkBaseUrl('http://localhost:11434/v1')).toEqual({ ok: true, baseUrl: 'http://localhost:11434/v1', origin: 'http://localhost/*', host: 'localhost:11434', local: true });
    expect(checkBaseUrl('http://127.0.0.1:1234/v1')).toMatchObject({ ok: true, origin: 'http://127.0.0.1/*', local: true });
    expect(checkBaseUrl('http://example.com/v1')).toMatchObject({ ok: false });
    expect(checkBaseUrl('ftp://example.com')).toMatchObject({ ok: false });
  });
  it('rejects nonsense, keys in the address and query strings', () => {
    expect(checkBaseUrl('')).toMatchObject({ ok: false });
    expect(checkBaseUrl('openrouter.ai')).toMatchObject({ ok: false });
    expect(checkBaseUrl('https://user:sk-123@example.com/v1')).toMatchObject({ ok: false, message: expect.stringMatching(/nøglefeltet/) });
    expect(checkBaseUrl('https://example.com/v1?key=1')).toMatchObject({ ok: false });
  });
  it('shows only the end of a key', () => {
    expect(keyHint('sk-or-v1-abcdef123456')).toBe('…3456');
    expect(keyHint('short')).toBe('••••');
    expect(keyHint('')).toBe('');
  });
});

describe('toMessages', () => {
  const image = { name: 'skema.png', mime: 'image/png', data: 'AAAA', kind: 'image' as const };
  const pdf = { name: 'a.pdf', mime: 'application/pdf', data: 'BBBB', kind: 'file' as const };

  it('turns the Responses history into chat messages, grouping a round of tool calls', () => {
    const input = [
      { role: 'user', content: 'Hvad har jeg i morgen?' },
      { type: 'message', id: 'msg_1', role: 'assistant', content: [{ type: 'output_text', text: 'Jeg kigger.' }] },
      { type: 'function_call', call_id: 'c1', name: 'get_schedule', arguments: '{"days":1}' },
      { type: 'function_call', call_id: 'c2', name: 'list_assignments', arguments: '{}' },
      { type: 'function_call_output', call_id: 'c1', output: 'Matematik 8:00' },
      { type: 'function_call_output', call_id: 'c2', output: 'Ingen opgaver' },
      { type: 'message', id: 'msg_2', role: 'assistant', content: [{ type: 'output_text', text: 'Du har matematik.' }] },
      { type: 'reasoning', id: 'rs_1', summary: [] },
      { role: 'assistant', content: 'Tidligere svar', phase: 'final' },
    ];
    expect(toMessages('Be brief.', input)).toEqual([
      { role: 'system', content: 'Be brief.' },
      { role: 'user', content: 'Hvad har jeg i morgen?' },
      {
        role: 'assistant',
        content: 'Jeg kigger.',
        tool_calls: [
          { id: 'c1', type: 'function', function: { name: 'get_schedule', arguments: '{"days":1}' } },
          { id: 'c2', type: 'function', function: { name: 'list_assignments', arguments: '{}' } },
        ],
      },
      { role: 'tool', tool_call_id: 'c1', content: 'Matematik 8:00' },
      { role: 'tool', tool_call_id: 'c2', content: 'Ingen opgaver' },
      { role: 'assistant', content: 'Du har matematik.' },
      { role: 'assistant', content: 'Tidligere svar' },
    ]);
  });

  it('gives a tool-only round an assistant message without text', () => {
    const messages = toMessages('', [
      { role: 'user', content: 'Hej' },
      { type: 'function_call', call_id: 'c1', name: 'get_overview', arguments: '' },
      { type: 'function_call_output', call_id: 'c1', output: 'Forside' },
    ]);
    expect(messages[1]).toEqual({ role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'get_overview', arguments: '{}' } }] });
    expect(messages[2]).toEqual({ role: 'tool', tool_call_id: 'c1', content: 'Forside' });
  });

  it('keeps tool results right after their calls when a cut-short turn put text in between, and closes calls without a result', () => {
    const messages = toMessages('', [
      { role: 'user', content: 'Hej' },
      { type: 'function_call', call_id: 'c1', name: 'get_overview', arguments: '{}' },
      { type: 'function_call', call_id: 'c2', name: 'get_grades', arguments: '{}' },
      { role: 'assistant', content: 'Delvist svar' },
      { type: 'function_call_output', call_id: 'c1', output: 'Afbrudt.' },
      { role: 'user', content: 'Igen' },
    ]);
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'tool', 'assistant', 'user']);
    expect(messages[3]).toEqual({ role: 'tool', tool_call_id: 'c2', content: 'Afbrudt.' });
  });

  it('sends a tool image in a user message after the tool results, and drops other files with a note', () => {
    const input = [
      { role: 'user', content: 'Læs dokumenterne' },
      { type: 'function_call', call_id: 'c1', name: 'read_document', arguments: '{}' },
      { type: 'function_call', call_id: 'c2', name: 'read_document', arguments: '{}' },
      { type: 'function_call_output', call_id: 'c1', output: toolOutput({ ok: true, text: 'Dokument: skema.png', files: [image], label: '' }) },
      { type: 'function_call_output', call_id: 'c2', output: toolOutput({ ok: true, text: 'Dokument: a.pdf', files: [pdf], label: '' }) },
    ];
    const messages = toMessages('', input);
    expect(messages[2]).toEqual({ role: 'tool', tool_call_id: 'c1', content: 'Dokument: skema.png\n(The image follows in the next message.)' });
    expect(messages[3].role).toBe('tool');
    expect(messages[3].content).toMatch(/^Dokument: a\.pdf\n\(The file a\.pdf could not be sent: only images work/);
    expect(messages[4]).toEqual({
      role: 'user',
      content: [
        { type: 'text', text: 'Images returned by the tool calls above:' },
        { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
      ],
    });
    expect(JSON.stringify(messages)).not.toContain('BBBB');
    // After withoutFiles (a provider refused the image) only text is left.
    expect(withoutFiles(input)).toBe(true);
    const plain = toMessages('', input);
    expect(plain).toHaveLength(4);
    expect(plain[2].content).toMatch(/Filens indhold kunne ikke sendes til modellen/);
  });

  it('knows which OpenRouter models take images, and retries OpenRouter\'s image refusal without them', async () => {
    const body = { data: [{ id: 'a/vision', architecture: { input_modalities: ['text', 'image'] } }, { id: 'b/text', architecture: { input_modalities: ['text'] } }, { id: 'c/unknown' }] };
    expect(modelsFrom('https://openrouter.ai/api/v1', body).map((m) => m.images)).toEqual([true, false, undefined]);
    const refusal = completionsError(404, { error: { message: 'No endpoints found that support image input', code: 404 } });
    const input: any[] = [userMessage('Hvad står der?', ['data:image/png;base64,CCCC'])];
    let calls = 0;
    const stream = async function* (history: any[]) {
      calls++;
      if (JSON.stringify(history).includes('CCCC')) throw refusal;
      yield { type: 'response.output_item.added', item: { type: 'message', id: 'm' } };
      yield { type: 'response.output_text.delta', item_id: 'm', delta: 'Jeg kan ikke se billeder.' };
      yield { type: 'response.output_item.done', item: { type: 'message', id: 'm', content: [{ type: 'output_text', text: 'Jeg kan ikke se billeder.' }] } };
      yield { type: 'response.completed' };
    };
    const parts = await runTurn({ input, stream, runTool: async () => ({ ok: true, text: '', label: '' }) });
    expect(calls).toBe(2);
    expect((parts.at(-1) as any).text).toBe('Jeg kan ikke se billeder.');
    // A 404 about something else is still an error.
    await expect(runTurn({ input: [userMessage('x', ['data:z'])], stream: async function* () { throw completionsError(404, { error: { message: 'Model not found' } }); }, runTool: async () => ({ ok: true, text: '', label: '' }) })).rejects.toMatchObject({ status: 404 });
  });

  it('sends images the student attached with the question, and drops them with a note when refused', () => {
    const input: any[] = [userMessage('Hvad står der?', ['data:image/png;base64,CCCC'])];
    expect(toMessages('', input)).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'Hvad står der?' }, { type: 'text', text: expect.stringMatching(/^\(Eleven har vedhæftet et billede\. Hvis du ikke kan se det/) }, { type: 'image_url', image_url: { url: 'data:image/png;base64,CCCC' } }] },
    ]);
    expect(withoutFiles(input)).toBe(true);
    expect(input[0].content).toMatch(/^Hvad står der\?\n\(Eleven vedhæftede et billede, men modellen kan ikke se billeder/);
    expect(withoutFiles(input)).toBe(false);
    expect(userMessage('Hej')).toEqual({ role: 'user', content: 'Hej' });
  });

  it('offers the tools flat, without strict-only schema parts', () => {
    const schedule = CHAT_TOOLS.find((t: any) => t.function.name === 'get_schedule')!;
    expect(schedule.type).toBe('function');
    expect(schedule.function.parameters).toEqual({
      type: 'object',
      required: [],
      properties: { start: { type: 'string', description: expect.any(String) }, days: { type: 'integer', description: expect.any(String) } },
    });
    expect(JSON.stringify(CHAT_TOOLS)).not.toMatch(/additionalProperties|"null"|namespace|strict/);
  });

  it('asks for reasoning effort only where it is known to work', () => {
    const base = { instructions: 'x', input: [], effort: 'high' };
    expect(completionsBody({ ...base, model: 'gpt-5-mini', baseUrl: 'https://api.openai.com/v1' }).reasoning_effort).toBe('high');
    expect(completionsBody({ ...base, model: 'gpt-4.1', baseUrl: 'https://api.openai.com/v1' })).not.toHaveProperty('reasoning_effort');
    expect(completionsBody({ ...base, model: 'openai/gpt-5', baseUrl: 'https://openrouter.ai/api/v1' })).not.toHaveProperty('reasoning_effort');
    expect(supportsEffort('https://api.openai.com/v1', 'o4-mini')).toBe(true);
    const body = completionsBody({ ...base, effort: '', model: 'm', baseUrl: 'https://openrouter.ai/api/v1' });
    expect(body).toMatchObject({ model: 'm', stream: true, messages: [{ role: 'system', content: 'x' }] });
    expect(body).not.toHaveProperty('stream_options');
  });
});

describe('eventsFromChunks', () => {
  it('streams text as one message item', async () => {
    const events = await collect(eventsFromChunks(from(textChunks('Hej med dig'))));
    expect(events.map((e) => e.type)).toEqual([
      'response.output_item.added',
      'response.output_text.delta',
      'response.output_text.delta',
      'response.output_text.delta',
      'response.output_item.done',
      'response.completed',
    ]);
    const id = events[0].item.id;
    expect(events.slice(1, 4).every((e) => e.item_id === id)).toBe(true);
    expect(events[4].item).toEqual({ type: 'message', id, role: 'assistant', content: [{ type: 'output_text', text: 'Hej med dig' }] });
  });

  it('puts parallel tool calls together from chunks keyed by index', async () => {
    const tc = (index: number, extra: any) => ({ choices: [{ index: 0, delta: { tool_calls: [{ index, ...extra }] } }] });
    const events = await collect(
      eventsFromChunks(
        from([
          tc(0, { id: 'call_a', type: 'function', function: { name: 'get_schedule', arguments: '' } }),
          tc(0, { function: { arguments: '{"da' } }),
          tc(1, { id: 'call_b', type: 'function', function: { name: 'get_grades', arguments: '{' } }),
          tc(0, { function: { arguments: 'ys":3}' } }),
          tc(1, { function: { arguments: '}' } }),
          { choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] },
          { choices: [], usage: { total_tokens: 9 } },
        ]),
      ),
    );
    expect(events.filter((e) => e.type === 'response.output_item.added').map((e) => e.item)).toEqual([
      { type: 'function_call', name: 'get_schedule' },
      { type: 'function_call', name: 'get_grades' },
    ]);
    expect(events.filter((e) => e.type === 'response.output_item.done').map((e) => e.item)).toEqual([
      { type: 'function_call', call_id: 'call_a', name: 'get_schedule', arguments: '{"days":3}' },
      { type: 'function_call', call_id: 'call_b', name: 'get_grades', arguments: '{}' },
    ]);
    expect(events.at(-1)).toEqual({ type: 'response.completed', usage: { total_tokens: 9 } });
    expect(events.some((e) => e.type === 'response.incomplete')).toBe(false);
  });

  it('takes whole calls without an index and makes up missing ids', async () => {
    const events = await collect(
      eventsFromChunks(
        from([
          { choices: [{ delta: { tool_calls: [{ function: { name: 'get_overview', arguments: {} } }, { id: 'x', function: { name: 'get_grades', arguments: '{}' } }] }, finish_reason: 'tool_calls' }] },
        ]),
      ),
    );
    const done = events.filter((e) => e.type === 'response.output_item.done').map((e) => e.item);
    expect(done.map((c) => [c.name, c.arguments])).toEqual([['get_overview', '{}'], ['get_grades', '{}']]);
    expect(done[0].call_id).toMatch(/^call_/);
    expect(done[1].call_id).toBe('x');
  });

  it('says when the answer was cut', async () => {
    const events = await collect(eventsFromChunks(from(textChunks('Halvt', 'length'))));
    expect(events.map((e) => e.type)).toContain('response.incomplete');
  });

  it('throws a provider error sent in the stream, and a dropped stream before anything came', async () => {
    await expect(collect(eventsFromChunks(from([{ error: { message: 'Rate limit', code: 429 } }])))).rejects.toMatchObject({ kind: 'limit' });
    await expect(collect(eventsFromChunks(from([])))).rejects.toMatchObject({ kind: 'retry' });
  });
});

describe('completionsError', () => {
  it.each([
    [401, { error: { message: 'Incorrect API key provided' } }, 'denied', /API-nøglen blev afvist.*Incorrect API key/],
    [403, [{ error: { code: 403, message: 'Permission denied', status: 'PERMISSION_DENIED' } }], 'denied', /Permission denied/],
    [429, { error: { message: 'Insufficient credits' } }, 'limit', /ikke flere penge.*Insufficient credits/],
    [500, {}, 'retry', /ikke tilgængelig/],
    [503, { error: 'overloaded' }, 'retry', /ikke tilgængelig/],
    [400, { type: 'error', error: { type: 'invalid_request_error', message: 'tools: bad schema' } }, 'unsupported', /kunne ikke bruge forespørgslen.*bad schema/],
    [404, { error: { message: 'model not found' } }, 'other', /kender ikke modellen/],
    [418, {}, 'other', /svarede 418/],
  ])('%i → %s', (status, body, kind, message) => {
    const error = completionsError(status, body);
    expect(error).toMatchObject({ kind, status });
    expect(error.message).toMatch(message);
    expect(error.message).not.toMatch(/ChatGPT/);
  });
});

describe('models', () => {
  it("drops OpenAI's models that can't chat, newest first", () => {
    const body = {
      data: [
        { id: 'gpt-4.1', created: 2 },
        { id: 'text-embedding-3-small', created: 9 },
        { id: 'gpt-5-mini', created: 5 },
        { id: 'whisper-1', created: 1 },
        { id: 'tts-1-hd', created: 1 },
        { id: 'dall-e-3', created: 1 },
        { id: 'omni-moderation-latest', created: 1 },
        { id: 'gpt-4o-realtime-preview', created: 1 },
        { id: 'gpt-image-1', created: 1 },
        { id: 'gpt-4o-audio-preview', created: 1 },
      ],
    };
    expect(modelsFrom('https://api.openai.com/v1', body).map((m) => m.slug)).toEqual(['gpt-5-mini', 'gpt-4.1']);
  });
  it("keeps other providers' lists and their display names", () => {
    expect(modelsFrom('https://generativelanguage.googleapis.com/v1beta/openai', { data: [{ id: 'models/gemini-2.5-flash' }] })).toEqual([{ slug: 'models/gemini-2.5-flash', name: 'gemini-2.5-flash' }]);
    expect(modelsFrom('https://api.anthropic.com/v1', { data: [{ id: 'claude-x', display_name: 'Claude X' }] })).toEqual([{ slug: 'claude-x', name: 'Claude X' }]);
  });
  it('lists with the key, and maps failures', async () => {
    replies = [() => json({ data: [{ id: 'm1' }] })];
    expect(await listKeyModels({ baseUrl: 'https://openrouter.ai/api/v1', key: 'sk-1' })).toEqual([{ slug: 'm1', name: 'm1' }]);
    expect(requests[0][0]).toBe('https://openrouter.ai/api/v1/models');
    expect(requests[0][1].headers).toEqual({ Authorization: 'Bearer sk-1' });
    replies = [() => json({ error: { message: 'bad key' } }, 401)];
    await expect(listKeyModels({ baseUrl: 'https://openrouter.ai/api/v1', key: 'x' })).rejects.toMatchObject({ kind: 'denied' });
    await expect(listKeyModels({ baseUrl: 'http://localhost:11434/v1', key: '' })).rejects.toMatchObject({ kind: 'retry', message: expect.stringMatching(/Ollama/) });
  });
  it('sends no key to a keyless local server, and opts in to browser access at Anthropic', () => {
    expect(keyHeaders('http://localhost:11434/v1', '')).toEqual({});
    expect(keyHeaders('https://api.anthropic.com/v1', 'k')).toMatchObject({ Authorization: 'Bearer k', 'x-api-key': 'k', 'anthropic-dangerous-direct-browser-access': 'true' });
  });
});

describe('completions', () => {
  const getKey = async () => ({ ok: true, baseUrl: 'https://openrouter.ai/api/v1', key: 'sk-or-1' });
  const request = { model: 'openai/gpt-4.1-mini', effort: 'high', instructions: 'Be brief.', input: [{ role: 'user', content: 'Hej' }] };

  it('posts a streaming chat request with the key', async () => {
    replies = [() => sse(textChunks('Hej'))];
    const events = await collect(completions(request, undefined, getKey));
    expect(events.at(-1).type).toBe('response.completed');
    const [url, init] = requests[0];
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer sk-or-1', 'Content-Type': 'application/json' });
    expect(init.credentials).toBe('omit');
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ model: 'openai/gpt-4.1-mini', stream: true, messages: [{ role: 'system' }, { role: 'user', content: 'Hej' }] });
    expect(body).not.toHaveProperty('reasoning_effort');
    expect(body.tools.length).toBeGreaterThan(3);
  });

  it('retries a busy provider and a dropped connection while nothing is shown', async () => {
    replies = [() => json({ error: { message: 'busy' } }, 503), () => Promise.reject(new TypeError('Failed to fetch')), () => sse(textChunks('Endelig'))];
    const events = await collect(completions(request, undefined, getKey));
    expect(events.filter((e) => e.type === 'lx.retrying')).toHaveLength(2);
    expect(events.find((e) => e.type === 'response.output_item.done').item.content[0].text).toBe('Endelig');
  });

  it("doesn't retry a refused key", async () => {
    replies = [() => json({ error: { message: 'No auth credentials found' } }, 401)];
    await expect(collect(completions(request, undefined, getKey))).rejects.toMatchObject({ kind: 'denied', status: 401 });
    expect(requests).toHaveLength(1);
  });

  it('stops when the background has no key', async () => {
    await expect(collect(completions(request, undefined, async () => ({ ok: false, kind: 'reconnect', message: 'Tilføj din API-nøgle under Indstillinger.' })))).rejects.toMatchObject({ kind: 'reconnect' });
    expect(requests).toHaveLength(0);
  });

  it('runs a whole turn with tools through runTurn', async () => {
    replies = [
      () =>
        sse([
          { choices: [{ index: 0, delta: { role: 'assistant', tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'get_grades', arguments: '' } }] } }] },
          { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: '{}' } }] } }] },
          { choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] },
        ]),
      () => sse(textChunks('Du har 12 i dansk.')),
    ];
    const input: any[] = [{ role: 'user', content: 'Mine karakterer?' }];
    const calls: string[] = [];
    const statuses: string[] = [];
    const parts = await runTurn({
      input,
      via: 'udbyderen',
      stream: (history, signal) => completions({ ...request, input: history }, signal, getKey),
      runTool: async (name) => (calls.push(name), { ok: true, text: 'Dansk: 12', label: 'Læste karaktererne', href: null }),
      onUpdate: (_parts, status) => statuses.push(status),
    });
    expect(calls).toEqual(['get_grades']);
    expect(parts.map((p) => p.type)).toEqual(['tool', 'text']);
    expect((parts[1] as any).text).toBe('Du har 12 i dansk.');
    const second = JSON.parse(requests[1][1].body).messages;
    expect(second.slice(1)).toEqual([
      { role: 'user', content: 'Mine karakterer?' },
      { role: 'assistant', content: null, tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'get_grades', arguments: '{}' } }] },
      { role: 'tool', tool_call_id: 'call_1', content: 'Dansk: 12' },
    ]);
  });
});

describe('the key in the background', () => {
  it('keeps the key out of the account state, and hands it to the chat', async () => {
    replies = [() => json({ data: [{ id: 'openai/gpt-4.1-mini' }] })];
    expect(await saveKey({ baseUrl: 'https://openrouter.ai/api/v1', key: ' sk-or-v1-secret1234 ', provider: 'openrouter' })).toEqual({ ok: true });
    const account = await loadAccount();
    expect(account).toMatchObject({ mode: 'key', keySaved: true, keyHint: '…1234', keyBaseUrl: 'https://openrouter.ai/api/v1', keyProvider: 'openrouter', keyModels: [{ slug: 'openai/gpt-4.1-mini' }] });
    expect(JSON.stringify(account)).not.toContain('secret');
    expect(chatReady(account)).toBe(true);
    expect(modelOf(account)?.slug).toBe('openai/gpt-4.1-mini');
    expect(await keyForApp()).toEqual({ ok: true, baseUrl: 'https://openrouter.ai/api/v1', key: 'sk-or-v1-secret1234' });
  });

  it('keeps the saved key when the field is left empty for the same address', async () => {
    replies = [() => json({ data: [] })];
    expect(await saveKey({ baseUrl: 'https://openrouter.ai/api/v1/', key: '' })).toEqual({ ok: true });
    expect((await keyForApp()).key).toBe('sk-or-v1-secret1234');
    expect((await loadAccount()).keyMessage).toMatch(/ingen modeller/);
  });

  it('wants a key for a new remote address, but not for Ollama, and only for hosts it may contact', async () => {
    expect(await saveKey({ baseUrl: 'https://api.openai.com/v1', key: '' })).toMatchObject({ ok: false, message: 'Skriv din API-nøgle.' });
    expect(await saveKey({ baseUrl: 'https://api.mistral.ai/v1', key: 'k-123' })).toMatchObject({ ok: false, message: expect.stringMatching(/api\.mistral\.ai/) });
    expect(await saveKey({ baseUrl: 'http://example.com/v1', key: 'k' })).toMatchObject({ ok: false });
    // Listing fails (nothing runs): saved anyway, and the model can be typed.
    expect(await saveKey({ baseUrl: 'http://localhost:11434/v1', key: '' })).toEqual({ ok: true });
    const account = await loadAccount();
    expect(account).toMatchObject({ keySaved: true, keyHint: '', keyModels: [], keyModel: '' });
    expect(account.keyMessage).toMatch(/Kunne ikke hente modellerne.*skrive modellens navn/);
    await saveAccount({ keyModel: 'llama3.2' });
    expect(modelOf(await loadAccount())).toEqual({ slug: 'llama3.2', name: 'llama3.2' });
  });

  it('says so when the host permission was taken back', async () => {
    granted.delete('http://localhost/*');
    expect(await keyForApp()).toMatchObject({ ok: false, kind: 'denied' });
    granted.add('http://localhost/*');
  });

  it('forgets the key without touching ChatGPT', async () => {
    await saveAccount({ connected: true, planEnabled: true, email: 'elev@example.com' });
    await removeKey();
    const account = await loadAccount();
    expect(account).toMatchObject({ keySaved: false, keyHint: '', connected: true, email: 'elev@example.com' });
    expect(local.chatApiKey).toBeUndefined();
    expect(await keyForApp()).toMatchObject({ ok: false, kind: 'reconnect' });
    expect(chatReady(account)).toBe(false);
    expect(chatReady({ ...account, mode: 'chatgpt' })).toBe(true);
  });
});

describe('eventsFromChunks: blank text before a tool call', () => {
  it('starts no message for whitespace and keeps the tool call in the same chunk', async () => {
    const { eventsFromChunks } = await import('../src/lib/agent/completions');
    async function* chunks() {
      yield { choices: [{ delta: { content: '\n\n' } }] };
      yield { choices: [{ delta: { content: '\n', tool_calls: [{ index: 0, id: 'c1', function: { name: 'list_assignments', arguments: '{}' } }] }, finish_reason: 'tool_calls' }] };
    }
    const events: any[] = [];
    for await (const e of eventsFromChunks(chunks())) events.push(e);
    expect(events.some((e) => e.item?.type === 'message')).toBe(false);
    expect(events.filter((e) => e.type === 'response.output_item.done').map((e) => e.item.name)).toEqual(['list_assignments']);
    expect(events.some((e) => e.type === 'response.incomplete')).toBe(false);
  });
});
