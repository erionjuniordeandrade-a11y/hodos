/**
 * Insular-floor teaching draft. The scenes compare population references and
 * gross structures; they do not expose individual tissue planes or vessels.
 */
import {parcel,deep,bundle,cortex,scene,step,lesson} from './resident-anatomy.js';

export const SOURCES={};

export const REGIONS={
  ifSurfaceLimits:Object.freeze({
    name:'Insular surface and named limits',
    text:'Microsurgical descriptions supply the Sylvian relationships, limiting sulcus and limen. A limited opening may expose only a band, leaving superior and posterior insula concealed beneath the opercula; AVI and PoI2 are population references, not marks of those hidden limits.',
    sources:['Q1','Q4','R5','M1','D1'],
    evidenceClass:'experimental_anatomy',
  }),
  ifCentralStack:Object.freeze({
    name:'Subinsular layers and deep references',
    text:'Dissection teaching distinguishes a ventral association-pathway relationship from the deeper lentiform–internal-capsular relationship. The viewer supplies sampled population bundles and gross subcortical meshes, not the intervening tissue layers or individual vessels.',
    sources:['Q1','R2','Q5','R5','D2','D3'],
    evidenceClass:'experimental_anatomy',
  }),
};

const floorScene=(extra={})=>scene({
  side:'L',network:null,surface:.14,camera:{view:'left',tweenMs:650},...extra,
});

