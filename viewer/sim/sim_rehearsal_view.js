import { getDulipTaskById } from './sim_dulip.js';
import { renderDulipStimulusVisual } from './sim_ui_stimulus.js';
import { STOP_REASONS, needsCall, sampleTrial } from './sim_rehearsal.js';
import { gradedMappingBlock } from './sim_fsm_state.js';

const $ = id => document.getElementById(id);
const short = id => getDulipTaskById(id)?.shortName || id;
const voices = {
  'left-insular-opercular': 'I need to talk clients through my drawings. Please keep talking to me.',
  'right-parietal': 'Sometimes I miss things on my left. Will you check both sides?',
  'left-sma-frontal': 'I teach at a board. Can we check my writing arm while I talk?',
  'left-posterior-temporal': 'I work with words. Sometimes the wrong one comes out.',
};
// Fictional readbacks of the model's continuous-speech channel, independent of a DES call.
export const speechReply = Object.freeze({
  fluent: 'I can hear you now. I’m comfortable.',
  hesitant: 'I can … hear you now. I’m … comfortable.',
  degrading: 'I … I can … hear …',
});

const steps = {
  timeout: ['01', 'Team time-out'], awake: ['02', 'Wake-up and contact'],
  contact: ['02', 'Contact established'], waiting: ['03', 'Awake baseline'], response: ['03', 'Awake baseline'],
  reference: ['04', 'Record the reference'], handoff: ['05', 'Before resection'],
  signout: ['07', 'Closing handoff'], check: [null, 'Team check'],
};

function element(tag, text, parent) {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}

function say(role, text) {
  const p = element('p', '', $('orDialogue'));
  element('strong', role, p);
  element('span', text, p);
}

function choice(label, action, value, primary = false) {
  const btn = element('button', label, $('orChoices'));
  btn.type = 'button';
  btn.dataset.action = action;
  if (value) btn.dataset.value = value;
  btn.className = primary ? 'sim-btn-primary' : 'sim-btn-secondary';
  return btn;
}

const metrics = s => `dMEP ${s.mepPct}% · Speech ${s.speech} · ${s.calls} classified · ${s.tags} tagged · ${s.eor}% removed`;

function monitoringReview(flow, sim) {
  const s = flow.observation;
  const activeSample = flow.samples.find(item => item.taskId === sim.activeTaskId);
  $('orCaption').textContent = `Reference ${flow.reference}%  /  Current ${s.mepPct}% · ${s.mepStatus}`;
  const call = s.lastCall ? ` Last call was ${s.lastCall.replaceAll('_', ' ')}.` : '';
  say('IOM', `${s.calls} classified · ${s.tags} tagged · ${s.eor}% removed.${call}`);
  if (!flow.compared) {
    say(`Baseline · ${short(sim.activeTaskId)}`, activeSample?.response || 'No awake reference for this task.');
    say('Surgeon', 'Read back the motor amplitude against our reference.');
    choice('Lower', 'COMPARE', 'lower');
    choice('Unchanged', 'COMPARE', 'same');
    choice('Higher', 'COMPARE', 'higher');
    return;
  }
  if (!flow.speechChecked) {
    say('Neuropsychology · At wake-up', `“${speechReply.fluent}”`);
    say('Patient · Now', `“${speechReply[s.speech]}”`);
    choice('Speech unchanged', 'SPEECH', 'unchanged');
    choice('Speech changed', 'SPEECH', 'changed');
    return;
  }
  say('Team readback', `Motor response at ${s.mepPct}% of reference. Continuous speech is ${s.speech}.`);
  if (flow.phase === 'signout') {
    const label = element('label', 'What led you to stop?', $('orChoices'));
    label.htmlFor = 'orReason';
    const select = element('select', '', label);
    select.id = 'orReason';
    select.className = 'sim-select';
    select.add(new Option('Choose a reason', ''));
    for (const reason of STOP_REASONS) {
      if (reason !== 'Mapping only' || !sim.resectedVoxelIds.length) select.add(new Option(reason, reason));
    }
    select.value = flow.reason;
    choice('Confirm closure', 'CLOSE', null, true).disabled = !flow.reason;
  } else if (flow.phase === 'handoff') {
    if (gradedMappingBlock(sim)) {
      say('Assistant', 'Graded cases require a recorded threshold and at least one confirmed or tagged site.');
      choice('Return to mapping', 'BACK', null, true);
    } else if (!s.calls || needsCall(sim)) {
      say('Neuropsychology', 'Return to the field and classify a cortical response before the handoff.');
      choice('Return to mapping', 'BACK', null, true);
    } else {
      say('Assistant', `${sim.calibration.calibrated ? 'Threshold recorded.' : 'Threshold still open.'} ${s.tags ? 'Tags remain visible.' : 'No sites marked.'} Continue mapping or move to the cavity?`);
      choice('Map further', 'BACK');
      choice('Enter resection', 'ADVANCE', null, true);
    }
  } else {
    choice('Record check and resume', 'RESUME', null, true);
  }
}

