import {TESTING_SOURCES} from './testing_sources_data.js';
import {TESTING_TASKS} from './testing_tasks_data.js';

export {TESTING_SOURCES, TESTING_TASKS};

export const REVIEW_STATUS = 'draft';
export const TESTING_VERSION = '2026-12-29.2';

export const TESTING_MODES = Object.freeze([
  Object.freeze({
    id: 'asleep-monitoring',
    label: 'Asleep monitoring',
    badge: 'Monitor',
    summary: 'Responses are recorded repeatedly during surgery under anesthesia.',
  }),
  Object.freeze({
    id: 'asleep-mapping',
    label: 'Asleep mapping',
    badge: 'Map',
    summary: 'Focal stimulation can elicit motor responses under anesthesia.',
  }),
  Object.freeze({
    id: 'awake-mapping-des',
    label: 'Awake mapping (DES)',
    badge: 'Map',
    summary: 'Compare performance with and without stimulation of a specific site.',
  }),
  Object.freeze({
    id: 'awake-monitoring-resection',
    label: 'Awake monitoring (resection)',
    badge: 'Monitor',
    summary: 'Follow task performance between stimulation trials.',
  }),
  Object.freeze({
    id: 'untestable-anatomy-only',
    label: 'No task in this guide',
    badge: 'Corridor only',
    summary: 'This guide has no dedicated task for this structure. Specialized methods may exist.',
  }),
]);

// Each comparison has its own references. The same records are used by
// the guide, inline source links and source-integrity checks.
const comparison = (id, dimension, monitoring, mapping, ...sourceIds) =>
  Object.freeze({id, dimension, monitoring, mapping, sourceIds: Object.freeze(sourceIds)});
export const COMPARISON_ROWS = Object.freeze([
  comparison('primary-question', 'Primary question',
    'Has the recorded response changed from baseline?',
    'What response or task change follows stimulation at this location?',
    'asnm2013', 'mappingReview'),
  comparison('timing', 'Timing',
    'Repeat recordings or follow performance during tissue removal.',
    'Compare a task during focal stimulation with unstimulated performance.',
    'asnmSep', 'dulip2015'),
  comparison('spatial-resolution', 'Localization',
    'A muscle MEP samples conduction to the recorded muscle. Its loss alone cannot locate the cause.',
    'The response depends on the site and stimulation technique.',
    'asnm2013', 'motorDistance'),
  comparison('tools', 'Examples',
    'Muscle motor evoked potentials (MEPs) and somatosensory evoked potentials (SSEPs).',
    'Bipolar stimulation during language testing or monopolar stimulation during subcortical motor mapping.',
    'asnm2013', 'asnmSep', 'mappingReview', 'seidel2013'),
  comparison('signal-meaning', 'Interpretation',
    'Compare a change with prior variability and check physiological and technical confounders.',
    'A reproducible change on the selected task differs from a motor threshold that suggests proximity.',
    'asnm2013', 'asnmSep', 'mappingReview', 'seidel2013'),
  comparison('blind-spot', 'Blind spot',
    'Patients can have impaired movement initiation despite preserved muscle MEPs.',
    'A patient may name a picture during stimulation yet fail to complete a sentence.',
    'giampiccolo2021', 'sentence'),
  comparison('immediate-action', 'What to check',
    'Review recording stability, anesthesia, blood pressure and recent surgical events.',
    'Compare with baseline, repeatability and any coincident afterdischarges.',
    'asnmSep', 'asnm2013', 'mappingReview', 'afterdischarges'),
]);

