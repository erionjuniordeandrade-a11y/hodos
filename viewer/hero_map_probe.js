// Pure, DOM-free DES probe model for the front-page explore/map brain.
// Reads group-average HCP1065 streamlines through the awake-simulator spatial index.
// Educational draft: a group reference, not a patient, and never a clinical tool.

export const HERO_TRACT_IDS = Object.freeze([
  'AF_L', 'IFOF_L', 'SLF2_L', 'SLF3_L', 'FAT_L', 'CST_L', 'ILF_L', 'OR_L', 'UF_L',
  'AF_R', 'SLF2_R', 'SLF3_R', 'CST_R', 'CC',
]);

const SIM_HREF = './labs/awake-sim';
const lesson = (id) => `./atlas?lesson=${id}`;

// eloquent:false marks bundles whose stimulation is usually silent: teaching a valid negative map.
const info = (id, name, family, colorHex, functionSummary, desTask, desDeficit, utterances, lessonId, extra = {}) =>
  Object.freeze({
    id, name, family, colorHex, functionSummary, desTask, desDeficit,
    patientUtterance: utterances[0], utterances: Object.freeze([...utterances]),
    lessonId, lessonHref: lesson(lessonId), eloquent: extra.eloquent !== false,
    motor: Boolean(extra.motor), side: extra.side ?? 'L', silentNote: extra.silentNote ?? '',
  });

export const HERO_TRACT_INFO = Object.freeze({
  AF_L: info('AF_L', 'Left arcuate fasciculus', 'Association', 0x38e8ff,
    'Dorsal phonological route linking posterior temporal cortex to frontal speech planning.',
    'Pseudoword or word repetition', 'Phonemic Paraphasia',
    ['"The word is blatrimo... no, platino..." (sound errors, meaning intact)',
      '"Repeat... bra-tee-mo... pla-tee-no?"'], 'language-networks'),
  IFOF_L: info('IFOF_L', 'Left inferior fronto-occipital fasciculus', 'Association', 0xffc857,
    'Ventral semantic route from occipital and temporal cortex to orbitofrontal and frontal cortex.',
    'PPTT semantic association', 'Semantic Paraphasia',
    ['"The... cat? no, the dog... the thing you pull up on a pyramid-palm card..."',
      '"Palm tree goes with... camel? I know what it is but not why."'], 'ventral-stream'),
  SLF2_L: info('SLF2_L', 'Left SLF II', 'Association', 0xa78bfa,
    'Fronto-parietal bundle for attention, working memory and sustained task control.',
    'Double-task (naming plus motor)', 'Task Slowing / Dual-Task Breakdown',
    ['"I... lost the count while moving my hand."', '"Sorry, which one am I doing now?"'], 'attention-networks'),
  SLF3_L: info('SLF3_L', 'Left SLF III (ventral premotor)', 'Association', 0x60a5fa,
    'Ventral premotor and opercular route for articulation planning.',
    'Counting 1 to 10', 'Speech Arrest',
    ['"One, two, thr..." (voice stops mid-sequence, comprehension intact)',
      '"One... two..." (mouth keeps moving, no sound)'], 'language-networks'),
  FAT_L: info('FAT_L', 'Left frontal aslant tract', 'Association', 0x4ef0a5,
    'Pars opercularis to SMA route that initiates and sequences speech.',
    'Counting and verbal fluency', 'Speech Arrest',
    ['"One, two... (long pause, cannot start the next number)"',
      '"I know what to say but it will not start."'], 'fat-language'),
  CST_L: info('CST_L', 'Left corticospinal tract', 'Projection', 0xff6b9d,
    'Descending motor pathway to the contralateral hand and arm.',
    'Hand movement or HF train-of-5 MEP', 'Hand Motor Twitch',
    ['(Right hand twitches rhythmically; patient says "my hand moved on its own")',
      '(Right fingers curl involuntarily)'], 'motor-cst', { motor: true }),
  ILF_L: info('ILF_L', 'Left inferior longitudinal fasciculus', 'Association', 0xfb923c,
    'Occipito-temporal route supporting visual object recognition and lexical access.',
    'Object naming (DO-80)', 'Anomia',
    ['"It is a... I can see it, I use it every day... it is on the tip of my tongue."',
      '"This is a... uh... I cannot find the word."'], 'ventral-stream'),
  OR_L: info('OR_L', 'Left optic radiation', 'Projection', 0xbef264,
    'Geniculo-calcarine pathway carrying the contralateral (right) visual field.',
    'Visual field naming', 'Visual Field Cut',
    ['"I cannot see the picture on the right side, only the left."',
      '"Something went dark on the right."'], 'optic-radiation'),
  UF_L: info('UF_L', 'Left uncinate fasciculus', 'Association', 0xf472b6,
    'Temporal pole to orbitofrontal link; linked to semantic and social memory, with weak awake-mapping evidence.',
    'Naming and semantic association', 'No reproducible deficit',
    ['"Fine, nothing different."'], 'limen-crossroads',
    { eloquent: false, silentNote: 'The uncinate is usually silent on awake testing; surgeons often sacrifice it with small deficit.' }),
  AF_R: info('AF_R', 'Right arcuate fasciculus', 'Association', 0x22d3ee,
    'Right homologue; supports affective prosody and, in atypical dominance, language.',
    'Affective prosody and repetition', 'Aprosodia',
    ['(Flat, monotone voice; same words, no emotion)', '"It sounds... robotic to me."'],
    'language-networks', { side: 'R' }),
  SLF2_R: info('SLF2_R', 'Right SLF II', 'Association', 0x8b5cf6,
    'Right parietal-frontal bundle for spatial attention.',
    'Line bisection with double-task', 'Contralateral Hemispatial Neglect',
    ['(Bisects the line to the right; does not notice the left half of the page)',
      '"The line is fine... what left side?"'], 'attention-networks', { side: 'R' }),
  SLF3_R: info('SLF3_R', 'Right SLF III', 'Association', 0x3b82f6,
    'Right ventral attention route; stimulation can shift spatial awareness.',
    'Line bisection', 'Contralateral Hemispatial Neglect',
    ['(Marks the line far right of centre)', '"It looks centred to me."'], 'attention-networks', { side: 'R' }),
  CST_R: info('CST_R', 'Right corticospinal tract', 'Projection', 0xff8fb7,
    'Descending motor pathway to the contralateral (left) hand and arm.',
    'Hand movement or HF train-of-5 MEP', 'Hand Motor Twitch',
    ['(Left hand twitches rhythmically)', '(Left fingers curl involuntarily)'], 'motor-cst',
    { motor: true, side: 'R' }),
  CC: info('CC', 'Corpus callosum', 'Commissural', 0xe2e8f0,
    'Main interhemispheric commissure; a 5 mm probe touches only a few percent of its fibres.',
    'Bimanual and naming tasks', 'No reproducible deficit',
    ['"Nothing at all."'], 'corpus-callosum',
    { eloquent: false, side: 'M', silentNote: 'A focal probe barely samples the callosum; disconnection shows after sectioning, not at the probe.' }),
});

