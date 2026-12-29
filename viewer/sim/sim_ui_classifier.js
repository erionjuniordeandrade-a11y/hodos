// Quiet grouped blind-call chips and one-click site marking.
import { DEFICIT_CLASSIFICATION_OPTIONS, UNCHANGED_TASK_LABEL } from './sim_dulip.js';
import { isExcludedTrial } from './sim_dulip_responses.js';

const $ = (id) => document.getElementById(id);

export const DEFICIT_OPTION_BY_ID = Object.freeze(
  Object.fromEntries(DEFICIT_CLASSIFICATION_OPTIONS.map((option) => [option.id, option])),
);

export const DEFICIT_TAG_SUGGESTIONS = Object.freeze({
  speech_arrest: 'Speech Arrest',
  anomia: 'Anomia / Lexical Access',
  reading_error: 'Reading Disruption',
  semantic_paraphasia: 'Semantic Paraphasia',
  phonological_paraphasia: 'Phonological Paraphasia',
  articulatory_slur: 'Articulatory Slur',
  motor_arrest: 'Initiation Arrest',
  motor_clonic: 'Motor / MEP',
  mep_twitch: 'Motor / MEP',
  sensory_paresthesia: 'Sensory Paresthesia',
  neglect_shift: 'Spatial Shift',
  visual_miss: 'Visual Miss',
  hesitation: 'Anomia / Lexical Access',
  normal: UNCHANGED_TASK_LABEL,
});

const KEY_BY_ID = Object.freeze({
  anomia: 'A',
  reading_error: 'L',
  speech_arrest: 'S',
  phonological_paraphasia: 'P',
  semantic_paraphasia: 'O',
  articulatory_slur: 'D',
  motor_arrest: 'M',
  mep_twitch: 'T',
  neglect_shift: 'G',
  visual_miss: 'V',
  sensory_paresthesia: 'E',
  normal: 'N',
});

const GROUPS = [
  { label: 'Language', ids: ['anomia', 'reading_error', 'speech_arrest', 'phonological_paraphasia', 'semantic_paraphasia', 'articulatory_slur'] },
  { label: 'Motor', ids: ['motor_arrest', 'mep_twitch'] },
  { label: 'Sensory / Visual', ids: ['sensory_paresthesia', 'neglect_shift', 'visual_miss'] },
  { label: 'Normal', ids: ['normal'] },
];

