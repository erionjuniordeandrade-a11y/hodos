import {PROTOCOL_BY_ID} from './testing_model.js';
import {
  MAP_VIEWBOX,
  BRAIN_OUTLINES,
  MEDIAL_WALLS,
  SULCAL_CREASES,
  CORTEX_TERRITORIES,
  TRACT_CENTERLINES,
} from './testing_map_geometry.js';

// Centerlines for the Wave 3 brainstem, commissural and cingulum cards, generated with the
// extract-testing-map-geom.mjs helpers (medoid streamline; CC uses the binned midline crossing arch).
const EXTRA_TRACT_CENTERLINES = Object.freeze({
  "CBT-L-medial": {"d":"M188.7 246.2Q202.8 223.3 212.2 204.3Q221.6 185.3 224.1 177.4Q226.5 169.4 229.6 149.6Q232.6 129.8 234.2 128.9Q235.7 128.1 237.5 128.9Q239.3 129.8 247.1 139.6L254.9 149.3","anchor":[228.2,160.9]},
  "CBT-R-medial": {"d":"M249.8 245.8Q235.1 222.7 226.1 203.2Q217.1 183.6 214.8 175.3Q212.5 166.9 209.6 146.1Q206.7 125.3 205.4 124.1Q204.1 123 202.3 123.9Q200.4 124.9 191.7 133.5L183 142.1","anchor":[210.9,158]},
  "ML-L-medial": {"d":"M186.9 243.7Q190.7 214.9 199.5 196.8Q208.3 178.7 210.8 170.4Q213.3 162.2 210.9 143.2Q208.5 124.2 200.4 95.9Q192.3 67.5 191.9 57.9L191.6 48.4","anchor":[212.4,144.1]},
  "ML-R-medial": {"d":"M257 244.6Q250.9 214.6 247.1 205.1Q243.3 195.5 240.9 191.1Q238.5 186.6 232.3 179.9Q226.1 173.1 224.7 169.5Q223.2 165.9 225.7 146.4Q228.2 127 236.1 98Q244.1 69 244 59.4L243.9 49.8","anchor":[224.3,147.2]},
  "CNII-L-medial": {"d":"M254.9 197.5Q230.3 180.7 216.7 178.7Q203.2 176.6 198.6 174.7L194.1 172.8","anchor":[227.5,179.8]},
  "CNII-R-medial": {"d":"M185.2 199.3Q207.2 180.2 221.3 178.6Q235.4 177 241.2 172.7L247 168.5","anchor":[212.6,178.8]},
  "CNIII-L-medial": {"d":"M246.3 208Q220.3 192.4 217.5 192.8Q214.8 193.3 205.9 199L196.9 204.6","anchor":[222.8,193.3]},
  "CNIII-R-medial": {"d":"M198.8 204.1Q207.1 201.1 213 195.7Q218.8 190.2 230.8 197.1L242.8 203.9","anchor":[218.8,190.2]},
  "CNV-L-medial": {"d":"M220.9 213.5Q184.1 218.1 179.7 221.5L175.4 224.9","anchor":[194.7,216.5]},
  "CNV-R-medial": {"d":"M221.1 215.4Q255.5 217.9 259.6 220.9L263.7 224","anchor":[245.9,217.3]},
  "CNVII-L-medial": {"d":"M184.5 230.3Q191.5 229 200 224.7L208.5 220.4","anchor":[198.9,225.7]},
  "CNVII-R-medial": {"d":"M232.5 219.7Q248.5 229.2 252.9 229.9L257.2 230.6","anchor":[243.8,226.5]},
  "C_FP-L-medial": {"d":"M305.7 144.4Q270.5 123.2 260.5 120.5Q250.5 117.8 222.6 117.7Q194.7 117.7 187.8 118.7Q181 119.8 174.8 122.5L168.6 125.3","anchor":[236.5,117.3]},
  "C_FP-R-medial": {"d":"M147.5 128.4Q180.7 112 186.9 111.4Q193 110.7 208.6 111.9Q224.1 113.1 233 112.3Q242 111.4 247.1 108.7Q252.3 106.1 257.2 99.3L262.2 92.5","anchor":[211.7,112.2]},
  "C_PH-L-medial": {"d":"M221 214.1Q213.1 206.3 205.6 194.4Q198.1 182.6 191.6 175L185.2 167.5","anchor":[202.7,189.7]},
  "C_PH-R-medial": {"d":"M218.3 212.4L248.3 170.6","anchor":[234,190.6]},
  "CC-L-medial": {"d":"M187.5 139.9Q194.9 134.3 198.2 133.6Q201.6 132.9 205.2 129.8Q208.8 126.7 228.6 126.1Q248.4 125.6 256.6 128.5Q264.8 131.4 268.2 133.7Q271.6 136 275.4 141.2Q279.1 146.3 282.7 147.8L286.4 149.2","anchor":[241.2,126.3]},
  "CC-R-medial": {"d":"M252.5 139.9Q245.1 134.3 241.8 133.6Q238.4 132.9 234.8 129.8Q231.2 126.7 211.4 126.1Q191.6 125.6 183.4 128.5Q175.2 131.4 171.8 133.7Q168.4 136 164.6 141.2Q160.9 146.3 157.3 147.8L153.6 149.2","anchor":[198.8,126.3]},
});
const centerline = key => TRACT_CENTERLINES[key] ?? EXTRA_TRACT_CENTERLINES[key];

