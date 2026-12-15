# Product

<!-- impeccable:product-schema 1 -->

## Platform
web

## Stack
Extension and app: React + TypeScript, built with WXT (Chrome and Firefox) and Vite. A Capacitor wrapper of the same React app exists for iOS and Android on the `mobile-app` branch (unreleased). Website (`website/`): static HTML, CSS and a small vanilla `site.js`, no build step.

## Users
Danish upper-secondary (gymnasium) students who use Lectio every day to check their schedule, homework, assignments, messages, grades and absence. Secondary audience: their teachers, who reach the website to understand or opt out of teacher ratings (`/laerere/`).

## Product Purpose
Lectiomizer is a free browser extension that turns Lectio into a fast, modern app. It reads the student's data from Lectio in the background, using the Lectio login they already have, and shows it in its own interface. Lectio itself stays untouched alongside. Success means a student opens Lectiomizer instead of Lectio, and the parts Lectiomizer lacks still open in Lectio one click away.

## Positioning
"Lectio, bare hurtigere." It's the same Lectio and the same login, with no new account and no server in between, but built as one coherent app instead of a layer on top. It adds what Lectio lacks: weighted grade average and "what if", an absence calculator, homework as a checklist, change notifications, iBøger reading, calendar sync, ⌘K search, dark theme, an assistant and an MCP server.

## Operating Context
Students install it in Chrome, Edge, Brave, Opera, Arc or Firefox 142+ on a computer. Chrome builds ship through the Chrome Web Store. Firefox builds are signed on AMO and served from GitHub releases. The website detects the visitor's browser and points Download at the right store or file. The website also fetches the live install count (`lectiomizer.turtlezz.dk/v1/stats`) and the latest release version from GitHub.

## Capabilities and Constraints
- Independent project, not affiliated with Lectio, Macom or any school. This must stay stated.
- Free. The assistant requires the student's own paid ChatGPT plan.
- No Safari support yet. On phones the extension isn't installable today. A mobile app is in progress and may only be teased ("on the way"), with no store links or dates.
- Teacher ratings: one vote per student, codes only, deleted after a year, shown only after five votes; teachers can opt out by mail.
- Website language is Danish.

## Brand Commitments
- Name "Lectiomizer" and the existing logo mark (an L with two stacked tiles) stay.
- Voice: plain, friendly Danish, addressed to the student as "du". No hype.

## Evidence on Hand
- App screenshots made with synthetic demo data, in `website/assets/`: overview (light and dark), schedule (light and dark), assignments, homework, messages and grades. They must stay labeled as demo data.
- Live install count and release version (fetched at runtime).
- Public source code on GitHub (`Turtlezztz/lectiomizer-extension`), plus PRIVACY.md and TERMS.md.
- No testimonials, school endorsements, press or user numbers beyond the live count. Do not invent any.

## Product Principles
- Keep real student information and actions intact. Lectio stays one click away.
- Everything stays in the student's browser: no Lectiomizer account, no server in between.
- Put daily tasks within reach. Speed and coherence are the product.
- Be honest about limits (browsers, phones, paid assistant).
