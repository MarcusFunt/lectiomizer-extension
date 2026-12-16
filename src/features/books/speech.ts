// Reads a page of a book aloud with the browser's own voices (speechSynthesis),
// one paragraph at a time, marking the paragraph being read.
import { motionScrollBehavior } from '@/lib/motion';
import { useCallback, useEffect, useRef, useState } from 'react';

const UNIT = 'h1, h2, h3, h4, h5, p, li, figcaption, td, th, dt, dd, blockquote';
const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;

/** What to say for an element: its text without line numbers. */
export function spokenText(el: Element): string {
  let s = '';
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (!n.parentElement?.closest('.ib-num')) s += n.textContent;
  return s.replace(/\s+/g, ' ').trim();
}

/** The paragraphs of `root` to read, in order: the innermost ones, skipping credits. */
export function readingUnits(root: Element): Element[] {
  return Array.from(root.querySelectorAll(UNIT)).filter((el) => !el.querySelector(UNIT) && !el.closest('.ib-credits') && spokenText(el).length > 0);
}

/** Short pieces (by sentence), since some browsers stop speaking after ~15 seconds. */
export function chunks(text: string, max = 220): string[] {
  const out: string[] = [];
  for (const sentence of text.match(/[^.!?…]+[.!?…]*["»”)]*\s*/g) || [text]) {
    let rest = sentence.trim();
    while (rest.length > max) {
      const space = rest.lastIndexOf(' ', max);
      const cut = space > max / 2 ? space : max;
      out.push(rest.slice(0, cut));
      rest = rest.slice(cut).trim();
    }
    if (!rest) continue;
    if (out.length && out[out.length - 1].length + rest.length < 80) out[out.length - 1] += ' ' + rest;
    else out.push(rest);
  }
  return out;
}

export function useVoices() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => (supported ? speechSynthesis.getVoices() : []));
  useEffect(() => {
    if (!supported) return;
    const load = () => setVoices(speechSynthesis.getVoices());
    load();
    speechSynthesis.addEventListener('voiceschanged', load);
    return () => speechSynthesis.removeEventListener('voiceschanged', load);
  }, []);
  return voices;
}

export const isDanish = (v: SpeechSynthesisVoice) => /^da([-_]|$)/i.test(v.lang);

export type SpeechState = 'idle' | 'playing' | 'paused';

/** Reads `root` aloud. `voice` is a voiceURI ('' = a Danish voice); `rate` 0.5–2. */
export function useReadAloud(root: React.RefObject<HTMLElement | null>, voice: string, rate: number) {
  const voices = useVoices();
  const [state, setState] = useState<SpeechState>('idle');
  const pos = useRef({ units: [] as Element[], unit: 0, chunk: 0, parts: [] as string[], run: 0 });
  const opts = useRef({ voice: null as SpeechSynthesisVoice | null, rate });
  opts.current = { voice: voices.find((v) => v.voiceURI === voice) || voices.find(isDanish) || null, rate };

  const mark = useCallback(
    (el: Element | null) => {
      root.current?.querySelectorAll('[data-speaking]').forEach((e) => e.removeAttribute('data-speaking'));
      if (!el) return;
      el.setAttribute('data-speaking', '');
      const r = el.getBoundingClientRect();
      if (r.top < 80 || r.bottom > window.innerHeight - 120) el.scrollIntoView({ block: 'center', behavior: motionScrollBehavior() });
    },
    [root],
  );

  const stop = useCallback(() => {
    pos.current.run++;
    if (supported) speechSynthesis.cancel();
    mark(null);
    setState('idle');
  }, [mark]);

  const speak = useCallback(() => {
    const p = pos.current;
    const run = ++p.run;
    speechSynthesis.cancel();
    while (p.unit < p.units.length) {
      if (!p.parts.length) p.parts = chunks(spokenText(p.units[p.unit]));
      if (p.chunk < p.parts.length) break;
      p.unit++;
      p.chunk = 0;
      p.parts = [];
    }
    if (p.unit >= p.units.length) return stop();
    mark(p.units[p.unit]);
    const u = new SpeechSynthesisUtterance(p.parts[p.chunk]);
    u.lang = opts.current.voice?.lang || 'da-DK';
    if (opts.current.voice) u.voice = opts.current.voice;
    u.rate = opts.current.rate;
    u.onend = () => {
      if (run !== p.run) return;
      p.chunk++;
      speak();
    };
    u.onerror = (e) => {
      if (run !== p.run || e.error === 'interrupted' || e.error === 'canceled') return;
      stop();
    };
    speechSynthesis.speak(u);
    setState('playing');
  }, [mark, stop]);

  /** Starts at `from` (an element on the page, or the paragraph it is in), else at the top. */
  const start = useCallback(
    (from?: Node | null) => {
      if (!supported || !root.current) return;
      const units = readingUnits(root.current);
      const fromEl = from ? (from.nodeType === 1 ? (from as Element) : from.parentElement) : null;
      const at = fromEl ? units.findIndex((u) => u === fromEl || u.contains(fromEl) || fromEl.contains(u)) : 0;
      pos.current = { ...pos.current, units, unit: Math.max(0, at), chunk: 0, parts: [] };
      speak();
    },
    [root, speak],
  );

  const pause = useCallback(() => {
    speechSynthesis.pause();
    setState('paused');
  }, []);
  const resume = useCallback(() => {
    speechSynthesis.resume();
    setState('playing');
  }, []);
  const skip = useCallback(
    (by: 1 | -1) => {
      const p = pos.current;
      p.unit = Math.min(Math.max(0, p.unit + by), p.units.length);
      p.chunk = 0;
      p.parts = [];
      speak();
    },
    [speak],
  );

  // A new voice or speed takes effect from the current sentence.
  const playing = state === 'playing';
  useEffect(() => {
    if (playing) speak();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice, rate]);

  useEffect(() => stop, [stop]);

  return { supported, state, voices, start, stop, pause, resume, next: () => skip(1), prev: () => skip(-1) };
}