export const MODALITIES = Object.freeze([
  Object.freeze({
    id: 'lf-bipolar-des',
    name: 'LF bipolar DES',
    role: 'Mapping',
    question: 'Does focal stimulation reproducibly disrupt the task relative to baseline?',
    parameters: 'One negative motor mapping study used bipolar stimulation at 60 Hz with 1 ms biphasic pulses. DuLIP describes a separate 4 s response window for timed language items.',
    blindSpot: 'Interpret isolated errors against baseline and ECoG. Afterdischarges vary in morphology and confound task attribution. A persistent seizure requires stopping mapping and anesthesia-led rescue with attention to airway, oxygenation and ventilation.',
    sourceIds: ['motorSpeechTask', 'mappingReview', 'dulip2015', 'afterdischarges', 'seizures'],
  }),
  Object.freeze({
    id: 'hf-monopolar-to5',
    name: 'HF monopolar train-of-five',
    role: 'Mapping',
    question: 'What is the lowest current that evokes a reproducible motor response at this site?',
    parameters: 'Seidel et al. used five monopolar stimuli with a pulse duration of 0.5 ms and a 4 ms interstimulus interval for subcortical motor mapping.',
    blindSpot: 'The threshold reflects proximity under this protocol. The relationship can be nonlinear. A silent motor train cannot clear language tracts.',
    sourceIds: ['seidel2013', 'motorDistance'],
  }),
  Object.freeze({
    id: 'tes-dcs-mep',
    name: 'TES / DCS-MEP',
    role: 'Monitoring',
    question: 'Is the corticospinal tract still conducting from cortex to muscle?',
    parameters: 'For supratentorial muscle MEPs, the ASNM considers disappearance a major warning. A fall of more than 50% can also be a major warning after stable responses, with confounders excluded.',
    blindSpot: 'Limb responses do not test speech or self-initiated movement. A peri-Rolandic series documented lasting motor deficits without MEP deterioration.',
    sourceIds: ['asnm2013', 'giampiccolo2021', 'seidel2013'],
  }),
  Object.freeze({
    id: 'ssep',
    name: 'SSEP',
    role: 'Monitoring',
    question: 'Have the recorded somatosensory responses changed from baseline?',
    parameters: 'Compare serial evoked responses with baseline variability and consider blood pressure, temperature, anesthetic and technical changes.',
    blindSpot: 'Somatosensory responses do not directly test motor output, language or visual fields.',
    sourceIds: ['asnmSep'],
  }),
  Object.freeze({
    id: 'phase-reversal',
    name: 'Central sulcus phase reversal',
    role: 'Mapping',
    question: 'Where does the polarity of the cortical somatosensory response reverse?',
    parameters: 'Median-nerve N20/P20 polarity inversion across a subdural strip placed over the central region.',
    blindSpot: 'Locates the central sulcus at the surface; does not map subcortical CST depth or premotor planning.',
    sourceIds: ['phaseReversal', 'asnmSep'],
  }),
  Object.freeze({
    id: 'awake-double-task',
    name: 'Awake double task',
    role: 'Monitoring',
    question: 'Does combining tasks change performance compared with either component alone?',
    parameters: 'In a stimulation study, participants counted aloud while repeatedly flexing and extending the contralateral arm.',
    blindSpot: 'A change on the combined task alone cannot identify which component failed.',
    sourceIds: ['motorSpeechTask', 'dualTask', 'coello2013', 'dulip2015'],
  }),
  Object.freeze({
    id: 'preop-priors',
    name: 'Preoperative fMRI and tractography',
    role: 'Planning prior',
    question: 'Where should we expect function and tracts, and which tasks belong in the OR battery?',
    parameters: 'Compare preoperative functional and anatomical estimates with the task or response measured during surgery.',
    blindSpot: 'In Roux et al., fMRI sensitivity for naming was 22% at the stricter analysis threshold. Combining naming and verb generation at a more permissive threshold yielded 66%.',
    sourceIds: ['roux2003', 'mikuni2007', 'yogarajah2009'],
  }),
]);

