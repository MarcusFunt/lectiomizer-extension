# Lectiomizer motion and usability research

## Scope and conclusion

This review examines the fork's blue–teal interface, with particular attention to the overview, schedule, assignments, homework, messages and the phone interface. The baseline is the design at commit `238361f`. The implementation in this change uses motion to communicate selection, navigation and loading while keeping the underlying action available immediately.

The strongest conclusion is that **feedback and actual responsiveness matter more than the quantity of animation**. Short, interruptible motion can help users connect two states. A loading animation can communicate activity. Neither establishes that the service became faster. The experience still depends on the network, parsing, rendering, accessibility and the quality of Lectio's data.

This is a research-informed design review, not a usability trial. The recommendations combine controlled studies, accessibility standards, implementation documentation and product judgement. Study results from charts, maps and mobile prototypes do not automatically transfer to a student's daily workflow. References below identify the evidence type and the limits of each claim.

## What the research says

| Finding or principle | Application to Lectiomizer | Evidence and limits |
| --- | --- | --- |
| Immediate feedback preserves continuity of action | A button responds on press and selected options update without waiting for motion. | Nielsen's response-time limits are useful heuristics, not hard thresholds [1]. A smartphone experiment found lower perceived fluency as click-response or loading delay increased [4]. |
| The shape of progress influences perceived duration | Show a restrained activity signal during a sustained initial request. Keep the actual content available as soon as it arrives. | Harrison and colleagues manipulated progress-bar behavior in controlled experiments [2, 3]. Their 2010 backward, decelerating ribbing reduced perceived duration by 11% in that experiment. This app's indeterminate bar uses a different design, so that figure does not predict its effect. |
| Loading patterns depend on context | Keep the stable skeleton geometry where it resembles the eventual page, and reveal real content promptly. Avoid adding loaders to cached background refreshes. | A 90-participant mobile study compared several click-to-load scenarios with a fixed four-second wait [5]. Results differed by strategy and scenario. It does not establish a universal skeleton advantage. |
| Motion can preserve spatial correspondence | The selected segment moves between the old and new locations, and a drawer travels from the edge it belongs to. | Experiments with zooming maps found benefits for a spatial task [6]. Chart-transition studies also found improved graphical perception in certain tasks [7]. Neither study tested this app. |
| Animation can overload attention | Avoid animating every row on every render. Limit ornamental effects and preserve readable static states. | Tversky and colleagues reviewed animation studies and emphasized congruence and apprehension [8]. Their review identifies situations where animation adds complexity or is too fast to understand. |
| Larger, closer targets are easier to acquire | Keep primary navigation and controls reachable, especially on touch screens. | Fitts studied the relation between movement amplitude and target width [9]. Real touch use also depends on grip, location, spacing and accidental activation. |
| Choice complexity changes response time | Keep common destinations in the main menu and less frequent sections in expandable groups. | Hick's choice-reaction experiment concerns controlled stimuli [10]. It does not justify a universal limit on the number of menu items. Familiarity and meaningful labels matter in practice. |
| Extraneous demands compete with learning | Keep lesson name, location, teacher, deadline and status legible. Reserve elaborate visual effects for optional experiences. | Sweller's work concerns learning during problem solving [11]. The connection to this application's information density is an inference that should be tested with students. |
| Motion preferences and safety matter | Honor the operating-system reduced-motion setting, stop decorative loops, and avoid flashing. | WCAG 2.2 distinguishes interaction-triggered animation [12], automatically moving information [13] and flashing [14]. These criteria have different levels and exceptions. |
| Status needs a nonvisual equivalent | Announce a sustained initial load politely and leave meaningful text and state visible. | WCAG 4.1.3 describes programmatically determinable status messages [15]. Excess announcements can be disruptive. |
| Keyboard behavior should match the control | Arrow keys move focus in segmented controls, and Enter or Space activates the focused choice. | The ARIA Authoring Practices describe manual tab activation [16]. Some choices here are filters rather than distinct tab panels, so a complete semantic audit remains useful. |
| Target size and contrast support accurate use | Preserve visible focus, generous touch targets and text labels alongside color. Check light and dark states individually. | WCAG 2.5.8 defines a 24 CSS-pixel minimum with exceptions [17]. The enhanced criterion uses 44 CSS pixels with exceptions [18]. WCAG 1.4.3 defines text contrast thresholds [19]. |
| Rendering cost depends on the property | Move the segment indicator with transforms and change its measured dimensions once per selection. Keep the visual result interruptible. | Browser rendering guidance favors transforms and opacity where appropriate [20]. Compositing depends on the browser and the specific element. |
| Measure responsiveness independently | Measure input-to-feedback, content readiness, layout work and perceived wait separately. | INP measures qualifying interaction latency across a visit [21]. CLS covers unexpected layout shifts [22]. Long main-thread tasks can delay input [23]. React's Profiler reports render timings [24]. |
| Choose mechanisms that fit the task | Use Web Animations for the small interruptible indicator and CSS for short fades, overlays and drawing. | The Web Animations API supports playback and cancellation [25]. The reduced-motion media feature exposes the user's preference [26]. |
| Give motion a consistent role | Use short feedback for repeated controls and a slightly longer transition for a large panel. | Material and Apple publish platform motion guidance [27, 28]. These are design guidelines, and their timings are not universal experimental constants. |

