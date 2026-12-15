import { flattenToc, getBook, getLibrary, IbogLoginError, IbogPermissionError } from '../ibog/client';
import { searchBooks } from '../ibog/shelf';
import { bookRoute } from '../ibog/links';
import { loadReaderPage, pageText } from '../ibog/text';
import { OUTPUT_LIMIT, type ToolResult } from './tools';

const clip = (s: string) => s.length > OUTPUT_LIMIT ? s.slice(0, OUTPUT_LIMIT) + '\n[… afkortet]' : s;

// Only the in-app assistant has book tools. MCP stays scoped to Lectio.
export async function runBookTool(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<ToolResult> {
  try {
    if (name === 'list_books') {
      const { books } = await getLibrary(signal);
      const query = String(args.search ?? '');
      const lines = searchBooks(books, query).map(b => [b.title, b.subjects.join(', '), b.host].filter(Boolean).join(' · '));
      return { ok: true, label: 'Læste boghylden', text: clip(lines.join('\n') || 'Ingen iBøger fundet.') };
    }
    const host = String(args.host ?? '').trim().toLowerCase();
    const href = (id: number) => `https://${host}/?id=${id}`;
    if (!/^[a-z0-9.-]+$/.test(host) || (!bookRoute(href(1)) && !(await getLibrary(signal)).books.some(b => b.host === host))) {
      throw new Error('Vælg en bog fra boghylden eller et iBog-link.');
    }
    if (name === 'get_book') {
      const book = await getBook(host, signal);
      const pages = flattenToc(book.toc).filter(p => !p.locked).map(p => `${p.id} · ${p.title}`);
      return { ok: true, label: `Åbnede ${book.title}`, href: href(book.frontId), text: clip([`[${book.title}](${href(book.frontId)})`, 'Side-id · titel', ...pages].join('\n')) };
    }
    const id = Number(args.page);
    if (!Number.isSafeInteger(id) || id < 1) throw new Error('Ugyldigt side-id.');
    const page = await loadReaderPage(host, id, signal);
    return { ok: true, label: `Læste ${page.title || 'bogsiden'}`, href: href(id), text: clip(`${href(id)}\n${pageText(page)}`) };
  } catch (error) {
    const text = error instanceof IbogLoginError || error instanceof IbogPermissionError
      ? 'Åbn Bøger i Lectiomizer, giv adgang og log ind på ibog.dk. Prøv derefter igen.'
      : error instanceof Error ? error.message : 'Kunne ikke læse bogen.';
    return { ok: false, label: 'Kunne ikke læse iBogen', text };
  }
}
