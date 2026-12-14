import { IBOG_DOMAINS } from './origins';

function positiveId(value: string | null): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** Both the old index.php links and today's /?id=… address the same pages. */
export function pageIdOf(url: URL): number | null {
  if (!/^https?:$/.test(url.protocol) || url.port || url.username || url.password) return null;
  if (url.pathname !== '/' && url.pathname !== '/index.php') return null;
  return positiveId(url.searchParams.get('id'));
}

/** Only publisher subdomains are book sites. A book from the shelf can also
 * link to its own pages when its publisher isn't in the list yet. */
export function bookRoute(href: URL | string, currentHost?: string): string | null {
  let url: URL;
  try {
    url = typeof href === 'string' ? new URL(href) : href;
  } catch {
    return null;
  }
  const host = url.hostname;
  if (host !== currentHost && (host.startsWith('www.') || !IBOG_DOMAINS.some((domain) => host.endsWith(`.${domain}`)))) return null;
  const page = pageIdOf(url);
  if (!page) return null;
  const cid = url.hash.startsWith('#c') && positiveId(url.hash.slice(2));
  return `/books/read/${host}?page=${page}${cid ? `&c=${cid}` : ''}`;
}

/** Teachers also paste addresses as text, often in parentheses or followed by a full stop. */
export function bookTextParts(text: string) {
  const parts: (string | { label: string; route: string })[] = [];
  let start = 0;
  for (const match of text.matchAll(/\bhttps?:\/\/[^\s<>"']+/gi)) {
    const label = match[0].replace(/[.,;:!?)}\]»”]+$/, '');
    const route = bookRoute(label);
    if (!route) continue;
    if (match.index > start) parts.push(text.slice(start, match.index));
    parts.push({ label, route });
    start = match.index + label.length;
  }
  if (start < text.length) parts.push(text.slice(start));
  return parts;
}
