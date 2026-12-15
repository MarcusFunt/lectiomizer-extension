// The Cloudflare Worker: PUT /v1/vote, POST /v1/session (Turnstile, see session.ts), POST /v1/tally and POST /v1/tallies (teachers and rooms), POST /v1/install
// (the extension counts a new install), GET /v1/stats (the website reads the count), and the
// calendar feeds: PUT and DELETE /v1/feed (the extension) and GET /v1/feed/<token>.ics (a
// calendar app). Nothing else, plus a daily Cron Trigger (scheduled) that deletes votes older
// than a year and feeds the extension stopped refreshing.
// No request logging, no analytics. Raw ids are hashed at once and never
// stored or logged; client IPs only reach the in-memory rate limiter.
import { BURST_VOTES, MIN_VOTES, ROOM_MIN_VOTES, bump, countInstall, today, expireVotes, installTotal, migrate, setVote, tallies, tally, type D1Database, type Tally } from './db.ts';
import { roomKey, safeEqual, teacherKey, voterKey } from './keys.ts';
import { clientHash, DistinctLimiter, RateLimiter } from './rate-limit.ts';
import { checkSession, makeSession, SESSION_HEADER, turnstileMode, verifyTurnstile } from './session.ts';
import { deleteFeed, expireFeeds, MAX_ICS, parseFeed, parseFeedKeys, putFeed, readFeed } from './feeds.ts';
import { parseIds, parseMany, parseVote, type Ids } from './validate.ts';

export interface Env {
  DB: D1Database;
  /** Secret: the HMAC key for every hash. At least 32 characters. Never change it. */
  PEPPER: string;
  /** Secret: the speed-bump key built into the extension (WXT_VOTES_KEY). Not real authentication. */
  CLIENT_KEY: string;
  /** Optional: comma-separated origins, `*` at the end as a wildcard. */
  ALLOWED_ORIGINS?: string;
  RATE_PER_MINUTE?: string;
  /** Votes per IPv4 address per hour. A whole school often shares one. */
  VOTES_PER_HOUR?: string;
  /** Votes per IPv6 address per hour. Each device has its own address. */
  VOTES_PER_HOUR_V6?: string;
  /** Different students one IPv4 address may vote as per day (a school shares one). */
  STUDENTS_PER_IP?: string;
  /** Different students one IPv6 address may vote as per day (one device). */
  STUDENTS_PER_IP_V6?: string;
  /** Turnstile for votes: off (default), optional or required (see session.ts). */
  TURNSTILE?: string;
  /** Secret: the Turnstile widget's secret key. Required mode without a key refuses verification sessions and vote writes. */
  TURNSTILE_SECRET?: string;
  INSTALLS_PER_HOUR?: string;
  /** Feed uploads per IP per hour. A school shares one IP, and each student uploads after each change. */
  FEEDS_PER_HOUR?: string;
  /** The website (../website), served from the same domain. Missing in tests and local runs. */
  ASSETS?: { fetch(request: Request): Promise<Response> };
}

/** Browsers that have seen the site over HTTPS use only HTTPS for a year. */
export const HSTS = 'max-age=31536000';

export const DEFAULT_ORIGINS = ['chrome-extension://bcjodfpidkofibnfmdobgdmgdelekhdc', 'moz-extension://*', 'safari-web-extension://*'];
export const KEY_HEADER = 'X-Lectiomizer-Key';
const MAX_BODY = 512;
/** POST /v1/tallies carries up to 48 teacher ids. */
const MAX_MANY_BODY = 1024;
/** PUT /v1/feed: the .ics plus JSON escaping (CRLF and the .ics's own backslashes). */
const MAX_FEED_BODY = Math.ceil(MAX_ICS * 1.3) + 256;
const FEED_PATH = /^\/v1\/feed\/([A-Za-z0-9_-]{43})\.ics$/;
/** POST /v1/session carries a Turnstile token (at most 2048 characters). */
const MAX_SESSION_BODY = 2300;
/** Different students one Turnstile session may vote as. */
export const STUDENTS_PER_SESSION = 2;
/** Votes per Turnstile session per hour (the session's lifetime). */
export const VOTES_PER_SESSION = 60;
const DAY_MS = 24 * 60 * 60_000;
const ROUTES = new Set(['PUT /v1/vote', 'POST /v1/session', 'POST /v1/tally', 'POST /v1/tallies', 'POST /v1/install', 'PUT /v1/feed', 'DELETE /v1/feed']);

