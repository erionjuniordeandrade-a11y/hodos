/**
 * Pure helpers for the atlas multi-bundle picker. No DOM, no three.js, so node tests can
 * import it directly and atlas_scene.js can share the same limits and tints.
 *
 * The picker owns the *order* of the primary set: the scene assigns tints by that order
 * (first picked = first tint), so a chip can show the same swatch the canvas draws.
 */
export const MAX_BUNDLES=12;
export const BUNDLE_TINTS=Object.freeze([0xe3bf82,0x7cbbc4,0xb39abd,0x8fd0a0,0xe2a1c2,0xa9c4e8]);

/** Toggle `id` in an ordered selection. Adding past `max` is refused (returns the same
 * array identity so callers can detect the refusal). Never reorders existing picks. */
export function toggleBundle(selected,id,max=MAX_BUNDLES){
  if(selected.includes(id))return selected.filter(x=>x!==id);
  if(selected.length>=max)return selected;
  return [...selected,id];
}

/** Make sure `id` is shown, for a choice that means "take me to it" (a search result).
 * Unlike toggleBundle it never removes: a pathway already in view keeps its place. */
export function ensureBundle(selected,id,max=MAX_BUNDLES){
  return selected.includes(id)?selected:toggleBundle(selected,id,max);
}

/** Tint (hex int) the scene will use for the primary bundle at `index`. */
export function tintForIndex(index){return BUNDLE_TINTS[index%BUNDLE_TINTS.length];}
export const tintCss=hex=>`#${hex.toString(16).padStart(6,'0')}`;

/** Case-insensitive filter over id + label; empty query keeps everything. */
export function filterBundles(bundles,query,label=b=>b.id){
  const q=(query||'').trim().toLowerCase();
  if(!q)return bundles;
  return bundles.filter(b=>b.id.toLowerCase().includes(q)||label(b).toLowerCase().includes(q));
}

/** Short caption for the picker header. */
export function selectionCaption(count,max=MAX_BUNDLES){
  if(!count)return `none · up to ${max}`;
  return count>=max?`${count} / ${max} · limit reached`:`${count} / ${max}`;
}

/** The lit default: six Bundles that show all three Direction colours (CST up-down, AF, IFOF and UF front-back,
 * CC left-right) without crowding. Plain /atlas, `view=cinematic` and the Views menu all enter with this set. */
export const CINEMATIC_BUNDLES=Object.freeze(['CST_L','CST_R','AF_L','IFOF_L','UF_L','CC']);
export const DEFAULT_LIT_BUNDLES=CINEMATIC_BUNDLES;

/** Selection on entering Cinematic view: an existing selection stays untouched; an empty one gets the known entry set. */
export function cinematicEntryBundles(selected,knownIds){
  if(selected.length)return selected;
  const known=new Set(knownIds);
  return CINEMATIC_BUNDLES.filter(id=>known.has(id)).slice(0,MAX_BUNDLES);
}
