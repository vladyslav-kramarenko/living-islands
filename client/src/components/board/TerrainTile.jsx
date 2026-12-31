import { memo } from 'react';
import { useArtAsset } from '../../lib/art-preference.jsx';
import { TERRAIN_PHOTOS } from '../../lib/realistic-art.js';
import { HEX } from '../../lib/hex-math';
import { terrainArt, terrainCss, terrainMaterials, HEIGHT, WIDTH } from '../../lib/living-terrain.js';

// Local motion windows reference the original 416×480 textures. Feathered
// edge masks keep the base photograph, road/number positions and tile outline
// absolutely still. Two windows per tile, no per-frame JS and no new downloads.
const PHOTO_MOTION = {
  fields: [[105,156,77,63],[287,335,86,69]],
  pasture: [[67,105,48,39],[78,364,66,52]],
};
const photoMotionCss=`
.li-photo-wheat{animation:li-photo-wheat 4.4s ease-in-out infinite;animation-delay:calc(-1 * var(--li-phase,0s))}
.li-photo-sheep{animation:li-photo-sheep 13s ease-in-out infinite;animation-delay:calc(-1 * var(--li-phase,0s))}
.li-photo-window:nth-child(2) .li-photo-wheat{animation-direction:reverse}
.li-photo-window:nth-child(2) .li-photo-sheep{animation-direction:reverse;animation-duration:17s}
@keyframes li-photo-wheat{0%,100%{transform:translate(0px,0px)}50%{transform:translate(3px,-1px)}}
@keyframes li-photo-sheep{0%,100%{transform:translate(0px,0px)}35%,60%{transform:translate(8px,3px)}80%{transform:translate(4px,1px)}}
@media(prefers-reduced-motion:reduce){.li-photo-wheat,.li-photo-sheep{animation:none!important}}
.living-paused .li-photo-wheat,.living-paused .li-photo-sheep{animation-play-state:paused!important}
`;
export function TerrainTileDefs() {
  const r = HEX.SIZE;
  const a = Math.sqrt(3) / 2 * r;
  return <>
  <defs dangerouslySetInnerHTML={{__html: terrainMaterials}}/>
  <defs>
    <style>{terrainCss+photoMotionCss}</style>
    <radialGradient id="li-photo-feather"><stop offset="0%" stopColor="white"/><stop offset="65%" stopColor="white"/><stop offset="100%" stopColor="white" stopOpacity="0"/></radialGradient>
    {Object.entries(PHOTO_MOTION).flatMap(([terrain,windows])=>windows.map(([cx,cy,rx,ry],i)=>
      <mask key={terrain+i} id={'li-photo-mask-'+terrain+'-'+i} maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="0" y="0" width="416" height="480">
        <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="url(#li-photo-feather)"/>
      </mask>
    ))}
    <clipPath id="tt-hex-clip" clipPathUnits="userSpaceOnUse">
      <polygon points={`0,${-r} ${a},${-r/2} ${a},${r/2} 0,${r} ${-a},${r/2} ${-a},${-r/2}`} />
    </clipPath>
  </defs>
  </>;
}

// Only fixed, local SVG templates are inserted. No remote/user markup enters this path.
export const TerrainTile = memo(function TerrainTile({ terrain, cx, cy }) {
  const scale = 2 * HEX.SIZE / HEIGHT;
  const r=HEX.SIZE,a=Math.sqrt(3)/2*r;
  const photo=TERRAIN_PHOTOS[terrain];
  const ready=useArtAsset(photo);
  // Coordinate-derived seed changes flora layout and ground contours per tile,
  // but is stable across views, zoom, clients and game updates.
  const seed=(Math.imul(Math.round(cx*10),73856093)^Math.imul(Math.round(cy*10),19349663))|0;
  return <g transform={`translate(${cx} ${cy})`} clipPath="url(#tt-hex-clip)" style={{"--li-phase": `${Math.abs(cx * .17 + cy * .31) % 12}s`}}>
    {ready ? <>
      <image data-terrain-photo={terrain} href={photo} x={-a} y={-r} width={2*a} height={2*r} preserveAspectRatio="xMidYMid slice"/>
      {PHOTO_MOTION[terrain]&&
        <svg x={-a} y={-r} width={2*a} height={2*r} viewBox="0 0 416 480" preserveAspectRatio="xMidYMid slice" pointerEvents="none" aria-hidden="true">
          {PHOTO_MOTION[terrain].map((_,i)=><g key={i} className="li-photo-window" mask={`url(#li-photo-mask-${terrain}-${i})`}>
            <image className={terrain==='fields'?'li-photo-wheat':'li-photo-sheep'} href={photo} width="416" height="480" preserveAspectRatio="xMidYMid slice"/>
          </g>)}
        </svg>}
      {/* Existing SVG boundary and numbers remain separate, exact geometry. */}
      <g pointerEvents="none" opacity=".72">
        <path d={`M${-a} ${r/2}V${-r/2}L0 ${-r} ${a} ${-r/2}`} fill="none" stroke="#f4e6b9" strokeWidth="1.7"/>
        <path d={`M${a} ${-r/2}V${r/2}L0 ${r} ${-a} ${r/2}`} fill="none" stroke="#263a33" strokeWidth="1.4" opacity=".8"/>
      </g>
    </> : <g transform={`scale(${scale}) translate(${-WIDTH/2} ${-HEIGHT/2})`}
      dangerouslySetInnerHTML={{__html: terrainArt(terrain,seed)}} />}
  </g>;
});
export default TerrainTile;