const insularFloor=lesson('insular-floor','The insular floor',14,
  'Orient the buried insular surface, compare its ventral and upper relationships, and distinguish sampled pathways from the absent layers and vessels beneath it.',
  [
    'Distinguish gross insular landmarks from AVI and PoI2 parcel references.',
    'Compare population bundle families around the insula without treating them as individual boundaries.',
    'Name the deep grey references and the unrendered layers and vessels.',
  ],[
  step('Look beyond the exposed Sylvian band',
    'A limited Sylvian opening may expose only a band of insula, leaving superior and posterior portions concealed beneath the opercula. The highlighted parcels do not delineate those hidden limits.',
    'Select AVI and PoI2, lower surface opacity, then compare left and superior views. Use the parcel labels to orient the buried surface, and note that the view does not show a Sylvian opening or draw the concealed limits.',
    [
      'A limited Sylvian opening may expose only a band of insula.',
      'Superior and posterior portions may remain concealed beneath the opercula.',
      'A parcel highlight does not delineate those concealed limits.',
    ],
    'For resident teaching, describe the exposed band separately from the superior and posterior insula hidden beneath the opercula. The population parcel highlights help orient the surface but do not define the concealed extent.',
    'When a limited Sylvian opening exposes a band, which insular portions may remain concealed beneath the opercula?',
    'Superior and posterior portions may remain concealed. The parcel highlights do not delineate those hidden limits.',
    ['Q1','Q4','R5','M1','D1'],
    floorScene({regions:cortex(111,106),surface:.2,camera:{view:'left',tweenMs:650}}),
    {regions:['ifSurfaceLimits'],evidenceClass:'experimental_anatomy',targets:[parcel(111,'AVI, anterior ventral insula'),parcel(106,'PoI2, posterior insula')]}
  ),
  step('Follow the inferior limit to the limen',
    'The inferior limiting sulcus runs forward to the limen insulae. As you move posteriorly along it, the association pathways deep to the sulcus change.',
    'Show IFOF and UF together, then rotate from lateral to anterior. Describe the inferior sulcus and limen from the anatomical account, and identify the two highlighted objects as bundle samples.',
    ['In the Ribas dissections, the uncinate fasciculus lay deep to the anterior third of this sulcus.','Along the posterior two thirds, the IFOF lay superficial to the optic radiation.'],
    'A temporal-stem exposure changes its neighbours with position along the sulcus. Name the level before naming the fibres at risk.',
    'Moving back from the limen, which ventral tract would you expect first, and which deeper visual pathway lies posteriorly?',
    'The uncinate fasciculus lies anteriorly. Farther back, the inferior fronto-occipital fasciculus overlies the optic radiation in the dissection series.',
    ['Q1','Q4','R3','D2'],
    floorScene({bundles:['IFOF','UF'],regions:cortex(111,106),surface:.12,camera:{view:'anterior',tweenMs:650}}),
    {regions:['ifSurfaceLimits'],evidenceClass:'reconstruction',targets:[bundle('IFOF','IFOF, inferior fronto-occipital fasciculus'),bundle('UF','UF, uncinate fasciculus')]}
  ),
  step('Compare association and descending references',
    'AF and SLF III provide association-pathway references around the superior and posterior insular neighbourhood, whereas CST belongs to the deeper descending projection system. Compare these relationships without assigning individual body-part fibres or an operative boundary.',
    'Show CST with AF and SLF III dimmed and PoI2 visible, then compare superior and posterior views. Describe the association-versus-descending relationship without assigning individual fibres or a boundary.',
    [
      'AF and SLF III provide association-pathway references around the superior and posterior insular neighbourhood.',
      'CST belongs to the deeper descending projection system.',
      'The displayed bundles are population references, not individual fibre distributions.',
      'No individual body-part fibres or operative boundary are assigned here.',
    ],
    'Keep this as a population-level orientation comparison. It describes association and descending pathway relationships without establishing individual fibre locations or operative boundaries.',
    'How do AF and SLF III relate to the superior and posterior insular neighbourhood compared with CST?',
    'AF and SLF III provide association-pathway references around that superior and posterior neighbourhood, whereas CST belongs to the deeper descending projection system. These are population-level relationships; the scene does not assign individual body-part fibres or an operative boundary.',
    ['K3','R2','D2','M1','D1'],
    floorScene({bundles:['CST'],ghost:['AF','SLF3'],regions:cortex(106),surface:.1,camera:{view:'superior',tweenMs:650}}),
    {regions:['ifSurfaceLimits'],evidenceClass:'reconstruction',targets:[parcel(106,'PoI2, posterior insula'),bundle('CST','CST, corticospinal tract'),bundle('AF','AF, arcuate fasciculus'),bundle('SLF3','SLF3, superior longitudinal fasciculus III')]}
  ),
  step('Look deep to the superior limiting sulcus',
    'Deep to the superior limiting sulcus lies the corona radiata. The corticospinal tract (CST) descends through it toward the posterior limb of the internal capsule.',
    'Show CST with PoI2 and AVI context in superior view. Compare the insular surface with the deeper corona-radiata projection relationship, and name the superior limiting sulcus as anatomical context rather than a rendered boundary.',
    ['Descending motor fibres converge on their way from cortex to capsule.','Ascending thalamocortical fibres also traverse the corona radiata.'],
    'In a superior insular lesion, consider both the motor pathway and the long insular arteries that may supply the neighbouring white matter.',
    'Why might superior extension of an insular lesion affect limb movement even if the motor cortex is spared?',
    'The descending CST passes through the corona radiata deep to the superior limiting sulcus. Injury to those fibres or their blood supply can affect motor output.',
    ['Q1','R2','K3','D2','M1','D1','R12','R13','R15','M6'],
    floorScene({bundles:['CST'],regions:cortex(106,111),surface:.1,camera:{view:'superior',tweenMs:650}}),
    {regions:['ifSurfaceLimits'],evidenceClass:'experimental_anatomy',targets:[parcel(106,'PoI2, posterior insula'),parcel(111,'AVI, anterior ventral insula'),bundle('CST','CST, corticospinal tract')]}
  ),
  step('Contrast the ventral pathway and deep floor',
    'Recall the subinsular layer sequence from the “Insula & central core” lesson. Distinguish the ventral association-pathway relationship from the deeper lentiform–internal-capsular relationship; the displayed bundles do not replace the intervening tissue layers.',
    'Find the putamen and pallidum medial to the insula. Compare the highlighted CST with the dimmer extreme-capsule reference.',
    [
      'AVI is a population parcel reference for the ventral insular surface.',
      'The lentiform complex and internal-capsular relationship lie deeper.',
      'CST and EMC are population bundle references, not tissue layers.',
      'The intervening layers and internal capsule are not segmented in this scene.',
    ],
    'For a lesion extending medially from insular cortex, name each layer in sequence before deciding which gross landmark the image reaches.',
    'Which thin layers separate insular cortex from putamen, and what lies still deeper?',
    'From lateral to medial, cross the extreme capsule, claustrum and external capsule to reach putamen. Deeper still, the internal capsule lies medial to the lentiform complex.',
    ['Q1','R2','Q5','D2','D3','M1','D1'],
    floorScene({regions:cortex(111),bundles:['CST'],ghost:['EMC'],deep:true,deepRegions:['PUT','GP'],surface:.08,camera:{view:'anterior',tweenMs:650}}),
    {regions:['ifCentralStack'],evidenceClass:'experimental_anatomy',targets:[parcel(111,'AVI, anterior ventral insula'),bundle('CST','CST, corticospinal tract'),deep('PUT','Putamen, gross'),deep('GP','Globus pallidus, gross')]}
  ),
  step('Distinguish two routes to motor ischaemia',
    'A medial extension toward the putamen raises the question of lenticulostriate supply. Superior extension brings long insular arteries into the discussion, particularly posteriorly.',
    'Find the putamen and pallidum, then follow the pale CST up into the corona radiata. Locate the territories by their landmarks. Individual arteries are absent here.',
    ['Lateral lenticulostriates usually leave M1 and enter the anterior perforated substance. They supply basal ganglia and parts of the internal capsule.','Most insular arteries arise from M2. In 22 of 40 hemispheres Türe and colleagues also found M1 branches supplying the limen.','Some long posterior insular branches reach the corona radiata.'],
    'A visible gap between tumour and CST cannot exclude vascular injury. Ask where each branch ends and which tissue depends on it.',
    'A superior insular resection leaves the putamen intact. Which vessels could still link the exposure to a new motor deficit?',
    'Long insular arteries can reach the corona radiata and compromise descending motor fibres if injured. Lenticulostriates are a separate concern at the medial margin. Arterial origin alone cannot distinguish these territories.',
    ['R5','R2','D2','D3','R12','R13','R25'],
    floorScene({bundles:['EMC'],ghost:['CST'],deep:true,deepRegions:['PUT','GP'],surface:.1,camera:{view:'left',tweenMs:650}}),
    {regions:['ifCentralStack'],evidenceClass:'experimental_anatomy',targets:[bundle('EMC','EMC, extreme-capsule family'),bundle('CST','CST, corticospinal tract'),deep('PUT','Putamen, gross'),deep('GP','Globus pallidus, gross')]}
  ),
],{regionCards:['ifSurfaceLimits','ifCentralStack']});

export const LESSONS=[insularFloor];

export const GUIDES={
  'insular-floor':{
    explanation:'The atlas shows insular parcels, ventral association bundles, deep nuclei and descending CST. Reconstruct the intervening capsules and claustrum from sectional anatomy. Assess lenticulostriate and long insular supply separately because the displayed pathways cannot show perfusion.',

    shortTitle:'The insular floor',
    hemisphere:'L',
    question:'Which parts of the insular floor can the atlas show, and which must remain anatomical context?',
    takeaways:[
      {step:0,text:'A limited Sylvian opening may leave superior and posterior insula concealed; AVI and PoI2 do not draw those hidden limits.'},
      {step:3,text:'The superior limiting sulcus is anatomical context; the displayed CST does not mark its boundary.'},
      {step:5,text:'Distinguish the lenticulostriate supply of the deep nuclei and capsule from long insular branches that can reach the corona radiata.'},
    ],
  },
};
