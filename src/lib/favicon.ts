// The tab icon in the accent colour. Coral keeps the PNGs from public/icon; the other presets get
// docs/logo.svg with its gradient swapped for one in their hue (same lightness and chroma as coral's).
import type { Settings } from './settings';

type Accent = NonNullable<Settings['accent']>;

const GRADIENTS: Record<Exclude<Accent, 'coral'>, [top: string, bottom: string]> = {
  blue: ['#247adc', '#055bb1'],
  green: ['#119255', '#00713b'],
  violet: ['#855ed8', '#6642ae'],
  pink: ['#c73d8b', '#9e226a'],
};

const logo = ([top, bottom]: [string, string]) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">` +
  `<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs>` +
  `<rect x="4" y="4" width="120" height="120" rx="28" fill="url(#bg)"/>` +
  `<rect x="4.5" y="4.5" width="119" height="119" rx="27.5" fill="none" stroke="#fff" stroke-opacity=".14"/>` +
  `<g transform="translate(0 3)">` +
  `<path d="M36 34a8 8 0 0 1 16 0v46h40a8 8 0 0 1 0 16H44a8 8 0 0 1-8-8z" fill="#fff"/>` +
  `<rect x="62" y="26" width="30" height="30" rx="8" fill="#fff" fill-opacity=".92"/>` +
  `<rect x="62" y="61" width="30" height="11" rx="5.5" fill="#fff" fill-opacity=".45"/>` +
  `</g></svg>`;

// The page's own <link rel="icon">s, taken out while another accent is shown: a browser picks
// among all icon links by size, so they can't stay next to the SVG.
let pngs: HTMLLinkElement[] = [];
let svg: HTMLLinkElement | undefined;

export function applyFavicon(accent: Accent = 'coral') {
  if (accent === 'coral') {
    if (!svg) return;
    svg.replaceWith(...pngs);
    svg = undefined;
    pngs = [];
    return;
  }
  if (!svg) {
    pngs = [...document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]')];
    if (!pngs.length) return; // no tab icon here (the popup, the mobile app)
    svg = Object.assign(document.createElement('link'), { rel: 'icon', type: 'image/svg+xml' });
    pngs[0].before(svg);
    pngs.forEach((link) => link.remove());
  }
  svg.href = `data:image/svg+xml,${encodeURIComponent(logo(GRADIENTS[accent]))}`;
}
