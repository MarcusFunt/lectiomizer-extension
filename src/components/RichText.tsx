import { useEffect, useMemo, useRef } from 'react';
import { bookRoute, bookTextParts } from '@/lib/ibog/links';
import { appRoute } from '@/lib/lectio/paths';
import { embedsIn } from './embeds';
import { LinkEmbeds } from './LinkEmbeds';
import { deferLectioImages, loadLectioImages } from './lectio-media';

const ALLOWED = new Set(['A', 'B', 'STRONG', 'I', 'EM', 'U', 'P', 'BR', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'H4', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'BLOCKQUOTE', 'SPAN', 'DIV', 'IMG', 'PRE', 'CODE', 'HR', 'SUB', 'SUP', 'S', 'STRIKE', 'DEL', 'U']);

/** Inline styles worth keeping from Lectio's editor: colours, alignment, indent. */
const STYLE = /^(color|background-color|text-align|margin-left)$/;
const STYLE_VALUE = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+|\d{1,4}(\.\d+)?px)$/i;
function safeStyle(style: string | null): string {
  if (!style) return '';
  return style
    .split(';')
    .map((d) => d.split(':').map((x) => x.trim()))
    .filter(([k, v]) => k && v && STYLE.test(k.toLowerCase()) && STYLE_VALUE.test(v))
    .map(([k, v]) => `${k.toLowerCase()}: ${v}`)
    .join('; ');
}

/** Lectio shows a message's [b], [i] and [u] as <span class="bb_b|bb_i|bb_u">. */
const BB_TAGS: Record<string, string> = { bb_b: 'STRONG', bb_i: 'EM', bb_u: 'U' };
function bbTag(el: Element): string {
  for (const c of Array.from(el.classList)) if (BB_TAGS[c]) return BB_TAGS[c];
  return 'SPAN';
}

/** Sanitise Lectio HTML (an Element from a fetched page) into safe markup. Links to known pages stay in-app. */
export function sanitize(node: Element | null | undefined): string {
  if (!node) return '';
  // Even a detached img can start a request in the live document. Build in
  // an inert template until Lectio images have been deferred for display.
  const doc = document.createElement('template').content.ownerDocument;
  const out = doc.createElement('div');
  const copy = (src: Node, dst: Element) => {
    for (const child of Array.from(src.childNodes)) {
      if (child.nodeType === 3) {
        const text = child.textContent || '';
        if (!/https?:\/\//i.test(text) || dst.closest('a, code, pre')) {
          dst.append(text);
          continue;
        }
        for (const part of bookTextParts(text)) {
          if (typeof part === 'string') dst.append(part);
          else {
            const link = doc.createElement('a');
            link.setAttribute('href', `#${part.route}`);
            link.textContent = part.label;
            dst.append(link);
          }
        }
      } else if (child.nodeType === 1) {
        const el = child as Element;
        if (!ALLOWED.has(el.tagName)) {
          if (!/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|INPUT|SELECT|BUTTON|TEXTAREA|FORM)$/.test(el.tagName)) copy(el, dst);
          continue;
        }
        const next = doc.createElement(el.tagName === 'SPAN' ? bbTag(el) : el.tagName);
        if (el.tagName === 'A') {
          const href = (el as HTMLAnchorElement).href;
          if (/^https?:/.test(href)) {
            const route = appRoute(href);
            next.setAttribute('href', route ? `#${route}` : href);
            if (!route) {
              next.setAttribute('target', '_blank');
              next.setAttribute('rel', 'noreferrer');
            }
          }
        }
        if (el.tagName === 'IMG') {
          const src = (el as HTMLImageElement).src;
          if (/^https?:/.test(src)) next.setAttribute('src', src);
          next.setAttribute('alt', el.getAttribute('alt') || '');
        }
        const style = safeStyle(el.getAttribute('style'));
        if (style) next.setAttribute('style', style);
        if (el.tagName === 'TD' || el.tagName === 'TH') for (const a of ['colspan', 'rowspan']) if (el.hasAttribute(a)) next.setAttribute(a, el.getAttribute(a)!);
        dst.appendChild(next);
        copy(el, next);
      }
    }
  };
  copy(node, out);
  return out.innerHTML;
}

/** Plain lesson notes and headings can contain the same links as rich text. */
export function BookText({ text, href }: { text: string; href?: string }) {
  const route = href && bookRoute(href);
  const parts = route ? [{ label: text, route }] : bookTextParts(text);
  return parts.map((part, i) => typeof part === 'string' ? part : (
    <a key={i} className="break-all text-accent-soft-fg underline decoration-accent/40 underline-offset-2 hover:decoration-accent" href={`#${part.route}`}>{part.label}</a>
  ));
}

/** Only for markup returned by sanitize(), including stored study blocks. */
export function SanitizedText({ html, className }: { html: string; className?: string }) {
  const markup = useMemo(() => deferLectioImages(html), [html]);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => (root.current ? loadLectioImages(root.current) : undefined), [markup]);
  return <div ref={root} className={`prose-lectio ${className ?? ''}`} dangerouslySetInnerHTML={{ __html: markup }} />;
}

/** `embeds` also shows the files, videos and pictures the text links to, under it. */
export function RichText({ node, html, className, embeds }: { node?: Element | null; html?: string; className?: string; embeds?: boolean }) {
  const markup = useMemo(() => {
    if (node) return sanitize(node);
    if (html) return sanitize(new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html').body.firstElementChild);
    return '';
  }, [node, html]);
  const linked = useMemo(() => (embeds ? embedsIn(node) : []), [embeds, node]);
  const text = <SanitizedText html={markup} className={className} />;
  if (!linked.length) return text;
  return (
    <>
      {text}
      <LinkEmbeds embeds={linked} className="mt-2.5" />
    </>
  );
}
