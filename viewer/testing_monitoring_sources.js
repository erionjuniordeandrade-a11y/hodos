export const MONITORING_SOURCES = Object.freeze({
  facialMep: Object.freeze({
    id: 'facialMep',
    title: 'Facial corticobulbar motor evoked potentials',
    url: 'https://pubmed.ncbi.nlm.nih.gov/36081239/',
    evidenceClass: 'functional_measurement',
    scope: 'A 100-patient series assessed facial motor responses with dedicated transcranial stimulation and facial muscle recordings. Its thresholds are method-specific.',
  }),
  asnmSep: Object.freeze({
    id: 'asnmSep',
    title: 'ASNM · Somatosensory evoked potential monitoring',
    url: 'https://pubmed.ncbi.nlm.nih.gov/39068294/',
    evidenceClass: 'conceptual_model',
    scope: 'Position statement on SEP recording and interpretation. Warning criteria depend on signal stability, baseline variability and operative context.',
  }),
  phaseReversal: Object.freeze({
    id: 'phaseReversal',
    title: 'Central sulcus localization by SSEP polarity reversal',
    url: 'https://pubmed.ncbi.nlm.nih.gov/9164687/',
    evidenceClass: 'functional_measurement',
    scope: 'A series of 46 craniotomies used median-nerve stimulation and a cortical strip to identify sensorimotor cortex.',
  }),
  asnmEmg: Object.freeze({
    id: 'asnmEmg',
    title: 'ASNM · Intraoperative electromyography',
    url: 'https://pubmed.ncbi.nlm.nih.gov/42753104/',
    evidenceClass: 'conceptual_model',
    scope: 'Position statement covering triggered and spontaneous EMG, recording technique and limitations. No single EMG signal guarantees intact nerve function.',
  }),
  afterdischarges: Object.freeze({
    id: 'afterdischarges',
    title: 'Cortical stimulation and afterdischarges',
    url: 'https://pubmed.ncbi.nlm.nih.gov/30269940/',
    evidenceClass: 'functional_measurement',
    scope: 'Rhythmic spikes, spike-wave complexes and other patterns were observed during stimulation in epilepsy patients.',
  }),
  seizures: Object.freeze({
    id: 'seizures',
    title: 'Emergencies during neurosurgery and neuroradiology',
    url: 'https://pubmed.ncbi.nlm.nih.gov/37389278/',
    evidenceClass: 'conceptual_model',
    scope: 'Review of intraoperative seizure recognition and team response, including airway and ventilation priorities.',
  }),
});
