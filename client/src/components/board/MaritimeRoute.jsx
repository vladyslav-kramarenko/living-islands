import {memo} from 'react';
import {useArtAsset} from '../../lib/art-preference.jsx';
import {SCOUT_SHIP_PHOTOS} from '../../lib/maritime-art';
import {HEX,edgeEndpoints} from '../../lib/hex-math';

/** Original maritime game piece, independent of decorative moving merchant ships.
 * Its line is anchored to the authoritative physical edge; the artwork is
 * pointer-transparent and preserves the existing placement/confirm hit target. */
export const MaritimeRoute=memo(function MaritimeRoute({eKey,color,colorIndex,ghost=false,build=false}){
  const photo=SCOUT_SHIP_PHOTOS[colorIndex];
  const ready=useArtAsset(photo);
  const m=/^e_(-?\d+)_(-?\d+)_([0-5])$/.exec(eKey);
  if(!m)return null;
  const {a,b}=edgeEndpoints(+m[1],+m[2],+m[3],HEX.SIZE);
  const x=(a.x+b.x)/2,y=(a.y+b.y)/2;
  let angle=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;
  while(angle>=90)angle-=180;
  while(angle<-90)angle+=180;
  return <g data-ship={ghost?'ghost':'built'} data-placement-preview={ghost?'road':undefined} data-selected-key={ghost?eKey:undefined} pointerEvents="none">
    <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#153740" strokeWidth={ghost?10:6} strokeLinecap="round"/>
    <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={ghost?'#ffdd48':color} strokeWidth={ghost?5:3} strokeDasharray="4 4" strokeLinecap="round"/>
    <g transform={`translate(${x} ${y}) rotate(${angle})`} className={build?'li-ship-build':undefined}>
      <ellipse cx="0" cy="3" rx="24" ry="10" fill="#133747" opacity=".55"/>
      {ghost&&<ellipse cx="0" cy="0" rx="27" ry="15" fill="none" stroke="#ffdd48" strokeWidth="2.5"/>}
      {ready?<image data-maritime-photo="true" href={photo} x="-27" y="-20" width="54" height="40" pointerEvents="none"/>:<g>
      <path d="M-22 1Q-17 9 2 10L22 0Q7-8-21-4Z" fill="#7f4c2b" stroke="#f7e3ad" strokeWidth="1.5"/>
      <path d="M-16 0L2 5 16 0-3-4Z" fill="#d4a06a" stroke="#513f36" strokeWidth="1"/>
      <path d="M-1-15L-1 5" stroke="#4c3829" strokeWidth="2.5"/>
      <path d="M-2-14L-17-2-2 1Z" fill={color} stroke="#fff0c8" strokeWidth="1.2"/>
      <path d="M1-14L17-2 1 2Z" fill={color} stroke="#fff0c8" strokeWidth="1.2"/>
      <path d="M-2-14L-17-2-2-4Z" fill="#fff" opacity=".25"/>
      <path d="M0-16L9-13 0-10Z" fill="#ffead0" stroke="#5b4736" strokeWidth=".6"/>
      </g>}
    </g>
    {ghost&&<g transform={`translate(${x+17} ${y-14})`} data-selection-badge="road"><circle r="10" fill="#ffdd48" stroke="#153740" strokeWidth="2"/><path d="m-5 0 3 4 7-8" stroke="#153740" fill="none" strokeWidth="2"/></g>}
  </g>;
});