const SVG_NS = 'http://www.w3.org/2000/svg';
const {width: CANVAS_WIDTH, height: CANVAS_HEIGHT} = MAP_VIEWBOX;
const LEFT_COL_X = 46;
const RIGHT_COL_X = 394;
const PILL_H = 15;
const MIN_STEP = 18;
const TOP_MIN_Y = 24;
const BOTTOM_MAX_Y = CANVAS_HEIGHT - 18;

const cortex = (id, view, hemi, targetId, shortLabel) => {
  const geom = CORTEX_TERRITORIES[targetId];
  if (!geom) throw new Error(`Missing cortex geometry for ${targetId}`);
  return Object.freeze({
    id,
    view,
    hemi,
    targetId,
    kind: 'cortex',
    group: 'Cortex',
    untestable: false,
    shortLabel,
    shape: {type: 'path', d: geom.d},
    anchor: geom.anchor,
  });
};

const tract = (id, view, hemi, targetId, group, untestable, shortLabel, keys) => {
  const parts = keys.map(k => {
    const geom = centerline(k);
    if (!geom) throw new Error(`Missing tract geometry for ${k}`);
    return geom;
  });
  const d = parts.map(p => p.d).join(' ');
  const ax = parts.reduce((sum, p) => sum + p.anchor[0], 0) / parts.length;
  const ay = parts.reduce((sum, p) => sum + p.anchor[1], 0) / parts.length;
  return Object.freeze({
    id,
    view,
    hemi,
    targetId,
    kind: 'tract',
    group,
    untestable,
    shortLabel,
    shape: {type: 'path', d},
    anchor: [Math.round(ax * 10) / 10, Math.round(ay * 10) / 10],
  });
};

