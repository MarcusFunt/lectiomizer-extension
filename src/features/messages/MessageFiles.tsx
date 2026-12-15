import { useRef, useState } from 'react';
import { Paperclip, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { DraftFile } from './types';

// Files stay in memory until Send. Local drafts only contain text and recipients.
export function useMessageFiles(clearError: () => void) {
  const [files, setFiles] = useState<File[]>([]);
  const add = (picked: File[]) => {
    setFiles((current) => [...current, ...picked]);
    clearError();
  };
  const remove = (index: number) => {
    setFiles((current) => current.filter((_, i) => i !== index));
    clearError();
  };
  return { files, add, remove, clear: () => setFiles([]) };
}

export function AttachButton({ onPick, disabled, compact }: { onPick: (files: File[]) => void; disabled: boolean; compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        variant="ghost"
        size={compact ? 'icon-sm' : 'sm'}
        className={compact ? 'size-8 rounded-xl' : undefined}
        aria-label="Vedhæft fil"
        title="Vedhæft fil"
        disabled={disabled}
        onClick={() => input.current?.click()}
      >
        <Paperclip /> {!compact && 'Vedhæft fil'}
      </Button>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        disabled={disabled}
        onChange={(e) => {
          if (e.target.files?.length) onPick(Array.from(e.target.files));
          e.target.value = '';
        }}
      />
    </>
  );
}

export function MessageFiles({
  selection,
  attached = [],
  disabled,
}: {
  selection: ReturnType<typeof useMessageFiles>;
  attached?: DraftFile[];
  disabled: boolean;
}) {
  if (!selection.files.length && !attached.length) return null;
  return (
    <div className="mb-2 space-y-1">
      <ul aria-label="Vedhæftede filer" className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
        {[...attached, ...selection.files].map((file, i) => (
          <li key={i} className="inline-flex max-w-full items-center gap-1.5 rounded-xl bg-surface-2 px-2 py-1 text-[12.5px] text-fg">
            <Paperclip className="size-3.5 shrink-0 text-fg-subtle" />
            <span className="truncate" title={file.name}>{file.name}</span>
            {i >= attached.length && (
              <Button
                variant="ghost"
                size="icon-sm"
                className="size-6"
                aria-label={`Fjern ${file.name}`}
                disabled={disabled}
                onClick={() => selection.remove(i - attached.length)}
              >
                <X />
              </Button>
            )}
          </li>
        ))}
      </ul>
      <p className="text-[12px] text-fg-subtle">Filer gemmes ikke i kladder.</p>
    </div>
  );
}