export function showExchange(flow, sim, formatClock, ready) {
  const { phase } = flow;
  const [number, title] = steps[phase];
  const review = sim.stage !== 'PREOP_BATTERY';
  const caseInfo = sim.scenario;
  const trial = phase === 'waiting' || phase === 'response';
  $('orImages').hidden = trial || review || phase === 'reference';
  $('orStimulus').hidden = !trial;
  $('orTraces').hidden = !(review || phase === 'reference');
  $('orBack').textContent = review ? 'Back to field' : 'Back to plan';
  $('orClock').textContent = review
    ? `Rehearsal paused · ${formatClock(sim.awakeTimeRemainingSec)} remaining`
    : 'Fictional case · Clock starts with mapping';
  $('orLocation').textContent = `OR rehearsal · ${number ? 'Step ' + number + ' / 07' : 'Intraoperative'}`;
  $('orCase').textContent = caseInfo.title;
  $('orTitle').textContent = title;
  $('orDialogue').replaceChildren();
  $('orChoices').replaceChildren();
  $('orFeedback').textContent = flow.feedback;
  if (review) return monitoringReview(flow, sim);
  if (phase === 'timeout') {
    say('Patient · Pre-op conversation', `“${voices[caseInfo.id]}”`);
    say('Neuropsychology', `We’ll use ${flow.taskIds.map(short).join(', ')}.`);
    say('Circulating nurse', 'Confirm the operative side against the booking and imaging.');
    choice('Left hemisphere', 'SIDE', 'L');
    choice('Right hemisphere', 'SIDE', 'R');
  } else if (phase === 'awake') {
    say('Anaesthesia', 'Exposure is complete. The patient is opening their eyes.');
    say('Patient', '“Are you there? Everything sounds far away.”');
    say('Neuropsychology', `Shall I start with ${short(flow.taskIds[0])}?`);
    choice('Check hearing and comfort', 'CHECK_IN');
    choice('Present the first task', 'PRESENT');
  } else if (phase === 'contact') {
    say('Surgeon', 'I’m right here. Can you hear me clearly? Are you comfortable?');
    say('Patient', `“${speechReply.fluent}”`);
    say('Neuropsychology', `We’ll repeat ${short(flow.taskIds[0])} just as we practised together. No stimulation yet.`);
    choice('Present task', 'PRESENT', null, true);
  } else if (trial) {
    const sample = sampleTrial(flow, sim);
    $('orTitle').textContent = `${short(sample.taskId)} · ${flow.samples.length + 1} of ${flow.taskIds.length}`;
    renderDulipStimulusVisual($('orStimulus'), { trial: sample.trial, state: sim, observation: sample.observation });
    $('orCaption').textContent = `No stimulation · Attempt ${sample.attempts}`;
    say('Neuropsychology', getDulipTaskById(sample.taskId).carrierPhrase);
    if (phase === 'waiting') {
      say('Patient', 'Waiting for response…');
    } else {
      say('Observed response', sample.response);
      choice(flow.heard ? 'Repeat task' : 'Check in and repeat', flow.heard ? 'REPEAT' : 'CHECK_IN');
      choice('Record baseline', 'ACCEPT', null, true);
    }
  } else if (phase === 'reference') {
    $('orCaption').textContent = `ECoG · dMEP reference ${flow.reference}%`;
    say('Neuropsychology', `Unstimulated samples recorded for ${flow.samples.map(s => short(s.taskId)).join(', ')}.`);
    say('IOM', 'Here is our starting strip. We’ll compare later motor responses with this trace.');
    say('Surgeon', `Start on ${short(flow.taskIds[0])}. Call out any change in the patient or the recording.`);
    choice(ready ? 'Start cortical mapping' : 'Waiting for 3D field…', 'BEGIN', null, true).disabled = !ready;
  }
}

export function showTeamRecord(flow, formatClock) {
  $('orRecord')?.remove();
  if (flow.phase !== 'debrief') return;
  const record = document.createElement('section');
  record.id = 'orRecord';
  $('debriefReplayBar').after(record);
  element('h3', 'OR rehearsal · Team record', record).className = 'sim-subhead';
  const stopped = flow.expired ? 'Awake window expired before sign-out.' : `Reason for stopping · ${flow.reason}.`;
  element('p', `${stopped} Initial dMEP ${flow.reference}%.`, record);
  const details = element('details', '', record);
  const count = (items, name) => `${items.length} ${name}${items.length === 1 ? '' : 's'}`;
  element('summary', `${count(flow.samples, 'baseline task')} · ${count(flow.notes, 'team readback')}`, details);
  for (const item of flow.samples) {
    element('p', `${short(item.taskId)} · Attempt ${item.attempts} · ${item.response}`, details);
  }
  for (const note of flow.notes) {
    element('p', `+${formatClock(note.timeSec)} · ${steps[note.phase][1]} · ${metrics(note)}`, details);
  }
}
