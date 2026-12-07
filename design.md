# Design — Hodos

The Hodos design system. Direction B2, "direction-encoded", approved by the owner on
2026-09-26 (it replaces the 2026-09-10 Playfair/Inter lock). Every page redesign reads this
file before emitting code. Extend or amend it when the system needs to grow; do not regenerate
per page. Tokens live in `viewer/tokens.css`; the page layers that consume them are
`viewer/hodos.css` and `viewer/landing.css`. The reasoning behind the direction is in
`docs/design-directions-2026-09-26.md`.

## Genre
A reading console for a neuroanatomy coursebook. Scanner graphite page, film white text, and
the tractography direction code (DEC) as the only colour. Principle: colour is data, never
decoration. Preserve: routes, copy, brand, ids, the draft wording, every credit.
Cloudflare Web Analytics only (cookieless, injected by the host); no other trackers, disclosed in the Privacy section.

## Macrostructure family
- Landing (/): viewport-sized hero on the plate colour with the atlas loop to the right and a
  plate-to-transparent scrim (the only gradient), a facts row, the four families as a bento with
  a DEC key, featured lessons plus an index with real durations, a lesson walkthrough, a practice
  grid, creator and data sections, an inverted closing band, the shared footer.
- Lesson workspace (app page): Workbench. The atlas is the frame; the lesson panel is the caption
  column. Small functional headings, one phase tab strip (Orient, Compare, Explain), no cards.
- Atlas library (plain /atlas, no lesson, case or explicit view): opens **lit**, the cinematic direction-colour view of the landing hero. Six
  bundles (CST_L, CST_R, AF_L, IFOF_L, UF_L, CC) show all three DEC colours at Peel 85, with the legend. Lessons keep their own authored
  scenes. `view=layers` is the opt-out and is written to the URL when a learner leaves the lit view (an absent `view` means lit); a link that
  names a layered scene (`slice`, `area`, `deep`, `dissect`, `net`, `art`, `surface`, one hemisphere) stays layered. Animate fibre paths is
  disabled with a reason while the lit view is on.
  Old shared links (`tracts=`, `cam=` and no `view`) stay layered; tract pages and search results link with `view=cinematic`.
- Cortex control (lit view only): one compact box at the stage's bottom left. A 3-way segmented choice **Peel | Glass | Solid**
  (`aria-pressed`, 44 px targets) and one slider whose meaning follows the mode: Peel percent (default 85), Glass opacity (default 22,
  the translucent cortex with the fibres lit through it), none for Solid. Glass and Solid are written to the URL (`cortex=glass&opacity=22`,
  `cortex=solid`); Peel is the default and writes nothing. At 760 px and below it folds to one 44 px "Cortex" button that opens the same
  controls, so the brain stays uncovered. Reduced motion: every change applies at once.
- Dissections (atlas stage toolbar, beside Find and Layers): a dialog of the Rhoton plates, each an untouched photograph with its caption,
  limits and the exact credit link. A plate is tied to a tract or parcel only through the lesson relationship that already cites it, never
  by hand; without a tie the panel says so and lists all five. Esc closes one level; focus is trapped and restored.
- Library, connections, MIPS: Index-First or Workbench within the same tokens.
- Practice (/practice): Index-First. One hairline row per practice tool: its canonical name as the link, one line of purpose, a duration only where the tool states one. No cards, no imagery.
- Sources and use terms (content page): Long Document. Single column, 62ch measure.

## Theme (tokens.css)
- Page `--color-paper` #1E2227 scanner graphite · raised `--color-paper-2` #262B31 ·
  `--color-paper-3` #2E343B · `--color-stage` #131619 · `--color-plate` #0A0E11 (the
  background of the captured atlas renders, so renders sit seamlessly on it).
- Text `--color-ink` #E4E6E3 film white · `--color-muted` #B2B9C0 · `--color-faint` #949DA7.
- Rules `--color-rule` #3A424B · `--color-rule-2` #5C6671.
- DEC, meaning only: `--color-dec-commissural` #E0605A red (left-right),
  `--color-dec-association` #62B97A green (front-back), `--color-dec-projection` #6A93E8 blue
  (up-down). Families, lesson rows and legends carry their fibre direction; never a button fill.
