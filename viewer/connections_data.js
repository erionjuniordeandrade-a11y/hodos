// Each edge is an original summary of one paper. The ninth field identifies
// the paper. The final field limits which observations the Lab may display.
const rows=[];
function link(subject,type,relation,object,kind,summary,method,pmid,limits={}) {
  rows.push(Object.freeze([subject,type,relation,object,kind,summary,method,
    Boolean(limits.hypothesis),String(pmid),Object.freeze(limits)]));
}
function route(subject,targets,summary,pmid,method='Fibre dissection') {
  for(const target of targets)link(subject,'Tract','CONNECTS',target,'CorticalArea',summary,method,pmid);
}
function observation(subject,object,summary,method,pmid,limits) {
  link(subject,'Tract','INJURY_CAUSES',object,'Deficit',summary,method,pmid,limits);
}
function task(subject,object,summary,pmid) {
  link(subject,'Tract','MONITORED_BY',object,'Test',summary,'Electrical mapping',pmid);
}
const left={side:'L'};
const semantic='semantic processing (word meaning access)';
const mapping='Electrical mapping';
const combined='Tractography and dissection';
const proposal={hypothesis:true};

route('IFOF',['frontal operculum','occipital cortex','parietal cortex','basal temporal cortex'],
  'Cortex-sparing dissection traced inferior fronto-occipital fibres from the frontal operculum to posterior cortical regions through the temporal stem and sagittal stratum.',21767263);
route('IFOF',['inferior frontal gyrus','middle frontal gyrus','dorsolateral prefrontal cortex'],
  'In this dissection series, superficial fibres reached the inferior frontal gyrus. A deeper component reached the middle frontal and dorsolateral prefrontal regions.',22200882,combined);
route('uncinate fasciculus',['orbitofrontal cortex','anterior temporal lobe'],
  'The authors traced the uncinate across the limen insulae between anterior temporal and orbital frontal cortex.',21767263);
route('ILF',['fusiform gyrus','occipital cortex'],
  'Dissection isolated a component of the inferior longitudinal fasciculus between fusiform and occipital gyri.',21767263);
route('SLF-2',['angular gyrus','caudal middle frontal gyrus','dorsal precentral gyrus'],
  'SLF II commonly linked the angular gyrus with dorsal precentral and caudal middle frontal regions in this reconstruction and dissection study.',25782434,combined);
route('SLF-3',['supramarginal gyrus','ventral precentral gyrus','pars opercularis'],
  'The investigators traced SLF III from the supramarginal gyrus toward ventral precentral cortex and pars opercularis.',25782434,combined);
route('FAT',["Broca's region",'pre-SMA','anterior cingulate'],
  'The frontal aslant tract was described between inferior frontal cortex and medial frontal regions, including pre-SMA and anterior cingulate.',23820597,'Diffusion tractography');
link('arcuate fasciculus','Tract','MEMBER_OF','SLF','Tract',
  'In the terminology of this dissection study the arcuate was the deep, direct component of the longitudinal system.','Fibre dissection',21767263);
for(const tract of ['IFOF','uncinate fasciculus','optic radiation','anterior commissure'])
  link(tract,'Tract','MEMBER_OF','temporal stem','Tract',
    'The tractography study examined these fibres along the inferior limiting sulcus, using the limen and temporal horn as landmarks.','Diffusion tractography',18377258);
link('IFOF','Tract','MEMBER_OF','sagittal stratum','Tract',
  'The investigators followed the IFOF through the temporal stem into the sagittal stratum.','Fibre dissection',21767263);
link("Meyer's loop",'Tract','MEMBER_OF','optic radiation','Tract',
  'The anterior extent of the temporal loop varied between individuals in this tractography series.','Temporal lobe surgery',19460796);

link('IFOF','Tract','SUPPORTS',semantic,'Function',
  'Stimulation along the left IFOF interrupted verbal and nonverbal semantic performance in an awake glioma series.',mapping,23778263);
link('ILF','Tract','SUPPORTS',semantic,'Function',
  'An indirect semantic route through the ILF was proposed. In this series left ILF stimulation did not elicit language interference.',mapping,17264096,proposal);
link('uncinate fasciculus','Tract','SUPPORTS',semantic,'Function',
  'In primary progressive aphasia, measures of uncinate damage correlated with performance on a vocabulary test. This is an association in a degenerative disease.','Diffusion tractography',23820597);
