// Turns a page from an iBog's API into blocks Lectiomizer draws itself. The
// text comes as HTML from the publisher's editor; it is rebuilt from an allow
// list (like RichText's sanitize for Lectio), with links to other pages of the
// book kept inside the reader and formulas (SVG images) kept in line.

import type { RawElement, RawPage } from './client';
import { bookRoute, pageIdOf } from './links';
import { videoFor, type BookVideo } from './video';

export type Tone = 'assignment' | 'example' | 'rule' | 'definition' | 'facts' | 'overview' | 'source' | 'box';

export interface BookImage {
  src: string;
  /** A larger copy, when the book has one. */
  full: string;
  alt: string;
  caption: string;
}

export type Block =
  | { kind: 'text'; id: number; header: string; html: string; images: BookImage[]; imagesBelow: boolean; tone: Tone | null; credits: string }
  | { kind: 'image'; id: number; header: string; label: string; caption: string; images: BookImage[]; credits: string }
  | { kind: 'embed'; id: number; header: string; url: string; video: BookVideo | null; label: string; caption: string; credits: string }
  | { kind: 'group'; id: number; header: string; tone: Tone | null; children: Block[]; credits: string };

export interface ReaderPage {
  id: number;
  title: string;
  crumbs: { id: number; title: string }[];
  blocks: Block[];
  /** Only a preview: the student has no access to this page. */
  locked: boolean;
}

const TONES: Record<string, Tone> = {
  'assignment-exercise': 'assignment',
  assignment: 'assignment',
  exercise: 'assignment',
  example: 'example',
  rule: 'rule',
  definition: 'definition',
  facts: 'facts',
  overview: 'overview',
  'original-material': 'source',
};

export const TONE_LABEL: Record<Tone, string> = {
  assignment: 'Opgave',
  example: 'Eksempel',
  rule: 'Sætning',
  definition: 'Definition',
  facts: 'Fakta',
  overview: 'Overblik',
  source: 'Tekst',
  box: '',
};

function toneOf(el: RawElement): Tone | null {
  const t = el.appearance?.extendedcmsElementType || '';
  if (!t) return null;
  return TONES[t] ?? (/assign|exerc|opgave/i.test(t) ? 'assignment' : 'box');
}

// ---------------------------------------------------------------- HTML

const ALLOWED = new Set([
  'A', 'B', 'STRONG', 'I', 'EM', 'U', 'P', 'BR', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH', 'CAPTION',
  'BLOCKQUOTE', 'SPAN', 'DIV', 'IMG', 'PRE', 'CODE', 'HR', 'SUB', 'SUP', 'S', 'DEL', 'INS', 'CITE', 'SMALL', 'MARK', 'Q', 'ABBR', 'DL', 'DT', 'DD', 'FIGURE', 'FIGCAPTION',
]);
const DROP = /^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|INPUT|SELECT|BUTTON|TEXTAREA|FORM|NOSCRIPT|TEMPLATE|SVG|VIDEO|AUDIO|LINK|META)$/;

/** The page id when `href` points at a page of the same book, else null. */
export function bookPageId(href: string, host: string): number | null {
  try {
    const url = new URL(href, `https://${host}/`);
    return url.hostname === host ? pageIdOf(url) : null;
  } catch {
    return null;
  }
}

function absolute(src: string, host: string): string {
  try {
    const url = new URL(src, `https://${host}/`);
    return /^https?:$/.test(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

/** Our own class for the few of the book's classes that carry meaning. */
function classFor(el: Element): string {
  const c = el.classList;
  if (el.tagName === 'IMG') {
    if (c.contains('tx-gt3math-display')) return 'ib-math ib-math-display';
    if ([...c].some((x) => x.startsWith('tx-gt3math'))) return 'ib-math';
  }
  if (c.contains('math-display')) return 'ib-math-block';
  if (c.contains('numbering')) return 'ib-num';
  if (c.contains('kilde') || c.contains('source')) return 'ib-source';
  return '';
}

/** Rebuilds the book's HTML from the allow list. Links to the book's own pages open in the reader. */
export function sanitizeBookHtml(html: string, host: string): string {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${html}`, 'text/html');
  const out = doc.createElement('div');
  const copy = (src: Node, dst: Node) => {
    for (const child of Array.from(src.childNodes)) {
      if (child.nodeType === 3) {
        dst.appendChild(doc.createTextNode(child.textContent || ''));
        continue;
      }
      if (child.nodeType !== 1) continue;
      const el = child as Element;
      if (DROP.test(el.tagName)) continue;
      if (!ALLOWED.has(el.tagName)) {
        copy(el, dst);
        continue;
      }
      const next = doc.createElement(el.tagName);
      const cls = classFor(el);
      if (cls) next.setAttribute('class', cls);
      if (el.tagName === 'A') {
        const href = el.getAttribute('href') || '';
        const abs = absolute(href, host);
        if (abs && !href.startsWith('#')) {
          const route = bookRoute(abs, host);
          next.setAttribute('href', route ? `#${route}` : abs);
          if (!route) {
            next.setAttribute('target', '_blank');
            next.setAttribute('rel', 'noreferrer');
          }
        }
      }
      if (el.tagName === 'IMG') {
        const src = absolute(el.getAttribute('src') || '', host);
        if (!src) continue;
        next.setAttribute('src', src);
        next.setAttribute('alt', el.getAttribute('alt') || '');
        next.setAttribute('loading', 'lazy');
        // Inline formulas sit on the baseline by a small offset.
        const align = (el.getAttribute('style') || '').match(/vertical-align:\s*(-?\d+(?:\.\d+)?(?:pt|px|em))/i);
        if (align) next.setAttribute('style', `vertical-align: ${align[1]}`);
        for (const a of ['width', 'height']) {
          const v = el.getAttribute(a);
          if (v && /^\d{1,4}$/.test(v)) next.setAttribute(a, v);
        }
      }
      if (el.tagName === 'TD' || el.tagName === 'TH') for (const a of ['colspan', 'rowspan']) if (/^\d{1,3}$/.test(el.getAttribute(a) || '')) next.setAttribute(a, el.getAttribute(a)!);
      if (el.tagName === 'OL' && /^\d{1,4}$/.test(el.getAttribute('start') || '')) next.setAttribute('start', el.getAttribute('start')!);
      copy(el, next);
      dst.appendChild(next);
    }
  };
  copy(doc.body, out);
  return out.innerHTML.trim();
}