export const MAP_REGIONS = Object.freeze([
  cortex('ll-pmfg', 'lateral', 'L', 'ctx-pmfg-left', 'pMFG 55b'),
  cortex('ll-precentral', 'lateral', 'L', 'ctx-precentral-left', 'M1 / vPMC'),
  cortex('ll-ifg', 'lateral', 'L', 'ctx-ifg-left', 'IFG 44/45'),
  cortex('ll-smg', 'lateral', 'L', 'ctx-smg-left', 'SMG'),
  cortex('ll-ang', 'lateral', 'L', 'ctx-ang-left', 'ANG'),
  cortex('ll-pstg', 'lateral', 'L', 'ctx-pstg-left', 'pSTG'),
  cortex('ll-mpsts', 'lateral', 'L', 'ctx-mpsts-left', 'mid-pSTS'),
  cortex('ll-amtg', 'lateral', 'L', 'ctx-amtg-left', 'aMTG'),
  cortex('ll-mitg', 'lateral', 'L', 'ctx-mitg-left', 'mid-ITG'),
  tract('ll-cst', 'lateral', 'L', 'cst-bilateral', 'Projection', false, 'CST', ['CST-L-lateral']),
  tract('ll-af', 'lateral', 'L', 'af-left', 'Association', false, 'AF', ['AF-L-lateral']),
  tract('ll-slf3', 'lateral', 'L', 'slf3-left', 'Association', false, 'SLF III', ['SLF3-L-lateral']),
  tract('ll-ifof', 'lateral', 'L', 'ifof-left', 'Association', false, 'IFOF', ['IFOF-L-lateral']),
  tract('ll-uf', 'lateral', 'L', 'uf-left', 'Association', false, 'UF', ['UF-L-lateral']),
  tract('ll-ilf-vof', 'lateral', 'L', 'ilf-vof-left-reading', 'Association', false, 'ILF/VOF', [
    'ILF-L-lateral',
    'VOF-L-lateral',
  ]),
  tract('ll-or', 'lateral', 'L', 'or-bilateral', 'Projection', false, 'OR', ['OR-L-lateral']),
  cortex('lm-sma', 'medial', 'L', 'ctx-sma-psfg-left', 'SMA / pSFG'),
  tract('lm-cst', 'medial', 'L', 'cst-bilateral', 'Projection', false, 'CST', ['CST-L-medial']),
  tract('lm-fat', 'medial', 'L', 'fat-left', 'Association', false, 'FAT', ['FAT-L-medial']),
  tract('lm-slf1', 'medial', 'L', 'slf1-bilateral', 'Association', false, 'SLF I', ['SLF1-L-medial']),
  tract('lm-fornix', 'medial', 'L', 'fornix-bilateral', 'Projection', true, 'Fornix', ['F-L-medial']),
  tract('lm-tra', 'medial', 'L', 'tra-bilateral', 'Projection', true, 'TR_A', ['TR_A-L-medial']),
  tract('lm-drtt', 'medial', 'L', 'drtt-bilateral', 'Projection', true, 'DRTT', ['DRTT-L-medial']),
  tract('rl-cst', 'lateral', 'R', 'cst-bilateral', 'Projection', false, 'CST', ['CST-R-lateral']),
  tract('rl-slf2', 'lateral', 'R', 'slf2-right', 'Association', false, 'Right SLF II', ['SLF2-R-lateral']),
  tract('rl-af', 'lateral', 'R', 'af-right', 'Association', false, 'Right AF', ['AF-R-lateral']),
  tract('rl-ifof', 'lateral', 'R', 'ifof-right', 'Association', false, 'Right IFOF', ['IFOF-R-lateral']),
  tract('rl-or', 'lateral', 'R', 'or-bilateral', 'Projection', false, 'OR', ['OR-R-lateral']),
  tract('rm-cst', 'medial', 'R', 'cst-bilateral', 'Projection', false, 'CST', ['CST-R-medial']),
  tract('rm-fat', 'medial', 'R', 'fat-right', 'Association', false, 'Right FAT', ['FAT-R-medial']),
  tract('rm-slf1', 'medial', 'R', 'slf1-bilateral', 'Association', false, 'SLF I', ['SLF1-R-medial']),
  tract('rm-fornix', 'medial', 'R', 'fornix-bilateral', 'Projection', true, 'Fornix', ['F-R-medial']),
  tract('rm-tra', 'medial', 'R', 'tra-bilateral', 'Projection', true, 'TR_A', ['TR_A-R-medial']),
  tract('rm-drtt', 'medial', 'R', 'drtt-bilateral', 'Projection', true, 'DRTT', ['DRTT-R-medial']),
  ...['L', 'R'].flatMap(h =>
    [
      ['cbt', 'cbt-bilateral', 'Projection', false, 'CBT', ['CBT']],
      ['ml', 'ml-bilateral', 'Projection', false, 'ML', ['ML']],
      ['cc', 'cc-commissural', 'Commissural', true, 'CC', ['CC']],
      ['cingulum', 'cingulum-bilateral', 'Association', true, 'Cingulum', ['C_FP', 'C_PH']],
      ['cnii', 'cnii-bilateral', 'Projection', true, 'CN II', ['CNII']],
      ['cniii', 'cniii-bilateral', 'Projection', false, 'CN III', ['CNIII']],
      ['cnv', 'cnv-bilateral', 'Projection', false, 'CN V', ['CNV']],
      ['cnvii', 'cnvii-bilateral', 'Projection', false, 'CN VII', ['CNVII']],
    ].map(([key, target, group, untestable, label, fams]) =>
      tract(`${h === 'L' ? 'lm' : 'rm'}-${key}`, 'medial', h, target, group, untestable, label, fams.map(f => `${f}-${h}-medial`)),
    ),
  ),
]);

