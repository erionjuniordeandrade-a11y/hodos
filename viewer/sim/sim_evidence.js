// Link a narrow published observation to its source. No paper supplies a
// virtual patient's responses, a safe resection boundary, or a performance grade.
const evidence = {
  bipolarStart: [20578169,'One awake mapping series began at 1.5 mA and increased by 0.5 mA steps. The bipolar pulses were 1 ms at 60 Hz. This describes that study’s procedure.'],
  bipolarWidth: [32019940,'An awake movement study used bipolar stimulation at 60 Hz with 0.5 ms per phase. Protocols varied by study.'],
  bipolarRange: [26351094,'Another language study used bipolar stimulation from 1 to 6 mA. The range on the slider is a control range, independent of any patient threshold.'],
  monopolarRange: [35454957,'A review describes high-frequency monopolar stimulation at 0.5–20 mA. The simulator’s zero setting switches stimulation off.'],
  protocols: [28506487,'A review contrasts 50–60 Hz bipolar stimulation with short monopolar trains, including pulse intervals of 2–4 ms. The menu lets you compare these patterns.'],
  motorStudy: [22270233,'In a primary motor cortex series, the authors used five pulses at 250 Hz with a pulse width of 0.5 ms. The exercise does not reproduce their patient data.'],
  semantic: [23778263,'The investigators tested picture naming and nonverbal semantic association. IFOF stimulation disrupted semantic processing in their series.'],
  motor: [23198802,'The investigators compared subcortical monopolar motor thresholds with changes in continuously monitored motor responses. These were separate observations.'],
  initiation: [33615216,'Motor deficits occurred in some patients despite preserved motor evoked potentials. Compare initiation of movement with the strip recording.'],
  spatial: [22067336,'Mapping with a line-bisection task produced shifts in both directions. Compare with the individual baseline.'],
  visual: [22794319,'The visual mapping study used pictures in diagonally opposed quadrants with central fixation.'],
  reading: [23226349,'The investigators compared reading irregular words and pronounceable pseudowords during stimulation. Interference could differ by item type.'],
  temporal: [24484222,'The authors studied stimulation responses in the left sagittal stratum during awake glioma surgery. The case here is fictional.'],
  discharges: [30269940,'In epilepsy monitoring, stimulation afterdischarges showed several patterns. The display illustrates just one pattern.'],
  irrigation: [9452250,'A technical note described cortical irrigation with cold Ringer’s lactate during stimulation-evoked seizures. Our afterdischarge sequence and response to the control are scripted.'],
  anesthesia: [34283419,'The anesthesia review discusses the patient’s participation in awake mapping. The responses to requests in this exercise are scripted.'],
};

const byCase = {
  'left-insular-opercular': ['semantic'],
  'right-parietal': ['spatial','visual'],
  'left-sma-frontal': ['initiation'],
  'left-posterior-temporal': ['reading','temporal','semantic','visual'],
};
export const notice = 'Fictional practice case. Patient responses, traces and tissue changes are scripted examples. Slider limits and defaults are exercise controls. They do not define a clinical protocol or a safe current.';
export function sourcesFor(id) {
  return [...(byCase[id] || []),'bipolarStart','bipolarWidth','bipolarRange','monopolarRange','protocols','motorStudy','motor','discharges','irrigation','anesthesia'].map(key=>{
    const [pmid,observation]=evidence[key];
    return {observation, url:'https://pubmed.ncbi.nlm.nih.gov/'+pmid+'/'};
  });
}

export function appendEvidence(host,id) {
  const section=document.createElement('details');
  section.className='sim-evidence';
  const heading=document.createElement('summary');
  heading.textContent='Published observations and study limits';
  section.append(heading);
  for(const {observation,url} of sourcesFor(id)) {
    const p=document.createElement('p');
    const link=document.createElement('a');
    link.href=url;
    link.target='_blank';
    link.rel='noopener noreferrer';
    link.textContent='PMID '+url.split('/').at(-2);
    p.append(observation+' ',link);
    section.append(p);
  }
  host.replaceChildren(section);
}
