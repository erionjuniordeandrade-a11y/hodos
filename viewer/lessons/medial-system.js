import {source,parcel,deep,bundle,cortex,scene,step,lesson} from './resident-anatomy.js';

export const SOURCES={
  MS1:source('MS1','Jones et al., 2013 · cingulum subdivisions by diffusion MRI fibre tracking','23178227','reconstruction','Diffusion MRI fibre tracking describes subdivisions within the cingulum bundle. It supports a model-based account of regional courses, not histological boundaries or an individual endpoint map.'),
  MS2:source('MS2','Senova et al., 2020 · fornix anatomy and function','32132227','conceptual_model','This review summarises fornix anatomy and functional evidence. It does not establish an individual memory outcome or a surgical boundary.'),
  MS3:source('MS3','Bubb et al., 2018 · cingulum anatomy, function and dysfunction','29753752','conceptual_model','This review synthesises cingulum anatomy and reported functions. It does not support a segment-to-symptom rule or an individual prediction.'),
  MS4:source('MS4','Catani et al., 2013 · revised limbic-system model','23850593','conceptual_model','This review proposes a revised model of limbic relationships across memory, emotion and behaviour. It supports treating Papez as one historical framework, not as a complete circuit or a single-function map.'),
};

export const REGIONS={
  msFornixCourse:{
    name:'Fornix course and visible limits',
    text:'Anatomical accounts trace the hippocampal mammillary projection through fimbria, crus, body and the postcommissural fornix. Precommissural fibres instead reach basal forebrain structures, including the septal region; these subdivisions are not separately identified here. The viewer shows a population F sample and a gross hippocampal reference.',
    sources:['MS2','K5','D2','D3'],
    evidenceClass:'experimental_anatomy',
  },
  msCingulumRoutes:{
    name:'Cingulum route families',
    text:'Dissection and diffusion studies describe subdivisions along medial and parahippocampal cingulum routes. The installed families are population tractography categories, not histological compartments or endpoints registered to one person; PHA1 is a cortical reference rather than a tract endpoint.',
    sources:['MS1','MS3','K3','D2','M1'],
    evidenceClass:'reconstruction',
  },
  msPapezModel:{
    name:'Papez model and missing links',
    text:'The Papez model brings fornix and cingulum relationships into a broader account of limbic anatomy and memory. Several named links and relay structures are absent from the scene, so the model is not a closed circuit rendered by this atlas.',
    sources:['MS2','MS4','D2','D3'],
    evidenceClass:'conceptual_model',
  },
};

const medialScene=(extra={})=>scene({side:'L',surface:.18,camera:{view:'medial',tweenMs:650},...extra});