// Minimum share of a bundle's streamlines inside the probe sphere (CC is whole-brain, so far smaller).
const MIN_FRACTION = (id) => (id === 'CC' ? 0.005 : 0.15);
const BIPOLAR_RADIUS_MM = 5;
const EXPLORE_RADIUS_MM = 8;
const MAP_THRESHOLD_MA = 2.0;

const round1 = (v) => Math.round(v * 10) / 10;
const hemisphereOf = (x) => (x < -2 ? 'L' : x > 2 ? 'R' : 'midline');

function pickUtterance(tract, point3) {
  const n = tract.utterances.length;
  const key = Math.abs(Math.round(point3[0] + point3[1] * 3 + point3[2] * 7));
  return tract.utterances[key % n];
}

function rankHits(sphere, preferTractId) {
  const rows = [];
  for (const id of HERO_TRACT_IDS) {
    const hit = sphere.tracts?.[id];
    if (!hit || !(hit.hitStreamlines > 0)) continue;
    const min = MIN_FRACTION(id);
    rows.push({
      tractId: id,
      fraction: hit.fraction,
      hitStreamlines: hit.hitStreamlines,
      totalStreamlines: hit.totalStreamlines,
      minDistanceMm: hit.minDistanceMm,
      passes: hit.fraction >= min || id === preferTractId,
      // Raw share ranks bundles so CC's tiny threshold cannot let stray fibres outrank a real tract.
      score: hit.fraction * (HERO_TRACT_INFO[id].motor ? 1.3 : 1) + (id === preferTractId ? 1000 : 0),
    });
  }
  return rows.sort((a, b) => b.score - a.score || a.minDistanceMm - b.minDistanceMm);
}

