---
version: 1
slug: "website-index-html"
primary_target: "website/index.html"
related_targets: ["website/style.css"]
---

> Historical design record for the earlier Compact interface. Current design and source paths are in [DESIGN.md](/DESIGN.md).


# Website

Scope: the public website in `website/` (home, features, teachers). Visitor mode: Persuade (home, features); the teacher page leans Read.
Audience: Danish gymnasium students on a laptop; teachers on /laerere/. Action: add the extension to the detected browser (working Download, browser-aware). Proof: real app screenshots (demo data, labeled), live install count and version, publicly available source code. Constraints: Danish copy kept, no invented claims, mobile app teased only.

## Direction contract

THESIS: The page is the student's week. Each section is a lesson on a real timetable, and a red now-line rides the viewport, ticking the clock through the school day as you scroll. It refuses the centered-hero, framed-screenshot, three-card extension landing page.

OWN-WORLD: A warm white timetable sheet ruled with hour hairlines and day columns. Lessons are tinted blocks with a subject dot, the time and the room, coloured from the app's subject palette (blue, violet, orange, teal, magenta, indigo). The red now-line with its dot marks the present. Tags: "Ændret", "Ny", and dashed "Planlagt" blocks. Bricolage Grotesque for display, Schibsted Grotesk for text, tabular time numerals. A dark theme mirrors it.

STORY: The visitor recognises their own skema, sees that it's Lectio made fast and nice (real screenshots), trusts that nothing leaves the browser, and adds it to their browser.

FIRST VIEWPORT: A week header (Man–Fre, real dates, today highlighted). On the left, a time gutter starting at 08:00. A full-width "1. modul" lesson block holds the headline "Lectio, bare hurtigere.", the lede, the browser-aware primary Download and secondary links, with the version/install pills inside the block meta. The overview screenshot block (2. modul) starts below and peeks into the fold. The now-line sweeps in on load from 07:45 to 08:00.

FORM: Ugeskemaet. My #1 grounded candidate, chosen by the user as IMPECCABLE’S PICK over the assigned direction (#7). seed:5d84323258a83b1a
Signature interaction: the scroll-driven now-line clock. The block under the line becomes "Nu" (subject-colour ring plus tag), like the app's current lesson.
Motion grammar: one load sweep, then scroll-coupled clock and current-block state; exponential ease-out; reduced motion keeps a static line and no sweep.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
