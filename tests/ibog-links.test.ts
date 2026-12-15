// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createHashRouter, RouterProvider } from 'react-router';
import { BookText, RichText, sanitize } from '@/components/RichText';
import ReaderPage from '@/features/books/ReaderPage';
import { asAttachment } from '@/features/lesson/lesson-utils';
import { appRoute } from '@/lib/lectio/paths';
import { setItem, removeItems } from '@/lib/storage';

vi.mock('@/features/studienet/StudienetRelated', () => ({ StudienetRelated: () => null }));

const host = 'idehistorie.systime.dk';
const href = `https://${host}/?id=177`;
const route = `/books/read/${host}?page=177`;
const article = (html: string) => new DOMParser().parseFromString(`<article>${html}</article>`, 'text/html').body.firstElementChild!;

describe('iBog links in Lectio', () => {
  it('keeps the page and optional section, including older links and nested publisher subdomains', () => {
    expect(appRoute(href)).toBe(route);
    expect(appRoute(`http://${host}/index.php?lang=da&id=177#c2650`)).toBe(`${route}&c=2650`);
    expect(appRoute('https://bio.ibog.nucleus.dk/?id=45')).toBe('/books/read/bio.ibog.nucleus.dk?page=45');
  });

  it('leaves other websites, publisher homepages, login, files and invalid ids alone', () => {
    for (const url of [
      'https://ibog.dk/?id=499&action=login', 'https://www.systime.dk/?id=177', 'https://systime.dk/?id=177',
      'https://not-systime.dk/?id=177', 'https://bog.systime.dk.example.org/?id=177', 'https://bog.systime.dk/file.pdf?id=177',
      `https://${host}/`, `https://${host}/?id=0`, `https://${host}/?id=1e2`, `ftp://${host}/?id=177`,
    ]) expect(appRoute(url), url).toBeNull();
  });

  it('keeps a standalone reading link in the lesson instead of treating it as a file', () => {
    const node = article(`<h1><a href="${href}"><strong>Idéhistorie</strong></a></h1>`);
    expect(asAttachment(node)).toBeNull();
    expect(sanitize(node)).toBe(`<h1><a href="#${route}"><strong>Idéhistorie</strong></a></h1>`);
  });

  it('links pasted URLs without absorbing punctuation or nesting anchors', () => {
    const node = article(`Læs (${href}#c15), så ${href}. <a href="https://example.org/"><b>${href}</b></a>`);
    expect(sanitize(node)).toBe(
      `Læs (<a href="#${route}&amp;c=15">${href}#c15</a>), så <a href="#${route}">${href}</a>. ` +
      `<a href="https://example.org/" target="_blank" rel="noreferrer"><b>${href}</b></a>`,
    );
  });

  it('keeps book links in plain notes and homework headings', () => {
    const note = article(renderToStaticMarkup(h(BookText, { text: `Læs ${href} og ${href}#c15.` })));
    expect(Array.from(note.querySelectorAll('a'), (link) => link.hash)).toEqual([`#${route}`, `#${route}&c=15`]);
    const heading = article(renderToStaticMarkup(h(BookText, { text: 'Læs her', href })));
    expect(heading.querySelector('a')?.hash).toBe(`#${route}`);
  });

  it('opens the linked page on click even when reading progress points elsewhere', async () => {
    const client = new QueryClient();
    client.setQueryData(['ibog', 'book', host], { host, title: 'Idéhistorie', frontId: 1, toc: [] });
    client.setQueryData(['ibog', 'page', host, 177], { id: 177, title: 'Lektien', crumbs: [], blocks: [] });
    await setItem('ibog-progress', { [host]: { page: 42, title: 'Sidst læst', at: Date.now() } });
    vi.stubGlobal('scrollTo', vi.fn());
    const router = createHashRouter([
      { path: '/', element: h(RichText, { html: `Læs <a href="${href}">teksten</a> til i morgen.` }) },
      { path: '/books/read/:host', element: h(ReaderPage) },
    ]);
    const el = document.body.appendChild(document.createElement('div'));
    const root = createRoot(el);
    try {
      root.render(h(QueryClientProvider, { client }, h(RouterProvider, { router })));
      await vi.waitFor(() => expect(el.querySelector('a')).toBeTruthy());
      el.querySelector('a')!.click();
      await vi.waitFor(() => expect(el.querySelector('h1')?.textContent).toBe('Lektien'));
      expect(el.querySelector('nav [aria-current="page"]')?.textContent).toBe('Side 177');
      expect(el.querySelector('a[aria-label="Åbn på ibog"]')?.getAttribute('href')).toBe(href);
    } finally {
      root.unmount();
      el.remove();
      router.dispose();
      history.replaceState(null, '', location.pathname);
      client.clear();
      await removeItems(['ibog-progress']);
      vi.unstubAllGlobals();
    }
  });
});
