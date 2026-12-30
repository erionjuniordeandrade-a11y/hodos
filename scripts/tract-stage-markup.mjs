// The dark opening of a tract sheet or lesson page. Works without script: the rendered plate is the picture.
const text=v=>String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
/** plate: {src, alt, view}; copyHTML and actionsHTML are already escaped page markup. */
export function tractStage({slugs,view,plate,copyHTML,actionsHTML,captionHTML}){
  return `<section class="tract-stage" data-surface="dark" data-tract-stage data-tracts="${text(slugs.join(' '))}" data-view="${text(view)}" data-stage-state="loading" data-form="brain">`+
    `<img class="stage-plate" src="${text(plate.src)}" alt="${text(plate.alt)}" width="900" height="600" decoding="async" fetchpriority="high">`+
    `<canvas aria-hidden="true"></canvas><ul class="stage-lengths" aria-hidden="true"></ul>`+
    `<div class="stage-copy">${copyHTML}</div>`+
    `<div class="stage-side"><div class="stage-actions">${actionsHTML}<button type="button" data-straighten aria-pressed="false" hidden>Pull it straight</button></div><p class="stage-caption">${captionHTML}</p></div></section>`;
}
export const STAGE_SCRIPT='<script type="module" src="/tract_stage.bundle.js"></script>';
