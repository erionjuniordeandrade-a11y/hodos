// Editorial summaries are separate from the author's quoted connections graph.
// Each study travels with the specific interpretation it supports.
const note = (text, ...pmids) => ({text, pmids});
const sagittal = note('From lateral to medial in five dissected brains, the superficial layer contained middle and inferior longitudinal fibres, the middle layer the IFOF and the deep layer the optic radiation intermingled with anterior commissural fibres. The tapetum lay farther medially.', 31363919);
const stem = note('The uncinate crossed the anterior third of the temporal stem in this dissection series. The anterior IFOF edge lay a mean 10.9 mm behind the limen insulae (range 8 to 15 mm). These measurements describe specimens and cannot define an individual incision.', 20173571);
const motor = note('A low subcortical motor threshold and a declining motor evoked potential answer different questions. Thresholds help estimate proximity. A change in the recorded response raises concern about conduction. Neither answers a language question.', 23198802, 26047412);
const semantic = note('A semantic paraphasia substitutes a related word, for example “dog” for “cat”. In eight awake patients, stimulation along the left IFOF disrupted verbal and nonverbal semantic processing.', 23778263);
const dorsal = note('In 11 left parietal gliomas, stimulation of deeper arcuate fibres elicited phonemic errors. The investigators observed no semantic disturbance during stimulation of the SLF. This is one challenge to models that assign semantics to the dorsal pathway.', 21538022);
const memory = note('Parahippocampal cingulum fibres have been associated with episodic memory. A reconstructed trajectory cannot predict the severity of a postoperative memory change.', 29753752);
const pons = note('Corticopontine fibres reach the pontine nuclei through the cerebral peduncle. The cerebellar projection involves a second neuron at this relay.', 19852951);
const thalamus = note('In deep dissection, the thalamic peduncles and internal capsule form closely apposed projection systems. A tract label identifies the cortical territory of a projection, not a position beyond that lobe.', 41386320);
const TEACHING = {
  AF: [dorsal],
  SLF1: [note('A patient can have full power and still misreach. Lesion overlap in optic ataxia implicates the occipitoparietal junction and nearby precuneus. Misreaching does not establish an isolated SLF I lesion.', 15716470)],
  SLF2: [note('Compare the mark with the patient’s own midpoint before stimulation. A shift in either direction may be meaningful. In the same patient, stimulation at different sites can move the mark in opposite directions.', 22067336), dorsal],
  SLF3: [note('Follow the supramarginal gyrus toward ventral precentral cortex and the pars opercularis. Distinguish difficulty articulating a sound from choosing an incorrect sound.', 25782434, 21538022)],
  IFOF: [semantic, stem, sagittal, motor],
  ILF: [note('Ask the patient to read as well as name. One stimulation series found no language interference at ILF sites. A separate left occipitotemporal series linked posterior ILF resection to lasting reading difficulty.', 17264096, 25684729), sagittal],
  UF: [stem, note('Naming common objects can recover while recall of proper names remains impaired. A one-year study found this dissociation after uncinate removal.', 25348267)],
  OR: [note('A temporal approach may affect the opposite upper visual quadrant. In one epilepsy surgery series, formal perimetry found field deficits in nine of 21 patients. The extent of the anterior loop varied across individuals.', 19460796), sagittal],
  VOF: [note('Reading errors may involve multiple occipitotemporal connections. Evidence for a role of the posterior ILF cannot by itself establish a specific role for the VOF.', 25684729)],
  MdLF: [note('In eight patients with left superior temporal glioma, stimulation of the middle longitudinal fasciculus did not disrupt picture naming. Other functions remain possible.', 20578169), sagittal],
  EMC: [note('A semantic paraphasia near the extreme capsule does not distinguish a separate extreme capsule tract from fibres traversing the same corridor. The relationship to the IFOF and uncinate remains debated.', 33861816, 23778263)],
  FAT: [note('Try sentence completion after a normal naming trial. In ten participants, stimulation interrupted completion despite preserved picture naming at the same sites.', 32673898),
    note('SMA syndrome can include impaired movement initiation despite preserved limb responses. In a surgical series the syndrome occurred with both disruption and preservation of the FAT (100% versus 50%, p = 0.06). The comparison is inconclusive.', 34598138, 33615216)],
  CST: [motor, note('Stable responses do not rule out a lasting motor deficit. In a peri-Rolandic series, 12 of 22 patients with long-term deficits had no MEP reduction. Their resections involved supplementary motor, dorsal premotor and anterior cingulate regions.', 33615216)],
  CBT: [note('Classical diagrams put corticobulbar fibres at the genu. In a capsular infarct study with a separate tractography sample, the investigators localized them beyond the midpoint of the posterior limb.', 24034408)],
  DRTT: [note('Dentate output travels through the superior cerebellar peduncle. Proximal outflow injury has been linked to cerebellar mutism. A large pediatric study found no evidence that choosing the telovelar route eliminates postoperative speech impairment.', 19805491, 34624241)],
  F: [note('Distinguish recall from recognition. Bilateral interruption of the fornix in a third-ventricle series was associated with a marked learning deficit. Other lesions along the limbic circuit need not reproduce that pattern.', 10734011, 29753752)],
  C_FP: [note('Dorsal cingulum connections are associated with executive control, emotion and pain. These associations are distributed across networks.', 29753752)],
  C_FPH: [memory], C_PH: [memory], C_PHP: [memory],
  C_PO: [note('The cingulum changes composition as fibres join and leave it. This atlas segment alone does not establish an isolated behavioral syndrome.', 29753752)],
  ML: [note('The medial lemniscus carries ascending body sensory information. A medial medullary lesion can impair contralateral vibration perception. Other sensory changes may coexist.', 28642018, 26517774)],
  CC: [note('Callosal topography comes from tract reconstruction. Evidence about the transfer of information between hemispheres comes from studies of disconnection.', 16854598, 10869045)],
  CPT_F: [pons], CPT_P: [pons], CPT_O: [pons],
  TR_A: [note('The anterior thalamic projection passes through the anterior limb toward frontal cortex.', 41386320), thalamus],
  TR_P: [note('The posterior thalamic projection includes visual fibres toward occipital cortex. Follow its relationship with the retrolenticular internal capsule.', 41386320)],
  TR_S: [note('The superior thalamic projection runs toward sensorimotor cortex through the capsular region.', 41386320), thalamus],
};
export const teachingFor = id => TEACHING[id] ?? [];
