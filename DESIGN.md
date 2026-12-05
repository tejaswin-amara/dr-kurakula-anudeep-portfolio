# DESIGN.md: The Schematic

The design contract for this site. Structure follows awesome-design-md (VoltAgent). Tokens live in `src/styles/global.css` (layer `tokens`).

## 1. Visual theme

The whole site is drawn as one circuit. A signal trace runs down the left of the list pages (Home, Research, Publications, Teaching, About, CV, Accessibility, 404) and connects their sections like components on a schematic; it draws itself as you scroll. Case studies use the chapter rail in its place; Contact is a single panel. Pages open on an instrument panel (dark teal, faint grid). The home panel holds the work map: every research thread, method or tool, paper and patent as a node (no institutions or roles) on a wire graph. Interior pages open on a short panel with the title on the left and a schematic on the right. The subject is the thesis: a battery and a supercapacitor wired together and coordinated.

## 2. Colour roles

| Role           | Light                       | Dark    | Use                                      |
| -------------- | --------------------------- | ------- | ---------------------------------------- |
| Drafting paper | #f5f7f6                     | #0e1617 | page background                          |
| Ink            | #142022                     | #e8efee | text                                     |
| Graphite       | #556265                     | #9aa9a8 | meta, captions                           |
| Rule           | #d3dcdb                     | #25363a | hairlines, the unlit trace               |
| Scope          | #0b2a30                     | #0b2a30 | instrument panels (heroes, contact band) |
| Signal cyan    | #0f7c8c text, #2bb3c6 trace | #5ed0e0 | links, the trace, series 1               |
| Battery amber  | #8a5a00 text, #e7a93b trace | #f2b544 | series 2, awards                         |

## 3. Typography

- Display: Fraunces variable (wght + SOFT), 560 to 600, tight tracking, `SOFT 50`. Name, page titles, section titles, readout values, reference titles.
- Text and interface: Geist variable, 17 px body, line height 1.6, tabular figures everywhere.
- Mono: Geist Mono, course codes only.
- Scale (major third): 13, 17, 21, 27, 42, 66, 88 px.

## 4. Components

SiteTrace (`.traced`, `.node`, `.node-mark`; it runs into the footer's ground symbol), SchematicSymbol (battery, capacitor, chip, ground), ScopePanel (`.scope-panel`), WorkGraph (home hero, `.wm-*`), probe readouts (StatTile, `.stat-list`: 4 columns from 48rem, 2 below), ResearchCircuit (short thread title as link, one result line, and a ResearchMini figure beside it; the figure stays at every width and swaps to a narrow build below 40rem), ValidationPicture and BenchmarkPicture (result tables drawn as cards and ranked bars from `results.json`, no data tables), RefList, CaseStudy layout (short thread title as h1, full thesis title as `.case-sub`, the thread's symbol on the right, chapter rail), Figure, Equation, certificates (`.cert`, `.stamp`), Timeline, Monogram (until a photo is supplied), the 404 open-circuit schematic. Thread titles, headline numbers and the patent number are read from `src/lib/site.ts` and `src/data/*.json`, never typed twice.

## 5. Layout

1200 px max width, fluid gutter 20 to 48 px. Content sits right of the trace (72 px gutter, 36 px on phones). Sections are separated by hairlines, not boxes; the patent certificates are the one deliberate exception. Corners 2 px; pills 999 px. No card stacks, no soft shadows.

## 6. Motion

One choreographed moment per page plus the trace:

