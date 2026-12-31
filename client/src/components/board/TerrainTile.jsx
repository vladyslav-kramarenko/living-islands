import { memo } from 'react';
import { HEX } from '../../lib/hex-math';
import { terrainArt, terrainCss, terrainMaterials, HEIGHT, WIDTH } from '../../lib/living-terrain.js';

export function TerrainTileDefs() {
  const r = HEX.SIZE;
  const a = Math.sqrt(3) / 2 * r;
  return <>
  <defs dangerouslySetInnerHTML={{__html: terrainMaterials}}/>
  <defs>
    <style>{terrainCss}</style>
    <clipPath id="tt-hex-clip" clipPathUnits="userSpaceOnUse">
      <polygon points={`0,${-r} ${a},${-r/2} ${a},${r/2} 0,${r} ${-a},${r/2} ${-a},${-r/2}`} />
    </clipPath>
  </defs>
  </>;
}

// Only fixed, local SVG templates are inserted. No remote/user markup enters this path.
export const TerrainTile = memo(function TerrainTile({ terrain, cx, cy }) {
  const scale = 2 * HEX.SIZE / HEIGHT;
  // Coordinate-derived seed changes flora layout and ground contours per tile,
  // but is stable across views, zoom, clients and game updates.
  const seed=(Math.imul(Math.round(cx*10),73856093)^Math.imul(Math.round(cy*10),19349663))|0;
  return <g transform={`translate(${cx} ${cy})`} clipPath="url(#tt-hex-clip)" style={{"--li-phase": `${Math.abs(cx * .17 + cy * .31) % 12}s`}}>
    <g transform={`scale(${scale}) translate(${-WIDTH/2} ${-HEIGHT/2})`}
      dangerouslySetInnerHTML={{__html: terrainArt(terrain,seed)}} />
  </g>;
});
export default TerrainTile;