/** A header (sometimes wrapped in <p>) as inline markup. */
export function inlineHtml(html: string, host: string): string {
  return sanitizeBookHtml(html, host)
    .replace(/<\/?(p|div)\b[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Visible text of a bit of HTML: is there anything to show? */
const hasText = (html: string) => /<img\b/i.test(html) || html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim().length > 0;

// ---------------------------------------------------------------- elements

function galleryImages(content: Record<string, any> | undefined, host: string): BookImage[] {
  const rows = content?.gallery?.rows;
  if (!rows || typeof rows !== 'object') return [];
  const out: BookImage[] = [];
  for (const row of Object.values<any>(rows)) {
    for (const col of Object.values<any>(row?.columns || {})) {
      const src = absolute(col?.publicUrl || '', host);
      if (!src) continue;
      const p = col.properties || {};
      out.push({
        src,
        full: absolute(col.highslide?.publicUrl || '', host) || src,
        alt: p.alternative || p.title || '',
        caption: [p.caption, p.description].filter(Boolean).join(' ').trim(),
      });
    }
  }
  return out;
}

function credits(content: Record<string, any> | undefined, host: string): string {
  const meta = content?.elementMetaData;
  if (!meta || Array.isArray(meta)) return '';
  const parts = [meta.credits, meta.source, meta.copyright].filter((x) => typeof x === 'string' && x.trim());
  return parts.map((p) => inlineHtml(p, host)).filter(Boolean).join(' · ');
}

function toBlock(el: RawElement, host: string): Block | null {
  const c = el.content || {};
  const header = c.header ? inlineHtml(String(c.header), host) : '';
  const credit = credits(c, host);
  switch (el.type) {
    case 'image': {
      const images = galleryImages(c, host);
      if (!images.length) return null;
      const meta = c.imageMetaData || {};
      return { kind: 'image', id: el.id, header, label: String(meta.medialabels || ''), caption: inlineHtml(String(meta.imagecaption || ''), host), images, credits: credit };
    }
    case 'systime_embed_pi1': {
      const url = absolute(String(c.url || ''), host);
      if (!url) return null;
      const meta = c.imageMetaData || {};
      const caption = [c.elementMetaData?.caption, meta.imagecaption].map((x) => (typeof x === 'string' ? inlineHtml(x, host) : '')).find(Boolean) || '';
      return { kind: 'embed', id: el.id, header, url, video: videoFor(url, String(c.template || '')), label: String(meta.medialabels || ''), caption, credits: credit };
    }
    case 'systimenews_newsfeed':
    case 'menu_subpages':
    case 'menu_section':
      return null;
    default: {
      const html = sanitizeBookHtml(String(c.bodytext || ''), host);
      const images = galleryImages(c, host);
      if (!hasText(html) && !images.length && !header) return null;
      return { kind: 'text', id: el.id, header, html: hasText(html) ? html : '', images, imagesBelow: c.gallery?.position?.vertical === 'below', tone: toneOf(el), credits: credit };
    }
  }
}

/** Blocks in reading order; the book's "group" start/end elements become boxes around what they hold. */
export function toBlocks(elements: RawElement[], host: string): Block[] {
  const root: Block[] = [];
  const stack: Extract<Block, { kind: 'group' }>[] = [];
  const target = () => (stack.length ? stack[stack.length - 1].children : root);
  for (const el of elements) {
    if (el.type === 'extended_cms_group_open') {
      const c = el.content || {};
      const group: Extract<Block, { kind: 'group' }> = { kind: 'group', id: el.id, header: c.header ? inlineHtml(String(c.header), host) : '', tone: toneOf(el), children: [], credits: credits(c, host) };
      target().push(group);
      stack.push(group);
    } else if (el.type === 'extended_cms_group_close') {
      stack.pop();
    } else {
      const block = toBlock(el, host);
      if (block) target().push(block);
    }
  }
  return root;
}

export function toReaderPage(raw: RawPage, host: string, id: number): ReaderPage {
  const elements = Object.keys(raw.content || {})
    .sort()
    .flatMap((col) => raw.content![col] || []);
  const crumbs = (raw.page?.breadcrumbs || [])
    .map((b) => ({ id: bookPageId(b.link, host) ?? 0, title: b.title }))
    .filter((b) => b.id);
  return {
    id: raw.page?.id || id,
    title: raw.page?.title || '',
    crumbs,
    blocks: toBlocks(elements, host),
    locked: raw.status === 403,
  };
}
