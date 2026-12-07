# State machines

Every place in `viewer/` that holds a mode or a lifecycle, and how to read it. The rule is in `docs/adr/0001-explicit-state-machines.md`. Survey date: 2026-11-09 (main f6bf4fb). The Follow-up rows from that survey were fixed on 2026-11-09; parcel labels also keep clear of the orientation marker (`atlas_labels.js` `placeLabels`).

Status values:

- **Explicit**: one module names the states, and one pure function makes every transition. Node tests cover it.
- **Inline**: the state lives in one function or one closure and has no confirmed defect. Make it explicit when it next changes.
- **Follow-up**: a confirmed defect remains. The row names it.

## Atlas page (`atlas.html`)

| Machine | States | Module | Agent handle | Status |
|---|---|---|---|---|
| Reading (Lesson × Step × Lesson phase) | inactive; paused at (Step, brief / orient / compare / explain / recap) | `lesson_state.js`: `nextReading`, `previousReading`, `nextLabel`, `createLessonController` | `#lessonPanel[data-phase][data-step]`, `__atlasTest.lesson` | Explicit |
| Teach-back microphone | idle, listening, plus one status line | `teachback.js`: `micTransition` | `#teachbackMic[aria-pressed]`, `#teachbackMicStatus` | Explicit |
| Wash | none, network (all / focus), arterial (all / focus) | `cortex_wash.js`: `washOf`, `washLayers`, `washFromSearch`, `washReadout` | `body[data-wash]`, `__atlasTest.network` / `.arterial` | Explicit |
| History restore (popstate) | same Reading (fragment-only entry), changed Reading | `atlas_app.js` popstate handler; the Reading comparison uses `lessonStateFromSearch` | URL | Inline |
| Workspace mode | library, lesson, recap, explore; expanded; drawer docked / open / closed (a docked drawer cannot collapse) | `atlas_workspace.js`: `WORKSPACE_MODES`, `DRAWER_STATES`, `workspaceTransition`, `drawerOf` | `body[data-mode]`, `body[data-expanded]`, `body[data-drawer]`, `__atlasTest.workspace` | Explicit |
| Lesson scene ownership | free, lesson authored, inspecting a target, free inspection, lecture comparison, case marker | `atlas_app.js` `applyStep`, `inspectLessonTarget`, `compareLecture`, `pauseForExploration`, `restoreExploration` | `#lessonSceneStatus`, `#explorationStatus` | Inline |
| Cinematic view | off, on (Peel level, ghost); while on, the Peel owns the surface level and the fibre animation stops, and Animate fibre paths is disabled with a reason. Explore opens **on** (Peel 85, six default Bundles): `view` absent or `cinematic` is on, `view=layers` is the opt-out, and a link that names a layered scene (`slice`, `area`, `deep`, `dissect`, `net`, `art`, `surface`, `tracts`, `cam`, one hemisphere) stays off, so every link shared before the lit default stays layered; a case link never writes `view`; a lesson URL carries no `tracts` or `cam`. A lesson, a case or a Klingler step turns it off while it owns the scene. Leaving it brings the lit default back unless the learner opted out (Views menu off, a slice, `view=layers`, a layered link). | `atlas_app.js` `setCinematic`, `relightExplore`, `restoreExploration`, scene `setCinematic`; `atlas_deeplink.js`: `viewToSearchValue`, `viewFromSearch`, `bootCinematicFromSearch`, `LIT_DEFAULT_BLOCKERS`; `atlas_cinematic.js`: `surfaceOwner`, `revealedSurfaceLevel`, `fibreMotion`, `fibreControl`, `exploreWantsLit`, `BOOT_PEEL`; `bundle_picker.js`: `CINEMATIC_BUNDLES` | `#atlasCinematic[aria-pressed]`, URL `view=cinematic\|layers`, `#tracePlay[aria-disabled]`, `__atlasTest.cinematic` | Explicit |
| Cortex look | Peel, Glass, Solid; one level per mode (Peel percent, default 85; Glass opacity 4 to 70 percent, default 22; Solid has none); the phone disclosure open or folded. Peel dissolves the cortex, Glass is Peel 100 plus the translucent cortex twin drawn through the Layers context-material path (fibres lit, no shadow or AO from the glass, parcels still pickable), Solid is Peel 0. The mode and the Glass opacity ride the URL as `cortex=glass&opacity=22` or `cortex=solid`; Peel writes nothing and its percent is never written. `view=layers` and lesson scenes ignore and drop both keys. | `atlas_cinematic.js`: `CORTEX_MODES`, `GLASS_RANGE`, `INITIAL_CORTEX`, `cortexTransition`, `cortexLook`, `cortexSummary`; `atlas_deeplink.js`: `cortexToSearch`, `cortexFromSearch`; `atlas_app.js` `paintCortex`, `sendCortex` | `#cinematicPeel[data-cortex][data-open]`, `[data-cortex-mode][aria-pressed]`, `#cortexToggle[aria-expanded]`, `__atlasTest.cortex` | Explicit |
| Dissections panel | closed, gallery, viewing one plate (stacked on the gallery). Esc steps back one level. With an inspected tract or parcel the plates a lesson relationship cites for it come first; with none, or with none cited, all five are listed and the note says which. | `dissection_panel.js`: `PANEL_STATES`, `panelTransition`, `dissectionLinks`, `citationsFor`, `panelContent` | `dialog[data-dissection-panel]`, `#openDissections`, `__atlasTest.dissectionPanel` | Explicit |
| Camera framing | auto-framed, authored, flight-pending, user-moved; any camera input (pointer, touch, wheel, keys) cancels a pending flight | `atlas_camera_frame.js`: `CAMERA_FRAMES`, `cameraFrameTransition`, `refitsOnLoad`, `framesFocus`, `holdsView` | `__atlasTest.render.cameraFrame` = the state name | Explicit |
| Slice panel | closed, open (axis, keep, crosshair); template idle / loading / ready / error | `atlas_slice_panel.js` | `__atlasTest.slicePanel` | Inline |
| Atlas loading | loading, ready, failed; context lost | `atlas_app.js`, `atlas_scene.js` | `__atlasTest.ready`, `#atlasLoading` | Inline |

