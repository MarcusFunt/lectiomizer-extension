// Formatting for a message field: the four things Lectio shows (bold, italic,
// underline and links), written as BBCode into the text.
import { useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { Popover } from 'radix-ui';
import { Bold, Italic, Link2, Underline } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { clearOfBars, shortcut } from '@/lib/platform';
import { insertLink, stripTags, toggleTag, type Edit, type FormatTag } from './bbcode';


export type Formatting = ReturnType<typeof useFormatting>;

export function useFormatting(field: RefObject<HTMLTextAreaElement | null>, value: string, setValue: (text: string) => void) {
  const [linkOpen, setLinkOpen] = useState(false);
  const range = useRef({ start: 0, end: 0 });
  const apply = (edit: Edit) => {
    setValue(edit.text);
    requestAnimationFrame(() => {
      const el = field.current;
      el?.focus();
      el?.setSelectionRange(edit.start, edit.end);
    });
  };
  const selection = () => {
    const el = field.current;
    return el ? { start: el.selectionStart, end: el.selectionEnd } : { start: value.length, end: value.length };
  };
  const toggle = (tag: FormatTag) => {
    const { start, end } = selection();
    apply(toggleTag(value, start, end, tag));
  };
  const openLink = () => {
    range.current = selection();
    setLinkOpen(true);
  };
  const link = (href: string, label: string) => {
    setLinkOpen(false);
    apply(insertLink(value, range.current.start, range.current.end, href, label));
  };
  const closeLink = () => {
    setLinkOpen(false);
    const { start, end } = range.current;
    requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.setSelectionRange(start, end);
    });
  };
  /** ⌘/Ctrl+B, I, U and K. True when the key was one of them. */
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.nativeEvent.isComposing) return false;
    const key = e.key.toLowerCase();
    if (key === 'b' || key === 'i' || key === 'u') {
      e.preventDefault();
      toggle(key);
      return true;
    }
    if (key === 'k') {
      e.preventDefault();
      // In a message field ⌘K makes a link instead of opening the app's search.
      e.stopPropagation();
      openLink();
      return true;
    }
    return false;
  };
  const selected = () => value.slice(range.current.start, range.current.end);
  return { toggle, openLink, link, closeLink, linkOpen, selected, onKeyDown };
}

const BUTTONS: { tag: FormatTag; label: string; key: string; Icon: typeof Bold }[] = [
  { tag: 'b', label: 'Fed', key: 'B', Icon: Bold },
  { tag: 'i', label: 'Kursiv', key: 'I', Icon: Italic },
  { tag: 'u', label: 'Understreget', key: 'U', Icon: Underline },
];

/** Bold, italic, underline and link buttons for a message field. */
export function FormatBar({ fmt, disabled, className }: { fmt: Formatting; disabled?: boolean; className?: string }) {
  return (
    <div role="toolbar" aria-label="Formatering" className={cn('flex items-center gap-0.5', className)}>
      {BUTTONS.map(({ tag, label, key, Icon }) => (
        <Button
          key={tag}
          variant="ghost"
          size="icon-sm"
          disabled={disabled}
          aria-label={label}
          title={`${label} (${shortcut(key)})`}
          // Keep the selection in the text field.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => fmt.toggle(tag)}
        >
          <Icon strokeWidth={2.4} />
        </Button>
      ))}
      <LinkButton fmt={fmt} disabled={disabled} />
    </div>
  );
}

function LinkButton({ fmt, disabled }: { fmt: Formatting; disabled?: boolean }) {
  return (
    <Popover.Root open={fmt.linkOpen} onOpenChange={(o) => (o ? fmt.openLink() : fmt.closeLink())}>
      <Popover.Trigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={disabled}
          aria-label="Link"
          title={`Link (${shortcut('K')})`}
          onMouseDown={(e) => e.preventDefault()}
        >
          <Link2 strokeWidth={2.4} />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="top"
          align="start"
          sideOffset={6}
          collisionPadding={clearOfBars(12)}
          className="z-50 w-[300px] max-w-[calc(100vw-24px)] animate-pop rounded-xl border border-border bg-surface p-3 shadow-pop"
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          {fmt.linkOpen && <LinkForm fmt={fmt} />}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

const input =
  'h-8 w-full rounded-md border border-border bg-surface px-2 text-[13px] text-fg outline-none placeholder:text-fg-subtle focus:border-accent focus:ring-3 focus:ring-accent/15 mobile:h-11 mobile:rounded-lg mobile:px-3 mobile:text-base';

function LinkForm({ fmt }: { fmt: Formatting }) {
  // A link's text can't have tags in Lectio, so they are left out here already.
  const selected = stripTags(fmt.selected());
  const looksLikeUrl = /^\s*(https?:\/\/|www\.)\S+\s*$/i.test(selected);
  const [href, setHref] = useState(looksLikeUrl ? selected.trim() : '');
  const [label, setLabel] = useState(looksLikeUrl ? '' : selected);
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        // React passes events up through the portal, to the composer's own form.
        e.stopPropagation();
        if (href.trim()) fmt.link(href, label);
      }}
    >
      <label className="block space-y-1">
        <span className="text-[12px] text-fg-muted">Tekst</span>
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Valgfri – ellers vises adressen" className={input} />
      </label>
      <label className="block space-y-1">
        <span className="text-[12px] text-fg-muted">Adresse</span>
        <input
          autoFocus
          value={href}
          onChange={(e) => setHref(e.target.value)}
          placeholder="www.eksempel.dk"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          className={input}
        />
      </label>
      <div className="flex justify-end gap-1.5 pt-1">
        <Button size="sm" variant="ghost" onClick={fmt.closeLink}>
          Annuller
        </Button>
        <Button size="sm" type="submit" variant="primary" disabled={!href.trim()}>
          Indsæt link
        </Button>
      </div>
    </form>
  );
}