export function validateMapCoverage(protocols) {
  const mappedIds = new Set();
  for (const region of MAP_REGIONS) {
    if (!PROTOCOL_BY_ID[region.targetId]) {
      throw new Error(`Map region ${region.id} references unknown structure ${region.targetId}`);
    }
    mappedIds.add(region.targetId);
  }
  for (const protocol of protocols) {
    if (!mappedIds.has(protocol.id)) {
      throw new Error(`Structure ${protocol.id} is missing from MAP_REGIONS`);
    }
  }
  return true;
}

function stackColumnY(items) {
  if (!items.length) return [];
  const ys = items.map(item => Math.max(TOP_MIN_Y, Math.min(BOTTOM_MAX_Y, item.anchor[1])));
  for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + MIN_STEP);
  if (ys[ys.length - 1] > BOTTOM_MAX_Y) {
    ys[ys.length - 1] = BOTTOM_MAX_Y;
    for (let i = ys.length - 2; i >= 0; i--) ys[i] = Math.min(ys[i], ys[i + 1] - MIN_STEP);
  }
  return ys;
}

function layoutCallouts(regions) {
  const cols = [[], []];
  for (const r of regions) cols[r.anchor[0] < CANVAS_WIDTH / 2 ? 0 : 1].push(r);
  const maxPerCol = Math.floor((BOTTOM_MAX_Y - TOP_MIN_Y) / MIN_STEP) + 1;
  for (const side of [0, 1]) {
    while (cols[side].length > maxPerCol && cols[1 - side].length < maxPerCol) {
      cols[side].sort((a, b) => Math.abs(a.anchor[0] - CANVAS_WIDTH / 2) - Math.abs(b.anchor[0] - CANVAS_WIDTH / 2));
      cols[1 - side].push(cols[side].shift());
    }
  }
  const placements = new Map();
  for (const side of [0, 1]) {
    cols[side].sort((a, b) => a.anchor[1] - b.anchor[1] || a.id.localeCompare(b.id));
    const ys = stackColumnY(cols[side]);
    const pillX = side === 0 ? LEFT_COL_X : RIGHT_COL_X;
    cols[side].forEach((region, idx) => {
      const pillW = Math.min(76, Math.max(36, region.shortLabel.length * 5.0 + 10));
      placements.set(region.id, {side, pillX, pillY: ys[idx], pillW});
    });
  }
  return placements;
}

function svgEl(tag, attrs = {}, text = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text !== null) node.textContent = text;
  return node;
}

function drawBrainBackground(svg, view, hemi) {
  const key = `${hemi}-${view}`;
  const mirror = (view === 'lateral' && hemi === 'R') || (view === 'medial' && hemi === 'L');
  const bg = svgEl('g', {'aria-hidden': 'true'});

  const outlineD = BRAIN_OUTLINES[key];
  if (outlineD) bg.append(svgEl('path', {class: 'map-brain-outline', d: outlineD}));
  for (const d of SULCAL_CREASES[key] ?? []) {
    bg.append(svgEl('path', {class: 'map-sulcus', d}));
  }
  if (view === 'medial' && MEDIAL_WALLS[key]) {
    bg.append(svgEl('path', {class: 'map-medial-wall', d: MEDIAL_WALLS[key]}));
  }

  const antX = mirror ? 344 : 96;
  const postX = mirror ? 96 : 344;
  bg.append(
    svgEl('text', {class: 'map-orient', x: antX, y: 26}, 'A'),
    svgEl('text', {class: 'map-orient', x: postX, y: 26}, 'P'),
    svgEl('text', {class: 'map-orient', x: CANVAS_WIDTH / 2, y: 16}, 'S'),
    svgEl('text', {class: 'map-orient', x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT - 10}, 'I'),
  );
  svg.append(bg);
}