## Case Conference (`case-conference.html`)

| Machine | States | Module | Agent handle | Status |
|---|---|---|---|---|
| Case progress | catalogue, practising Stage s (s ≤ maxStage), review only | `case_state.js`: `caseRoute`, `store.move` (the only position writer), `historyEntry` (one decision per history navigation) | `#caseMain[data-stage]` = `catalogue`, a Stage name or `review` | Explicit |
| Case audio | idle, requesting, recording, stopping, ready, error; after dispose it stays idle and `start()` throws | `case_audio.js`: `AUDIO_STATUSES`, `ACTIVE_STATUSES`, generation token | `#audioPanel[data-status]` | Explicit |
| Decision commit | unanswered, selected, committed (locked) | `case_conference.js`, `case_state.js` `decide` | `[aria-checked]` | Inline |
| Reference dialog | closed, open (returns focus to its trigger); a link followed inside the frame replaces the frame's page, so it adds no history entry | `case_conference.js`, `case_reference.js` | `dialog[open]` | Inline |

## Lesion Lab (`labs/lesion-lab.html`)

| Machine | States | Module | Agent handle | Status |
|---|---|---|---|---|
| Load lifecycle | booting, slow, failed, ready, switching, switch-failed, torn-down | `lesion_model.js`: `LOAD_STATUSES`, `loadStep`, `loadFlags` | `__lesionLabTest.load` (plus the derived `ready`, `loading`, `slow`, `error`) | Explicit |
| Corridor per id (A / B) | unplaced, inside the sphere, valid; no cache entry means stale | `lesion_model.js`: `CORRIDOR_STATES`, `classifyCorridors` | URL `a`, `b`, `cd` | Explicit |
| Pointer interaction | idle, hovering, placing, place-pending, dragging | `lesion_model.js`: `POINTER_STATES`, `pointerState`; `lesion_lab.js` `syncPointer` is the only writer | `[data-lesion]` = the state name (CSS maps it to the cursor), `__lesionLabTest.pointer` | Explicit |
| Evidence drawer | closed, open; one Esc press does one step: a drag ignores it, then an armed entry is disarmed, then the drawer closes | `lesion_lab.js` `openDrawer` / `closeDrawer`; `lesion_model.js` `ESCAPE_ACTIONS`, `escapeAction` | `#openEvidence[aria-expanded]`, `__lesionLabTest.drawer` | Inline (Esc order explicit) |
| Sheet | peek, expanded | `lesion_lab.js` `setSheet` | `[data-sheet]` | Inline |
| Bundle focus | none, hovered, open; a row lifts its bundle only while it is listed | `lesion_model.js`: `FOCUS_STATES`, `bundleFocus` | `uFocus`, `__lesionLabTest.focus` | Explicit |
| Test lens & preset | lens (`all` / `asleep-mep` / `awake-naming` / `tailored` / `custom` via `BATTERY_TASKS`) × optional preset (`left-sma`, `left-insula`, `left-temporoparietal`, `left-occipitotemporal`, `right-parietal`, `third-ventricle`); manual sphere move or radius edit clears preset; preset lens clears `customTasks` | `testing_lens_model.js`: `TEST_LENSES`, `LESION_PRESETS`, `BATTERY_TASKS`, `evaluateTestLens`, `evaluateCustomBattery`, `hudTestingSummary`; `lesion_lab.js` | `[data-lens][aria-pressed]`, `[data-battery-task][aria-pressed]`, `[data-preset][aria-pressed]`, URL `?lens=` / `?tasks=`, `__lesionLabTest.lens` / `.customTasks` / `.preset` | Explicit |
| 3D tract labels & Testing sheet | labels on / off (hidden during drag and mobile peek); Testing sheet `<dialog>` closed / open | `lesion_labels.js`: `createTractLabelOverlay`; `testing_sheet_model.js`: `buildTestingSheetData`; `testing_sheet.js` | `#toggleLabLabels[aria-pressed]`, `#labLabels .lab-tract-label`, `#labTestingSheet[open]`, `__lesionLabTest.labelCount` | Inline |

