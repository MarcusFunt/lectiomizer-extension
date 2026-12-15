// fetch() through the phone's own HTTP client (CapacitorHttp), for what a web view
// can't fetch itself: lectio.dk and the other sites the extension reaches with host
// permissions. The native client has its own cookie store, shared with the in-app
// browser (plugins.ts WebSession), so the student's cookies stay on the device.
//
// Explicit calls, not Capacitor's patched global fetch (CapacitorHttp.enabled): the
// patch sends GETs through a local proxy address, so `response.url` is no longer the
// page Lectio redirected to (login detection needs it), and it reads every answer as
// text (files, photos). Here every answer is asked for as bytes.
//
// What the native side does with a request, in @capacitor/ios 9.1 and @capacitor/android 9.1:
//  * iOS only sends a body when a Content-Type header is set, a string as UTF-8 and
//    `dataType: 'file'` as base64-decoded bytes (CapacitorUrlRequest.swift setRequestBody,
//    getRequestData). Android the same, except that a JSON content type always takes the
//    string as it is (CapacitorHttpUrlConnection.java setRequestBody).
//  * Redirects are followed and `url` is the last one (HttpRequestHandler.swift buildResponse:
//    response.url; HttpRequestHandler.java buildResponse: connection.getURL()), unless
//    `disableRedirects`, which answers with the 3xx itself.
//  * Cookies: iOS URLSession with HTTPCookieStorage.shared; Android the web view's
//    CookieManager through CookieHandler (CapacitorCookies.java load, CapacitorCookieManager.java).
//  * A JSON content type comes back parsed whatever was asked for; Android answers an
//    error status (400+) as text and marks it `error` (HttpRequestHandler.java readData).
//  * A request can't be cancelled, and has no timeout unless one is given (iOS: ten minutes).
import { CapacitorHttp, type HttpOptions, type HttpResponse } from '@capacitor/core';

export interface NativeFetchOptions {
  /** Milliseconds without progress before the request fails. */
  timeout?: number;
  /**
   * Keep the caller waiting until the request has really ended, also when it is aborted.
   * The Lectio session gate needs it: a request it thinks is over must not still be
   * signing in natively while the next ones start (see client.ts).
   */
  settle?: boolean;
}

const DEFAULT_TIMEOUT = 60_000;