## How to read the timing choices

The values below are implementation choices. They are intentionally adjustable and should be validated on slower phones and with people who experience motion sensitivity.

| Interaction | Implemented behavior | Reason |
| --- | --- | --- |
| Segmented selection | 180 ms transform, interrupted by a subsequent selection | Keeps the selected item identifiable. The new box is measured once and the animation starts from the currently visible position. |
| Navigation groups | 180 ms expand, 120 ms collapse | Helps explain where the list comes from. Collapsing content becomes inert immediately. The active group reopens when navigating to a different page unless explicitly collapsed on the current page. |
| Loaded overview, assignments, homework and schedule | 180 ms opacity change from 0.92 | Content is immediately readable. Background data updates do not intentionally restart the animation. |
| Initial Lectio request | Top indicator appears after 160 ms, polite status after 500 ms | Very short requests avoid a distracting flash. The request starts immediately. A visible skeleton remains available for context. |
| Long initial request | Activity sweep runs four times, then leaves a static track | A long wait still has a visible state. The indicator makes no percentage claim. |
| Background refresh with cached data | No global loading bar | A refresh should avoid interrupting reading. Individual features can still show their own relevant state or errors. |
| Phone schedule | Smooth scroll for an adjacent day, immediate jump for longer or reduced-motion navigation | A finger swipe remains native. A new gesture takes control from programmatic scrolling. |
| Phone sheet | 260 ms open and 160 ms close | The panel comes from its edge. Dragging follows the finger, and a cancelled pointer gesture returns the sheet to rest. |
| Notification drawer | 240 ms open and 160 ms close | A brief spatial cue connects the drawer to its edge. Focus and close behavior remain handled by the dialog. |
| Homework check | Short press and one check animation | The checked state is exposed through `aria-checked`. A timer clears the animation flag when animation events are unavailable. |
| Live lesson and optional walkthrough | Brief, bounded decorative motion | Static labels remain visible after the motion ends. |
| Progress bars with known values | Scale from the left | The displayed value remains available through text or progress semantics. Transform updates avoid animating layout width. |
| Reduced motion | No segment animation, decorative sweeps or navigation expansion animation. Explicit smooth scrolling switches to instant | State and text remain available. Direct finger movement can still follow the pointer. |

## Why the implementation uses these boundaries

### Selection and keyboard interaction

The previous segment indicator transitioned its width and height as well as position. Width and height can trigger repeated layout work. The new indicator measures the target once, applies its final box and animates an inverse transform back to the final position. A rapid second selection reads the visible rectangle before cancelling the first animation. Resizing repositions the indicator immediately. The browser preference cancels an active animation if reduced motion is enabled.

Keyboard focus can move among options using arrow keys, Home and End. Selection remains unchanged until activation. This avoids starting expensive view changes while someone explores the options. Focus and selection are separately visible. A future accessibility pass should verify the semantics and panel relationships for every segmented control, since some instances represent filters and settings.

### Waiting and recovery

A top progress indicator now represents an observed first-time Lectio query with no data. Queries with cached results and unobserved background requests do not activate it. The status text appears only after a sustained wait and is exposed as a polite status message. Existing error states and retry controls remain responsible for failures.

The sweep is indeterminate. The system does not know how far the remote request has progressed. The static track remains after the sweep stops. A page may still need a clear explanation of a very slow server or an offline fallback. Extending that explanation across all pages is a separate improvement.

### Layout and motion

Navigation expansion changes height because the following links genuinely move. The animated region is limited to the small menu group. The schedule's touch scrolling continues to use native scroll snapping. The page itself keeps its normal layout and does not animate a large route slide. This reduces unnecessary movement during frequent daily navigation.

For known values, the lesson and questionnaire bars use a transform with a left origin. Browser compositing is not guaranteed. The measured rendering cost is described below.

### Accessibility and safety

Reduced motion is applied in CSS and JavaScript. Explicit smooth-scroll calls use the same preference. A status message has text that can be announced without moving focus. The current work does not constitute a full WCAG conformance audit. Screen-reader testing, contrast measurements for every state and real touch-device testing remain important.

