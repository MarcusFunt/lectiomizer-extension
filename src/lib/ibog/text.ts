import { getBook, getBookPage } from './client';
import { toReaderPage, type Block, type ReaderPage } from './render';

// Use only the reader's visible content. A template keeps images inert, and
// alt text preserves inline formulas without sending image URLs or markup.
function plain(html: string) {
  if (!html) return '';
  const template = document.createElement('template');
  template.innerHTML = html;
  for (const img of template.content.querySelectorAll('img')) img.replaceWith(img.alt);
  for (const el of template.content.querySelectorAll('br,p,li,h1,h2,h3,h4,h5,h6,div,tr,blockquote')) el.after('\n');
  for (const cell of template.content.querySelectorAll('th,td')) cell.after(' ');
  return template.content.textContent || '';
}

function blockText(block: Block): string {
  const lines = [plain(block.header)];
  if (block.kind === 'group') lines.push(...block.children.map(blockText));
  else if (block.kind === 'text') lines.push(plain(block.html));
  else lines.push(plain(block.caption));
  if ('images' in block) lines.push(...block.images.map((image) => image.caption || image.alt));
  return lines.filter(Boolean).join('\n');
}

export function pageText(page: ReaderPage) {
  if (page.locked) throw new Error('Du har kun adgang til en del af siden. Tjek din adgang på ibog.dk.');
  const body = page.blocks.map(blockText).join('\n').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
  if (!body) throw new Error('Der er ingen tekst at opsummere på siden.');
  return [page.title, body].filter(Boolean).join('\n\n');
}

export async function loadReaderPage(host: string, id: number, signal?: AbortSignal) {
  await getBook(host, signal); // establishes the book's session
  return toReaderPage(await getBookPage(host, id, signal), host, id);
}