function base(point3, opts, radiusMm) {
  const [x, y, z] = point3;
  return {
    mode: opts.mode,
    probeMode: opts.probeMode,
    amplitudeMa: opts.amplitudeMa,
    point3: [round1(x), round1(y), round1(z)],
    mni: { x: round1(x), y: round1(y), z: round1(z) },
    hemisphere: hemisphereOf(x),
    radiusMm,
    elapsedMs: 0,
  };
}

function link(tract) {
  return {
    awakeSimHref: SIM_HREF,
    lessonHref: tract?.lessonHref ?? lesson('language-networks'),
    href: tract && tract.eloquent ? SIM_HREF : tract?.lessonHref ?? SIM_HREF,
    label: tract && tract.eloquent ? 'Rehearse this site in the Awake Mapping Simulator' : 'Read the lesson',
  };
}

function exploreResult(point3, opts, spatialIndex, started) {
  const sphere = spatialIndex.querySphere(point3, EXPLORE_RADIUS_MM);
  const rows = rankHits(sphere, opts.preferTractId);
  const out = base(point3, opts, EXPLORE_RADIUS_MM);
  if (opts.preferTractId && HERO_TRACT_INFO[opts.preferTractId] && !rows.some((r) => r.tractId === opts.preferTractId)) {
    const near = spatialIndex.queryNearestTract(point3, opts.preferTractId, 15);
    if (near?.found) {
      rows.unshift({ tractId: opts.preferTractId, fraction: near.fraction, hitStreamlines: near.hitStreamlines,
        totalStreamlines: near.totalStreamlines, minDistanceMm: near.minDistanceMm, passes: true, score: 1000 });
    }
  }
  const top = rows.find((row) => row.passes);
  if (!top) {
    let nearest = null;
    for (const row of spatialIndex.queryAllDistances(point3, 20)) {
      if (HERO_TRACT_IDS.includes(row.tractId)) { nearest = row; break; }
    }
    return {
      ...out, outcome: 'explore', hit: false, positive: false, tractId: null, tract: null,
      candidates: [], nearest,
      headline: 'Cortex, no sampled tract within 8 mm',
      explanation: nearest
        ? `Nearest featured bundle is ${nearest.tractId} at ${nearest.minDistanceMm.toFixed(1)} mm. Peel the cortex to see where it runs.`
        : 'No featured bundle passes through this spot. Rotate and try a deeper or more medial point.',
      link: link(null),
    };
  }
  const tract = HERO_TRACT_INFO[top.tractId];
  return {
    ...out, outcome: 'explore', hit: true, positive: false,
    tractId: top.tractId, tract, fraction: top.fraction, hitStreamlines: top.hitStreamlines,
    totalStreamlines: top.totalStreamlines, minDistanceMm: top.minDistanceMm,
    candidates: rows.slice(0, 3), headline: tract.name,
    explanation: `${tract.functionSummary} ${Math.round(top.fraction * 100)}% of this bundle's sampled streamlines pass within ${EXPLORE_RADIUS_MM} mm of the point (group reference).`,
    link: link(tract),
  };
}

const NEGATIVE_BODY =
  'A negative site is only reassuring when the right task was running, the current sat at the working threshold, and the trial repeated. Otherwise it is silent, not safe.';

function negative(out, rows, headline, extra) {
  const grazed = rows.find((row) => !row.passes);
  return {
    ...out, outcome: 'negative', hit: false, positive: false, deficit: 'Negative Map (Silent)',
    patientUtterance: '"Counting is fine... nothing different."', task: 'Keep the task running and repeat the trial',
    tractId: null, tract: null, candidates: rows.slice(0, 3),
    headline, explanation: `${extra ? `${extra} ` : ''}${grazed ? `The probe only grazed ${grazed.tractId} (${Math.round(grazed.fraction * 100)}% of streamlines). ` : ''}${NEGATIVE_BODY}`,
    link: link(null),
  };
}

