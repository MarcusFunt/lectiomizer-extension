// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { ThreadPane } from '@/features/messages/ThreadPane';
import { fixtureTransport, parseDocument, setTransport } from '@/lib/lectio/client';
import { keyOf, read, sendMessage } from '@/features/messages/data';

vi.mock('@/lib/settings', () => ({ useSettings: () => ({ settings: { school: { id: '123' } } }) }));

const url = 'https://www.lectio.dk/lectio/123/beskeder2.aspx';
const loaded = (html: string) => {
  const doc = parseDocument(html, url);
  return { doc, data: read(doc), url };
};

const page = (kind: 'compose' | 'reply' | 'closed', files: string[] = []) => {
  const row = `x$ctl${files.length}`;
  const chooser = `${row}$AttachmentDocChooser`;
  return `<form><input type="hidden" name="__VIEWSTATE" value="state${files.length}">
    <div id="ViewThreadPagePanel">
      ${kind === 'compose' ? `<input id="addRecipientDD_inp"><input id="addRecipientDD_inpid"><a id="AddRecipientBtn"></a>
        <input type="checkbox" id="Replies" name="noReply">` : `<div class="thread-header-buttons">
        <a id="ReplyThreadBtn" onclick="__doPostBack('reply','')">Besvar</a></div>`}
      <table id="MessagesGV"><tr><td>
      ${kind !== 'compose' ? `<div id="GridRowMessage"><div class="message-thread-message-sender">Anna</div>
        <div class="message-thread-message-header">Tur</div></div>` : ''}
      ${kind !== 'closed' ? `<div id="GridRowMessage">
        <input id="EditModeHeaderTitleTB_tb" name="${row}$title"><textarea name="${row}$body"></textarea>
        <input type="hidden" id="${chooser.replaceAll('$', '_')}_selectedDocumentId"
          ${kind === 'compose' ? `name="${chooser}$selectedDocumentId"` : ''}>
        <a id="AttachmentDocChooser_choosedocBtn">Vedhæft fil</a>
        <table id="x_AttachmentsGV">${files.map((name) =>
          `<tr><td><a href="dokumenthent.aspx">${name}</a></td></tr>`).join('') || '<tr><td class="noRecord">Ingen filer</td></tr>'}</table>
        <a id="SendMessageBtn" onclick="__doPostBack('${row}$send','')">Send</a>
      </div>` : ''}
    </td></tr></table></div></form>`;
};

const pdf = new File(['abc'], 'øvelse.pdf');
const image = new File(['123'], 'foto.jpg');
afterEach(() => setTransport(fixtureTransport));

