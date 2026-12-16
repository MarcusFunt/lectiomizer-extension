import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Dialog } from 'radix-ui';
import { CornerDownLeft, Search } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { cn } from '@/lib/cn';
import { appRoute } from '@/lib/lectio/paths';
import { NAV, NAV_PROFILE, NAV_SCHOOL, NAV_STUDY } from './nav-items';

export interface SearchItem {
  id: string;
  label: string;
  hint?: string;
  group: string;
  run: () => void;
}

/** Collect searchable things already loaded into the query cache (assignments, messages…). */
function cachedItems(client: ReturnType<typeof useQueryClient>, go: (to: string) => void): SearchItem[] {
  const out: SearchItem[] = [];
  for (const query of client.getQueryCache().getAll()) {
    if (query.queryKey[0] === 'lectio-directory' && Array.isArray(query.state.data)) {
      const kind = query.queryKey[2] as string;
      const [group, base] = kind === 'elev' ? ['Elever', '/students'] : kind === 'laerer' ? ['Lærere', '/teachers'] : ['Lokaler', '/rooms'];
      for (const e of query.state.data as Array<{ id: string; name: string; label: string; code: string }>) {
        out.push({ id: `${kind}${e.id}`, label: kind === 'lokale' ? e.label : e.name, hint: e.code || undefined, group, run: () => go(`${base}/${encodeURIComponent(e.id)}`) });
      }
      continue;
    }
    if (query.queryKey[0] === 'lectio-teams' && Array.isArray(query.state.data)) {
      for (const t of query.state.data as Array<{ id: string; name: string; subject: string }>) {
        out.push({ id: `hold${t.id}`, label: t.name, hint: t.subject || undefined, group: 'Hold', run: () => go(`/teams/${encodeURIComponent(t.id)}`) });
      }
      continue;
    }
    if (query.queryKey[0] === 'lectio-groups' && Array.isArray(query.state.data)) {
      for (const g of query.state.data as Array<{ id: string; name: string }>) {
        out.push({ id: `gruppe${g.id}`, label: g.name, group: 'Grupper', run: () => go(`/groups/${encodeURIComponent(g.id)}`) });
      }
      continue;
    }
    const data = (query.state.data as any)?.data;
    if (!data) continue;
    for (const a of Array.isArray(data.assignments) ? data.assignments : []) {
      const id = a.href && new URL(a.href).searchParams.get('exerciseid');
      const route = appRoute(a.href);
      if (id && route && a.title) out.push({ id: `a${id}`, label: a.title, hint: a.hold, group: 'Opgaver', run: () => go(route) });
    }
    for (const q of Array.isArray(data.open) ? data.open : []) {
      if (q.id && q.title) out.push({ id: `q${q.id}`, label: q.title, hint: q.owner, group: 'Spørgeskemaer', run: () => go(`/questionnaires/${q.id}`) });
    }
    // Dokumenter: folders from the tree and the files of folders already opened.
    if (Array.isArray(data.tree) && Array.isArray(data.documents)) {
      const walk = (nodes: Array<{ id: string; title: string; children: any[] }>, parent?: string) => {
        for (const n of nodes) {
          out.push({ id: `df${n.id}`, label: n.title, hint: parent, group: 'Mapper', run: () => go(`/documents?folder=${encodeURIComponent(n.id)}`) });
          walk(n.children, n.title);
        }
      };
      walk(data.tree);
      for (const d of data.documents as Array<{ id: string | null; name: string; changedBy?: { short: string } | null }>) {
        if (d.id) out.push({ id: `d${d.id}`, label: d.name, hint: d.changedBy?.short || data.title, group: 'Dokumenter', run: () => go(`/documents/${encodeURIComponent(d.id!)}`) });
      }
    }
    for (const m of Array.isArray(data.messages) ? data.messages : []) {
      const id = m.href && new URL(m.href).searchParams.get('id');
      if (id && m.subject) out.push({ id: `m${id}`, label: m.subject, hint: m.sender, group: 'Beskeder', run: () => go(`/messages/${id}`) });
    }
  }
  const seen = new Set<string>();
  return out.filter((i) => !seen.has(i.id) && !!seen.add(i.id));
}

/** What a search for `q` finds: the app's pages, then what is already loaded. Shared with the phone app's search page. */
export function searchItems(client: ReturnType<typeof useQueryClient>, go: (to: string) => void, q: string, limit = 40): SearchItem[] {
  const nav: SearchItem[] = [...NAV, ...NAV_STUDY, ...NAV_PROFILE, ...NAV_SCHOOL].map((n) => ({ id: n.to, label: n.label, group: 'Gå til', run: () => go(n.to) }));
  nav.push({ id: '/wrapped', label: 'Lectio Wrapped', hint: 'Dit skoleår i tal', group: 'Gå til', run: () => go('/wrapped') });
  const all = [...nav, ...cachedItems(client, go)];
  const needle = q.trim().toLocaleLowerCase('da');
  return (needle ? all.filter((i) => `${i.label} ${i.hint ?? ''}`.toLocaleLowerCase('da').includes(needle)) : all).slice(0, limit);
}

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const go = (to: string) => {
    onOpenChange(false);
    navigate(to);
  };
  const items = useMemo(() => {
    if (!open) return [];
    return searchItems(client, go, q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, q, client]);
  useEffect(() => {
    setActive(0);
  }, [q, open]);
  useEffect(() => {
    if (!open) setQ('');
  }, [open]);
  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const groups = items.reduce<Record<string, SearchItem[]>>((acc, i) => ((acc[i.group] ||= []).push(i), acc), {});
  let index = -1;
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px] animate-fade" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-[12vh] left-1/2 z-50 w-[min(600px,calc(100vw-32px))] -translate-x-1/2 origin-top overflow-hidden rounded-2xl border border-border bg-surface shadow-pop animate-pop"
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
            if (e.key === 'Enter') { e.preventDefault(); items[active]?.run(); }
          }}
        >
          <Dialog.Title className="sr-only">Søg</Dialog.Title>
          <div className="flex items-center gap-3 border-b border-border px-4">
            <Search className="size-[18px] text-fg-subtle" />
            <input aria-label="Søg i sider, opgaver og beskeder" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Søg i sider, opgaver og beskeder…" className="h-13 flex-1 bg-transparent text-[15px] outline-none placeholder:text-fg-subtle" />
            <kbd className="rounded border border-border px-1.5 text-[11px] text-fg-subtle">Esc</kbd>
          </div>
          <div ref={listRef} className="max-h-[50vh] overflow-y-auto p-2">
            {!items.length && <p className="px-3 py-8 text-center text-sm text-fg-muted">Ingen resultater</p>}
            {Object.entries(groups).map(([group, list]) => (
              <div key={group} className="mb-1">
                <div className="px-3 pt-2 pb-1 text-[11.5px] font-medium tracking-wide text-fg-subtle uppercase">{group}</div>
                {list.map((item) => {
                  index++;
                  const i = index;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-active={i === active}
                      onMouseMove={() => setActive(i)}
                      onClick={item.run}
                      className={cn('flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors', i === active ? 'bg-linear-to-r from-accent-soft to-secondary-soft text-accent-soft-fg' : 'text-fg-muted')}
                    >
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.hint && <span className="truncate text-[12.5px] text-fg-subtle">{item.hint}</span>}
                      {i === active && <CornerDownLeft className="size-3.5 text-fg-subtle" />}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
