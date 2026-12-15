// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { runBookTool } from '@/lib/agent/books';
import { CHAT_SPECS, TOOL_SPECS } from '@/lib/agent/tool-specs.js';
import { completionsBody } from '@/lib/agent/completions';
import { readingPages } from '@/lib/ibog/links';
import { toReaderPage } from '@/lib/ibog/render';
import { pageText } from '@/lib/ibog/text';
import { getBookPage } from '@/lib/ibog/client';

const host = 'bio.systime.dk';
vi.mock('@/lib/ibog/client', async (original) => ({
  ...await original<typeof import('@/lib/ibog/client')>(),
  getLibrary: async () => ({ user: 'Elev', books: [{ title: 'Cellen', subjects: ['Biologi'], host: 'bio.systime.dk', kinds: [], levels: [], educations: [] }] }),
  getBook: async () => ({ title: 'Cellen', token: 'private-token', frontId: 1, toc: [{ id: 2, title: 'DNA', children: [] }, { id: 3, title: 'Låst', locked: true, children: [] }] }),
  getBookPage: vi.fn(async () => ({ page: { title: 'DNA' }, content: { col: [{ type: 'text', content: { bodytext: '<p>Arvemasse</p>' } }] } })),
}));

describe('iBøger in the assistant', () => {
  it('finds linked and pasted readings once per page, ignoring unrelated links and fragment ids', () => {
    const node = document.createElement('div');
    node.innerHTML = `<a href="https://${host}/?id=2#c4">DNA</a> (https://${host}/index.php?id=2#c5). <a href="https://example.org/?id=4">Andet</a>`;
    expect(readingPages([node, 'Læs https://bio.systime.dk/?id=3.'])).toEqual([
      { host, id: 2, label: 'DNA' }, { host, id: 3, label: 'side 3' },
    ]);
  });

  it('preserves groups, headings and inline formulas without HTML, scripts or URLs', () => {
    const page = toReaderPage({ content: { main: [
      { id: 1, type: 'extended_cms_group_open', content: { header: '<b>Energi</b>' } },
      { id: 2, type: 'text', content: { bodytext: '<p>Formel <img src="/a.svg" alt="E=mc²"></p><p>Forklaring</p><script>hidden</script>' } },
    ] } }, host, 2);
    expect(pageText(page)).toBe('Energi\nFormel E=mc²\nForklaring');
    expect(() => pageText({ ...page, locked: true })).toThrow(/adgang/);
    expect(() => pageText({ ...page, blocks: [] })).toThrow(/ingen tekst/);
  });

  it('finds, opens and reads the requested page without returning credentials', async () => {
    expect((await runBookTool('list_books', { search: 'biologi' })).text).toContain(host);
    const book = await runBookTool('get_book', { host });
    expect(book.text).toContain('2 · DNA');
    expect(JSON.stringify(book)).not.toMatch(/private-token|Låst/);
    const page = await runBookTool('read_book_page', { host, page: 2 });
    expect(page.href).toBe('https://bio.systime.dk/?id=2');
    expect(page.text).toContain('Arvemasse');
    expect(getBookPage).toHaveBeenCalledWith(host, 2, undefined);
  });

  it('refuses arbitrary hosts, invalid ids and locked previews', async () => {
    vi.mocked(getBookPage).mockClear();
    for (const args of [{ host: 'example.com', page: 1 }, { host: 'example.com/?x=.systime.dk', page: 2 }, { host, page: -1 }]) {
      expect((await runBookTool('read_book_page', args)).ok).toBe(false);
    }
    expect(getBookPage).not.toHaveBeenCalled();
    vi.mocked(getBookPage).mockResolvedValueOnce({ status: 403 });
    expect((await runBookTool('read_book_page', { host, page: 2 })).ok).toBe(false);
  });

  it('does not expose book-reading tools by default and disables tools for standalone summaries', () => {
    expect(CHAT_SPECS.map(t => t.name)).not.toContain('read_book_page');
    expect(TOOL_SPECS.map(t => t.name)).not.toContain('read_book_page');
    expect(completionsBody({ instructions: '', model: 'test', input: [], baseUrl: '', allowTools: false })).not.toHaveProperty('tools');
  });
});