describe('sending message attachments', () => {
  it('uploads each file, attaches it to the latest form and preserves the message and reply setting', async () => {
    const posted: URLSearchParams[] = [];
    const uploaded: string[] = [];
    setTransport({
      async request(url, init) {
        const body = init!.body!;
        if (body instanceof FormData) {
          expect(url).toBe('https://www.lectio.dk/lectio/123/dokumentupload.aspx');
          uploaded.push((body.get('file') as File).name);
          return { url, status: 200, html: JSON.stringify({ serializedId: 'DT' + uploaded.length }) };
        }
        posted.push(body);
        return { url, status: 200, html: posted.length < 3 ? page('compose', uploaded) : page('closed') };
      },
    });
    await sendMessage(loaded(page('compose')), { subject: 'Tur', body: 'Hej', noReply: true, files: [pdf, image] });
    expect(uploaded).toEqual([pdf.name, image.name]);
    expect(posted).toHaveLength(3);
    posted.forEach((post, i) => {
      const row = `x$ctl${i}`;
      expect(post.get('__VIEWSTATE')).toBe('state' + i);
      expect(post.get(row + '$title')).toBe('Tur');
      expect(post.get(row + '$body')).toBe('Hej');
      expect(post.get('noReply')).toBe('on');
      expect(post.get('__EVENTTARGET')).toBe(row + (i < 2 ? '$AttachmentDocChooser' : '$send'));
      if (i < 2) {
        expect(post.get('__EVENTARGUMENT')).toBe('documentId');
        expect(post.get(row + '$AttachmentDocChooser$selectedDocumentId')).toBe(JSON.stringify({ serializedId: 'DT' + (i + 1) }));
      }
    });
  });

  it('opens the reply row before uploading and handles a chooser with only a client id', async () => {
    const steps: string[] = [];
    setTransport({
      async request(url, init) {
        const body = init!.body!;
        const step = body instanceof FormData ? 'upload' : body.get('__EVENTTARGET')!;
        steps.push(step);
        if (step === 'upload') return { url, status: 200, html: '{"serializedId":"DT3"}' };
        if (step === 'reply') return { url, status: 200, html: page('reply') };
        if (step === 'x$ctl0$AttachmentDocChooser') return { url, status: 200, html: page('reply', [pdf.name]) };
        expect(body.get('x$ctl1$title')).toBe('Re: Tur');
        expect(body.get('x$ctl1$body')).toBe('Svar');
        return { url, status: 200, html: page('closed') };
      },
    });
    await sendMessage(loaded(page('closed')), { body: 'Svar', files: [pdf] });
    expect(steps).toEqual(['reply', 'upload', 'x$ctl0$AttachmentDocChooser', 'x$ctl1$send']);
  });

  it('does not send if Lectio fails to confirm the second attachment', async () => {
    const original = loaded(page('reply'));
    const targets: string[] = [];
    setTransport({
      async request(url, init) {
        const body = init!.body!;
        if (body instanceof FormData) return { url, status: 200, html: '{"serializedId":"DT3"}' };
        targets.push(body.get('__EVENTTARGET')!);
        return { url, status: 200, html: page('reply', [pdf.name]) };
      },
    });
    await expect(sendMessage(original, { body: 'Hej', files: [pdf, image] })).rejects.toThrow(image.name);
    expect(targets).toEqual(['x$ctl0$AttachmentDocChooser', 'x$ctl1$AttachmentDocChooser']);
    expect(original.data.thread?.reply?.files).toEqual([]);
  });
});

it('lets the student remove a file before sending and keeps the remaining file and text on upload failure', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const el = document.createElement('div');
  const root = createRoot(el);
  const client = new QueryClient();
  const threadUrl = url + '?type=visbesked&id=1';
  client.setQueryData(keyOf(threadUrl), { ...loaded(page('reply')), url: threadUrl });
  const uploads: string[] = [];
  setTransport({
    async request(url, init) {
      if (init?.body instanceof FormData) uploads.push((init.body.get('file') as File).name);
      return { url, status: init?.body ? 413 : 200, html: '' };
    },
  });
  try {
    const pane = h(ThreadPane, { id: '1', listUrl: url, lectioHref: threadUrl, onBack: vi.fn(), onDeleted: vi.fn(), onWrite: vi.fn() });
    await act(async () => root.render(h(QueryClientProvider, { client }, h(MemoryRouter, null, pane))));
    const button = (label: string) => el.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
    const input = el.querySelector<HTMLInputElement>('input[type=file]')!;
    const pick = vi.spyOn(input, 'click');
    button('Vedhæft fil').click();
    expect(pick).toHaveBeenCalledOnce();
    Object.defineProperty(input, 'files', { value: [pdf, image] });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    await act(async () => button('Fjern foto.jpg').click());
    expect(el.textContent).not.toContain(image.name);
    expect(uploads).toEqual([]);
    const text = el.querySelector('textarea')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(text, 'Hej');
      text.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => button('Send').click());
    expect(uploads).toEqual([pdf.name]);
    expect(el.querySelector('[role=alert]')?.textContent).toContain('for stor');
    expect(text.value).toBe('Hej');
    expect(button('Fjern øvelse.pdf').disabled).toBe(false);
  } finally {
    await act(async () => root.unmount());
    client.clear();
    vi.unstubAllGlobals();
  }
});
