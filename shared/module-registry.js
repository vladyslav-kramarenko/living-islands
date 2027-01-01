/** Original, independently selectable game modules. The registry is append-only
 * for a protocol generation. Legacy map/city modes remain a wire alias, not
 * a combinatorial list of new modes. New modules may introduce a higher
 * capability version; newer clients can still join older rooms. */
import {normalizeMode,modeFromExpansions} from './expansion-rules.js';

export const MODULE_PROTOCOL_VERSION=4;
export const MODULE_REGISTRY=Object.freeze([
  Object.freeze({id:'archipelago',minCapability:0}),
  Object.freeze({id:'citadel',minCapability:0}),
  Object.freeze({id:'nature',minCapability:1}),
  Object.freeze({id:'discovery',minCapability:2}),
  Object.freeze({id:'dynasties',minCapability:3}),
  Object.freeze({id:'industry',minCapability:4}),
]);
export const MODULE_IDS=Object.freeze(MODULE_REGISTRY.map(m=>m.id));
export function moduleIds(game){
  if(Array.isArray(game?.modules))return game.modules;
  if(game?.modeVersion!==1)return [];
  return [ ...(['archipelago','combined'].includes(game.mode)?['archipelago']:[]), ...(['citadel','combined'].includes(game.mode)?['citadel']:[]) ];
}
export const hasModule=(game,id)=>moduleIds(game).includes(id);
export const legacyModeFor=ids=>modeFromExpansions(ids.includes('archipelago'),ids.includes('citadel'));

export function normalizeGameModules(mode,modeVersion,modules,moduleVersion){
  if(modules===undefined){
    if(moduleVersion!==undefined)throw new Error('Module selection required');
    return normalizeMode(mode,modeVersion);
  }
  if(!Array.isArray(modules)||modules.length>MODULE_IDS.length||
    modules.some(id=>typeof id!=='string'||!MODULE_IDS.includes(id))||
    (new Set(modules)).size!==modules.length)throw new Error('Unsupported module selection');
  if(!Number.isInteger(moduleVersion)||moduleVersion<1||moduleVersion>MODULE_PROTOCOL_VERSION)throw new Error('Unsupported module version');
  if(MODULE_REGISTRY.some(m=>modules.includes(m.id)&&m.minCapability>moduleVersion))throw new Error('Module version too old');
  const ids=MODULE_IDS.filter(id=>modules.includes(id));
  const legacy=legacyModeFor(ids);
  if(mode!==undefined&&mode!==legacy)throw new Error('Conflicting module and mode selection');
  return {...normalizeMode(legacy,modeVersion),modules:ids,moduleVersion};
}
export function canReadModules(game,capability){
  const ids=moduleIds(game);
  const required=Math.max(0,...MODULE_REGISTRY.filter(m=>ids.includes(m.id)).map(m=>m.minCapability));
  return required===0 || (Number.isInteger(capability)&&capability>=required&&capability<=MODULE_PROTOCOL_VERSION);
}
