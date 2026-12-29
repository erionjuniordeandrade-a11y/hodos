// Sources checked against Europe PMC. Study text and its reference share one row.
import {CONNECTION_ROWS} from './connections_data.js';
export const GRAPH_TO_ATLAS={"arcuate fasciculus":{"families":["AF"]},"right arcuate fasciculus":{"families":["AF"],"side":"R"},"SLF-1":{"families":["SLF1"]},"SLF-2":{"families":["SLF2"]},"SLF-3":{"families":["SLF3"]},"IFOF":{"families":["IFOF"]},"ILF":{"families":["ILF"]},"VOF":{"families":["VOF"]},"FAT":{"families":["FAT"]},"right FAT":{"families":["FAT"],"side":"R"},"uncinate fasciculus":{"families":["UF"]},"extreme capsule":{"families":["EMC"]},"optic radiation":{"families":["OR"]},"Meyer's loop":{"families":["OR"]},"cingulum":{"families":["C_FPH","C_FP","C_PHP","C_PH","C_PO"]},"fornix":{"families":["F"]},"corpus callosum":{"families":["CC"]},"anterior thalamic peduncle":{"families":["TR_A"]},"posterior thalamic peduncle":{"families":["TR_P"]},"CST":{"families":["CST"]},"DRTT":{"families":["DRTT"]}};
export const UNPLACED_SUBJECTS=["sagittal stratum","temporal stem","SLF"];
export const CLAIM_PROVENANCE=CONNECTION_ROWS.filter(r=>r[1]==='Tract'&&r[2]==='INJURY_CAUSES')
  .map(([subject,,,object,,summary,,,pmid,limits])=>[
    subject,object,summary,[],[pmid],limits.side??null,limits.condition??null,limits.site??null
  ]);