Optional Wrapped animations, photo placeholder pulses and the walkthrough hint stop after a short period. Other feature-specific loading icons can still spin while an operation is pending. A broader audit should examine prolonged automatic motion in each context and provide controls where required by WCAG 2.2.2.

## Measured results

| Measure | Previous | Updated | Interpretation |
| --- | --- | --- | --- |
| Layout passes for six segment changes, median of five trials | 104 | 18 | About 83% fewer document layout passes in the isolated Chromium harness. |
| Layout time for the same six changes, median | 8.28 ms | 1.32 ms | Local CDP counters, with substantial run-to-run and machine dependence. |
| Click to assignment tab in DOM, cold, median of six contexts | 171 ms | 183 ms | Ranges 158–184 and 149–209 ms. No demonstrated improvement. |
| Click to assignment tab in DOM, after hover preload, median of six contexts | 147 ms | 142.5 ms | Ranges 134–161 and 134–175 ms. The ranges overlap. |

The rendering result is specific to the small isolated control. It does not imply an 83% faster app. The route timings provide no reliable evidence of a change in real loading speed. Raw samples are in [evidence/motion-benchmark-2026-12-16.json](evidence/motion-benchmark-2026-12-16.json).

The optional benchmark is in `scripts/motion-benchmark`. Start it with `npx vite --config scripts/motion-benchmark/vite.config.ts`, then run `python scripts/motion-benchmark/run.py` in a separate terminal. Install Python Playwright and its Chromium browser first, or pass `--browser-path`. For route timings, start `npm run dev:app` and run `python scripts/motion-benchmark/route.py`. To compare revisions, copy that benchmark directory into a clean worktree for each revision and run under the same conditions.

### What the measurements mean

The browser checks used synthetic school data, a local development server and headless Chromium. They cover a desktop viewport, keyboard navigation, rapid selection, a delayed response and reduced motion. The development server, local CPU and browser cache affect timings. Results do not measure actual Lectio response times, field INP or student-perceived duration.

The isolated rendering test uses the same three unequal segment labels in both revisions and records Chromium's document-level layout counters. These counters include the page's ordinary work. The route test measures a trusted click to the appearance of an assignment tab in the DOM. It is not a paint measurement. Small samples and overlapping ranges limit interpretation.

## How to establish real user benefit

1. Recruit students who use the app on their own devices, including keyboard and screen-reader users and people who prefer reduced motion. Obtain consent and avoid collecting school content.
2. Compare the previous and current builds on the same tasks in counterbalanced order. Tasks include finding the next room and teacher, finding an overdue assignment, changing a schedule week, opening a message and recovering from a failed load.
3. Record completion time, errors, unnecessary navigation, perceived wait, comfort and confidence. Ask which state or action the motion communicated. Record actual network and rendering timings separately.
4. Test cold and warm caches, slower connections, low-end phones and long waits. Include a background refresh while typing into an editor.
5. Predefine the primary outcomes and the acceptable regressions. Use distributions and confidence intervals with enough participants for the intended decision. Avoid collecting raw messages, grades or school identifiers in performance logs.
6. Revisit the motion durations and loading thresholds based on observations. A subjective preference alone cannot establish faster task completion.

## Further priorities

- **High priority** — Test the overview with real students. Verify that lesson location and teacher, homework description and class, and assignment description and deadline remain immediately discoverable at common screen sizes.
- **High priority** — Check focus restoration and status announcements with actual screen readers. Audit the semantic role of each segmented control and ensure labels identify the choice being made.
- **High priority** — Measure cold and warm requests on representative phones and slow networks. Separate service latency, parsing, React rendering and paint. Review long tasks before introducing more animation.
- **Medium priority** — Audit loading, empty and error states across less-used pages. Give a clear recovery action and preserve unsaved input when a session changes.
- **Medium priority** — Validate contrast and touch targets in both themes, custom accent colors, zoomed layouts and native web views. Existing visual checks alone cannot prove conformance.
- **Medium priority** — Review repeated and optional animation for fatigue. Add user controls where a long automatic animation remains necessary. Keep privacy-sensitive data out of telemetry.
- **Later** — Consider richer transitions only for tasks where a user test demonstrates improved orientation. A motion effect should have a clear static equivalent and a reduced-motion behavior.

## December 17 motion refinement

The next pass applies the earlier findings to shared controls and two high-use views.