function buildHotspot(region, placement, onSelect) {
  const protocol = PROTOCOL_BY_ID[region.targetId];
  const g = svgEl('g', {
    class: 'map-hotspot',
    role: 'button',
    tabindex: '0',
    'data-map-target': region.targetId,
    'data-kind': region.kind,
    'data-group': region.group,
    'data-untestable': String(region.untestable),
    'aria-label': `${protocol.name} (${region.kind})`,
    'aria-pressed': 'false',
  });

  if (region.kind === 'tract') {
    g.append(svgEl('path', {class: 'map-hit-area', d: region.shape.d}));
  }
  g.append(svgEl('path', {class: 'map-shape', d: region.shape.d}));

  const [ax, ay] = region.anchor;
  g.append(svgEl('circle', {class: 'map-anchor-dot', cx: ax, cy: ay, r: 2.2}));

  g.addEventListener('click', () => onSelect(region.targetId));
  g.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect(region.targetId);
    }
  });

  const {side, pillX, pillY, pillW} = placement;
  const edgeX = side === 0 ? pillX + pillW / 2 : pillX - pillW / 2;
  const callout = svgEl('g', {
    class: 'map-callout-item',
    'data-callout-target': region.targetId,
    'data-kind': region.kind,
    'data-group': region.group,
    'data-untestable': String(region.untestable),
    'aria-hidden': 'true',
  });
  callout.append(
    svgEl('line', {class: 'map-leader', x1: edgeX, y1: pillY, x2: ax, y2: ay}),
    svgEl('rect', {
      class: 'map-pill map-callout',
      x: pillX - pillW / 2,
      y: pillY - PILL_H / 2,
      width: pillW,
      height: PILL_H,
      rx: 3,
    }),
    svgEl('text', {class: 'map-label', x: pillX, y: pillY + 3}, region.shortLabel),
  );
  callout.addEventListener('click', () => onSelect(region.targetId));

  return {hotspot: g, callout};
}