function mapBipolar(point3, opts, spatialIndex, started) {
  const sphere = spatialIndex.querySphere(point3, BIPOLAR_RADIUS_MM);
  const rows = rankHits(sphere, null);
  const out = base(point3, opts, BIPOLAR_RADIUS_MM);
  const warn = opts.amplitudeMa > 6 ? { adRisk: true, warning: 'Above 6 mA the afterdischarge and seizure risk climbs; ramp from 1.5 mA instead.' } : {};
  if (opts.amplitudeMa < MAP_THRESHOLD_MA) {
    return { ...negative(out, rows, 'Sub-threshold current', `At ${opts.amplitudeMa.toFixed(1)} mA (below ${MAP_THRESHOLD_MA.toFixed(1)} mA) silence means nothing; ramp up before calling a site negative.`), subthreshold: true };
  }
  const top = rows.find((row) => row.passes && HERO_TRACT_INFO[row.tractId].eloquent);
  if (!top) return { ...negative(out, rows, 'Negative Map (Silent)'), ...warn };
  const tract = HERO_TRACT_INFO[top.tractId];
  return {
    ...out, ...warn, outcome: 'positive', hit: true, positive: true, tractId: top.tractId, tract,
    fraction: top.fraction, hitStreamlines: top.hitStreamlines, totalStreamlines: top.totalStreamlines,
    minDistanceMm: top.minDistanceMm, candidates: rows.slice(0, 3),
    deficit: tract.desDeficit, patientUtterance: pickUtterance(tract, point3), task: tract.desTask,
    headline: `${tract.desDeficit} · ${tract.name}`,
    explanation: `60 Hz bipolar DES at ${opts.amplitudeMa.toFixed(1)} mA disrupted ${Math.round(top.fraction * 100)}% of ${top.tractId} streamlines within 5 mm. In practice a site needs 2 of 3 reproducible trials before it earns a sterile tag.`,
    link: link(tract),
  };
}

function mapMonopolar(point3, opts, spatialIndex, started) {
  const radius = Math.max(1, Math.min(15, opts.amplitudeMa));
  const sphere = spatialIndex.querySphere(point3, radius);
  const rows = rankHits(sphere, null);
  const out = base(point3, opts, radius);
  const motor = rows.find((row) => HERO_TRACT_INFO[row.tractId].motor);
  if (!motor) {
    return negative(out, rows, 'No MEP at this current',
      `HF train-of-5 at ${opts.amplitudeMa.toFixed(1)} mA reads only motor pathways (about 1 mA per mm to the corticospinal tract). No CST within ${radius.toFixed(1)} mm.`);
  }
  const tract = HERO_TRACT_INFO[motor.tractId];
  return {
    ...out, outcome: 'positive', hit: true, positive: true, tractId: motor.tractId, tract,
    fraction: motor.fraction, hitStreamlines: motor.hitStreamlines, totalStreamlines: motor.totalStreamlines,
    minDistanceMm: motor.minDistanceMm, candidates: rows.slice(0, 3),
    deficit: 'Hand Motor Twitch', patientUtterance: pickUtterance(tract, point3), task: 'dMEP / MEP monitoring',
    mepTriggered: true,
    headline: `MEP positive · ${tract.name}`,
    explanation: `HF train-of-5 at ${opts.amplitudeMa.toFixed(1)} mA evoked a ${tract.side === 'R' ? 'left' : 'right'}-hand response; the tract sits about ${motor.minDistanceMm.toFixed(1)} mm away. The 1 mA to 1 mm rule is a teaching rule of thumb that shifts with edema and tissue conductivity.`,
    link: link(tract),
  };
}

/** Probe a point of the group-reference brain. spatialIndex comes from buildTractSpatialIndex. */
export function probeHeroBrain(point3, {
  mode = 'explore', amplitudeMa = 3.5, probeMode = 'bipolar', spatialIndex, preferTractId = null,
} = {}) {
  if (!Array.isArray(point3) || point3.length < 3 || !point3.every(Number.isFinite)) {
    throw new TypeError('probeHeroBrain needs a finite [x, y, z] point in MNI mm');
  }
  if (!spatialIndex || typeof spatialIndex.querySphere !== 'function') {
    throw new TypeError('probeHeroBrain needs a spatialIndex from buildTractSpatialIndex');
  }
  const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const opts = {
    mode: mode === 'map' ? 'map' : 'explore',
    probeMode: probeMode === 'monopolar' ? 'monopolar' : 'bipolar',
    amplitudeMa: Number.isFinite(Number(amplitudeMa)) ? Number(amplitudeMa) : 3.5,
    preferTractId,
  };
  const result = opts.mode === 'explore'
    ? exploreResult(point3, opts, spatialIndex, started)
    : opts.probeMode === 'monopolar'
      ? mapMonopolar(point3, opts, spatialIndex, started)
      : mapBipolar(point3, opts, spatialIndex, started);
  result.elapsedMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - started;
  return result;
}