export const SCENARIO_DRILLS = Object.freeze([
  Object.freeze({
    id: 'drill-sma-fat-mep',
    targetId: 'fat-left',
    title: 'Preserved MEPs in medial frontal surgery',
    stem: 'During a left medial frontal glioma resection, continuous TES-MEPs remain unchanged from baseline. Postoperatively the patient has severe akinesia and speech initiation arrest despite intact naming at closure. What was the monitoring blind spot?',
    options: Object.freeze([
      Object.freeze({
        id: 'a',
        label: 'TES-MEPs test motor conduction. They leave spontaneous movement and speech initiation untested.',
        correct: true,
        rationale: 'Preserved MEPs sample conduction to recorded muscles. They do not assess spontaneous initiation in medial premotor (SMA/pre-SMA) networks. Compare prompted and self-generated actions.',
      }),
      Object.freeze({
        id: 'b',
        label: 'Failure to use MEPs to locate the cortical versus subcortical level of injury.',
        correct: false,
        rationale: 'MEPs are sensitive to both cortical and subcortical CST conduction failure, but a normal response cannot exclude every cortical or subcortical injury.',
      }),
      Object.freeze({
        id: 'c',
        label: 'Failure to use central sulcus phase reversal to track speech initiation.',
        correct: false,
        rationale: 'Phase reversal localizes the central sulcus at the surface and provides no information on medial premotor initiation or FAT.',
      }),
    ]),
    sourceIds: ['giampiccolo2021', 'krainik2001', 'sentence', 'phaseReversal', 'asnm2013'],
  }),
  Object.freeze({
    id: 'drill-ilf-vof-reading',
    targetId: 'ilf-vof-left-reading',
    title: 'Left basal occipitotemporal naming pass',
    stem: 'A patient names pictures accurately during left basal occipitotemporal mapping. Which deficit has been reported after posterior left ILF resection and could be missed by picture naming alone?',
    options: Object.freeze([
      Object.freeze({
        id: 'b',
        label: 'Loss of contralateral limb strength.',
        correct: false,
        rationale: 'Motor performance is also untested by naming. The question concerns the reading deficit reported after posterior left ILF resection.',
      }),
      Object.freeze({
        id: 'c',
        label: 'Difficulty forming new memories.',
        correct: false,
        rationale: 'Bilateral fornix injury can affect episodic memory. The reported left occipitotemporal association concerns reading.',
      }),
      Object.freeze({
        id: 'a',
        label: 'A reading deficit despite intact object naming.',
        correct: true,
        rationale: 'Naming tests a different demand. Test reading directly. Posterior left ILF resection has been associated with lasting reading impairment.',
      }),
    ]),
    sourceIds: ['reading', 'ilfMapping', 'aggleton2000', 'asnm2013'],
  }),
  Object.freeze({
    id: 'drill-dulip-semantic-assoc',
    targetId: 'ifof-left',
    title: 'Interpreting delayed semantic responses',
    stem: 'During semantic association, responses are often late even without stimulation. What alternative did the DuLIP authors suggest in section 5.3?',
    options: Object.freeze([
      Object.freeze({
        id: 'c',
        label: 'Interpret each delay as evidence of a functional boundary.',
        correct: false,
        rationale: 'Delayed responses also occurred in healthy controls. Timing alone cannot attribute a delay to stimulation.',
      }),
      Object.freeze({
        id: 'a',
        label: 'Use semantic association between stimulation trials. DuLIP includes object naming and semantic odd-picture-out among its timed tasks.',
        correct: true,
        rationale: 'In the DuLIP normative study of 250 Dutch-speaking adults, semantic association accuracy was 83.44% with a 4 s window. Delays were common. The authors suggested using this task during resection between stimulation trials.',
      }),
      Object.freeze({
        id: 'b',
        label: 'Repeat the same timed task without first establishing a reliable baseline.',
        correct: false,
        rationale: 'Delays without stimulation make it difficult to attribute changes to a particular site.',
      }),
    ]),
    sourceIds: ['dulip2015', 'moritz2013'],
  }),
  Object.freeze({
    id: 'drill-right-slf2-neglect',
    targetId: 'slf2-right',
    title: 'Right parietal glioma and spatial attention',
    stem: 'A cooperative patient has a right inferior parietal glioma adjacent to SLF II. Naming and motor exam are intact. Which measurement directly samples spatial attention?',
    options: Object.freeze([
      Object.freeze({
        id: 'b',
        label: 'Performance on an object-naming task.',
        correct: false,
        rationale: 'Published stimulation studies have used line bisection and mental-state judgments to examine functions that limb monitoring leaves untested.',
      }),
      Object.freeze({
        id: 'a',
        label: 'A shift in line bisection during awake mapping.',
        correct: true,
        rationale: 'The mapping study observed bisection shifts in both directions. Changes occurred at several sites, so the shift alone cannot identify SLF II.',
      }),
      Object.freeze({
        id: 'c',
        label: 'Changes in the median-nerve SSEP.',
        correct: false,
        rationale: 'SSEP monitors dorsal column-lemniscal conduction, not frontoparietal spatial attention.',
      }),
    ]),
    sourceIds: ['roux2011', 'coello2013', 'asnmSep', 'mentalizing'],
  }),
  Object.freeze({
    id: 'drill-untestable-corridor',
    targetId: 'fornix-bilateral',
    title: 'Intraventricular corridor near fornix and TR_A',
    stem: 'During an interhemispheric transcallosal approach to a third-ventricle lesion, the planned trajectory grazes the body of the fornix and anterior thalamic radiation (TR_A). How should intraoperative testing guide protection of these bundles?',
    options: Object.freeze([
      Object.freeze({
        id: 'c',
        label: 'Use counting performance as a measure of episodic memory.',
        correct: false,
        rationale: 'Automatic counting tests speech articulation, not hippocampal-forniceal episodic memory consolidation.',
      }),
      Object.freeze({
        id: 'b',
        label: 'Estimate the distance to the fornix from a subcortical motor threshold.',
        correct: false,
        rationale: 'A subcortical motor threshold provides no validated distance to the fornix.',
      }),
      Object.freeze({
        id: 'a',
        label: 'Review the trajectory against the anatomy. Identify which functions the planned tests leave unassessed.',
        correct: true,
        rationale: 'Limb MEPs sample motor conduction. This exercise includes no direct test of new learning or thalamofrontal function.',
      }),
    ]),
    sourceIds: ['aggleton2000', 'serra2021', 'seidel2013', 'asnm2013'],
  }),
]);