- Home: the work map settles once, in about 1.2 s, when it is first in view: nodes and labels fade and grow in ring by ring (graph distance from the three thread nodes, computed at build time in `workgraph.ts`, emitted as `data-ring`) while each wire draws outward from its nearer end. It is played with the Web Animations API, ends in the elements' own styles (so the finished state is the static map), and is skipped under reduced motion, automation and print; nothing is hidden without script. There is no pause button (WCAG 2.2.2). The name settles (Fraunces SOFT 100 to 50, weight 380 to 600).
- Work map hover and focus: pointing at, focusing (keyboard) or tapping (touch) a node keeps it, its neighbours and the wires between them, and lets everything else recede to 0.18 over 180 ms; a bright dash travels each connected wire toward the node (three passes at most) and the node's ring breathes once. That motion starts only when the visitor points at or focuses a node. Under reduced motion nothing moves and the finished map shows.
- Work map layout: dot places are a committed table found by an offline search (`scripts/anneal-workgraph.ts`), separate for the wide and the phone map; labels are placed at build time against them. `tests/workgraph.test.ts` holds the thresholds: no wire crossings, dots at least 26 units apart, labels at least 11, the drawing within 10 units of every frame edge, at most one wire through a label.
- Research circuit (home and /research): triggered one-shot reveal per row (`rv-wait` then `rv-in`, final state by default). The symbol draws then lights, and the labelled at-a-glance figure (`ResearchMini.astro`: line icons for each block, `HealthGauge` for the health index, and the efficiency gain between the passive pack and the Fuzzy-RL controller) fades in with its arrows drawing once.
- Contact band: the open terminal pings once when the band first comes into view (one IntersectionObserver). The rest of the home page stays still.
- Every traced page: the trace head follows scroll (`entry 10% exit 0%`); nodes light once as they reach the reading line.
- Paper diagrams (`src/components/diagrams/`, one per case study): one entrance, then a pulse travels each arrow once. Wide and vertical (phone) variants, text equivalent in a details element, no motion under reduced motion or without JS.
- Figures: on first entering view (one IntersectionObserver, `src/lib/inview.ts`), bars grow from the baseline and dots pop in sequence (`i-N` classes numbered at build time in `charts.ts`), stems and links draw, then value labels and the legend fade in.
- Case-study hero symbol assembles once on load (plates, pins and body slide into place) and charges from dim to bright stroke; the h1 stays static.
- Chapter rail: a progress wire fills with scroll (CSS scroll timeline, wide screens); the dot of the chapter that becomes current rings once.
- Equations: a soft highlight sweeps across each equation once. Validation pictures, course and recognition tables: rows reveal with a 45 ms stagger (opacity and 4 px).
- Publications: removed items collapse and new ones fade in during filter view transitions; year headings draw a short rule on the hairline; the granted stamp lands (scale 1.15 to 1, rotate settle, ring); the BibTeX button pops and draws a check when copied.
- About: timeline wires draw with scroll and each dot pops as it is reached; research-interest chips light in sequence once. Teaching: the two recognition items draw an accent bar.
- 404: the open switch swings toward the contact three times, sparks once and settles open.
- Case studies: the chapter rail marks the last chapter whose heading is above the reading line (30% of the viewport) and nothing above the first; a rAF-throttled scroll listener.
- Page changes cross-fade for 0.16 s (CSS view transitions); the header stays; each thread's title morphs between the home, research index and case study.
- Motion system (site-wide): text links draw a full-strength line from the left on hover and focus; buttons gain a tint and a ring on hover and focus (pseudo-elements that fade) and press in on `:active`; the header CV button raises a bar of trace colour.
- Nav: the current-page indicator is a real element with a view-transition-name, so it slides between items on navigation.
- Page changes: the old page fades out in 0.12 s and the new one rises 8 px into place (0.26 s); header, nav indicator and thread titles keep their own groups.
- The trace ends in a bright head at its leading edge (scroll-driven `--fill`); each node flashes a ring once when it first crosses the reading line; the footer's ground symbol flashes once when it enters view.
- Probe readouts: the accent bar sweeps in and the value counts up once (0.9 s, ease-out) when it enters view; the real value stays in the DOM and the visual copy is aria-hidden. Skipped under reduced motion.
- Scope panel: one power-on scan line crosses the grid of the first panel on load (decorative `::before`).
- Header: a hairline glow fades in after about 200 px of scroll (scroll-driven, no height change).
- Contact: the copy button draws a check mark on success; the address pings once on hover and focus. CV: the download icon nudges. Monogram: the wire draws, then the node pops.
  All CSS except the rail (CSP-hashed). Everything sits behind `prefers-reduced-motion: no-preference`.

Script-driven motion (ADR 0008, which supersedes ADR 0006). All of it is in one deferred module, `src/lib/motion.ts` (`initMotion()`, behind a `canMove()` guard: not `navigator.webdriver`, not reduced motion). There is no animation engine; the only library is Lenis, loaded late:

- Reveals (`src/lib/inview.ts`, listed in `motion.ts`), node flashes, the probe count-up and the ground and contact pings. Reveals keep the `rv-wait` and `rv-in` classes and the `beforeprint` handling, and a scroll sweep reveals whatever a jump skipped. The count-up writes into an aria-hidden copy laid over the real value, so no node is added or swapped and the box never changes size.
- The At a glance figures light their stages in order, send a signal down each arrow, then settle the bars and gauge, with the Web Animations API. It plays once, about 3 s, when the figure comes into view, never on hover or focus, and never loops, so it needs no pause control (WCAG 2.2.2). Figures rest on their finished picture.
- `src/lib/smooth-scroll.ts` (Lenis, on its own frame): smooths the wheel for a fine pointer without reduced motion. It is requested after the page has loaded and gone idle, or at the first wheel or key press, and starts or stops if the preferences change. Touch screens and reduced motion keep native scrolling; the signal trace is CSS `animation-timeline` only, and a browser without it shows the finished wire.
- The efficiency figure on `/research/hess-protection` is the static SVG. Pointing at a bar (CSS `:hover`) holds it at full strength, dims the others and sets its label bold; every value is printed at its bar anyway.
- Hover, focus and press feedback animates only opacity and transform (the ring and tint on buttons are pseudo-elements that fade).

Stylesheets are scoped to the code that uses them. `global.css` holds the tokens, base, layout and shared components and declares the layer order; `workmap.css` is loaded by `WorkGraph.astro`, `pictures.css` by the two picture components, `diagrams.css` by the paper diagrams, `diagrams-mini.css` by `ResearchMini`, `MiniIcon` and `HealthGauge`, `tables.css` by the Teaching page and `highlights.css` by Home, About and CV. A page therefore ships only the CSS it needs.

## 7. Do and don't

- Do encode meaning in structure: chapter numbers only for thesis chapters; symbols only for the three threads and the footer's ground.
- Do keep every number traceable to the thesis or CV (tests enforce it).
- Don't add cards, gradients, glows, emoji, all-caps labels, middle-dot strings, arrows on links or fade-ins on every section.
- Don't use inline styles (strict hash-based CSP).

## 8. Responsive

Tested at 375, 768, 1024 and 1440 px: no page-level horizontal scroll, charts swap to narrow build-time variants below 40rem, below 48rem the nav is a second header row (all five items shown, wrapping at 320 px), the "Dr." prefix drops below 60rem, the header stops being sticky on phones. Focus rings use `--focus` (#0f7c8c light, #5ed0e0 dark, both above 3:1). Running text is capped at `--measure` (64ch, about 70 characters). Grids that can overflow use `minmax(min(18rem, 100%), 1fr)`.

## 9. Sources applied

frontend-design (Anthropic), taste-skill, Impeccable, ui-ux-pro-max, Emil Kowalski skills, unslop (CC BY 4.0, Damir Sokolovsky), interface-design, awesome-design-md. Ideas only; no code or text copied. Full list in the redesign plan.