export function mountTerritoryMap(container, {onSelect, onHemiChange} = {}) {
  let activeHemi = 'L';
  let activeLayer = 'both';
  let activeSelectedId = null;

  const head = document.createElement('div');
  head.className = 'territory-map-head';

  const titleWrap = document.createElement('div');
  const title = document.createElement('h3');
  title.textContent = 'Interactive brain territory map';
  const note = document.createElement('p');
  note.textContent = 'Click any cortical territory or white matter tract to load its testing card.';
  titleWrap.append(title, note);

  const controlsWrap = document.createElement('div');
  controlsWrap.className = 'territory-map-controls';

  const hemiGroup = document.createElement('div');
  hemiGroup.className = 'segmented';
  hemiGroup.setAttribute('role', 'group');
  hemiGroup.setAttribute('aria-label', 'Map hemisphere');
  const btnL = document.createElement('button');
  btnL.type = 'button';
  btnL.dataset.mapHemi = 'L';
  btnL.textContent = 'Left hemisphere';
  const btnR = document.createElement('button');
  btnR.type = 'button';
  btnR.dataset.mapHemi = 'R';
  btnR.textContent = 'Right hemisphere';
  hemiGroup.append(btnL, btnR);

  const layerGroup = document.createElement('div');
  layerGroup.className = 'segmented';
  layerGroup.setAttribute('role', 'group');
  layerGroup.setAttribute('aria-label', 'Map layer');
  const layerButtons = [
    ['both', 'Both'],
    ['cortex', 'Cortex'],
    ['tract', 'Tracts'],
  ].map(([val, label]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.mapLayer = val;
    b.textContent = label;
    b.addEventListener('click', () => {
      if (activeLayer === val) return;
      activeLayer = val;
      renderPanels();
    });
    return b;
  });
  layerGroup.append(...layerButtons);

  controlsWrap.append(hemiGroup, layerGroup);
  head.append(titleWrap, controlsWrap);

  const grid = document.createElement('div');
  grid.className = 'territory-map-grid';

  const legend = document.createElement('ul');
  legend.className = 'territory-map-legend';
  const legendItems = [
    ['cortex', 'Cortical territory'],
    ['association', 'Association tract'],
    ['projection', 'Projection tract'],
    ['untestable', 'Corridor only (untestable)'],
  ];
  for (const [kind, label] of legendItems) {
    const li = document.createElement('li');
    li.dataset.legend = kind;
    const swatch = document.createElement('span');
    swatch.className = 'territory-map-swatch';
    swatch.setAttribute('aria-hidden', 'true');
    li.append(swatch, label);
    legend.append(li);
  }

  container.replaceChildren(head, grid, legend);

  function renderPanels() {
    btnL.setAttribute('aria-pressed', String(activeHemi === 'L'));
    btnR.setAttribute('aria-pressed', String(activeHemi === 'R'));
    for (const b of layerButtons) b.setAttribute('aria-pressed', String(b.dataset.mapLayer === activeLayer));
    const views = [
      {view: 'lateral', label: `${activeHemi === 'L' ? 'Left' : 'Right'} lateral view`},
      {view: 'medial', label: `${activeHemi === 'L' ? 'Left' : 'Right'} medial view`},
    ];
    const panels = views.map(({view, label}) => {
      const fig = document.createElement('figure');
      fig.className = 'territory-map-panel';
      const cap = document.createElement('figcaption');
      cap.textContent = label;
      const svg = svgEl('svg', {
        class: 'territory-map-svg',
        viewBox: `0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}`,
        role: 'group',
        'aria-label': `${label} anatomical testing map`,
      });
      drawBrainBackground(svg, view, activeHemi);
      const regions = MAP_REGIONS.filter(
        r => r.view === view && r.hemi === activeHemi && (activeLayer === 'both' || r.kind === activeLayer),
      );
      const placements = layoutCallouts(regions);
      const ordered = [...regions.filter(r => r.kind === 'cortex'), ...regions.filter(r => r.kind === 'tract')];
      const callouts = [];
      for (const region of ordered) {
        const {hotspot, callout} = buildHotspot(region, placements.get(region.id), id => onSelect?.(id));
        svg.append(hotspot);
        callouts.push(callout);
      }
      for (const callout of callouts) svg.append(callout);
      if (!ordered.length) {
        svg.append(svgEl('text', {class: 'map-empty-note', x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT - 28}, 'No right-hemisphere cortical cards yet.'));
      }
      fig.append(cap, svg);
      return fig;
    });
    grid.replaceChildren(...panels);
    syncSelection();
  }

  function syncSelection() {
    for (const el of grid.querySelectorAll('.map-hotspot')) {
      const selected = el.dataset.mapTarget === activeSelectedId;
      el.dataset.selected = String(selected);
      el.setAttribute('aria-pressed', String(selected));
    }
    for (const el of grid.querySelectorAll('.map-callout-item')) {
      el.dataset.selected = String(el.dataset.calloutTarget === activeSelectedId);
    }
  }

  btnL.addEventListener('click', () => {
    if (activeHemi === 'L') return;
    activeHemi = 'L';
    renderPanels();
    onHemiChange?.('L');
  });
  btnR.addEventListener('click', () => {
    if (activeHemi === 'R') return;
    activeHemi = 'R';
    renderPanels();
    onHemiChange?.('R');
  });

  renderPanels();

  return {
    update({selectedId = null, hemi = null} = {}) {
      activeSelectedId = selectedId;
      if ((hemi === 'L' || hemi === 'R') && hemi !== activeHemi) {
        activeHemi = hemi;
        renderPanels();
      } else {
        syncSelection();
      }
    },
    setHemi(hemi) {
      if ((hemi === 'L' || hemi === 'R') && hemi !== activeHemi) {
        activeHemi = hemi;
        renderPanels();
      }
    },
    setLayer(layer) {
      if (['both', 'cortex', 'tract'].includes(layer) && layer !== activeLayer) {
        activeLayer = layer;
        renderPanels();
      }
    },
    getHemi: () => activeHemi,
    getLayer: () => activeLayer,
    get targetCount() {
      return grid.querySelectorAll('.map-hotspot').length;
    },
  };
}
