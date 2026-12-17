// Udseende rows (accent colour, density) and the start page row under Generelt.
import { Check } from 'lucide-react';
import { Segmented } from '@/components/ui/segmented';
import { Select } from '@/components/ui/select';
import { useSettings, type Settings } from '@/lib/settings';
import { cn } from '@/lib/cn';
import { can, isMobile } from '@/lib/platform';
import { Row } from './Row';

type Accent = NonNullable<Settings['accent']>;
type StartPage = NonNullable<Settings['startPage']>;

/** Swatches show each preset's own light-theme colour (same values as app.css). */
export const ACCENTS: Array<{ value: Accent; label: string; swatch: string }> = [
  { value: 'blue', label: 'Blå', swatch: 'oklch(0.51 0.18 252)' },
  { value: 'teal', label: 'Teal', swatch: 'oklch(0.50 0.09 190)' },
  { value: 'cyan', label: 'Cyan', swatch: 'oklch(0.50 0.12 225)' },
  { value: 'ocean', label: 'Havblå', swatch: 'oklch(0.50 0.15 250)' },
];

const START_PAGES: Array<{ value: StartPage; label: string }> = [
  { value: 'home', label: 'Overblik' },
  { value: 'schedule', label: 'Skema' },
  { value: 'assignments', label: 'Opgaver' },
  { value: 'homework', label: 'Lektier' },
  { value: 'messages', label: 'Beskeder' },
];


export function AppearanceSettings() {
  const { settings, update } = useSettings();
  const accent = settings.accent ?? 'blue';
  return (
    <>
      <Row label="Accentfarve">
        <div role="radiogroup" aria-label="Accentfarve" className="flex gap-1.5 mobile:gap-2">
          {ACCENTS.map((a) => (
            <button
              key={a.value}
              type="button"
              role="radio"
              aria-checked={accent === a.value}
              aria-label={a.label}
              title={a.label}
              onClick={() => update({ accent: a.value })}
              className={cn('flex size-7 items-center justify-center rounded-full border-2 transition-transform hover:scale-110 mobile:size-10', accent === a.value ? 'border-fg' : 'border-transparent')}
              style={{ background: a.swatch }}
            >
              {accent === a.value && <Check className="size-3.5 text-white" strokeWidth={3} />}
            </button>
          ))}
        </div>
      </Row>
      <Row label="Tæthed">
        <Segmented
          value={settings.density ?? 'normal'}
          onChange={(density) => update({ density })}
          options={[
            { value: 'normal', label: 'Normal' },
            { value: 'compact', label: 'Kompakt' },
          ]}
        />
      </Row>
    </>
  );
}

export function StartPageRow() {
  const { settings, update } = useSettings();
  return (
    <Row label="Startside" hint={can.toolbarPopup ? 'Siden appen åbner på fra værktøjslinjen.' : 'Siden appen åbner på.'}>
      <Select value={settings.startPage ?? (isMobile ? 'schedule' : 'home')} onChange={(e) => update({ startPage: e.target.value as StartPage })} aria-label="Startside">
        {START_PAGES.map((p) => (
          <option key={p.value} value={p.value}>{p.label}</option>
        ))}
      </Select>
    </Row>
  );
}
