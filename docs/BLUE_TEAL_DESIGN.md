# Blue–teal design

The shared theme is defined in `src/styles/app.css`. It applies to the extension and the phone app, including their light and dark appearances.

## Colour and hierarchy

- Blue marks primary actions, focus and selected navigation. Teal complements it in gradients, secondary information and progress feedback.
- Cool surfaces separate the page, controls and cards. The overview's next-lesson panel uses a blue–teal background with a subject-colour edge.
- Automatic subject colours use a stable blue–teal palette. Explicit subject colours remain respected in settings.
- Success, warning, error and cancellation states retain their distinct colours and accompanying text.
- Shared cards, page headings, controls and navigation establish consistent spacing and focus states.

## Motion

- Page entrances use a short opacity transition. Headings and the changed desktop schedule view settle over a few pixels. Navigation and data requests start immediately.
- Navigation indicators, message selection, buttons, segmented controls and dialogs provide feedback close to the interaction. The mobile menu slides in and out from its screen edge, with keyboard focus contained in the menu while it is open.
- Popovers move a short distance from their anchor. The web phone bar highlights the selected tab without moving its label or changing its tap target.
- Skeletons use a limited transform-based sweep. The progress bar appears for sustained requests and stops animating when idle.
- Reduced-motion preferences disable decorative animation. The progress indicator remains visible as a static bar.
- Hover or keyboard focus may preload the JavaScript for a main page. The page still owns its data requests, and preloading is skipped when the browser reports a data-saving preference.

## Verification

Run the existing typecheck, unit tests and extension and mobile builds. Review the synthetic preview in both themes and on a narrow phone viewport. Check keyboard navigation and the operating system's reduced-motion setting.

## Assets and previews

The browser mark is in public/icon/brand.svg with packaged PNG sizes in the same directory. The native notification tint is configured separately in capacitor.config.ts. Regenerate the current synthetic screenshots with node scripts/capture-doc-screenshots.mjs. The script needs a Chromium executable and free loopback ports 5299 and 5298.