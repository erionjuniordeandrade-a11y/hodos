// The public record describes actions and fictional observations. Never spread
// raw event data, internal scores, synthetic measurements or timeline copy.
import { notice, sourcesFor } from './sim_evidence.js';
import { isExcludedTrial } from './sim_dulip_responses.js';
const pick = (object,keys) => Object.fromEntries(keys.filter(k=>object?.[k]!==undefined).map(k=>[k,object[k]]));
const taskFields = ['activeTaskId','readingItem','readingKind','hitTractId','corticalSiteId','trueDeficit',
  'afterdischargeTriggered','seizureTriggered','baselineError','falseNegative','invalidatedByAd','stateConfound'];

export function describeEvent({action,detail={}}) {
  if(action==='COMPLETE_STIMULATION'){
    if(isExcludedTrial(detail)) return 'Unreadable task trial · compare with baseline';
    const task=(detail.activeTaskId || 'stimulation').replaceAll('_',' ');
    const response=detail.baselineError?'baseline error':(detail.trueDeficit||'no change').replaceAll('_',' ');
    return task+' · '+response;
  }
  const words=action.toLowerCase().replaceAll('_',' ');
  return words[0].toUpperCase()+words.slice(1);
}

function practiceEvent(ev) {
  const raw=ev.detail || {};
  const detail=pick(raw,[...taskFields,'classifiedDeficit','mode','tool','request','tagId']);
  if(raw.mepReadout)detail.mepReadout=pick(raw.mepReadout,['muscle','mepTriggered','positive']);
  if(raw.stateConfound)detail.stateConfound=true;
  return {action:ev.action,stage:ev.stage,summary:describeEvent(ev),detail};
}

export function practiceSummary(state) {
  const notes=[];
  const trials=state.stimHistory || [];
  if(!trials.length) notes.push('No stimulation trials recorded.');
  if(trials.some(t=>t.baselineError)) notes.push('A scripted baseline error occurred. Compare with an unstimulated sample.');
  if(trials.some(isExcludedTrial)) notes.push('The exercise excluded interrupted or confounded trials.');
  if(state.scenario.id==='left-posterior-temporal'){
    const reading=trials.filter(t=>t.activeTaskId==='reading_aloud'&&t.mode==='penfield_60hz'
      &&t.amplitudeMa>0&&!isExcludedTrial(t)&&!t.baselineError&&!t.falseNegative);
    const changes=reading.filter(t=>t.deficitTriggered&&t.deficitType==='reading_error').length;
    const missing=['word','pseudoword'].filter(kind=>!reading.some(t=>t.readingKind===kind));
    notes.push(reading.length
      ? reading.length+' valid reading trial'+(reading.length===1?'':'s')+' with '+changes+' disruption'+(changes===1?'':'s')+'.'
      : 'Reading remains untested.');
    if(missing.length)notes.push('Try '+missing.join(' and ')+' reading.');
  }
  if(state.falseNegatives?.length) notes.push('Some scripted responses were missed. Compare tasks before interpreting an unchanged response.');
  if(Object.values(state.tractDamage||{}).some(t=>t.fraction>0))notes.push('The virtual aspirator touched sampled atlas streamlines. This observation cannot determine patient outcome.');
  return notes.join(' ') || 'Compare your calls with the observations below. Which functions did your chosen tasks leave untested?';
}

export function exportSessionLog(state,rehearsal=null){
  const sc=state.scenario;
  const record={
    schemaVersion:2, seed:state.seed, educationalNotice:notice, scenarioId:sc.id, scenarioTitle:sc.title,
    caseVariant:sc.variant||'primary_lgg', mode:state.mode === 'graded' ? 'blind' : state.mode, stage:state.stage,
    selectedTaskIds:[...state.selectedTaskIds],
    calibration:pick(state.calibration,['calibrated','calibrationMethod']),
    anesthesia:{
      requests:(state.anesthesia?.requests||[]).map(r=>pick(r,['request'])),
      confoundedTrials:state.stimHistory.filter(t=>t.stateConfound).length,
    },
    tags:state.tags.map(t=>pick(t,['label','taskId','stage','classifiedDeficit','observationOnly'])),
    classifications:state.classifications.map(c=>pick(c,['classifiedDeficit','trueDeficit','correct','wasFalseNegative'])),
    falseNegatives:state.falseNegatives.map(f=>pick(f,['tractId','validTasks','activeTaskId'])),
    timeline:state.timeline.map(practiceEvent),
    complications:Object.fromEntries(['afterdischarges','irrigations','seizures'].map(k=>[k,state.complications[k].length])),
    review:practiceSummary(state), sources:sourcesFor(sc.id),
  };
  if(rehearsal)record.rehearsal={
    samples:rehearsal.samples.map(s=>pick(s,['taskId','attempts','response','quadrant'])),
    notes:rehearsal.notes.map(n=>pick(n,['phase','mepStatus','speech','ecog','taskId','reason'])),
    reason:rehearsal.reason,
  };
  return record;
}