/** Exact origins, or a prefix ending in * (moz-extension://* — Firefox ids are random per install). */
export const originAllowed = (origin: string, allowed: string[]) => allowed.some((a) => (a.endsWith('*') ? origin.startsWith(a.slice(0, -1)) : origin === a));

const int = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

/** Tests pass a stand-in for Cloudflare's siteverify. */
export function createWorker({ turnstileFetch }: { turnstileFetch?: typeof fetch } = {}) {
  let calls: RateLimiter | null = null;
  let votes: RateLimiter | null = null;
  let votesV6: RateLimiter | null = null;
  let sessions: RateLimiter | null = null;
  const sessionVotes = new RateLimiter(VOTES_PER_SESSION, 60 * 60_000);
  const studentsPerIp = new DistinctLimiter(DAY_MS);
  const studentsPerSession = new DistinctLimiter(60 * 60_000);
  let installs: RateLimiter | null = null;
  let feeds: RateLimiter | null = null;
  let migrated: Promise<void> | null = null;
  const ready = (db: D1Database) =>
    (migrated ??= migrate(db).catch((error) => {
      migrated = null;
      throw error;
    }));

  return {
    async fetch(request: Request, env: Env): Promise<Response> {
      const url = new URL(request.url);
      // Plain http: send everything to https first, website and API alike.
      if (url.protocol === 'http:') {
        url.protocol = 'https:';
        return new Response(null, { status: 301, headers: { Location: url.toString() } });
      }
      // Everything outside /v1/ is the website.
      if (!url.pathname.startsWith('/v1/')) {
        if (!env.ASSETS) return new Response('Not found', { status: 404 });
        const page = await env.ASSETS.fetch(request);
        const response = new Response(page.body, page);
        response.headers.set('Strict-Transport-Security', HSTS);
        return response;
      }

      const allowed = env.ALLOWED_ORIGINS ? env.ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean) : DEFAULT_ORIGINS;
      const origin = request.headers.get('Origin');
      const cors: Record<string, string> =
        origin && originAllowed(origin, allowed)
          ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'PUT, POST, DELETE', 'Access-Control-Allow-Headers': `Content-Type, ${KEY_HEADER}, ${SESSION_HEADER}`, 'Access-Control-Max-Age': '86400', Vary: 'Origin' }
          : {};
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors } });
      const route = `${request.method} ${url.pathname}`;

      // The install count for the website: public, read-only, the same for everyone.
      if (route === 'GET /v1/stats') {
        const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=300' };
        if (!env.DB) return new Response(JSON.stringify({ error: 'not_configured' }), { status: 503, headers });
        try {
          await ready(env.DB);
          return new Response(JSON.stringify({ installs: await installTotal(env.DB) }), { headers });
        } catch (error) {
          console.error(`Fejl: ${(error as Error)?.name ?? 'ukendt'}`);
          return new Response(JSON.stringify({ error: 'server' }), { status: 500, headers: { ...headers, 'Cache-Control': 'no-store' } });
        }
      }

      // A calendar app fetching a feed: no Origin, no key, only the secret link. Calendar
      // services (Google, Proton, Outlook) fetch for many people from a few IPs, so there
      // is no per-IP limit here. Every answer is the same for a wrong and a missing token.
      const feedPath = FEED_PATH.exec(url.pathname);
      if (feedPath && (request.method === 'GET' || request.method === 'HEAD')) {
        const plain = (body: string, status: number) => new Response(request.method === 'HEAD' ? null : body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
        if (!env.DB) return plain('Ikke sat op', 503);
        try {
          await ready(env.DB);
          const ics = await readFeed(env.DB, feedPath[1]!);
          if (ics === null) return plain('Kalenderen findes ikke. Lav et nyt link i Lectiomizer → Indstillinger → Kalender.', 404);
          return new Response(request.method === 'HEAD' ? null : ics, {
            headers: {
              'Content-Type': 'text/calendar; charset=utf-8',
              'Content-Disposition': 'inline; filename="lectio.ics"',
              // Private: the link is a secret, so no shared cache may keep it.
              'Cache-Control': 'private, max-age=900',
              'X-Content-Type-Options': 'nosniff',
              'Referrer-Policy': 'no-referrer',
              'X-Robots-Tag': 'noindex',
              'Strict-Transport-Security': HSTS,
            },
          });
        } catch (error) {
          console.error(`Fejl: ${(error as Error)?.name ?? 'ukendt'}`);
          return plain('Serverfejl', 500);
        }
      }

      if (!env.DB || !env.PEPPER || env.PEPPER.length < 32 || !env.CLIENT_KEY) return json({ error: 'not_configured' }, 503);
      // Only the extension may call. A page from any other origin is turned away
      // (requests without an Origin, e.g. curl, can't be told apart).
      if (origin && !originAllowed(origin, allowed)) return json({ error: 'origin' }, 403);
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

      if (!ROUTES.has(route)) return json({ error: 'not_found' }, 404);
      // A speed bump against casual scripts, not authentication: the key ships inside the extension.
      if (!safeEqual(request.headers.get(KEY_HEADER) ?? '', env.CLIENT_KEY)) return json({ error: 'key' }, 401);

      calls ??= new RateLimiter(int(env.RATE_PER_MINUTE, 60), 60_000);
      votes ??= new RateLimiter(int(env.VOTES_PER_HOUR, 20), 60 * 60_000);
      votesV6 ??= new RateLimiter(int(env.VOTES_PER_HOUR_V6, 30), 60 * 60_000);
      const ip = request.headers.get('CF-Connecting-IP');
      const v6 = !!ip?.includes(':');
      const client = await clientHash(ip ?? 'unknown');
      if (!calls.hit(client)) return json({ error: 'rate_limited' }, 429);

      // A new install: no body, nothing stored but today's count. A whole class may install
      // from one school IP, so the limit is per hour and generous, but it stops a loop.
      if (route === 'POST /v1/install') {
        installs ??= new RateLimiter(int(env.INSTALLS_PER_HOUR, 60), 60 * 60_000);
        if (!installs.hit(client)) return json({ error: 'rate_limited' }, 429);
        try {
          await ready(env.DB);
          await countInstall(env.DB);
          return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store', ...cors } });
        } catch (error) {
          console.error(`Fejl: ${(error as Error)?.name ?? 'ukendt'}`);
          return json({ error: 'server' }, 500);
        }
      }

      const maxBody = route === 'PUT /v1/feed' ? MAX_FEED_BODY : route === 'POST /v1/session' ? MAX_SESSION_BODY : route === 'POST /v1/tallies' ? MAX_MANY_BODY : MAX_BODY;
      if (Number(request.headers.get('Content-Length') ?? 0) > maxBody) return json({ error: 'too_large' }, 413);
      const text = await request.text();
      if (text.length > maxBody) return json({ error: 'too_large' }, 413);
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        return json({ error: 'invalid' }, 400);
      }

      const turnstile = turnstileMode(env.TURNSTILE, env.TURNSTILE_SECRET);
      if (turnstile === 'unavailable' && (route === 'POST /v1/session' || route === 'PUT /v1/vote')) {
        return json({ error: 'verification_unavailable' }, 503);
      }
      // A Turnstile token from website/verify.html, traded for a signed session (session.ts).
      if (route === 'POST /v1/session') {
        if (turnstile === 'off') return json({ error: 'turnstile_off' }, 503);
        const token = (body as { token?: unknown } | null)?.token;
        if (typeof token !== 'string' || !token || token.length > 2048) return json({ error: 'invalid' }, 400);
        sessions ??= new RateLimiter(30, 60 * 60_000);
        if (!sessions.hit(client)) return json({ error: 'rate_limited' }, 429);
        try {
          if (!(await verifyTurnstile(env.TURNSTILE_SECRET!, token, ip, url.hostname, turnstileFetch))) return json({ error: 'turnstile' }, 403);
          return json(await makeSession(env.PEPPER));
        } catch (error) {
          console.error(`Fejl: ${(error as Error)?.name ?? 'ukendt'}`);
          return json({ error: 'server' }, 500);
        }
      }

      // Calendar feeds (feeds.ts). The token and write key are dropped after the call.
      if (route === 'PUT /v1/feed' || route === 'DELETE /v1/feed') {
        const upload = route === 'PUT /v1/feed' ? parseFeed(body) : null;
        const input = upload ?? parseFeedKeys(body);
        if (!input || (route === 'PUT /v1/feed' && !upload)) return json({ error: 'invalid' }, 400);
        feeds ??= new RateLimiter(int(env.FEEDS_PER_HOUR, 120), 60 * 60_000);
        if (!feeds.hit(client)) return json({ error: 'rate_limited' }, 429);
        try {
          await ready(env.DB);
          const ok = upload ? await putFeed(env.DB, upload.token, upload.write, upload.ics, today()) : await deleteFeed(env.DB, input.token, input.write);
          return ok ? new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store', ...cors } }) : json({ error: 'forbidden' }, 403);
        } catch (error) {
          console.error(`Fejl: ${(error as Error)?.name ?? 'ukendt'}`);
          return json({ error: 'server' }, 500);
        }
      }

      try {
        await ready(env.DB);
        // Teachers and rooms share the votes table; their keys differ by prefix ("teacher:" / "room:").
        const keysOf = async (ids: Ids) => {
          const tKey = await (ids.kind === 'room' ? roomKey : teacherKey)(env.PEPPER, ids.schoolId, ids.teacherId);
          return { tKey, vKey: await voterKey(env.PEPPER, ids.schoolId, ids.studentId, tKey) };
        };

        // Extensions up to 2.2.12 drop a tally whose score is null (and with it the
        // 👍/👎 buttons), so they get 0 for a hidden score. Newer ones ask with ?hidden=1.
        const old = url.searchParams.get('hidden') !== '1';
        // Rooms show their score at once; teachers only after MIN_VOTES votes.
        const minOf = (ids: { kind: Ids['kind'] }) => (ids.kind === 'room' ? ROOM_MIN_VOTES : MIN_VOTES);
        const out = (t: Tally): Tally => (old && !('optedOut' in t) && t.score === null ? { ...t, score: 0 } : t);

        if (route === 'POST /v1/tallies') {
          // The teacher (or room) list: every tally in one call, keyed by id.
          const input = parseMany(body);
          if (!input) return json({ error: 'invalid' }, 400);
          const pairs = await Promise.all(input.teacherIds.map(async (teacherId) => {
            const { tKey, vKey } = await keysOf({ schoolId: input.schoolId, kind: input.kind, teacherId, studentId: input.studentId });
            return [tKey, vKey] as [string, string];
          }));
          const answers = await tallies(env.DB, pairs, minOf(input));
          return json({ tallies: Object.fromEntries(input.teacherIds.map((id, i) => [id, out(answers[i])])) });
        }

        if (route === 'POST /v1/tally') {
          const input = parseIds(body);
          if (!input) return json({ error: 'invalid' }, 400);
          const { tKey, vKey } = await keysOf(input);
          return json(out(await tally(env.DB, tKey, vKey, minOf(input))));
        }

        const input = parseVote(body);
        if (!input) return json({ error: 'invalid' }, 400);
        // Turnstile: a sent session must be valid; without one, only while it isn't required.
        const sent = request.headers.get(SESSION_HEADER);
        const session = sent && turnstile !== 'off' ? await checkSession(env.PEPPER, sent) : null;
        if ((sent && turnstile !== 'off' && !session) || (turnstile === 'required' && !session)) return json({ error: 'session' }, 401);
        if (!(v6 ? votesV6 : votes).hit(client)) return json({ error: 'rate_limited' }, 429);
        // One device votes as one student. Many made-up elev-ids from one IP or session is ballot stuffing.
        const student = await clientHash(`student:${input.schoolId}:${input.studentId}`);
        if (!studentsPerIp.hit(client, student, v6 ? int(env.STUDENTS_PER_IP_V6, 3) : int(env.STUDENTS_PER_IP, 100))) return json({ error: 'rate_limited' }, 429);
        if (session && (!sessionVotes.hit(session) || !studentsPerSession.hit(session, student, STUDENTS_PER_SESSION))) return json({ error: 'session' }, 401);
        const { tKey, vKey } = await keysOf(input);
        const current = await tally(env.DB, tKey, vKey);
        if ('optedOut' in current) return json({ optedOut: true }, 403);
        // Burst limit per teacher: many votes on one teacher in a short time looks like ballot stuffing.
        if ((await bump(env.DB, tKey)) > BURST_VOTES) return json({ error: 'busy' }, 429);
        if (!(await setVote(env.DB, tKey, vKey, input.value))) return json({ optedOut: true }, 403);
        return json(out(await tally(env.DB, tKey, vKey, minOf(input))));
      } catch (error) {
        // Never log the request or the error's message (it could quote input), only its kind.
        console.error(`Fejl: ${(error as Error)?.name ?? 'ukendt'}`);
        return json({ error: 'server' }, 500);
      }
    },

    /** The Cron Trigger (daily): deletes votes that haven't been changed for a year, and stale feeds. */
    async scheduled(_event: unknown, env: Env): Promise<void> {
      if (!env.DB) return;
      await migrate(env.DB);
      const deleted = await expireVotes(env.DB);
      const feedsDeleted = await expireFeeds(env.DB);
      // Only counts, nothing about whose votes or feeds.
      console.log(`Udløbne stemmer slettet: ${deleted}. Udløbne kalendere slettet: ${feedsDeleted}`);
    },
  };
}

export default createWorker();
