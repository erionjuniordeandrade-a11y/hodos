/** Original editorial scaffolding for the mounted, cited lessons. Each takeaway
 * points back to the step supplying its anatomy and source qualifications.
 * Example sides describe presentation, never individual functional dominance. */
// A takeaway may carry teach-back terms: point(step,text,{terms:[{id,label,en:[...],pt:[...]}]}).
// Without them the takeaway keeps its original {step,text} shape.
import {GUIDES as W3_limen} from './lessons/limen-crossroads.js';
import {GUIDES as W3_insularFloor} from './lessons/insular-floor.js';
import {GUIDES as W3_medialSystem} from './lessons/medial-system.js';
import {GUIDES as W3_motorBeyondM1} from './lessons/motor-beyond-m1.js';
import {GUIDES as W3_controlNetwork} from './lessons/control-network.js';
import {GUIDES as W3_readingRoute} from './lessons/reading-route.js';
const point=(step,text,extra)=>Array.isArray(extra?.terms)&&extra.terms.length?{step,text,terms:extra.terms}:{step,text};
export const TEACHING_GUIDES={
  'motor-cst':{
    explanation:'Start with the pattern of movement. Weakness may reflect disruption of descending fibres in the corona radiata or posterior limb. Reduced spontaneous use raises medial premotor dysfunction, while incoordination raises a cerebellar question. Compare strength, initiation and coordination separately.',
    shortTitle:'Central region & motor pathways',hemisphere:'L',
    question:'How can you explain a motor deficit when the area-4 outline is preserved?',
    takeaways:[point(0,'Use the two banks of the central sulcus to establish the cortical relationship.',{terms:[{"id":"central-sulcus","label":"Central sulcus","en":["central sulcus","rolandic sulcus","sulcus of rolando","fissure of rolando","rolandic fissure"],"pt":["sulco central","sulco de rolando","sulco rolândico","sulco rolandico","fissura de rolando"]},{"id":"precentral-bank","label":"Precentral gyrus (area 4) as the anterior bank","en":["precentral gyrus","area 4","area four","primary motor cortex"],"pt":["giro pré-central","giro precentral","área 4","área quatro","córtex motor primário","área motora primária"]},{"id":"postcentral-bank","label":"Postcentral gyrus (area 3b) as the posterior bank","en":["postcentral gyrus","area 3b","area three b","primary somatosensory cortex","somatosensory cortex","area 3 b"],"pt":["giro pós-central","giro poscentral","área 3b","área três b","córtex somatossensitivo","córtex somatossensorial","córtex somestésico","área 3 b","somatosensitivo"]}]}),point(4,'Read the posterior capsular corridor between thalamus and the lentiform complex.',{terms:[{"id":"posterior-limb","label":"Posterior limb of the internal capsule","en":["posterior limb","posterior limb of the internal capsule","PLIC"],"pt":["braço posterior","braço posterior da cápsula interna","ramo posterior da cápsula interna","PLIC"]},{"id":"thalamus-medial","label":"Thalamus as the medial neighbour","en":["thalamus","thalamic","thalami"],"pt":["tálamo","talâmico","talâmica"]},{"id":"lentiform-lateral","label":"Lentiform complex (putamen + globus pallidus) as the lateral neighbour","en":["lentiform nucleus","lentiform","lenticular nucleus","putamen","globus pallidus","pallidum"],"pt":["núcleo lentiforme","lentiforme","núcleo lenticular","putâmen","putamen","globo pálido","pálido"]}]}),point(9,'Explain movement at cortical, projection-pathway and distributed-control levels.',{terms:[{"id":"level-cortical","label":"Cortical level (primary motor vs premotor/postcentral)","en":["cortical level","cortical cause","cortical origin","at the cortex","at the surface"],"pt":["nível cortical","causa cortical","origem cortical","no córtex","na superfície"]},{"id":"level-projection","label":"Descending projection pathway (CST) at depth","en":["corticospinal tract","corticospinal","CST","pyramidal tract","descending pathway","projection pathway"],"pt":["trato corticoespinhal","trato corticospinal","corticoespinhal","corticospinal","via piramidal","trato piramidal","feixe piramidal","via descendente","córtico-espinhal","trato córtico-espinhal","corticoespinal","córtico-espinal"]},{"id":"level-initiation","label":"Medial premotor / initiation beyond area 4","en":["supplementary motor area","supplementary motor","SMA","medial premotor","motor initiation","initiation of movement","failure of initiation","initiation failure","akinesia"],"pt":["área motora suplementar","motora suplementar","AMS","pré-motor medial","premotor medial","córtex pré-motor medial","iniciação motora","iniciação do movimento","falha de iniciação","dificuldade de iniciação","início do movimento","acinesia"]},{"id":"level-cerebellar","label":"Cerebellar coordination route (SCP / DRTT)","en":["cerebellum","cerebellar","superior cerebellar peduncle","dentatorubrothalamic","DRTT","dentato-rubro-thalamic","dentatothalamic","dentatothalamocortical"],"pt":["cerebelo","cerebelar","pedúnculo cerebelar superior","dentatorrubrotalâmico","dentato-rubro-talâmico","dentatorubrotalâmico","dentatotalâmico","DRTT"]}]})]},
  'fat-language':{
    explanation:'SMA syndrome is one possibility. Check spontaneous movement against commanded strength and compare initiation with naming and articulation. Review the resection extent and assess for ischaemia, haemorrhage and seizures. Stable MEPs leave initiation largely untested.',
    shortTitle:'Frontal aslant & speech planning',hemisphere:'L',
    question:'After a left medial frontal procedure, speech initiation and right-sided spontaneous movement fall despite stable MEPs. What would change your anatomical interpretation?',
    takeaways:[point(0,'Follow the oblique lateral-to-medial frontal relationship before assigning a role.'),point(1,'Compare the frontal aslant course with a descending projection pathway.'),point(4,'Describe initiation, phrasing, naming and articulation separately before proposing a mechanism.')]},
  'optic-radiation':{
    explanation:'Check visibility and the tracking method first. Compare the anterior turn with the temporal horn on individual images and seek formal fields. A short reconstruction may reflect missed curvature or genuine variation. Neither provides an operative margin.',
    shortTitle:'Optic radiation & temporal stem',hemisphere:'L',
    question:'An expected anterior loop appears short in a reconstruction. What would you investigate first?',
    takeaways:[point(0,'Connect the gross thalamic, white-matter and medial occipital levels of the account.'),point(2,'Distinguish optic radiation, uncinate and IFOF by their temporal courses.'),point(4,'Separate a display discrepancy from reconstruction limits, variation and individual anatomy.')]},
  interoception:{
    explanation:'Review the extreme capsule, claustrum, external capsule, putamen and deeper projection pathways. Check the perforator supply as well as motor function. Preserved naming leaves comprehension, semantic association and repetition open.',
    shortTitle:'Insula & central core',hemisphere:'L',
    question:'A left insular lesion extends toward the lentiform complex despite preserved naming. Which anatomical and functional observations are still needed?',
    takeaways:[point(0,'Orient the buried insular surface and its opercular relationships.'),point(2,'Describe the capsule, claustral and lentiform sequence while naming the layers absent from the scene.'),point(4,'Add projection-pathway and vascular questions when explaining medial extension.')]},
  'evidence-classes':{
    explanation:'The parcel gives a population location. The reconstruction offers a possible course. Weakness is an examination finding whose mechanism needs correlation with the individual lesion and task.',
    shortTitle:'Read the evidence',hemisphere:'L',
    question:'A highlighted parcel, a nearby tract and weakness appear in one report. What does each actually establish?',
    takeaways:[point(0,'Identify whether the object is a surface landmark, parcel label or reconstruction.'),point(2,'Attach a functional statement to its measurement and method.'),point(3,'Keep atlas anatomy, reconstructed course and examination findings distinguishable.')]},
  'sampling-support':{
    explanation:'Describe the visible portion and where tracking stops. Check visibility, sampling and reconstruction assumptions, then compare the route with structural anatomy and functional findings before judging the significance of the gap.',
    shortTitle:'When the tractogram is incomplete',hemisphere:'L',
    question:'A tract looks short and sparse. How do you describe the discrepancy without declaring it absent?',
    takeaways:[point(0,'Check whether visibility and cortical opacity explain what is missing on screen.'),point(1,'Displayed lines and vertices are sampling choices, not axon counts.'),point(3,'State the unresolved reconstruction question and the evidence needed to investigate it.')]},
  'attention-networks':{
    explanation:'Compare left and right performance on search tasks and examine visual fields. A consistent leftward omission bias can implicate right frontoparietal attention systems or their connections, even with useful hand strength.',
    shortTitle:'Attention & spatial awareness',hemisphere:'R',
    question:'A person omits items on the left during search despite useful hand strength. How would you localize the question?',
    takeaways:[point(1,'Distinguish preparatory orienting from reorienting toward a relevant event.'),point(2,'Compare the separate superior-longitudinal courses in a frontoparietal account.'),point(5,'Connect the observed spatial bias to a cortical or disconnection hypothesis and individual evidence.')],
    comparison:{title:'Orienting / reorienting / control',note:'Compare group network partitions in one right lateral view. These washes do not reproduce the task regions in the cited experiments.',view:'right',options:[{label:'Dorsal attention',network:'DAN'},{label:'Ventral attention',network:'VAN'},{label:'Frontoparietal control',network:'FPN'}]}},
  'language-networks':{
    explanation:'This resembles a transcortical sensory aphasia profile. Compare comprehension, recognition and naming with repetition. A reproducible semantic deficit raises a ventral pathway question, while impaired sound sequencing shifts attention toward dorsal connections.',
    shortTitle:'Language across pathways',hemisphere:'L',
    question:'Speech is fluent but meaning-related substitutions occur, with repetition better preserved than comprehension. Which relationships matter?',
    takeaways:[point(1,'Compare dorsal auditory-articulatory accounts with the anatomy of AF and SLF III.'),point(2,'Distinguish extreme-capsule and IFOF samples within ventral language accounts.'),point(4,'Add frontal initiation and phrase planning; characterize the actual language error.')],
    comparison:{title:'Dorsal / ventral / frontal',note:'Compare sampled anatomical courses from the same left lateral view. Routes and functional streams retain separate identities.',view:'left',options:[{label:'Dorsal · AF / SLF III',bundles:['AF'],ghost:['SLF3']},{label:'Ventral · IFOF / EMC',bundles:['IFOF','EMC'],ghost:['AF']},{label:'Frontal · FAT',bundles:['FAT'],ghost:['AF']}]}},
  'default-mode-network':{
    explanation:'Specify whether the problem lies in learning an event, recalling its setting or retrieving details. Review medial temporal and posterior medial structures and the cingulum linking their neighbourhoods. The network label cannot distinguish these mechanisms.',
    shortTitle:'Default mode & memory relationships',hemisphere:'L',
    question:'Motor examination and conversation seem preserved, but recalling familiar events is difficult. What further anatomical account is needed?',
    takeaways:[point(1,'Orient anterior medial, posterior cingulate and retrosplenial references.'),point(2,'Compare cingulum trajectories with functional coupling without equating them.'),point(3,'Relate medial-temporal anatomy to a specific cognitive operation rather than a broad network label.')],
    comparison:{title:'Group network / structural context',note:'Use a common medial view. Yeo-7 does not subdivide the DMN subsystems described in the lecture.',view:'medial',options:[{label:'DMN · group wash',network:'DMN'},{label:'Cingulum · anatomy',bundles:['C_FP','C_PHP'],ghost:[]}]}},
  'salience-network':{
    explanation:'Specify the cue, the required shift and the observed error. Compare attention, comprehension and task maintenance. Then relate the behaviour to frontoinsular and cingulate anatomy and to competing explanations such as impaired sensory input.',
    shortTitle:'Salience, insula & control',hemisphere:'R',
    question:'After a frontoinsular procedure, redirecting behaviour toward relevant events is difficult. What must a useful explanation include?',
    takeaways:[point(0,'Locate frontoinsular and dorsal cingulate reference territories.'),point(2,'Keep salience, ventral attention and cingulo-opercular definitions separate.'),point(5,'Describe the behaviour and task before advancing a switching or lesion-network hypothesis.')],
    comparison:{title:'Anatomical references / network partition',note:'The AVI and p32pr references and the Yeo-7 ventral-attention partition have different definitions. No dedicated cingulo-opercular partition is installed.',view:'right',options:[{label:'Insula / cingulate references',regions:[{id:111,hemi:'follow'},{id:60,hemi:'follow'}]},{label:'Yeo-7 · ventral attention',network:'VAN'}]}},
  'internal-capsule':{
    explanation:'The left posterior limb is the leading hypothesis because descending motor and ascending sensory fibres converge there. Examine the visual fields and individual lesion. A homonymous field deficit would add anterior choroidal territory to the differential.',
    shortTitle:'Internal capsule & thalamic radiations',hemisphere:'L',
    question:'A left deep lesion is followed by right face, arm and leg weakness with hemisensory loss, while visual-field involvement is unassessed. Which capsular part leads, and what evidence remains missing?',
    takeaways:[point(0,'Place the posterior limb between thalamus and the lentiform nucleus.'),point(1,'Compare anterior, posterior and retrolenticular relationships by their displayed pathways.'),point(6,'Use the deficit pattern to form a capsular hypothesis while preserving evidence limits.')]},
  'corpus-callosum':{
    explanation:'Prioritise the splenium and its occipital connections. Interhemispheric visual transfer can fail with preserved descending motor output. Compare reading, writing and visual fields with the individual posterior lesion.',
    shortTitle:'Corpus callosum & interhemispheric corridor',hemisphere:'L',
    question:'Which callosal segment and neighbouring systems matter when a posterior disconnection hypothesis affects visual transfer but spares basic motor output?',
    takeaways:[point(0,'Orient callosal segments with the cingulate gyrus and cingulum on the medial surface.'),point(2,'Relate the anterior body to medial frontal parcels, FAT and the initiation question.'),point(6,'Use splenial topography to separate visual transfer from the descending motor pathway.')]},
  'ventral-stream':{
    explanation:'First identify the error. Semantic substitutions raise a ventral pathway question, including the IFOF. Phonological errors on repetition raise a dorsal arcuate question. Verify recognition, comprehension and motor speech before assigning a mechanism.',
    shortTitle:'Ventral stream & temporal stem',hemisphere:'L',
    question:'A resident must explain a semantic or phonological deficit near the anterior temporal lobe. Which pathway relationship should be examined first?',
    takeaways:[point(0,'Orient the UF between anterior temporal and orbitofrontal references through the limen insulae.'),point(2,'Read the temporal stem as a corridor linking mesial temporal anatomy with neighbouring pathways.'),point(5,'Contrast a dorsal AF hypothesis with a ventral IFOF hypothesis using the observed language error.') ]},
  'brainstem-corridors':{
    explanation:'The left facial fascicles and left CST above the pyramidal crossing can produce a Millard–Gubler pattern. Compare left eye abduction with conjugate gaze. A cisternal facial nerve lesion alone cannot account for contralateral weakness.',
    shortTitle:'Brainstem & cranial nerve corridors',hemisphere:'L',
    question:'Left whole-face lower motor neuron weakness accompanies right limb weakness. Where could one lesion explain both findings and which eye movements would you examine?',
    takeaways:[point(0,'Follow the CST from cerebral crus into the basis pontis with the surface nearly transparent.'),point(2,'Compare MCP, SCP, ICP and DRTT without implying that the absent nuclei are rendered.'),point(6,'Localise this crossed facial and limb pattern to the left intra-axial pons, involving the facial nucleus or fascicles and the descending CST.')]},
  ...W3_limen,...W3_insularFloor,...W3_medialSystem,...W3_motorBeyondM1,...W3_controlNetwork,...W3_readingRoute,
};

export const CURRICULUM=[
  {title:'Foundations',description:'Read the image and the evidence.',ids:['evidence-classes','sampling-support']},
  {title:'Regional relationships',description:'Move from cortex into the deep corridors.',ids:['motor-cst','internal-capsule','fat-language','corpus-callosum','optic-radiation','ventral-stream','limen-crossroads','interoception','insular-floor','medial-system','motor-beyond-m1','brainstem-corridors']},
  {title:'Networks & behaviour',description:'Connect anatomy with a specific observation.',ids:['attention-networks','language-networks','default-mode-network','salience-network','control-network','reading-route']},
];
