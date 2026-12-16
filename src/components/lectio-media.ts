// Setting img.src directly would send a credentialed request outside the
// session lock. Download Lectio pictures through fetchFile and display blobs.
import { useEffect, useState } from 'react';
import { fetchFile, isFixtureMode } from '@/lib/lectio/client';

const LECTIO_URL = /^https:\/\/(www\.)?lectio\.dk\//i;
/** The attribute a Lectio picture's address waits in until it has been downloaded. */
export const LECTIO_SRC = 'data-lectio-src';

/** Captured pages in the dev harness have no session. */
export const needsDownload = (url: string | null | undefined): url is string => !!url && LECTIO_URL.test(url) && !isFixtureMode();

/** A blob URL once downloaded, or the original address for other sites. */
export function useLectioSrc(url: string | null | undefined): string | null {
  const [loaded, setLoaded] = useState<{ for: string; src: string } | null>(null);
  const download = needsDownload(url);
  useEffect(() => {
    if (!download || !url) return;
    const abort = new AbortController();
    let made: string | null = null;
    fetchFile(url, abort.signal).then(
      (blob) => {
        if (abort.signal.aborted) return;
        made = URL.createObjectURL(blob);
        setLoaded({ for: url, src: made });
      },
      () => {},
    );
    return () => {
      abort.abort();
      if (made) URL.revokeObjectURL(made);
    };
  }, [url, download]);
  if (!url) return null;
  if (!download) return url;
  return loaded?.for === url ? loaded.src : null;
}

/** Move Lectio addresses out of src until loadLectioImages fills them in. */
export function deferLectioImages(html: string): string {
  if (isFixtureMode() || !/<img/i.test(html)) return html;
  const template = document.createElement('template');
  template.innerHTML = html;
  let moved = false;
  for (const img of Array.from(template.content.querySelectorAll('img[src]'))) {
    const src = img.getAttribute('src')!;
    if (!LECTIO_URL.test(src)) continue;
    img.setAttribute(LECTIO_SRC, src);
    img.removeAttribute('src');
    moved = true;
  }
  return moved ? template.innerHTML : html;
}

/**
 * Downloads the pictures waiting in `root` (see deferLectioImages) and shows them.
 * Returns the clean-up: stop, and free the blob URLs.
 */
export function loadLectioImages(root: Element): () => void {
  const abort = new AbortController();
  const made: Array<{ img: HTMLImageElement; src: string }> = [];
  for (const img of Array.from(root.querySelectorAll<HTMLImageElement>(`img[${LECTIO_SRC}]`))) {
    const url = img.getAttribute(LECTIO_SRC);
    if (img.getAttribute('src') || !needsDownload(url)) continue;
    fetchFile(url, abort.signal).then(
      (blob) => {
        if (abort.signal.aborted) return;
        const src = URL.createObjectURL(blob);
        made.push({ img, src });
        img.src = src;
      },
      () => {},
    );
  }
  return () => {
    abort.abort();
    made.forEach(({ img, src }) => {
      if (img.getAttribute('src') === src) img.removeAttribute('src');
      URL.revokeObjectURL(src);
    });
  };
}

/** Editor markup without the blob URLs loadLectioImages put in: what the document is, whatever has loaded. */
export const withoutBlobSrc = (html: string) => html.replace(/\ssrc="blob:[^"]*"/g, '');