## Other pages

| Machine | States | Module | Agent handle | Status |
|---|---|---|---|---|
| MIPS Phase | orient, compare, explain (plus corridor and width choices) | `mips_content.js` `parseMipsState` | `[data-phase][aria-pressed]`, `__mipsTest` | Explicit |
| MIPS scene load | loading, ready, failed, disposed | `mips.js` | `__mipsTest` | Inline |
| Connections route | a named view (`#<view id>`), a found node's neighbourhood (`#node=<name>`); inspector intro / node / link | `connections_route.js`: `ROUTE_KINDS`, `routeFromHash`, `hashFor`, `routeContent`; each route is one history entry | URL hash, `body[data-route]` | Explicit |
| Landing video | playing, paused by the user, off screen, ended | `landing.js` | `aria-pressed` | Inline |
| Lesson preview dialog | closed, open (opener, scroll) | `lesson_previews.js` | `body.has-lesson-preview` | Inline |
| Testing lookup & filters | kind (all / tract / cortex) × hemi (all / L / R) × mode × query × selectedId (`select-map` clears narrowing filters); 2D map hemisphere (`L` / `R`) × layer (`both` / `cortex` / `tract`); Testing sheet `<dialog>` closed / open | `testing_model.js`: `testingStateFromSearch`, `testingStep`, `parseTestingParams`; `testing_map.js`: `mountTerritoryMap`; `testing_sheet_model.js` | URL `?target=&kind=&hemi=&mode=&q=`, `[aria-current="true"]`, `[data-map-target][data-selected="true"]`, `[data-map-layer][aria-pressed]`, `#testingSheetDialog[open]`, `__testingTest` | Explicit |

## Awake Mapping Simulator (`labs/awake-sim.html`)

