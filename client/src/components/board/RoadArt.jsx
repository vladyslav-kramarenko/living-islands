import { ROAD_WIDTH,roadStyle,roadPalette,roadEdgeGeometry,roadNetworks,roadPavers } from '../../lib/road-style.js';

/** Shared vector beds ensure that adjacent roads meet instead of showing
 * individual outlined endcaps. Match the provisional piece to the same bed. */
function RoadStroke({d,junctions=[],color,width,transform,opacity}){
  return <g transform={transform} opacity={opacity}>
    <path d={d} stroke={color} strokeWidth={width} strokeLinecap="butt"/>
    {/* Straight road ends and rounded shared corners, not capsule-shaped
        endcaps. Every layer includes the same physical junction radius. */}
    {junctions.map(([key,pt])=><circle key={key} cx={pt.x} cy={pt.y} r={width/2} fill={color}/>)}
  </g>;
}
function RoadBed({d,style,palette:p,junctions=[]}){
  const layer=(color,width,transform,opacity)=><RoadStroke d={d} junctions={junctions} color={color} width={width} transform={transform} opacity={opacity}/>;
  return style==='pavers'?<>
    {layer('#263a32',16.1,'translate(0 1.7)',.32)}
    {layer('#483f33',ROAD_WIDTH)}
    {layer('#c3b69b',13.2)}
    {layer(p.grout,11.9)}
  </>:<>
    {layer('#263b36',15.8,'translate(0 2.6)',.34)}
    {layer(p.side,14.2,'translate(0 2.15)')}
    {layer(p.outline,ROAD_WIDTH)}
    {layer(p.bevel,13.2)}
    {/* A slightly lower inset face creates one lit bevel and a solid slab,
        rather than two contrasting railroad-like rails. */}
    {layer(p.face,11.4,'translate(0 .38)')}
  </>;
}
function PavedJunction({palette:p}){
  return <>
    <circle r="5.85" fill={p.grout}/>
    <path d="M-5.1-1.1L-2-5 2-4.4 1.6-.1-2.5 1Z" fill={p.stones[2]} stroke={p.stoneEdge} strokeWidth=".32" strokeLinejoin="round"/>
    <path d="M2.5-4.2L5.2-1 4.7 3.1 .9 2.2 2-.1Z" fill={p.stones[4]} stroke={p.stoneEdge} strokeWidth=".32" strokeLinejoin="round"/>
    <path d="M-4.9-.3L-2.3 1.5 1.1.5 .4 2.7 3.1 4.3-1.5 5.1-4.6 2.4Z" fill={p.stones[1]} stroke={p.stoneEdge} strokeWidth=".32" strokeLinejoin="round"/>
  </>;
}
export function ConnectedRoadBeds({roads,colorOf,colors,artStyle}){
  const style=roadStyle(artStyle);
  return <g pointerEvents="none">
    {roadNetworks(roads,colorOf).map(({seat,d,junctions})=>{
      const p=roadPalette(colors[seat]??colors[0]);
      return <g key={seat} data-road-network={seat} data-road-network-style={style}
        fill="none" strokeLinecap="round" strokeLinejoin="round">
        <RoadBed d={d} style={style} palette={p} junctions={junctions}/>
      </g>;
    })}
  </g>;
}
/** Paint the tiny colored junction caps after the individual paving rows;
 * they cover intersecting paver seams, not the adjoining buildings. */
export function ConnectedRoadJunctions({roads,colorOf,colors,artStyle}){
  const style=roadStyle(artStyle);
  return <g pointerEvents="none">
    {roadNetworks(roads,colorOf).map(({seat,junctions})=>{
      const p=roadPalette(colors[seat]??colors[0]);
      return <g key={seat}>
        {junctions.map(([key,pt])=><g key={key} data-road-junction={pt.count} transform={`translate(${pt.x} ${pt.y})`}>
          {style==='pavers'?<PavedJunction palette={p}/>:<circle r="5.1" cy=".38" fill={p.face}/>}
        </g>)}
      </g>;
    })}
  </g>;
}
export function RoadPiece({eKey,ownerIndex,color,artStyle,ghost=false,build=false,badge}){
  const geometry=roadEdgeGeometry(eKey);
  if(!geometry)return null;
  const {a,len,angle}=geometry,style=roadStyle(artStyle),p=roadPalette(color);
  return <g data-road={ghost?'ghost':'built'} data-road-style={style} data-road-edge={eKey} data-owner-color={ownerIndex}
    data-placement-preview={ghost?'road':undefined} data-selected-key={ghost?eKey:undefined}
    pointerEvents="none" opacity="1" transform={`translate(${a.x} ${a.y}) rotate(${angle})`}>
    {ghost&&<g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <rect x="-6.8" y="-9.5" width={len+13.6} height="19" rx="9" stroke="#142b35" strokeWidth="6" vectorEffect="non-scaling-stroke"/>
      <rect x="-6.8" y="-9.5" width={len+13.6} height="19" rx="9" stroke="#ffdc46" strokeWidth="3.5" vectorEffect="non-scaling-stroke"/>
      <RoadBed d={`M0 0H${len}`} style={style} palette={p}/>
    </g>}
    {build&&<g className="li-road-work" data-construction="road"><path d={`M3 0H${len-3}`} stroke="#ccb48b" strokeWidth="10" strokeLinecap="round"/><circle cx={len-4} r="4" fill="#f8e4b9"/></g>}
    <g className={build?'li-road-stones':undefined}>
      {style==='pavers'?roadPavers(len,eKey).map((tile,i)=><rect key={i} data-road-paver="true"
        x={tile.x} y={tile.y} width={tile.w} height={tile.h} rx=".65"
        fill={p.stones[tile.color]} stroke={p.stoneEdge} strokeWidth=".27"/>):
        <rect data-road-slab="true" x=".65" y="-4.82" width={len-1.3} height="10.4" rx=".6"
          fill={p.face}/>}
    </g>
    {ghost&&<g transform={`translate(${len/2} 0) rotate(${-angle})`}>{badge}</g>}
  </g>;
}
