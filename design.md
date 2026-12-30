# Design — Hodos

The Hodos design system. Direction B2, "direction-encoded", approved by the owner on
2026-09-26 (it replaces the 2026-09-10 Playfair/Inter lock). Every page redesign reads this
file before emitting code. Extend or amend it when the system needs to grow; do not regenerate
per page. Tokens live in `viewer/tokens.css`; the page layers that consume them are
`viewer/hodos.css` and `viewer/landing.css`. The reasoning behind the direction is in
`docs/design-directions-2026-09-26.md`.

## The rule (approved by the owner 2026-12-29, every page)
**Dark is where you look at the brain, film is where you read.** Pages are film (`:root`); every specimen window carries
`data-surface="dark"`. A dark panel without that attribute is a defect: its text would be dark on dark.
- Stages run to the edge of the screen. No boxed plates, no shadowed cards, no capitals as labels.
- Long pages set each heading in the margin and its text beside it; index pages open on one very large word and full-width rows.
- `lightbox.css` is the shared layer (heads, long pages, colophon); page sheets hold only what differs.

## Landing story
- One idea: the brain is a set of paths, and scrolling pulls each path straight until it becomes the tract index.
- Five acts over one sticky WebGL2 stage (`landing_fibres.js`, no 3D library): opening, direction colour, left insular
  glioma, IFOF beside its Rhoton plate, index. All fibres are the shipped HCP1065 sample at unchanged coordinates;
  `scripts/bake-landing-fibres.mjs` adds shading values only.
- Motion: one entrance, then scroll and hand only. Reduced motion keeps every scene and removes the travel. Without
  WebGL2 or with Save-Data the stills, the photograph and the 46 links remain.

## Live opening (tract sheets and lesson pages)
- `tract_stage.js`: the named tracts, every shipped fibre, inside a sparse group brain. Drag turns it; "Pull it straight" lays
  the fibres out at their sampled length with the atlas percentiles. Lessons show their own tracts, at most four, in lesson order.
- It is the only script on a reading page. The rendered plate is the picture without script, WebGL2 or data allowance.

## Genre
A light box for a neuroanatomy coursebook. Film page, graphite text, dark specimen windows, and
the tractography direction code (DEC) as the only colour. Principle: colour is data, never
decoration. Preserve: routes, copy, brand, ids, the draft wording, every credit.
Cloudflare Web Analytics only (cookieless, injected by the host); no other trackers, disclosed in the Privacy section.

## Macrostructure family
- Landing (/): the story above, then lessons as questions, a recorded walkthrough, practice, the closing line, the colophon.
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
- Practice (/practice): each tool opens with a picture of itself, the Lesion Lab first and full width; then its name and one line of purpose.
- Tracts (/tracts): rendered plates edge to edge, as on a viewer, grouped by family with a square DEC mark.
- Lessons (/lessons): one full-width row per lesson; the row turns graphite under the pointer.
- Sources and use terms (content page): Long Document, headings in the margin.

## Theme (tokens.css)
- Film `--color-paper` #E4E6E3 · `--color-paper-2` #D8DBD8 · `--color-paper-3` #CBCFCD · text `--color-ink` #14181C ·
  `--color-muted` #434B53 · `--color-faint` #565F67 · rules #BFC4C3 and #7C858B.
- Dark (`data-surface="dark"`): `--color-plate` #0A0E11 behind the anatomy, panels #1E2227 and #262B31, text #E4E6E3,
  #B2B9C0 and #949DA7, rules #3A424B and #5C6671.
- DEC, meaning only: `--color-dec-commissural` #E0605A (film: a darker red) left-right,
  `--color-dec-association` #62B97A green (front-back), `--color-dec-projection` #6A93E8 blue
  (up-down). Families, lesson rows and legends carry their fibre direction; never a button fill.
- No decorative accent: `--color-accent` and `--color-focus` follow the ink of their surface. Links are ink
  with an underline.
- Scientific pigments are not design tokens: parcel focus, context and hover, neutral cortex,
  Yeo-7 and pathway tints stay as the data renderers define them. The atlas renders keep their
  own pigments; DEC colours apply to interface chrome only.

## Typography
- One family: Archivo, vendored variable woff2 (weight 100 to 900, width 62% to 125%).
- Display: weight 560, `"wdth" 104`, tracking -0.03em to -0.06em as size grows, sentence case. Body: normal width, 400 and 500,
  16 px, line-height 1.6. No monospace.
- Scale: major third from 16 px (`--text-xs` … `--text-2xl`, `--text-display`, `--text-title`).
- No em or en dashes in interface text. Middle dot at most once per line.

## Spacing
4-point named scale (`--space-3xs` … `--space-3xl`). Pages use tokens, never raw values.
Page gutter `clamp(1rem, 3vw, 2.5rem)`. One radius, 2 px. Controls share a 44 px height.

## Motion
- `--ease-out` cubic-bezier(0.16, 1, 0.3, 1) for entries, `--ease-in` for exits.
  Durations 120 / 220 / 420 ms. Only `transform` and `opacity` animate.
- The landing walkthrough is a recording of the real player (`scripts/record-lesson-demo.mjs`; re-record it when the player changes).
  Muted, `playsinline`, `preload="none"`, plays only on screen, over a still, with a visible pause control.
- No video under reduced motion or Save-Data; the stills stay. Reduced motion also collapses
  transitions and disables the atlas fibre animation.
- Recordings of the interface must say so in their caption and mark the pointer.

## Microinteractions
- Silent success (a reviewed lesson changes its own label; no toast).
- Focus rings appear instantly, 2 px ink of the surface, 2 px offset, on every control.
- Buttons: active scales to 0.97; disabled uses opacity, cursor and the attribute.

## CTA voice
- Primary: ink fill with paper text (reversed on dark), 2 px radius, label ≤ 3 words (Start lesson 01), never wraps.
- One primary per view: the landing hero pairs Start lesson 01 with the outline Open the atlas.
- Secondary: hairline outline in `--color-rule-2`, same height.

## Header (every page)
One header, one height (`--site-header-h`, 3.25rem), one row at every width. Left to right: the
wordmark and mark; the "Educational draft" badge; the four modes **Lessons, Atlas, Tracts, Practice**;
**Sources** at the right edge. The markup is written once in `scripts/site-shell.mjs`; pages carry a
literal copy that `scripts/sync-site-shell.mjs` writes and `tests/js/site_shell.test.js` checks.
- The current mode carries `aria-current="page"` and a 3 px ink underline. A practice tool
  marks Practice. The landing page and the 404 mark nothing.
- The badge is a hairline outline in `--color-rule-2` in sentence case. It links to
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
Wordmark and mark; Archivo; ink links and focus; DEC colours with fixed meanings; CTA
voice; hairline rows; the footer colophon; the header above; the canonical names.

## What pages may differ on
Macrostructure within the family; the presence of the atlas (sources has none); measure.

## Exports
### tokens.css
See `viewer/tokens.css` (complete token block, the only source of colour and type values).
