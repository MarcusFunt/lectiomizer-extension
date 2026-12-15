import { useEffect, useRef, useState } from 'react';
import { guestLoginUrl, guestOriginalUrl, readGuest, readGuestSchools, validGuestSchool, type GuestRow, type GuestSection } from '@/lib/guest';

const sections = { schedule: 'Skema', homework: 'Lektier', assignments: 'Afleveringer' } as const;

export function GuestApp() {
  const [school, setSchool] = useState('');
  const [schools, setSchools] = useState<{ id: string; name: string }[]>([]);
  const [view, setView] = useState<GuestSection>('homework');
  const [rows, setRows] = useState<GuestRow[] | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [ended, setEnded] = useState(false);
  const owner = useRef<string | undefined>(undefined);
  const inFlight = useRef<AbortController | null>(null);

  function clearResult() {
    inFlight.current?.abort();
    inFlight.current = null;
    setRows(null);
    setBusy(false);
    setMessage('');
  }

  useEffect(() => {
    const controller = new AbortController();
    void readGuestSchools(controller.signal).then(setSchools).catch(() => {});
    const onHide = () => { if (document.hidden) clearResult(); };
    const onPageHide = () => {
      controller.abort();
      owner.current = undefined;
      // Also clear React's private DOM synchronously before a possible BFCache freeze.
      document.getElementById('guest-results')?.setAttribute('hidden', '');
      clearResult();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      controller.abort();
      inFlight.current?.abort();
      owner.current = undefined;
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  const setSelection = (id: string) => {
    clearResult();
    owner.current = undefined;
    setSchool(id);
  };
  const load = async () => {
    clearResult();
    const controller = new AbortController();
    inFlight.current = controller;
    setBusy(true);
    try {
      const result = await readGuest(school, view, owner.current, controller.signal);
      if (inFlight.current !== controller || document.hidden) return;
      owner.current = result.owner;
      setRows(result.rows);
    } catch (e) {
      if (inFlight.current === controller) setMessage(e instanceof Error ? e.message : 'Kunne ikke hente data.');
    } finally {
      if (inFlight.current === controller) {
        inFlight.current = null;
        setBusy(false);
      }
    }
  };

  function end() {
    clearResult();
    owner.current = undefined;
    setSchool('');
    setEnded(true);
  }

  return (
    <main className="mx-auto max-w-3xl space-y-5 px-5 py-10">
      <header className="space-y-2">
        <p className="text-sm font-semibold text-fg-muted">LECTIOMIZER PERSONAL</p>
        <h1 className="text-3xl font-semibold">Gæst: gem ikke mine data</h1>
        <p className="text-fg-muted">Skrivebeskyttet. Lectiomizer gemmer ikke skoledata eller kladder her. Kalender, notifikationer, AI og MCP er slået fra.</p>
      </header>
      {ended ? (
        <p role="status">Gæstevisningen er ryddet. Log ud på Lectio, eller luk alle inkognitovinduer for også at afslutte browserens Lectio-session.</p>
      ) : (
        <>
          <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
            <label className="block font-medium" htmlFor="guest-school">Skole</label>
            <input id="guest-school" className="block w-full rounded-md border border-border bg-bg p-2" list="guest-schools" inputMode="numeric" placeholder="Vælg skole eller skriv skolens nummer" autoComplete="off" maxLength={6} value={school} onChange={(e) => setSelection(e.target.value)} />
            <datalist id="guest-schools">{schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</datalist>
            {validGuestSchool(school) && (
              <div className="flex flex-wrap gap-4">
                <a className="underline" target="_blank" rel="noopener noreferrer" href={guestLoginUrl(school)}>Log ind på Lectio i inkognito</a>
                <a className="underline" target="_blank" rel="noopener noreferrer" href={guestOriginalUrl(school)}>Åbn Lectio for at logge ud</a>
              </div>
            )}
            <p className="text-sm text-fg-muted">Når du er logget ind, gå tilbage til denne fane og hent en visning. Luk alle inkognitovinduer, når du går.</p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1">
              Visning
              <select value={view} className="rounded-md border border-border bg-surface p-2" onChange={(e) => { clearResult(); setView(e.target.value as GuestSection); }}>
                {Object.entries(sections).map(([id, title]) => <option value={id} key={id}>{title}</option>)}
              </select>
            </label>
            <button type="button" className="rounded-md border border-border bg-surface px-4 py-2 disabled:opacity-50" onClick={() => void load()} disabled={busy || !validGuestSchool(school)}>{busy ? 'Henter…' : 'Hent fra Lectio'}</button>
            <button type="button" className="rounded-md px-4 py-2 underline" onClick={end}>Afslut gæstevisning</button>
          </div>
          {message && <p role="alert">{message}</p>}
          {rows && <section id="guest-results" aria-label={sections[view]} className="space-y-2">
            {rows.length ? rows.map((row, i) => <article key={i} className="rounded-lg border border-border bg-surface px-4 py-3"><h2 className="font-medium">{row.title}</h2><p className="whitespace-pre-wrap text-sm text-fg-muted">{row.detail}</p></article>)
              : <p>Lectio returnerede ingen poster i denne visning.</p>}
          </section>}
        </>
      )}
    </main>
  );
}