export function createDeficitClassifier({ dispatch, onSuggestTagLabel, onDropTag }) {
  const root = $('deficitClassifier');
  const chips = $('deficitClassifierChips');
  const prompt = $('classifierPromptNote');
  let latestState = null;
  let classifiedId = null;
  let lastStimIndex = null;
  let suggestedTagLabel = '';

  function ensureControls() {
    if (chips.childElementCount > 0) return;
    for (const group of GROUPS) {
      const section = document.createElement('section');
      section.className = 'sim-classifier-group';
      const heading = document.createElement('h4');
      heading.className = 'sim-classifier-group-title';
      heading.textContent = group.label;
      const groupChips = document.createElement('div');
      groupChips.className = 'sim-classifier-group-chips';
      for (const id of group.ids) {
        const option = DEFICIT_OPTION_BY_ID[id];
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'sim-classify-chip';
        button.dataset.classifyDeficit = id;
        button.title = `${option.cue} · ${KEY_BY_ID[id]}`;
        button.setAttribute('aria-label', `${option.label}, shortcut ${KEY_BY_ID[id]}`);
        button.setAttribute('aria-keyshortcuts', KEY_BY_ID[id]);
        button.setAttribute('aria-pressed', 'false');
        const key = document.createElement('kbd');
        key.className = 'sim-classifier-key';
        key.setAttribute('aria-hidden', 'true');
        key.textContent = KEY_BY_ID[id];
        const label = document.createElement('span');
        label.textContent = option.shortLabel;
        button.append(key, ' ', label);
        button.addEventListener('click', () => {
          dispatch({ type: 'CLASSIFY_RESPONSE', classifiedDeficit: id });
          classifiedId = id;
          suggestedTagLabel = onSuggestTagLabel?.(id) || option.shortLabel;
        });
        groupChips.appendChild(button);
      }
      section.append(heading, groupChips);
      chips.appendChild(section);
    }

    const dropButton = document.createElement('button');
    dropButton.type = 'button';
    dropButton.id = 'dropLastSiteTagBtn';
    dropButton.className = 'sim-drop-tag-btn';
    dropButton.textContent = 'Drop Tag';
    dropButton.hidden = true;
    dropButton.addEventListener('click', () => {
      const stimulation = latestState?.lastStimulation;
      const option = DEFICIT_OPTION_BY_ID[stimulation?.classifiedDeficit];
      if (!stimulation?.point3 || !option) return;
      onDropTag?.(stimulation.point3, stimulation.classifiedDeficit, suggestedTagLabel || option.shortLabel);
    });
    chips.after(dropButton);
  }

  function render(state) {
    latestState = state;
    ensureControls();
    const active = state.stage === 'CORTICAL_MAPPING' || state.stage === 'SUBCORTICAL_RESECTION';
    const stimulation = state.lastStimulation;
    if (stimulation?.stimIndex !== lastStimIndex) {
      lastStimIndex = stimulation?.stimIndex ?? null;
      classifiedId = null;
      suggestedTagLabel = '';
    }
    const available = active && stimulation && state.simState !== 'STIMULATING' && !isExcludedTrial(stimulation);
    const awaiting = Boolean(available && !stimulation.classified);
    const hasSite = Boolean(stimulation?.point3?.length === 3);
    const alreadyTagged = hasSite && state.tags.some((tag) =>
      tag.point3?.length === 3 && tag.point3.every((value, index) => Math.abs(value - stimulation.point3[index]) < 0.05),
    );
    if (stimulation?.classified) {
      classifiedId = stimulation.classifiedDeficit;
      suggestedTagLabel ||= DEFICIT_TAG_SUGGESTIONS[stimulation.classifiedDeficit] || '';
    }
    root.hidden = !available || (!awaiting && alreadyTagged);
    root.dataset.awaiting = String(awaiting);
    if (prompt) {
      prompt.textContent = awaiting
        ? 'Awaiting classification'
        : `Call recorded · ${state.classifications.length} total`;
    }

    for (const button of chips.querySelectorAll('.sim-classify-chip')) {
      const id = button.dataset.classifyDeficit;
      button.hidden = id === 'reading_error' && stimulation?.activeTaskId !== 'reading_aloud';
      button.disabled = !awaiting || button.hidden;
      button.setAttribute('aria-pressed', String(classifiedId === id));
    }
    chips.hidden = !awaiting;

    const dropButton = $('dropLastSiteTagBtn');
    if (dropButton) {
      const option = DEFICIT_OPTION_BY_ID[stimulation?.classifiedDeficit];
      // Label only the learner's observation. Hiding a chip based on the
      // simulated deficit would disclose the answer during a graded run.
      dropButton.hidden = !stimulation?.classified || !option;
      dropButton.disabled = !stimulation?.classified || !hasSite || alreadyTagged;
      dropButton.textContent = alreadyTagged ? 'Site Tagged' : `Drop Tag: ${suggestedTagLabel || DEFICIT_TAG_SUGGESTIONS[stimulation?.classifiedDeficit] || option?.shortLabel || ''}`;
    }
  }

  function handleShortcut(event) {
    const active = latestState?.stage === 'CORTICAL_MAPPING' || latestState?.stage === 'SUBCORTICAL_RESECTION';
    const tag = document.activeElement?.tagName;
    if (!active || root.hidden || root.dataset.awaiting !== 'true'
      || event.metaKey || event.ctrlKey || event.altKey
      || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA'
      || document.activeElement?.isContentEditable) return false;
    const key = event.key.toLowerCase();
    const id = Object.keys(KEY_BY_ID).find((candidate) => KEY_BY_ID[candidate].toLowerCase() === key);
    if (!id || (id === 'reading_error' && latestState.lastStimulation?.activeTaskId !== 'reading_aloud')) return false;
    event.preventDefault();
    dispatch({ type: 'CLASSIFY_RESPONSE', classifiedDeficit: id });
    classifiedId = id;
    suggestedTagLabel = onSuggestTagLabel?.(id) || DEFICIT_OPTION_BY_ID[id].shortLabel;
    return true;
  }

  return { render, handleShortcut };
}

export function renderSterileTags(tagsList, state, { dispatch, formatCoords }) {
  tagsList.replaceChildren();
  if (state.tags.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'sim-tags-empty';
    empty.textContent = 'No sterile tags placed yet.';
    tagsList.appendChild(empty);
    return;
  }
  for (const tag of state.tags) {
    const li = document.createElement('li');
    li.className = 'sim-tag-row';
    const num = document.createElement('span');
    num.className = 'sim-tag-badge';
    num.textContent = String(tag.number);
    const info = document.createElement('div');
    info.className = 'sim-tag-info';
    const lbl = document.createElement('span');
    lbl.className = 'sim-tag-label';
    const showVerify = state.mode === 'practice' || state.stage === 'DEBRIEF';
    lbl.textContent = `${tag.label}${showVerify && tag.confirmed ? ' ✓' : ''}`;
    const sub = document.createElement('span');
    sub.className = 'sim-tag-sub';
    sub.textContent = `${state.mode === 'practice' || state.stage === 'DEBRIEF' ? (tag.tractId || tag.stage) : tag.stage} · ${formatCoords(tag.point3)}`;
    info.append(lbl, sub);
    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.className = 'sim-tag-remove';
    rmBtn.setAttribute('aria-label', `Remove sterile tag ${tag.number}`);
    rmBtn.textContent = '×';
    rmBtn.addEventListener('click', () => dispatch({ type: 'REMOVE_TAG', tagId: tag.id }));
    li.append(num, info, rmBtn);
    tagsList.appendChild(li);
  }
}