| Machine | States | Module | Agent handle | Status |
|---|---|---|---|---|
| Clinical stage lifecycle | `PREOP_BATTERY` → `CORTICAL_MAPPING` → `SUBCORTICAL_RESECTION` → `DEBRIEF` | `sim/sim_fsm.js`: `CLINICAL_STAGES`, `createInitialState`, `simTransition` | `body[data-stage]`, `#stageStrip [aria-current="step"]`, `__awakeSimTest.getState().stage` | Explicit |
| Neurophysiological stimulation & ECoG state | `IDLE`, `STIMULATING`, `RESPONSE_WINDOW`, `AFTERDISCHARGE`, `SEIZURE`, `RECOVERY` (stimulating during `AFTERDISCHARGE` triggers focal `SEIZURE`, costing 600 s awake time; `APPLY_COLD_IRRIGATION` clears `AFTERDISCHARGE` → `RECOVERY` → `IDLE`) | `sim/sim_fsm.js`: `SIM_STATES`, `simTransition`; `sim/sim_neurophys.js`: `evaluateStimulation`, `evaluateResectionStep`, `computeDebriefScore` | `body[data-sim-state]`, `#hudSimState[data-sim-state]`, `#ecogBox[data-sim-state]`, `__awakeSimTest.getState().simState` | Explicit |
| Cortical threshold calibration | `uncalibrated` (starts at `1.5 mA`) → `calibrated` (auto-locked on reproducible cortical response / AD ceiling - 0.5 mA or via `LOCK_THRESHOLD`; flags `skippedRampPenalty` if starting ≥ 5.0 mA) | `sim/sim_fsm.js`: `simTransition` (`LOCK_THRESHOLD`, `COMPLETE_STIMULATION`), `state.calibration` | `#calibrationStrip[data-calibrated]`, `#calibrationStatus`, `__awakeSimTest.getState().calibration` | Explicit |
| Blind deficit classification & continuous monitoring | `classifications[]` (`CLASSIFY_RESPONSE` compared to `lastStimulation.trueDeficit`, scored in `diagnosticAccuracy`); continuous `monitoring.mepStatus` (`stable`, `warning`, `critical`) & `continuousSpeechStatus` (`fluent`, `hesitant`, `degrading`); progressive `brainShift` (0–3.5 mm) | `sim/sim_fsm.js`: `simTransition`; `sim/sim_neurophys.js`; `sim/sim_dulip.js` (`DEFICIT_CLASSIFICATION_OPTIONS`, `blindDisplayText`); `sim/sim_ecog.js` (`createMepMonitor`) | `#deficitClassifier`, `[data-classify-deficit]`, `#mepBox[data-mep-status]`, `#hudBrainShiftVal`, `__awakeSimTest.classifyDeficit` | Explicit |
| Surgical tool & stimulator configuration | tool (`bipolar`, `monopolar`, `aspirator`, `tag`) × stimMode (`penfield_60hz`, `taniguchi_hf`) × amplitudeMa (`1.0–10.0`, step `0.5`) × mode (`graded`, `practice`) × xrayVisible (locked off during active `graded` stages; auto-enabled in `DEBRIEF`) | `sim/sim_fsm.js`: `TOOLS`, `simTransition`; `awake_sim.js` | `body[data-tool]`, `body[data-mode]`, `#xrayToggle[aria-pressed]`, `__awakeSimTest` | Explicit |
| 3D viewport load, reveal & debrief replay | loading, ready, error; X-ray tract visibility; debrief pial-strip reveal; timeline replay scrubber (`buildReplayFrames` → `setReplayFrame`, playing / paused) | `sim/sim_viewport.js`: `mountSurgicalViewport`, `setBrainShift`, `setReplayFrame`; `sim/sim_fsm.js`: `buildReplayFrames`; `awake_sim.js` | `#simViewportStatus`, `#debriefScrubber`, `#debriefPlayBtn[aria-pressed]`, `__awakeSimTest.getViewportDebug()`, `__awakeSimTest.scrubReplay` | Inline |
| Guided practice walkthrough | `welcome → active → completed / exited`. During practice the ordered steps are `battery → calibrate → classify_tag → ecog_ad → subcortical → debrief`. Successful simulation events advance the walkthrough. Exit clears the coach and cortical target. | `sim/sim_tutorial.js`, `sim/sim_ui_tutorial.js` | `#tutorialCoachCard`, `__awakeSimTest.getTutorialState()` | Explicit |
| Cavity closure confirmation | Close Cavity arms the footer. Cancel returns to mapping. Confirm Close dispatches cavity closure. The confirmation persists across timer ticks. | `sim/sim_ui_console.js`, `sim/sim_fsm.js` | `#closeCavityBtn`, `#confirmCloseCavityBtn`, `#cancelCloseCavityBtn` | UI |
| Clinical drawer | Open or collapsed. Entering debrief opens the audit and focuses the title. Inspect 3D X-Ray collapses the drawer. | `sim/sim_ui_console.js`, `sim/sim_ui_debrief.js` | `#simDrawerToggle[aria-expanded]`, `#simWorkspace[data-drawer-collapsed]` | UI |

## Hero Explore/Map (`/`)

| Machine | States | Module | Agent handle | Status |
|---|---|---|---|---|
| Interactive reference brain | `poster → loading → explore / map`, with `error` on load failure. Explore identifies a bundle. Map It uses the probe location and current to show a simulated DES response. | `hero_atlas_state.js`, `heroTransition`, rendered by `landing_hero.js` | `#heroAtlasWrap[data-hero-state]`, `window.__heroAtlasTest` on loopback | Explicit |

## 90-Second Puzzles (`/labs/drills`)

| Machine | States | Module | Agent handle | Status |
|---|---|---|---|---|
| Practice and conference | `prompt → revealed` commits one choice. In the reveal, the learner can vary cavity depth from −5 to +10 mm. The slider changes the simulated outcomes and geometry while preserving the committed score. A challenge URL opens the prompt with its puzzle number and seed. | `drills/drills_engine.js`, `createDrillsState`, `drillsTransition`, `decodeChallengeSearch` | `body[data-mode][data-phase]`, `window.__drillsTest` on loopback | Explicit |
| Hodos-Bench | In `benchmark` mode each answer advances directly to the next prompt. The sixth answer opens `summary`, which compares the mean normalized score with the three teaching references. JSON export contains the seed, optional training level and per-puzzle scores. | `drills/drills_engine.js`, `drillsTransition`, `summarizeBenchmark` | `body[data-mode="benchmark"][data-phase]`, `#benchmarkPanel` | Explicit |
