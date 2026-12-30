// Fictional task responses at sampled surface coordinates in the reference viewer.
// The positions, sizes and response probabilities are teaching parameters.
// Background on speech, movement, spatial attention and semantic association:
// https://pubmed.ncbi.nlm.nih.gov/33792674/  https://pmc.ncbi.nlm.nih.gov/articles/PMC8279835/
// https://pubmed.ncbi.nlm.nih.gov/28161012/  https://pubmed.ncbi.nlm.nih.gov/22067336/
// https://pmc.ncbi.nlm.nih.gov/articles/PMC6866773/

const arrest = { counting: 'speech_arrest', do80_naming: 'speech_arrest', double_task: 'speech_arrest' };
const retrieval = { do80_naming: 'anomia', repetition_phonological: 'phonological_paraphasia' };
const association = { pptt_semantic: 'semantic_paraphasia', do80_naming: 'semantic_paraphasia' };
const movement = { finger_tapping: 'motor_arrest', double_task: 'motor_arrest' };
const attention = { line_bisection: 'neglect_shift', double_task: 'neglect_shift' };

export const CORTICAL_TASK_SITES = {
  'left-insular-opercular': [
    { id: 'frontal-opercular', point: [-52.4, 16.3, 13.3], responses: arrest },
    { id: 'ventral-premotor', point: [-58, 2.4, 28.5], responses: {
      ...arrest, repetition_phonological: 'speech_arrest', finger_tapping: 'motor_arrest',
    } },
    { id: 'inferior-frontal', point: [-51.2, 30, 6.1], responses: { do80_naming: 'anomia', double_task: 'anomia' } },
    { id: 'ventral-frontal', point: [-43.8, 26, -9.1], responses: association },
  ],
  'left-posterior-temporal': [
    { id: 'posterior-temporal', point: [-58.3, -47.7, 16.6], responses: retrieval },
    { id: 'superior-temporal', point: [-63.1, -34.7, 9.3], responses: retrieval },
    { id: 'temporoparietal', point: [-57.2, -47.2, 25.6], responses: {
      do80_naming: 'phonological_paraphasia', repetition_phonological: 'phonological_paraphasia',
    } },
    // Fictional dissociation on visible posterior inferior temporal cortex.
    // See PMID 25684729 for the clinical task, not this teaching coordinate.
    { id: 'inferior-temporal', point: [-55.3, -55.5, -10.8], responses: { reading_aloud: 'reading_error' } },
    { id: 'lateral-temporal', point: [-58.8, -45.4, -9.4], responses: association },
  ],
  'left-sma-frontal': [
    { id: 'medial-frontal', point: [-16.5, 2.9, 66.8], responses: movement },
    { id: 'dorsal-premotor', point: [-33.4, -15.1, 66.1], responses: movement },
  ],
  'right-parietal': [
    { id: 'inferior-parietal', point: [52.6, -48.7, 41.7], responses: attention },
    { id: 'supramarginal', point: [60.4, -33.2, 37.3], responses: attention },
    { id: 'precentral', point: [46.3, -9, 48.5], responses: movement },
  ],
};
