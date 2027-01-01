import { HEX, edgeEndpoints, parseEdgeKey } from './hex-math.js';

/** Original board artwork. The game edge geometry and ownership stay in the
 * engine; this module only supplies the two presentation styles. */
export const ROAD_WIDTH = 14.6;
export const roadStyle = artStyle => artStyle === 'illustrated' ? 'bevel' : 'pavers';
function mix(a,b,t) {
  const from=parseInt(a.slice(1),16),to=parseInt(b.slice(1),16);
  const channels=[16,8,0].map(shift=>Math.round(((from>>shift)&255)*(1-t)+((to>>shift)&255)*t));
  return '#'+channels.map(c=>c.toString(16).padStart(2,'0')).join('');
}
export function roadPalette(color) {
  // Keep the original six ownership hues throughout the road rather than
  // using colored rails around a neutral center. Muted stone variants share
  // the same hue, and the cartoon slab has one continuous colored face.
  const warm='#e8dcc4',dark='#302d2a';
  return {
    grout:mix(color,dark,.24),
    stones:[.12,.23,.17,.29,.08,.20].map(t=>mix(color,warm,t)),
    stoneEdge:mix(color,dark,.38),
    stoneLight:mix(color,warm,.55),
    face:mix(color,'#fff3dc',.15),
    bevel:mix(color,'#fff3dc',.39),
    side:mix(color,'#233330',.44),
    outline:mix(color,'#292e2a',.60),
  };
}
export function roadEdgeGeometry(eKey) {
  const parsed=parseEdgeKey(eKey);
  if(!parsed||parsed.dir>5)return null;
  const {a,b}=edgeEndpoints(parsed.q,parsed.r,parsed.dir,HEX.SIZE);
  return {a,b,len:Math.hypot(b.x-a.x,b.y-a.y),angle:Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI};
}
export function roadNetworks(roads,colorOf) {
  const factions=new Map();
  for(const [key,edge] of roads) {
    const geometry=roadEdgeGeometry(key);
    if(!geometry)continue;
    const seat=colorOf(edge.owner);
    if(!factions.has(seat))factions.set(seat,{seat,segments:[],vertices:new Map()});
    const group=factions.get(seat),{a,b}=geometry;
    group.segments.push(`M${a.x.toFixed(3)} ${a.y.toFixed(3)}L${b.x.toFixed(3)} ${b.y.toFixed(3)}`);
    for(const pt of [a,b]) {
      // Opposite hex aliases resolve to the same physical vertex.
      const vertex=`${Math.round(pt.x*100)},${Math.round(pt.y*100)}`;
      const previous=group.vertices.get(vertex);
      group.vertices.set(vertex,{...pt,count:(previous?.count??0)+1});
    }
  }
  return [...factions.values()].map(({seat,segments,vertices})=>({
    seat,d:segments.join(' '),junctions:[...vertices.entries()].filter(([,p])=>p.count>1),
  }));
}
/** Two staggered rows of subtly varied, color-pigmented paving stones.
 * Segment ends are reserved for the unified junctions. No per-road filters
 * or bitmap requests; the geometry stays crisp at any board zoom. */
export function roadPavers(length,key='') {
  if(!Number.isFinite(length)||length<=8)return [];
  const start=.65,end=length-.65,usable=end-start;
  const count=Math.max(1,Math.round(usable/9.3)),step=usable/count;
  const seed=[...key].reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,0)%6;
  const stones=[];
  for(let row=0;row<2;row++){
    let x=start,i=0;
    while(x<end-.01){
      const span=Math.min(end-x,step*(row&&i===0?.52:1));
      const remain=end-x-span;
      const cell=span+(remain>0&&remain<2.1?remain:0);
      if(cell>.9)stones.push({
        x:x+.23,y:row?.27:-5.50,w:cell-.46,h:5.23,
        color:(seed+i*2+row*3)%6,
      });
      x+=cell;i++;
    }
  }
  return stones;
}