const l=lesson('medial-system','The medial system: fornix, cingulum and the Papez loop',16,
  'Compare the fornix and cingulum as distinct medial pathways, then use their place in the Papez model to qualify what a population atlas can establish.',
  ['Trace the fornix waypoints while identifying structures absent from the scene.','Compare cingulum families as population-level reconstructed routes.','Distinguish a historical circuit model from evidence about individual memory function.'],[
  step('Trace the fornix through its named waypoints',
    'Trace the hippocampal mammillary projection through fimbria, crus, body and the postcommissural fornix. Precommissural fibres instead reach basal forebrain structures, including the septal region; these subdivisions are not separately identified here. The displayed F family is population-averaged tractography and does not encode conduction direction.',
    'Set the medial view and show F with the gross hippocampal reference. Describe the postcommissural course, distinguish the precommissural projection towards basal forebrain structures, and identify which subdivisions are not separately shown.',
    ['The hippocampal mammillary projection passes through fimbria, crus, body and the postcommissural fornix.','Precommissural fibres instead reach basal forebrain structures, including the septal region; these subdivisions are not separately identified here.','The septum and foramen of Monro are anatomical landmarks that are not rendered as scene objects.','The displayed tract geometry does not identify subdivision boundaries or encode conduction direction.'],
    'Bilateral fornix injury can contribute to profound anterograde amnesia. One patient with severe impairment after colloid cyst removal also had a small basal forebrain lesion, limiting attribution to the fornix alone.',
    'After third ventricular surgery, a patient cannot retain new events. Which paired pathway near the foramen of Monro deserves attention?',
    'Consider both fornices. Their columns carry hippocampal output toward the mammillary bodies. Compare the operative anatomy with imaging and formal memory testing, including other possible lesion sites.',
    ['MS2','K5','D2','D3','R18','R19'],
    medialScene({bundles:['F'],deep:true,deepRegions:['HIP']}),
    {regions:['msFornixCourse'],evidenceClass:'experimental_anatomy',targets:[bundle('F','F, Fornix'),deep('HIP','Hippocampus')]}
  ),
  step('Place the Papez model beside the rendered tracts',
    'Trace the classical Papez model from the hippocampus through the fornix to the mammillary bodies, then by the mammillothalamic tract to the anterior thalamic nuclei.',
    'Compare the fornix, parahippocampal cingulum and anterior thalamic radiation with the hippocampus and thalamus. Identify where the model requires additional relays.',
    ['Anterior thalamic projections reach cingulate cortex. The cingulum links cingulate regions with parahippocampal and entorhinal cortex, completing a route back to the hippocampus.','The model simplifies a set of parallel and reciprocal connections. The gross thalamic mesh conceals its nuclear organisation.'],
    'For residents, use the loop to ask which links are represented and which require another anatomical source. The label alone does not localise an individual memory difficulty.',
    'Which two relays sit between the postcommissural fornix and cingulate cortex in this classical account?',
    'The mammillary bodies and anterior thalamic nuclei. The mammillothalamic tract links these two relays. The broad thalamic radiation in this view cannot isolate that link.',
    ['MS2','MS3','MS4','D2','D3','R22'],
    medialScene({bundles:['F','C_PH','TR_A'],regions:cortex(14,118),deep:true,deepRegions:['HIP','THA'],surface:.14}),
    {regions:['msPapezModel','msFornixCourse'],evidenceClass:'conceptual_model',targets:[bundle('F','F, Fornix'),bundle('C_PH','parahippocampal cingulum'),bundle('TR_A','anterior thalamic radiation'),deep('HIP','Hippocampus'),deep('THA','Thalamus'),parcel(14,'RSC, retrosplenial reference'),parcel(118,'EC, entorhinal reference')]}
  ),
  step('Compare the cingulum route families',
    'The cingulum curves over the corpus callosum, then turns behind the splenium toward medial temporal cortex. Compare the changing neighbours along its course.',
    'Show all five cingulum families in the medial view. Compare their broad courses with the selected cortical references, without treating a parcel outline as a tract endpoint.',
    ['The supracallosal portion lies in the white matter of the cingulate gyrus.','The parahippocampal route follows medial temporal cortex. Different tractography subdivisions can overlap.'],
    'Use the family names to describe a group-scale medial pathway before proposing a functional interpretation. Do not turn a tract label into an individual tissue border or a direct symptom explanation.',
    'Which landmark helps you follow the turn from the supracallosal cingulum toward the medial temporal lobe?',
    'Follow the posterior turn around the splenium. Distinguish the cingulum from commissural fibres traversing the splenium itself.',
    ['MS1','MS3','K3','D2','M1'],
    medialScene({bundles:['C_FP','C_PO','C_PH','C_FPH','C_PHP'],regions:cortex(164,32,14,118,126),surface:.12}),
    {regions:['msCingulumRoutes'],evidenceClass:'reconstruction',targets:[bundle('C_FP','frontal-parietal cingulum'),bundle('C_PO','Cingulum, parolfactory'),bundle('C_PH','parahippocampal cingulum'),bundle('C_FPH','Cingulum, frontal-parahippocampal'),bundle('C_PHP','parahippocampal-parietal cingulum'),parcel(164,'25, subgenual cingulate reference'),parcel(32,'23d, posterior cingulate reference'),parcel(14,'RSC, retrosplenial reference'),parcel(118,'EC, entorhinal reference'),parcel(126,'PHA1, parahippocampal reference')]}
  ),
  step('Follow the posterior cingulum towards medial temporal cortex',
    'Follow the posterior cingulum around the splenium toward parahippocampal cortex. Identify the retrosplenial, parahippocampal and entorhinal territories in order.',
    'Show both posterior cingulum samples, then select the retrosplenial, parahippocampal and entorhinal labels in the medial view.',
    ['RSC orients retrosplenial cortex, EC entorhinal cortex, and PHA1 part of the parahippocampal cortex. These references do not establish exact cingulum terminations.','The cingulum families are reconstructed routes, not registrations of fibres in any one person to those parcel boundaries.','The posterior projection is not a sectional dissection of the isthmus or neighbouring structures.','The scene does not establish a functional role from spatial proximity alone.'],
    'For resident anatomy discussion, describe the posterior tract and its cortical references separately from any cognitive claim. The population view cannot define an individual corridor or the function of a nearby parcel.',
    'How would a perisplenial disconnection hypothesis differ from an entorhinal cortical lesion?',
    'One concerns interruption of fibres linking posterior cingulate and medial temporal territories. The other concerns a cortical region involved in hippocampal input and output. Their effects may overlap.',
    ['MS1','MS3','K3','D2','M1'],
    medialScene({bundles:['C_PH','C_PHP'],ghost:['C_PO'],regions:cortex(14,118,126),surface:.14,camera:{view:'posterior',tweenMs:650}}),
    {regions:['msCingulumRoutes'],evidenceClass:'reconstruction',targets:[bundle('C_PH','parahippocampal cingulum'),bundle('C_PHP','parahippocampal-parietal cingulum'),parcel(14,'RSC, retrosplenial reference'),parcel(118,'EC, entorhinal reference'),parcel(126,'PHA1, parahippocampal reference')]}
  ),
  step('Keep the fornix and cingulum distinct in a limbic account',
    'The fornix and cingulum appear together in classic limbic accounts, but they have distinct courses: F is a hippocampal output family, while the cingulum contains medial association routes. Showing them together does not make them one continuous cable or demonstrate fibres between the families.',
    'Compare the arch of the fornix with the cingulum projections toward the parahippocampal region. Use the hippocampus as your common landmark.',
    ['F and the cingulum are separate installed pathway families.','The fornix anatomy and cingulum subdivisions come from different anatomical and reconstruction evidence.','The hippocampus is shown at gross scale; the mammillary bodies and fine cingulum endpoints are absent.','A single view cannot establish which fibres are intact in an individual.'],
    'A resident explanation should name the pathway under discussion before attaching it to a broader memory model. This group render does not show whether either route is intact in a person.',
    'Which pathway arches beneath the callosum toward the mammillary bodies, and which travels above it in cingulate white matter?',
    'The fornix arches below the callosum and sends postcommissural fibres toward the mammillary bodies. The cingulum follows the cingulate gyrus above the callosum before turning posteriorly.',
    ['MS2','MS3','K3','D2','D3'],
    medialScene({bundles:['F','C_FPH','C_PH'],deep:true,deepRegions:['HIP'],surface:.14}),
    {regions:['msFornixCourse','msCingulumRoutes'],evidenceClass:'schematic',targets:[bundle('F','F, Fornix'),bundle('C_FPH','Cingulum, frontal-parahippocampal'),bundle('C_PH','parahippocampal cingulum'),deep('HIP','Hippocampus')]}
  ),
  step('Connect the memory deficit to the interrupted route',
    'A person with memory difficulty may have impaired new learning, delayed recall or both. Distinguish these observations before discussing the anatomy.',
    'Follow the fornix away from the hippocampus. Relate the thalamic and cingulum samples to the next relays in the Papez model.',
    ['Anterograde amnesia affects the formation of new memories.','A gross thalamic outline cannot resolve the anterior nuclei or their mammillary inputs.'],
    'After surgery near the third ventricle, compare memory before and after the procedure and examine both fornices and nearby basal forebrain structures.',
    'A person recalls childhood events but forgets a new conversation within minutes. What kind of deficit is this and which pathway question follows?',
    'Impaired acquisition of new episodic memories suggests anterograde amnesia. Examine the hippocampal–fornix–mammillary route and anterior thalamic connections, alongside other possible causes.',
    ['MS2','MS4','D2','R18','R19'],
    medialScene({bundles:['F','C_PH','TR_A'],regions:cortex(14,118),deep:true,deepRegions:['HIP','THA'],surface:.14}),
    {regions:['msPapezModel'],evidenceClass:'conceptual_model',targets:[bundle('F','F, Fornix'),bundle('C_PH','parahippocampal cingulum'),bundle('TR_A','anterior thalamic radiation'),deep('HIP','Hippocampus'),deep('THA','Thalamus, gross'),parcel(14,'RSC, retrosplenial reference'),parcel(118,'EC, entorhinal reference')]}
  ),
],{regionCards:['msFornixCourse','msCingulumRoutes','msPapezModel']});

export const LESSONS=[l];
export const GUIDES={
  'medial-system':{
    explanation:'The fornix carries hippocampal output toward the mammillary bodies. The mammillothalamic tract and anterior thalamic nuclei link this route to cingulate cortex. The cingulum contributes to the return toward medial temporal cortex. The individual relays and memory performance remain unmeasured.',
    shortTitle:'Fornix, cingulum and the Papez loop',hemisphere:'L',
    question:'How do the fornix and cingulum enter the Papez model, and what does the atlas leave unresolved?',
    takeaways:[{step:0,text:'Name the fornix waypoints from anatomical sources, not from the F render alone.'},{step:2,text:'Compare cingulum families as reconstructed routes rather than histological compartments.'},{step:5,text:'Identify the mammillary bodies, mammillothalamic tract and anterior thalamic nuclei as links absent from the displayed route.'}]},
};