// ---------------------------------------------------------------- base64

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  // In pieces: String.fromCharCode takes its bytes as arguments, and there is a limit to those.
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  // Android breaks its base64 into lines (Base64.DEFAULT).
  const binary = atob(base64.replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// ---------------------------------------------------------------- request

export interface NativeBody {
  data?: string;
  dataType?: 'file';
  /** Set when the caller gave none: without a Content-Type neither platform sends the body. */
  contentType?: string;
}

/**
 * A fetch body as CapacitorHttp takes it. Text goes as text. Everything else – a
 * FormData with files (uploadDocument, uploadEditorFile), a Blob, bytes – is written
 * out by the web view exactly as it would send it itself (multipart boundary, file
 * names in UTF-8) and passed on as base64. Capacitor's own FormData encoding writes
 * file names one byte per character on Android, which breaks æ, ø and å.
 */
export async function encodeBody(body: BodyInit | null | undefined, contentType: string | null): Promise<NativeBody> {
  if (body == null) return {};
  if (typeof body === 'string') return { data: body, contentType: contentType ?? 'text/plain;charset=UTF-8' };
  if (body instanceof URLSearchParams) return { data: body.toString(), contentType: contentType ?? 'application/x-www-form-urlencoded;charset=UTF-8' };
  const written = new Response(body);
  const bytes = new Uint8Array(await written.arrayBuffer());
  // A FormData's boundary is only in the type the web view made, so that one always wins.
  const own = written.headers.get('content-type');
  const type = body instanceof FormData ? own : (contentType ?? own);
  // Android writes a JSON body as the string it is given, whatever dataType says.
  if (type && /application\/json/i.test(type)) return { data: new TextDecoder().decode(bytes), contentType: type };
  return { data: bytesToBase64(bytes), dataType: 'file', contentType: type ?? 'application/octet-stream' };
}

// ---------------------------------------------------------------- response

/** Headers that describe the bytes on the wire, not the body we hand on (already decompressed and whole). */
const WIRE_HEADERS = new Set(['content-encoding', 'content-length', 'transfer-encoding']);

/** The native answer as a fetch Response, with `url` the address it ended on. */
export function toResponse(native: HttpResponse & { error?: boolean }, requestUrl: string): Response {
  const { status } = native;
  if (!(status >= 200 && status <= 599)) throw new TypeError(`Uventet svar (${status})`);
  const headers = new Headers();
  for (const [name, value] of Object.entries(native.headers || {})) {
    if (value == null || WIRE_HEADERS.has(name.toLowerCase())) continue;
    try {
      headers.append(name, String(value));
    } catch {
      /* not a header (Android lists the status line under "null") */
    }
  }
  const json = /application\/json/i.test(headers.get('content-type') || '');
  const { data } = native;
  let body: BodyInit | null;
  if (data == null || status === 204 || status === 205 || status === 304) body = null;
  // Parsed by the native side: back to the text it was.
  else if (typeof data !== 'string') body = JSON.stringify(data);
  // Text already: JSON that didn't parse, or Android's error body.
  else if (json || native.error) body = data;
  else body = base64ToBytes(data);
  const response = new Response(body, { status, headers });
  const url = native.url || requestUrl;
  Object.defineProperty(response, 'url', { value: url });
  Object.defineProperty(response, 'redirected', { value: url !== requestUrl });
  return response;
}

// ---------------------------------------------------------------- fetch

const aborted = (signal: AbortSignal) => signal.reason ?? new DOMException('Afbrudt', 'AbortError');

/**
 * The address as iOS takes it. Before iOS 17, URL(string:) turns down characters a browser
 * leaves alone in a query ("|", "[", "{" …), and Capacitor only encodes an address that has no
 * escapes at all (HttpRequestHandler.swift request), so they are escaped here.
 */
export function strictUrl(input: string | URL): string {
  const url = new URL(String(input));
  url.hash = '';
  const rest = url.href.slice(url.origin.length);
  return url.origin + rest.replace(/[[\]{}|^`\\"<>]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** fetch() answered by the native HTTP client. Network failures are TypeErrors, as with fetch. */
export async function nativeFetch(input: string | URL, init: RequestInit = {}, options: NativeFetchOptions = {}): Promise<Response> {
  const href = strictUrl(input);
  const signal = init.signal ?? undefined;
  if (signal?.aborted) throw aborted(signal);

  const headers = new Headers(init.headers);
  const body = await encodeBody(init.body, headers.get('content-type'));
  if (signal?.aborted) throw aborted(signal);
  if (body.contentType) headers.set('content-type', body.contentType);
  if (!headers.has('accept')) headers.set('accept', '*/*');
  // The same browser the student logged in with (the in-app browser), not "CFNetwork" or "Dalvik".
  if (!headers.has('user-agent')) headers.set('user-agent', navigator.userAgent);
  const sent: Record<string, string> = {};
  headers.forEach((value, name) => {
    // The native side looks the two up by these exact names (Android: "Content-Type", "User-Agent").
    sent[name === 'content-type' ? 'Content-Type' : name === 'user-agent' ? 'User-Agent' : name] = value;
  });

  const timeout = options.timeout ?? DEFAULT_TIMEOUT;
  const request: HttpOptions = {
    url: href,
    method: (init.method || 'GET').toUpperCase(),
    headers: sent,
    responseType: 'arraybuffer',
    connectTimeout: timeout,
    readTimeout: timeout,
    disableRedirects: init.redirect === 'manual',
    ...(body.data === undefined ? {} : { data: body.data }),
    ...(body.dataType ? { dataType: body.dataType } : {}),
  };

  const answer = CapacitorHttp.request(request).then(
    (native) => toResponse(native, href),
    (error: unknown) => {
      throw new TypeError(`Ingen forbindelse (${(error as Error)?.message || 'ukendt fejl'})`, { cause: error });
    },
  );
  if (!signal) return answer;
  if (options.settle) {
    const response = await answer.catch((error: unknown) => {
      if (signal.aborted) throw aborted(signal);
      throw error;
    });
    if (signal.aborted) throw aborted(signal);
    return response;
  }
  return new Promise<Response>((resolve, reject) => {
    const onAbort = () => reject(aborted(signal));
    signal.addEventListener('abort', onAbort, { once: true });
    // On abort the request itself runs on; its answer is dropped.
    answer.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

// ---------------------------------------------------------------- Lectio

const isLectioHost = (host: string) => /(^|\.)lectio\.dk$/i.test(host);

/**
 * What client.ts's lectioFetch sends with (setLectioHttp). Two things differ from a
 * plain native request:
 *  * it always waits for the native request to end (see `settle`);
 *  * a request that Lectio redirected off lectio.dk fails like a network error. That is
 *    what happens in the extension when a logged-out request is sent on to UniLogin
 *    (no host permission, no CORS), and client.ts's `loggedOut()` then asks Lectio
 *    whether the student is signed in. Following the redirect here would hand the
 *    readers UniLogin's page as if it were Lectio's.
 */
export const lectioNativeFetch: typeof fetch = async (input, init) => {
  const response = await nativeFetch(String(input instanceof Request ? input.url : input), init, { settle: true });
  let host = '';
  try {
    host = new URL(response.url).hostname;
  } catch {
    /* no address: treated as off Lectio */
  }
  if (!isLectioHost(host)) throw new TypeError('Lectio sendte forespørgslen videre til et andet websted');
  return response;
};

// ---------------------------------------------------------------- other sites

/**
 * What src/lib/http.ts sends with (setHttp): fetch for the sites the extension reaches
 * with host permissions.
 *  * The app's own files and the dev server: the web view's fetch.
 *  * lectio.dk: always through the session gate (`lectio`), whoever asks.
 *  * A streamed answer (the assistant: `Accept: text/event-stream`): the web view's fetch,
 *    because the native client only hands over an answer when it is complete. OpenAI
 *    and most providers allow that with CORS. Only GET/HEAD can fall back after failure:
 *    an ambiguous POST error does not prove that the server never received it.
 *  * Everything else: native HTTP, which has no CORS.
 */
export function createAppFetch({
  native = nativeFetch,
  web = (input, init) => fetch(input, init),
  lectio,
  origin = location.origin,
}: {
  native?: typeof nativeFetch;
  web?: typeof fetch;
  lectio: (url: string, init?: RequestInit) => Promise<Response>;
  origin?: string;
}): typeof fetch {
  /** Per site: true once the web view streamed from it, false once only native HTTP got through. */
  const streams = new Map<string, boolean>();

  return async (input, init = {}) => {
    if (input instanceof Request) return web(input, init);
    let url: URL;
    try {
      url = new URL(String(input), origin);
    } catch {
      return web(input, init);
    }
    if (!/^https?:$/.test(url.protocol) || url.origin === origin) return web(input, init);
    if (isLectioHost(url.hostname)) return lectio(url.href, init);
    if (!/text\/event-stream/i.test(new Headers(init.headers).get('accept') || '')) return native(url, init);

    const known = streams.get(url.origin);
    if (known !== false) {
      try {
        const response = await web(url.href, init);
        streams.set(url.origin, true);
        return response;
      } catch (error) {
        // Streaming works there, so this is the network: let the caller retry as usual.
        const method = (init.method || 'GET').toUpperCase();
        if (known === true || init.signal?.aborted || (method !== 'GET' && method !== 'HEAD')) throw error;
      }
    }
    // A long answer can be quiet for minutes while the model thinks.
    const response = await native(url, init, { timeout: 5 * 60_000 });
    streams.set(url.origin, false);
    return response;
  };
}
