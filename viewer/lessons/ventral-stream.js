/** Ventral stream and temporal stem. Original educational draft using the
 * verified source set for this module. Scene names reference anatomy; they do
 * not supply individual functional localisation or operative limits.
 */
import {source,parcel,deep,bundle,cortex,scene,step,lesson} from './resident-anatomy.js';

export const VENTRAL_SOURCES={
  V2:source('V2','Martino J, et al., 2010, Anatomic dissection of the inferior fronto-occipital fasciculus revisited in the lights of brain stimulation data.','19775684','experimental_anatomy','Fibre dissection reappraisal of the IFOF trajectory through the temporal stem, discussed alongside semantic stimulation findings. It does not establish an individual tract boundary.'),
  V4:source('V4','Peuskens D, et al., 2004, Anatomy of the anterior temporal lobe and the frontotemporal region demonstrated by fiber dissection.','15509324','experimental_anatomy','Fibre dissection description of the temporal stem as a white matter corridor linking the temporal lobe with the insula and basal ganglia region.'),
  V6:source('V6','Catani M, et al., 2003, Occipito-temporal connections in the human brain.','12821517','reconstruction','Diffusion MRI virtual dissection of the ILF as a discrete occipito-temporal association pathway. It is a reconstruction, not physical fibre dissection or an individual functional map.'),
  V7:source('V7','Wen HT, et al., 1999, Microsurgical anatomy of the temporal lobe: part 1: mesial temporal lobe anatomy and its vascular relationships as applied to amygdalohippocampectomy.','10493377','experimental_anatomy','Mesial temporal and vascular relationships that provide anatomical context for the temporal stem, amygdala, hippocampus and anterior choroidal territory. No individual vessels, perforators or relevant deep vascular territory are rendered in this atlas.'),
};