export const PMID_RECORDS=Object.freeze({
  "17264096": {
    "citation": "Mandonnet E et al. Does the left inferior longitudinal fasciculus play a role in language? A brain stimulation study. Brain. 2007;130:623-629.",
    "doi": "10.1093/brain/awl361"
  },
  "18377258": {
    "citation": "Wang F et al. Diffusion tensor tractography of the temporal stem on the inferior limiting sulcus. J Neurosurg. 2008;108:775-781.",
    "doi": "10.3171/jns/2008/108/4/0775"
  },
  "18603234": {
    "citation": "Glickstein M et al. Classical disconnection studies of the corpus callosum. Cortex. 2008;44:914-927.",
    "doi": "10.1016/j.cortex.2008.04.001"
  },
  "18759577": {
    "citation": "Duffau H et al. Intraoperative subcortical stimulation mapping of language pathways in a consecutive series of 115 patients with Grade II glioma in the left dominant hemisphere. J Neurosurg. 2008;109:461-471.",
    "doi": "10.3171/jns/2008/109/9/0461"
  },
  "19460796": {
    "citation": "Yogarajah M et al. Defining Meyer's loop-temporal lobe resections, visual field deficits and diffusion tensor tractography. Brain. 2009;132:1656-1668.",
    "doi": "10.1093/brain/awp114"
  },
  "21623594": {
    "citation": "Jang SH. Somatotopic arrangement and location of the corticospinal tract in the brainstem of the human brain. Yonsei Med J. 2011;52:553-557.",
    "doi": "10.3349/ymj.2011.52.4.553"
  },
  "21767263": {
    "citation": "Martino J et al. Cortex-sparing fiber dissection: an improved method for the study of white matter anatomy in the human brain. J Anat. 2011;219:531-541.",
    "doi": "10.1111/j.1469-7580.2011.01414.x"
  },
  "22200882": {
    "citation": "Sarubbo S et al. Frontal terminations for the inferior fronto-occipital fascicle: anatomical dissection, DTI study and functional considerations on a multi-component bundle. Brain Struct Funct. 2013;218:21-37.",
    "doi": "10.1007/s00429-011-0372-3"
  },
  "22794319": {
    "citation": "Gras-Combe G et al. Intraoperative subcortical electrical mapping of optic radiations in awake surgery for glioma involving visual pathways. J Neurosurg. 2012;117:466-473.",
    "doi": "10.3171/2012.6.jns111981"
  },
  "23063434": {
    "citation": "Fedorenko E et al. Language-selective and domain-general regions lie side by side within Broca's area. Curr Biol. 2012;22:2059-2062.",
    "doi": "10.1016/j.cub.2012.09.011"
  },
  "23162045": {
    "citation": "Thiebaut de Schotten M et al. Damage to white matter pathways in subacute and chronic spatial neglect: a group study and 2 single-case studies with complete virtual \"in vivo\" tractography dissection. Cereb Cortex. 2014;24:691-706.",
    "doi": "10.1093/cercor/bhs351"
  },
  "23778263": {
    "citation": "Moritz-Gasser S et al. Mapping the connectivity underlying multimodal (verbal and non-verbal) semantic processing: a brain electrostimulation study. Neuropsychologia. 2013;51:1814-1822.",
    "doi": "10.1016/j.neuropsychologia.2013.06.007"
  },
  "23820597": {
    "citation": "Catani M et al. A novel frontal pathway underlies verbal fluency in primary progressive aphasia. Brain. 2013;136:2619-2628.",
    "doi": "10.1093/brain/awt163"
  },
  "24484222": {
    "citation": "Chan-Seng E et al. Awake mapping for low-grade gliomas involving the left sagittal stratum: anatomofunctional and surgical considerations. J Neurosurg. 2014;120:1069-1077.",
    "doi": "10.3171/2014.1.jns132015"
  },
  "24862074": {
    "citation": "Goulden N et al. The salience network is responsible for switching between the default mode network and the central executive network: replication from DCM. Neuroimage. 2014;99:180-190.",
    "doi": "10.1016/j.neuroimage.2014.05.052"
  },
  "25348267": {
    "citation": "Papagno C et al. Long-term proper name anomia after removal of the uncinate fasciculus. Brain Struct Funct. 2016;221:687-694.",
    "doi": "10.1007/s00429-014-0920-8"
  },
  "25782434": {
    "citation": "Wang X et al. Subcomponents and connectivity of the superior longitudinal fasciculus in the human brain. Brain Struct Funct. 2016;221:2075-2092.",
    "doi": "10.1007/s00429-015-1028-5"
  },
  "25871627": {
    "citation": "Goucha T et al. The language skeleton after dissecting meaning: A functional segregation within Broca's Area. Neuroimage. 2015;114:294-302.",
    "doi": "10.1016/j.neuroimage.2015.04.011"
  },
  "29753752": {
    "citation": "Bubb EJ et al. The cingulum bundle: Anatomy, function, and dysfunction. Neurosci Biobehav Rev. 2018;92:104-127.",
    "doi": "10.1016/j.neubiorev.2018.05.008"
  },
  "32673898": {
    "citation": "Dragoy O et al. Functional linguistic specificity of the left frontal aslant tract for spontaneous speech fluency: Evidence from intraoperative language mapping. Brain Lang. 2020;208:104836.",
    "doi": "10.1016/j.bandl.2020.104836"
  },
  "33615216": {
    "citation": "Giampiccolo D et al. Long-term motor deficit in brain tumour surgery with preserved intra-operative motor-evoked potentials. Brain Commun. 2021;3:fcaa226.",
    "doi": "10.1093/braincomms/fcaa226"
  },
  "35700753": {
    "citation": "Molnar-Szakacs I et al. Anterior insula as a gatekeeper of executive control. Neurosci Biobehav Rev. 2022;139:104736.",
    "doi": "10.1016/j.neubiorev.2022.104736"
  },
  "38700142": {
    "citation": "Yang WT et al. Isolated bilateral fornix anterior columns infarction with acute amnesia and fiber tracts damage, a case report. Neurocase. 2023;29:186-190.",
    "doi": "10.1080/13554794.2024.2348762"
  }
});
