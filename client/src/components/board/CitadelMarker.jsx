import {memo} from 'react';
import {HEX,parseVertexKey,vertexPixel} from '../../lib/hex-math';

/** Compact public city status markers, pointer-transparent over either art style. */
export const CitadelMarker=memo(function CitadelMarker({vKey,state}){
  if(!state||!(state.garrison||state.workshop||state.damaged))return null;
  const v=parseVertexKey(vKey);
  if(!v)return null;
  const {x,y}=vertexPixel(v.q,v.r,v.dir,HEX.SIZE);
  return <g transform={`translate(${x+23} ${y-28})`} pointerEvents="none" data-citadel-marker={vKey}>
    {state.garrison&&<g data-citadel-status="garrison" transform="translate(0 -4)">
      <path d="M0-8 8-5V2Q6 7 0 10Q-6 7-8 2V-5Z" fill="#d9b770" stroke="#173b3d" strokeWidth="1.4"/>
      <path d="m-4 0 3 4 5-7" fill="none" stroke="#173b3d" strokeWidth="1.5"/>
    </g>}
    {state.damaged&&<g data-citadel-status="damaged" transform="translate(0 -4)">
      <circle r="9" fill="#9c4323" stroke="#fff1d1" strokeWidth="1.7"/>
      <path d="M2-6 -4-1 1 1-2 6" stroke="#fff1d1" fill="none" strokeWidth="2"/>
    </g>}
    {state.workshop&&<g data-citadel-status="workshop" transform={state.garrison||state.damaged?'translate(0 15)':'translate(0 -4)'}>
      <circle r="8" fill="#f8dfa2" stroke="#57472f" strokeWidth="1.4"/>
      <path d="M0-6 1.9-2 6-2 3 1 4 6 0 3-4 6-3 1-6-2-2-2Z" fill="#9a7421"/>
    </g>}
  </g>;
});
