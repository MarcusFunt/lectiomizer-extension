// Small pieces shared by Lektier and the overview: the round tick and the to-do form.
import { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/cn';
import { platformHost } from '@/lib/platform';
import { dateKey } from './todo-model';

export function CheckButton({ checked, onChange, label, className }: { checked: boolean; onChange: () => void; label: string; className?: string }) {
  // A tick the student just set pops once; ticks already there when the page loads stay still.
  const [pop, setPop] = useState(false);
  useEffect(() => {
    if (!pop) return;
    // Animation events do not fire when reduced motion disables the animation.
    const timer = window.setTimeout(() => setPop(false), 350);
    return () => window.clearTimeout(timer);
  }, [pop]);
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      title={checked ? 'Markér som ikke færdig' : 'Markér som færdig'}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!checked) {
          setPop(true);
          platformHost()?.haptic('selection');
        }
        onChange();
      }}
      onAnimationEnd={() => setPop(false)}
      className={cn(
        // On the phone the circle is a little larger and its tap area (the ::after) reaches 44px.
        "flex size-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition-[background-color,border-color,color,transform] duration-200 active:scale-90 mobile:relative mobile:size-[22px] mobile:after:absolute mobile:after:-inset-3 mobile:after:content-['']",
        // The check is drawn in (stroke-dashoffset), a beat after the circle fills.
        '[&_path]:[stroke-dasharray:24] [&_path]:transition-[stroke-dashoffset] [&_path]:duration-300 [&_path]:ease-out',
        checked
          ? 'border-accent bg-accent text-accent-fg [&_path]:[stroke-dashoffset:0] [&_path]:delay-75'
          : 'border-border-strong text-transparent [&_path]:[stroke-dashoffset:24] [&_path]:duration-150 hover:border-accent hover:text-accent/60 hover:[&_path]:[stroke-dashoffset:0]',
        pop && 'animate-[check-pop_320ms_var(--ease-out)] motion-reduce:animate-none',
        className,
      )}
    >
      <Check className="size-3" strokeWidth={3} />
    </button>
  );
}

/** Text + optional date. Enter adds, Escape closes. */
export function TodoForm({ onAdd, onClose, defaultDate = '' }: { onAdd: (text: string, date: string | null) => void; onClose: () => void; defaultDate?: string }) {
  const [text, setText] = useState('');
  const [date, setDate] = useState(defaultDate);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onAdd(text, date || null);
    setText('');
  };
  return (
    <form onSubmit={submit} onKeyDown={(e) => e.key === 'Escape' && onClose()} className="flex flex-wrap items-center gap-2">
      <Input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Fx Læs op til prøven" aria-label="To-do" className="min-w-0 flex-1 basis-56" maxLength={200} />
      <Input type="date" value={date} min={dateKey(new Date())} onChange={(e) => setDate(e.target.value)} aria-label="Dato (valgfri)" className="w-auto" />
      <Button type="submit" variant="primary" disabled={!text.trim()}>Tilføj</Button>
      <Button variant="ghost" size="icon" aria-label="Luk" onClick={onClose}><X /></Button>
    </form>
  );
}
