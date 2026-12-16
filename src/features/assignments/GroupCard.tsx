import { useState } from 'react';
import { LoaderCircle, Users, X } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/cn';
import { displayName, type AssignmentData } from './model';
import { InlineError } from './parts';
import { Person } from '@/features/people/PersonPopover';
import { StudentAvatar, StudentPicker } from './StudentPicker';

type Group = NonNullable<AssignmentData['group']>;
type Mutate = (input: { element?: Element | null; fields?: Record<string, string> }) => Promise<unknown>;

/** Who hands in together. Add/remove are Lectio postbacks; the list re-renders from Lectio's answer. */
export function GroupCard({ group, mutate, pending, error, busy }: { group: Group; mutate: Mutate; pending: boolean; error: unknown; busy: boolean }) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [working, setWorking] = useState<{ kind: 'add' | 'remove'; key: string; name: string } | null>(null);
  const { members, add } = group;

  const run = async (next: NonNullable<typeof working>, input: Parameters<Mutate>[0]) => {
    setWorking(next);
    try {
      await mutate(input);
    } catch {
      /* shown via `error` */
    } finally {
      setWorking(null);
      setConfirming(null);
    }
  };

  const addMember = (choice: string) => {
    const option = add?.options.find((o) => o.value === choice);
    const name = add?.select.getAttribute('name');
    if (!add || !option || !name) return;
    run({ kind: 'add', key: option.value, name: displayName(option.label) }, { element: add.button, fields: { [name]: option.value } });
  };

  return (
    <Card>
      <CardHeader icon={<Users />} title="Gruppe" action={<Badge tone="neutral" className="tabular-nums">{members.length}</Badge>} />
      <CardBody className="space-y-4">
        <ul className="space-y-1">
          {members.map((m) => {
            const key = m.id || m.full;
            const removing = working?.kind === 'remove' && working.key === key;
            return (
              <li key={key} className={cn('flex items-center gap-3 rounded-lg px-1.5 py-1.5 transition-opacity', removing && 'opacity-50')}>
                <Person person={{ name: m.name, full: m.full, id: m.id }} className="shrink-0 rounded-full">
                  {m.id ? <StudentAvatar id={m.id} name={m.name} size={32} /> : <Avatar name={m.name} size={32} />}
                </Person>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-medium text-fg" title={m.full}>
                    <Person person={{ name: m.name, full: m.full, id: m.id }}>{m.name}</Person>
                  </div>
                  <div className="truncate text-[12px] text-fg-subtle">{[m.me && 'Dig', m.className].filter(Boolean).join(' · ')}</div>
                </div>
                {m.remove &&
                  (confirming === key ? (
                    <div className="flex items-center gap-1 animate-in">
                      <Button variant="danger" size="sm" disabled={busy} onClick={() => run({ kind: 'remove', key, name: m.name }, { element: m.remove })}>
                        {removing ? <LoaderCircle className="animate-spin" /> : null} Fjern
                      </Button>
                      <Button variant="ghost" size="icon-sm" aria-label="Fortryd" disabled={busy} onClick={() => setConfirming(null)}>
                        <X />
                      </Button>
                    </div>
                  ) : (
                    <Button variant="ghost" size="icon-sm" aria-label={`Fjern ${m.name} fra gruppen`} title="Fjern fra gruppen" disabled={busy} onClick={() => setConfirming(key)}>
                      <X />
                    </Button>
                  ))}
              </li>
            );
          })}
          {working?.kind === 'add' && (
            <li role="status" className="flex items-center gap-3 rounded-lg px-1.5 py-1.5 opacity-70 animate-in">
              <StudentAvatar id={working.key} name={working.name} size={32} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] font-medium text-fg">{working.name}</div>
                <div className="flex items-center gap-1 text-[12px] text-fg-subtle"><LoaderCircle className="size-3 animate-spin" /> Tilføjer…</div>
              </div>
            </li>
          )}
        </ul>

        {add && members.length <= 1 && !working && <p className="text-[12.5px] text-fg-muted">Du afleverer alene, indtil du tilføjer dem, du skal aflevere sammen med.</p>}

        {add &&
          (add.options.length ? (
            <div className="space-y-1.5 border-t border-border pt-4">
              <div className="text-[12.5px] font-medium text-fg-muted">Tilføj til gruppen</div>
              <StudentPicker options={add.options} disabled={busy} adding={working?.kind === 'add'} onPick={addMember} />
            </div>
          ) : (
            <p className="text-[12.5px] text-fg-subtle">Der er ikke flere elever, du kan tilføje.</p>
          ))}

        {!pending && <InlineError error={error} />}
      </CardBody>
    </Card>
  );
}