link('Mandonnet and colleagues','Model','CLAIMS','IFOF','Tract',
  'The authors proposed a direct semantic route through the left inferior fronto-occipital fasciculus based on stimulation findings.','Proposed model',17264096,proposal);
link('area 44','CorticalArea','SUPPORTS','syntactic processing','Function',
  'An fMRI experiment found a response in area 44 when syntactic cues were retained while semantic cues were removed.','Task fMRI',25871627);
link("Broca's region",'CorticalArea','SUPPORTS','language processing','Function',
  'Single-subject fMRI separated language-selective regions from adjacent regions recruited across tasks within the broader frontal territory.','Task fMRI',23063434);
link('anterior insula','CorticalArea','HUB_OF','salience network','Network',
  'A review discusses the anterior insula as a hub in the salience network and a candidate mediator of interactions between networks.','Review',35700753);
for(const network of ['default mode network','central executive network'])
  link('salience network','Network','INTERACTS',network,'Network',
    'Dynamic causal modelling of fMRI suggested that the salience network participates in switching between default mode and executive networks.','Functional connectivity model',24862074,proposal);
link('cingulum','Tract','SUPPORTS','episodic memory','Function',
  'A review associates parahippocampal cingulum fibres with episodic memory, with different associations for dorsal fibres.','Review',29753752);
link('SMA','CorticalArea','ASSOCIATION','postoperative motor deficits','Function',
  'In a tumour surgery cohort, deficits without a corresponding motor evoked potential change were associated with combined resection of supplementary motor, dorsal premotor and anterior cingulate regions.','Motor monitoring study',33615216);
link('CST','Tract','SUPPORTS','motor function','Function',
  'Corticospinal fibres descend through the internal capsule and cerebral peduncle toward the medullary pyramid.','Review of motor somatotopy',21623594);

observation('arcuate fasciculus','phonological paraphasia',
  'During left dominant-hemisphere glioma mapping, stimulation along the arcuate elicited sound substitutions. This was a transient task response.',mapping,18759577,left);
observation('IFOF','semantic paraphasia',
  'Stimulation along the left inferior fronto-occipital fasciculus elicited substitutions related in meaning to the target word.',mapping,18759577,left);
observation('ILF','alexia',
  'Stimulation of the left inferior longitudinal fasciculus in the sagittal stratum interrupted reading in a glioma series.',mapping,24484222,left);
observation('uncinate fasciculus','proper-name anomia',
  'After left uncinate removal, patients in this series had persistent difficulty naming people even when common object naming improved.','Postoperative testing',25348267,left);
observation('FAT','difficulty completing a sentence',
  'Participants could name a picture but failed to complete a sentence during stimulation at cortical sites corresponding to reconstructed left FAT terminations.',mapping,32673898,left);
observation('SLF-2','neglect',
  'Among the frontoparietal pathways studied after right hemisphere damage, SLF II damage best predicted left spatial neglect.','Lesion association',23162045,{side:'R'});
observation("Meyer's loop",'contralateral superior quadrantanopia',
  'After anterior temporal resection, field loss involved the opposite upper quadrant. The extent of the anterior loop differed among individuals.','Perimetry and tractography',19460796,{site:'anterior temporal resection'});
observation('fornix','acute amnesia',
  'Acute amnesia accompanied an infarct involving the anterior columns of the fornix on both sides in a single case.','Published case report',38700142,{condition:'bilateral'});
observation('corpus callosum','difficulty reading in the left visual field',
  'A review describes impaired reading of text shown in the left visual field after callosal damage.','Disconnection studies',18603234,{site:'callosal damage'});
task('optic radiation','diagonal picture naming',
  'Participants named pictures in opposite visual quadrants during stimulation. The investigators recorded transient visual disturbances.',22794319);
task('FAT','sentence completion',
  'The study compared picture naming with sentence completion at cortical sites corresponding to left FAT terminations.',32673898);
task('IFOF','semantic association',
  'Verbal and nonverbal tasks were used to investigate semantic interference along the left IFOF.',23778263);
task('ILF','reading aloud',
  'The investigators tested reading during awake mapping of the left sagittal stratum.',24484222);
task('arcuate fasciculus','language mapping',
  'The authors recorded phonemic errors at arcuate sites during left-sided subcortical mapping.',18759577);
export const CONNECTION_ROWS=Object.freeze(rows);