| Observation | Applied change | Limit |
| --- | --- | --- |
| Spatial continuity helps people track a change | The narrow-screen menu enters and exits at the screen edge. Popovers move a few pixels from their anchor. | The durations are design choices and have not been tested with students. |
| Movement should explain the change | Headings settle briefly and the desktop schedule moves in the direction of the selected week. The selected message and web phone tab have a visible state indicator. | Lists do not animate each row, and background refreshes do not restart the view. |
| Feedback should be immediate | Navigation, focus and data fetching are not held until an animation ends. Empty-state icons settle once. | Motion does not reduce Lectio response time. |
| Motion must remain optional | Reduced-motion settings remove the new movement. The menu supports Escape and restores focus on dismissal. | Screen-reader and native-device testing remain separate. |

The schedule view is keyed by week, so ordinary updates within a week do not replay its entrance. Editors are left mounted and their text is unaffected. The shared styles use the existing blue–teal tokens and preserve semantic status colours.

Synthetic browser checks cover menu focus, narrow and desktop layouts, theme changes and reduced motion. A controlled student study is still needed to establish whether the changes improve perceived wait or task completion.

## Sources

1. Jakob Nielsen, [Response Times: The 3 Important Limits](https://www.nngroup.com/articles/response-times-3-important-limits/), 1993. Practitioner heuristic based on earlier research.
2. Harrison, Amento, Kuznetsov and Bell, [Rethinking the Progress Bar](https://www.chrisharrison.net/index.php/Research/ProgressBars), 2007. Controlled progress-behavior study.
3. Harrison, Yeo and Hudson, [Faster Progress Bars](https://www.chrisharrison.net/projects/progressbars2/ProgressBars.pdf), 2010. Controlled visual augmentation experiments.
4. Ge and colleagues, [User perception of animation fluency](https://doi.org/10.1016/j.ijhcs.2024.103257), 2024. Smartphone timing experiment using self-reported fluency.
5. [Design Strategies for Mobile Click-and-Load Waiting Scenarios](https://www.mdpi.com/2076-3417/15/12/6717), 2025. Mobile waiting experiments with 90 participants aged 20–29.
6. Shanmugasundaram and Irani, [The effect of animated transitions in zooming interfaces](https://hci.cs.umanitoba.ca/Publications/details/the-effect-of-animated-transitions-in-zooming-interfaces), 2008. Spatial task with metro maps.
7. Heer and Robertson, [Animated Transitions in Statistical Data Graphics](https://idl.uw.edu/papers/animated-transitions), 2007. Controlled graphical-perception studies.
8. Tversky, Morrison and Betrancourt, [Animation: can it facilitate?](https://hci.stanford.edu/courses/cs448b/papers/Tversky_AnimationFacilitate_IJHCS02.pdf), 2002. Review of animated graphics and comprehension.
9. Fitts, [The information capacity of the human motor system](https://www2.psychology.uiowa.edu/faculty/mordkoff/infoproc/pdfs/Fitts%201954.pdf), 1954. Experimental motor performance.
10. Hick, [On the Rate of Gain of Information](https://doi.org/10.1080/17470215208416600), 1952. Choice-reaction experiments.
11. Sweller, [Cognitive load during problem solving](https://doi.org/10.1016/0364-0213(88)90023-7), 1988. Learning and problem-solving research.
12. W3C, [Animation from Interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions), WCAG 2.2 criterion 2.3.3, AAA.
13. W3C, [Pause, Stop, Hide](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide), criterion 2.2.2, A.
14. W3C, [Three Flashes or Below Threshold](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold), criterion 2.3.1, A.
15. W3C, [Status Messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages), criterion 4.1.3, AA.
16. W3C, [ARIA Tabs Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/). Authoring guidance.
17. W3C, [Target Size Minimum](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum), criterion 2.5.8, AA.
18. W3C, [Target Size Enhanced](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced), criterion 2.5.5, AAA.
19. W3C, [Contrast Minimum](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum), criterion 1.4.3, AA.
20. web.dev, [Animations and performance](https://web.dev/articles/animations-and-performance/). Browser implementation guidance.
21. web.dev, [Optimize Interaction to Next Paint](https://web.dev/articles/optimize-inp). Browser responsiveness measurement.
22. web.dev, [Cumulative Layout Shift](https://web.dev/articles/cls). Layout stability measurement.
23. web.dev, [Optimize long tasks](https://web.dev/articles/optimize-long-tasks). Main-thread guidance.
24. React, [Profiler](https://react.dev/reference/react/Profiler). Rendering measurement API.
25. MDN, [Web Animations API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Animations_API). Browser API documentation.
26. MDN, [prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion). Browser media feature.
27. Material Design, [Motion](https://m3.material.io/styles/motion/overview/how-it-works). Platform design guidance.
28. Apple, [Motion](https://developer.apple.com/design/human-interface-guidelines/motion). Platform design guidance.