- No decorative accent: `--color-accent` and `--color-focus` are film white. Links are film white
  with an underline.
- Scientific pigments are not design tokens: parcel focus, context and hover, neutral cortex,
  Yeo-7 and pathway tints stay as the data renderers define them. The atlas renders keep their
  own pigments; DEC colours apply to interface chrome only.

## Typography
- One family: Archivo, vendored variable woff2 (weight 100 to 900, width 62% to 125%).
- Display: 700, expanded (`font-variation-settings:"wdth" 118 to 125`), tight tracking
  (-0.025em to -0.035em). Body: normal width, 400 and 500, 16 px, line-height 1.6.
- Outlier: system monospace, only for atlas codes, coordinates and hashes.
- Scale: major third from 16 px (`--text-xs` … `--text-2xl`, `--text-display`, `--text-title`).
- No em or en dashes in interface text. Middle dot at most once per line.

## Spacing
4-point named scale (`--space-3xs` … `--space-3xl`). Pages use tokens, never raw values.
Page gutter `clamp(1rem, 3vw, 2.5rem)`. One radius, 2 px. Controls share a 44 px height.

## Motion
- `--ease-out` cubic-bezier(0.16, 1, 0.3, 1) for entries, `--ease-in` for exits.
  Durations 120 / 220 / 420 ms. Only `transform` and `opacity` animate.
- Landing motion is pre-rendered video of the real atlas, never live WebGL on the landing:
  the hero loop, the four family loops and the lesson walkthrough (screens wider than 700 px).
  Every clip is muted, `playsinline`, `preload="none"`, loaded when near the viewport, plays
  only while on screen, sits over a still image and has a visible pause control.
- No video under reduced motion or Save-Data; the stills stay. Reduced motion also collapses
  transitions and disables the atlas fibre animation.
- Recordings of the interface must say so in their caption and mark the pointer.

## Microinteractions
- Silent success (a reviewed lesson changes its own label; no toast).
- Focus rings appear instantly, 2 px film white, 2 px offset, on every control.
- Buttons: active scales to 0.97; disabled uses opacity, cursor and the attribute.

## CTA voice
- Primary: film white fill with graphite text, 2 px radius, label ≤ 3 words (Start lesson 01), never wraps.
- One primary per view: the landing hero pairs Start lesson 01 with the outline Open the atlas.
- Secondary: hairline outline in `--color-rule-2`, same height.

## Header (every page)
One header, one height (`--site-header-h`, 3.25rem), one row at every width. Left to right: the
wordmark and mark; the "Educational draft" badge; the four modes **Lessons, Atlas, Tracts, Practice**;
**Sources** at the right edge. The markup is written once in `scripts/site-shell.mjs`; pages carry a
literal copy that `scripts/sync-site-shell.mjs` writes and `tests/js/site_shell.test.js` checks.
- The current mode carries `aria-current="page"` and a 2 px film white underline. A practice tool
  marks Practice. The landing page and the 404 mark nothing.
- The badge is a hairline outline in `--color-rule-2` with film white uppercase text. It links to
  the draft and use terms (`/atlas-sources#draft`). It never changes colour and never hides.
- At 760 px and below the modes and Sources fold behind a **Menu** button (a `popover`, no script)
  so the header stays on one row. Never a second row of links.
- A practice tool has no sub-navigation. A short "Practice" back link returns to the index.
- The atlas keeps its own Lessons / Explore switch inside the workspace, not in the header.

## Canonical names
The interface uses one name per feature. `GLOSSARY.md` ("Canonical interface names") is the
reference: modes Lessons, Atlas, Tracts, Practice; tools Lesion Lab, Awake Mapping Simulator, Testing
Guide, 90-Second Puzzles, Case Conference, MIPS Corridors, Connections; page Sources. Header,
footer, titles, headings, search results and link text all use them. The footer lists the same
destinations on every page. "Start lesson 01" is the one label for the first lesson.

## What pages must share
Wordmark and mark; Archivo; film white links and focus; DEC colours with fixed meanings; CTA
voice; hairline rows; the footer colophon; the header above; the canonical names.

## What pages may differ on
Macrostructure within the family; the presence of the atlas (sources has none); measure.

## Exports
### tokens.css
See `viewer/tokens.css` (complete token block, the only source of colour and type values).
