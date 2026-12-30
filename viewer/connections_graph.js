// Pure model for the Connections page: published study summaries become merged links and named views.
// No DOM here, so the views can be tested in Node.

export const NODE_TYPES={
  Tract:{label:'Tract',color:'#d8bf8e'},
  CorticalArea:{label:'Cortical area',color:'#86c7dc'},
  Network:{label:'Network',color:'#b39abd'},
  Function:{label:'Function',color:'#8fc4a0'},
  Deficit:{label:'Deficit',color:'#d9837a'},
  Test:{label:'Intraoperative test',color:'#dca66a'},
  Model:{label:'Model',color:'#e9e4d8'},
};

export const VERBS={CONNECTS:'connects',TERMINATES_IN:'terminates in',MEMBER_OF:'is part of',HUB_OF:'is a hub of',
  INJURY_CAUSES:'reported finding',MONITORED_BY:'studied with',SUPPORTS:'implicated in',CLAIMS:'proposed role for',INTERACTS:'modelled interaction with',ASSOCIATION:'associated with'};

// Repeated (subject, relation, object) statements merge into one link that carries every quote.
export function buildGraph(rows){
  const links=[],byKey=new Map(),nodeType=new Map();
  for(const [subj,st,rel,obj,ot,quote,section,contested,pmid] of rows){
    if(!NODE_TYPES[st]||!NODE_TYPES[ot]||!VERBS[rel])throw Error(`Unknown type or relation: ${st} ${rel} ${ot}`);
    const key=`${subj}\u0000${rel}\u0000${obj}`;
    let link=byKey.get(key);
    if(!link){link={id:`l${links.length}`,subj,st,rel,obj,ot,contested:false,evidence:[]};byKey.set(key,link);links.push(link);}
    link.contested||=!!contested;
    link.evidence.push({quote,section,pmid});
    nodeType.set(subj,st);nodeType.set(obj,ot);
  }
  return {links,nodeType,quotes:rows.length};
}

export const around=(graph,name)=>graph.links.filter(l=>l.subj===name||l.obj===name);

// Show network interactions separately from tract dissection findings.
export function sharedNodes(graph){
  return graph.links.filter(l=>l.ot==='Network');
}
export const VIEWS=[
  {id:'debate',title:'Routes to meaning',blurb:'Stimulation and competing hypotheses',focus:'semantic processing (word meaning access)',
    links:g=>g.links.filter(l=>l.obj==='semantic processing (word meaning access)'||l.rel==='CLAIMS'),
    intro:'Compare a stimulation result with a proposed route and a disease association. Select a link to see what was actually studied.'},
  {id:'shared',title:'Network interactions',blurb:'Insula and network switching',focus:'salience network',links:sharedNodes,
    intro:'Which relationships come from a connectivity model? Look at the study design before inferring a physical connection.'},
  {id:'fat',title:'Frontal aslant tract',blurb:'FAT and its neighbours',focus:'FAT',links:g=>around(g,'FAT'),intro:'Published findings on the frontal aslant tract.'},
  {id:'sma',title:'Supplementary motor area',blurb:'SMA and its neighbours',focus:'SMA',links:g=>around(g,'SMA'),intro:'Published findings on the supplementary motor area.'},
  {id:'arcuate',title:'Arcuate fasciculus',blurb:'The dorsal phonological route',focus:'arcuate fasciculus',links:g=>around(g,'arcuate fasciculus'),intro:'Published findings on the arcuate fasciculus.'},
  {id:'ifof',title:'Inferior fronto-occipital fasciculus',blurb:'IFOF and its neighbours',focus:'IFOF',links:g=>around(g,'IFOF'),intro:'Published findings on the IFOF.'},
  {id:'routes',title:'Tract routes',blurb:'Which tracts link which cortical areas',focus:null,
    links:g=>g.links.filter(l=>(l.rel==='CONNECTS'||l.rel==='TERMINATES_IN')&&l.st==='Tract'&&l.ot==='CorticalArea'),
    intro:'Tracts and cortical regions in published reconstructions and dissections.'},
  {id:'deficits',title:'Injury and testing',blurb:'Observed effects and tasks',focus:null,
    links:g=>g.links.filter(l=>l.st==='Tract'&&(l.rel==='INJURY_CAUSES'||l.rel==='MONITORED_BY')),
    intro:'Compare temporary stimulation effects with postoperative findings. Neither predicts the response of an individual.'},
  {id:'all',title:'Whole graph',blurb:'Every structure and link',focus:null,links:g=>g.links,intro:'The complete graph. Use Find to open one structure.'},
];

export function findNode(graph,query){
  const q=String(query||'').trim().toLowerCase();
  if(!q)return null;
  const names=[...graph.nodeType.keys()];
  return names.find(n=>n.toLowerCase()===q)||names.find(n=>n.toLowerCase().includes(q))||null;
}