const ventralScene=(extra={})=>({side:'L',surface:.12,camera:{view:'left',tweenMs:650},...extra});
const ventral=lesson('ventral-stream','Ventral stream & the temporal stem',14,
  'Orient the uncinate fasciculus, compare neighbouring ventral pathways and read the temporal stem as a corridor linking anterior temporal, insular and mesial temporal anatomy.',
  ['Locate the left UF between anterior temporal and orbitofrontal references.','Compare UF, IFOF and ILF without collapsing their distinct courses.','Name the temporal stem relationships and distinguish anatomical evidence from semantic stimulation evidence.'],[
  step('Start at the limen insulae',
    'The uncinate fasciculus, or UF, hooks through the limen insulae between the anterior temporal pole and orbitofrontal cortex. In this left lateral scene, TGv and OFC are orientation parcels while low surface opacity keeps the curved association pathway visible beneath the cortex.',
    'Select TGv and OFC in turn, then follow the UF from the temporal pole towards orbitofrontal cortex. Say where the limen insulae would sit in the anterior Sylvian region, even though it is not a separate mesh in this atlas.',
    ['The uncinate hooks from anterior temporal to orbitofrontal territory.','The limen insulae marks the transition between temporal, frontal and insular regions.'],
    'For a resident presentation, name the left side, anterior temporal pole, orbitofrontal reference and the intervening temporal stem relationship. The atlas supplies a population course for orientation, not an individual tissue boundary, vessel relationship or functional map.',
    'A resident calls every temporal streamline semantic. What two observations should you request before accepting that label for the UF?',
    'First establish the UF course between anterior temporal and orbitofrontal regions through the limen insulae. Then ask for a task-specific observation and evidence method before making a functional claim. The displayed course is a reference reconstruction, not an individual functional localiser.',
    ['K3','R3','K8','D2'],
    ventralScene({bundles:['UF'],regions:cortex(172,93)}),
    {regions:['ventralStream'],evidenceClass:'experimental_anatomy',targets:[parcel(172,'TGv, anterior temporal'),parcel(93,'OFC, orbitofrontal'),bundle('UF','UF, Uncinate fasciculus')]}
  ),
  step('Compare three ventral courses',
    'Compare the UF with the inferior fronto-occipital fasciculus, or IFOF, and the inferior longitudinal fasciculus, or ILF. In this teaching view, IFOF passes through the temporal stem and subinsular capsular region, UF curves anteriorly, and ILF runs along the temporal lobe towards occipital cortex. Martino described IFOF relationships that also include parietal and posterior temporobasal regions, so its name does not restrict the sampled family to an exclusive frontal to occipital endpoint pair.',
    'Show IFOF, UF and ILF together, with the extreme-capsule sample dimmed as context. Follow each path from two angles and state which one has an anterior temporal to orbitofrontal hook, which one has the longer fronto-occipital and temporobasal course, and which one is occipito-temporal.',
    ['The uncinate hooks anteriorly while the IFOF continues posteriorly through the temporal stem.','The ILF follows an occipitotemporal course. Apparent overlap in one projection can obscure these differences.'],
    'A resident should report the pathway family and anatomical level rather than calling every temporal line a semantic tract. Compare the course in more than one plane and preserve uncertainty where the render cannot show the thin capsule or the individual dissection layer.',
    'Which two routes could share an anterior temporal projection yet diverge toward the frontal and occipital lobes?',
    'Follow the uncinate toward orbitofrontal cortex and the ILF toward the occipital lobe. The IFOF passes through this neighbourhood on its longer route between frontal and posterior territories.',
    ['V2','K3','V6','K8','D2'],
    ventralScene({bundles:['IFOF','UF','ILF'],ghost:['EMC'],regions:cortex(172),surface:.1}),
    {regions:['ventralStream'],evidenceClass:'experimental_anatomy',targets:[bundle('IFOF','IFOF, Inferior fronto-occipital fasciculus'),bundle('UF','UF, Uncinate fasciculus'),bundle('ILF','ILF, Inferior longitudinal fasciculus'),bundle('EMC','EMC, Extreme capsule')]}
  ),
  step('Read the temporal stem as a corridor',
    'At the level used here, the temporal stem is the white matter bridge beneath the inferior limiting insular sulcus, above and lateral to the temporal horn, and continuous with central-core and subinsular white matter. The amygdala and hippocampus are regional medial temporal references. The anterior and inferior sweep called Meyer’s loop lies in this temporal stem relationship, while the displayed OR sample extends beyond that sweep.',
    'Use the medial camera to inspect the temporal relationship, keeping OR bright and UF and IFOF dimmed. Identify the left amygdala and hippocampus as gross medial references, then use an anterior projection as a second orientation rather than treating either view as a coronal section.',
    ['The temporal stem connects temporal and subinsular white matter.','The amygdala and hippocampus help orient its mesial relationships. The anterior turn of the optic radiation lies close to the temporal horn.'],
    'Ribas and colleagues found the uncinate beneath the anterior third of the inferior limiting sulcus, with IFOF superficial to optic radiation farther back. Their dissection assigns UF and IFOF to the external capsule. Distinguish this layer terminology from descriptions of an extreme-capsule route in functional studies.',
    'A report defines the temporal stem as any tissue between temporal lobe and insula. Which level markers should a resident ask for before accepting that definition?',
    'Ask for the inferior limiting insular sulcus, the temporal horn relationship and continuity with central-core and subinsular white matter. Meyer’s loop is the relevant anterior and inferior optic-radiation sweep in that relationship. The scene does not supply a sectional boundary for any of those structures.',
    ['V4','R3','V7','D2','Q4','N5'],
    ventralScene({bundles:['OR'],ghost:['UF','IFOF'],regions:cortex(172),surface:.08,camera:{view:'medial',tweenMs:650},deep:true,deepRegions:['AMY','HIP']}),
    {regions:['temporalStem'],evidenceClass:'experimental_anatomy',targets:[bundle('OR','OR, Optic radiation'),bundle('UF','UF, Uncinate fasciculus'),deep('AMY','Amygdala'),deep('HIP','Hippocampus')]}
  ),
  step('Treat semantic paraphasia as evidence',
    'The Duffau study used cortico-subcortical stimulation and reported semantic paraphasias along a ventral pathway, supporting an IFOF-based semantic hypothesis. That is functional evidence under defined study conditions, not a generic label for every temporal streamline and not a procedural instruction.',
    'Keep IFOF visible beside STSdp and OFC orientation references. Before opening the answer, describe semantic paraphasia as a meaning-related substitution and distinguish the paper’s stimulation observation from the static atlas reconstruction. These parcels are contextual landmarks, not registered stimulation coordinates in this scene.',
    ['A semantic paraphasia is more specific than an undifferentiated failure to speak.','Stimulation evidence links a task-specific error to a tested site and method; it does not turn the atlas IFOF into an individual functional map.','Martino’s dissection reappraisal provides anatomical context for relating stimulation findings to the IFOF trajectory.','STSdp and OFC orient the discussion here; their highlighting does not reproduce the study’s experimental registration.'],
    'For a resident discussion, state the error type, task, side, reproducibility and evidence level. The stimulation finding can support a ventral semantic pathway hypothesis, but it is not a patient-specific prediction, a universal IFOF definition or a procedural rule.',
    'What does semantic paraphasia during stimulation support, and what does this scene leave unresolved?',
    'It supports a task-specific ventral semantic pathway hypothesis that partly corresponds to IFOF in the cited evidence. It does not prove that every displayed IFOF line is language-critical or that an individual has the same organisation. The method, task and individual anatomy remain essential.',
    ['N6','V2','D2'],
    ventralScene({bundles:['IFOF'],ghost:['UF'],regions:cortex(129,93),surface:.12}),
    {regions:['semanticEvidence'],evidenceClass:'functional_measurement',targets:[bundle('IFOF','IFOF, Inferior fronto-occipital fasciculus'),parcel(129,'STSdp, posterior superior temporal'),parcel(93,'OFC, orbitofrontal')]}
  ),
  step('Read the anterior projection critically',
    'Compare the uncinate and IFOF with the amygdala on the medial side of the anterior temporal lobe. The anterior choroidal artery is another important neighbour near the uncus.',
    'From the anterior view, compare the uncinate hook with the longer IFOF course. Locate the amygdala and describe which relationships require vascular imaging.',
    ['The uncinate curves between anterior temporal and orbitofrontal regions.','The temporal stem is a white matter bridge. An anterior projection compresses structures from different depths.'],
    'For a mesial temporal exposure, assess the uncus and anterior choroidal artery relationship separately from the pathway reconstruction.',
    'Which vessel deserves separate consideration near the uncus when describing the mesial temporal relationship?',
    'The anterior choroidal artery. Establish the relationship to the uncus on individual vascular and sectional anatomy. Proximity of the uncinate and IFOF to the amygdala cannot establish it.',
    ['V4','R3','V7','D2'],
    ventralScene({bundles:['UF','IFOF'],ghost:['OR'],regions:cortex(172,93),surface:.06,camera:{view:'anterior',tweenMs:650},deep:true,deepRegions:['AMY']}),
    {regions:['anteriorTemporal'],evidenceClass:'experimental_anatomy',targets:[bundle('UF','UF, Uncinate fasciculus'),bundle('IFOF','IFOF, Inferior fronto-occipital fasciculus'),deep('AMY','Amygdala'),parcel(172,'TGv, anterior temporal')]}
  ),
  step('Contrast phonological and semantic deficits',
    'Use the existing language-networks lesson as the comparison point. A phonological deficit raises a dorsal pathway question centred on AF, whereas a reproducible semantic substitution raises a ventral pathway question centred on IFOF. The distinction is a hypothesis about task and pathway family, not a tract diagnosis.',
    'Show AF and IFOF together with UF as context. Imagine two residents reporting the same patient: one describes phonological errors during repetition, the other describes meaning substitutions with speech still produced. Ask which report carries the more specific dorsal or ventral question.',
    ['Repetition requires auditory–articulatory integration. Phonological sequencing errors can direct attention to dorsal pathways.','Meaning-related substitutions raise a different question about ventral semantic processing.'],
    'Give an example of the error, name the task and establish whether it recurs. Compare performance with baseline before proposing a pathway mechanism.',
    'Which pathway family does each pattern implicate as a first hypothesis: phonological errors during repetition, or semantic substitutions with speech still produced?',
    'Phonological errors during repetition implicate a dorsal AF question, while semantic substitutions with speech still produced implicate a ventral IFOF question. These are contrasting hypotheses, not proof of injury to either fascicle. The task conditions and individual anatomy determine how strongly either interpretation is supported.',
    ['N5','N6','K3','K8','D2'],
    ventralScene({bundles:['AF','IFOF'],ghost:['UF'],regions:cortex(75,129),surface:.12}),
    {regions:['ventralStream','semanticEvidence'],evidenceClass:'schematic',targets:[bundle('AF','AF, Arcuate fasciculus'),bundle('IFOF','IFOF, Inferior fronto-occipital fasciculus'),parcel(75,'45, inferior frontal'),parcel(129,'STSdp, posterior superior temporal')]}
  ),
],{regionCards:['ventralStream']});

export const VENTRAL_LESSONS=[ventral];
