# Lectiomizer Personal design

## Identity

The current interface uses blue primary actions, teal secondary accents and cool neutral surfaces. The L mark uses two stacked strokes inside a circular outline. Browser assets are in `public/icon/` and the documentation mark is `docs/logo.svg`. The current runtime values live in `src/styles/app.css`.

## Color and typography

| Role | Usage |
| --- | --- |
| Background and surfaces | Page canvas, cards, menus and nested sections |
| Accent and accent-soft | Primary actions, selected navigation, focus and selected controls |
| Secondary and secondary-soft | Supporting teal accents and progress feedback |
| Success, warning and danger | Status indicators with text alongside color |
| Foreground and muted foreground | Headings, body copy and supporting metadata |

Inter Variable is the main typeface and JetBrains Mono is available for code. Use semantic CSS tokens and shared components. Preserve contrast in light and dark modes. Subject colors can be customized independently, and older accent settings migrate to the current palette.

## Layout

Use the shared page, card, button, segmented-control, skeleton and sheet components in `src/components/ui/`. Keep the next lesson's name, room and teacher visible. Show the class, description and deadline for relevant homework and assignments. Wide screens use a sidebar and multi-column content where useful. The phone shell uses tab navigation and safe-area-aware spacing.

## Motion

The shared timing and easing tokens are in `src/styles/app.css`. Short transitions communicate selection, loading and panel location. Requests and navigation start immediately. Segmented controls animate a measured transform and can be interrupted. Initial loading feedback is delayed briefly and its decorative sweep stops. Cached refreshes avoid a global loading bar.

Honor `prefers-reduced-motion` in CSS and JavaScript. Keep focus visible, status text meaningful and controls usable with a keyboard. Detailed rationale and measured limits are in [motion research](docs/MOTION_AND_UX_RESEARCH.md).

## Evidence

[Blue–teal design notes](docs/BLUE_TEAL_DESIGN.md) describe the implementation. The [README](README.md#skærmbilleder) shows the current synthetic preview. Regenerate the screenshots with `node scripts/capture-doc-screenshots.mjs` after installing dependencies and a Chromium browser. Set `CHROME_BINARY` if the executable is not in a standard location.

The earlier Compact/native-page design files in `.impeccable/` are historical references. Their red palette and old source paths do not describe the current app.
