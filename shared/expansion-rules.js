/**
 * Versioned original game modes. Missing metadata is classic/v1 (legacy room).
 * Archipelago is an independent scenario: a shared route inventory, fixed
 * maritime links, and a first-outpost bonus; not official expansion rules.
 */
export const MODE_VERSION = 1;
export const MODES = Object.freeze(['base','archipelago','citadel','combined']);
export function normalizeMode(mode='base',modeVersion=MODE_VERSION) {
  if(!MODES.includes(mode) || modeVersion!==MODE_VERSION) throw new Error('Unsupported game mode or version');
  return {mode,modeVersion};
}
/** Compose independent UI toggles into one registered immutable server mode. */
export function modeFromExpansions(archipelago,citadel) {
  return archipelago ? (citadel ? 'combined' : 'archipelago') : (citadel ? 'citadel' : 'base');
}
export function isArchipelago(game) { return ['archipelago','combined'].includes(game?.mode)&&game?.modeVersion===MODE_VERSION; }
export function isCitadel(game) { return ['citadel','combined'].includes(game?.mode)&&game?.modeVersion===MODE_VERSION; }
export function needsModeVersion(game) { return isArchipelago(game)||isCitadel(game); }
export const SEA = 'sea';
export const isSea = tile=>tile?.terrain===SEA;
export const isRemoteLand = tile=>!!tile&&!isSea(tile)&&tile.q>=2;
export const isMainLand = tile=>!!tile&&!isSea(tile)&&tile.q<=0;
export function archipelagoPositions(positions) {
  return positions.map(({q,r})=>({q:q>=1?q+1:q,r}));
}
export function addChannel(hexes) {
  const rs=Object.values(hexes).map(h=>h.r);
  for(let r=Math.min(...rs);r<=Math.max(...rs);r++) {
    hexes['1,'+r]={q:1,r,terrain:SEA,resource:null,number:null,color:'#266a80'};
  }
  return hexes;
}
export function shiftPortVertex(key) {
  const m=/^v_(-?\d+)_(-?\d+)_([0-5])$/.exec(key);
  if(!m)return key;
  return 'v_'+(+m[1]>=1?+m[1]+1:+m[1])+'_'+m[2]+'_'+m[3];
}
const NEIGHBORS=[[1,-1],[1,0],[0,1],[-1,1],[-1,0],[0,-1]];
/** Classify a physical edge identically for either representation. Land-adjacent
 * links are roads; water-only links are fixed maritime routes. Both use the
 * same original route budget and cost to preserve a compact ruleset. */
export function routeKindForEdge(game,key) {
  if(!isArchipelago(game))return 'road';
  const m=/^e_(-?\d+)_(-?\d+)_([0-5])$/.exec(key);
  if(!m)return 'road';
  const q=+m[1],r=+m[2],d=+m[3], [dq,dr]=NEIGHBORS[d];
  const adjoining=[game.hexes?.[q+','+r],game.hexes?.[(q+dq)+','+(r+dr)]].filter(Boolean);
  return adjoining.length&&adjoining.every(isSea)?'ship':'road';
}
