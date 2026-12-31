import assert from 'node:assert/strict';
import {terrainMaterials,terrainTypes,terrainArt} from './src/lib/living-terrain.js';

// The procedural art must remain stable across clients and avoid expensive
// per-instance filters. Every referenced material is local and shared.
const ids=[...terrainMaterials.matchAll(/id="([^"]+)"/g)].map(m=>m[1]);
const all=new Set(ids);
assert.equal(all.size,ids.length,'shared paint definitions have unique IDs');
assert.ok(ids.length>=20,'shared material library is present');
const checkRefs=markup=>{
  for(const [,id] of markup.matchAll(/(?:url\(#|href="#)([\w-]+)/g))
    assert.ok(all.has(id),'material not found: '+id);
};
checkRefs(terrainMaterials);
for(const kind of terrainTypes){
  const art=terrainArt(kind,1747);
  assert.equal(art,terrainArt(kind,1747),'same seed gives same tile');
  assert.notEqual(art,terrainArt(kind,251),'different coordinates vary surface grain');
  assert.ok(art.includes('data-terrain-lighting="northwest"'));
  assert.ok(!/NaN|Infinity|<filter|<feTurbulence|<image|https?:/.test(art));
  assert.ok((art.match(/<(?!\/)[a-z][\w-]*(?:\s|>)/g)||[]).length<160,'bounded mobile art complexity');
  assert.ok(!(art.match(/\sid="/g)||[]).length,'no duplicated per-tile IDs');
  checkRefs(art);
}
assert.equal((terrainArt('fields').match(/data-field-bale/g)||[]).length,3);
assert.equal((terrainArt('pasture').match(/data-pasture-sheep/g)||[]).length,5);
assert.ok(terrainArt('forest',10).includes('href="#li-mat-tree-'),'instanced foliage');
assert.ok(terrainArt('fields').includes('href="#li-mat-wheat-stalk"'),'instanced wheat');
assert.ok(terrainArt('mountains').includes('url(#li-mat-snow)'),'mountain highlights');
console.log('Terrain art: seeded variation, complete local material references, recognizable landmarks and bounded SVG complexity passed.');
