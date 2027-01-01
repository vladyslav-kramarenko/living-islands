import {tr, phrase, useLanguage, LanguageSwitch} from '../../lib/i18n.jsx';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useBoardCamera, MAX_ZOOM } from './useBoardCamera';
import {
  HEX,
  boardBounds,
  edgeEndpoints,
  hexPolygonPoints,
  hexToPixel,
  vertexPixel,
} from '../../lib/hex-math';
import { Icons, ResourceIcons } from '../ui/icons';
import { TerrainSymbol } from './TerrainSymbol';
import { TerrainTile, TerrainTileDefs } from './TerrainTile';
import { useGameStore } from '../../stores/gameStore';
import { colorSeat } from '../../lib/game-ui';
import { isArchipelago, isSea, routeKindForEdge } from '../../../../shared/expansion-rules.js';
import { getVertexAdjacentHexes } from '../../../../shared/gameLogic.js';
import { MaritimeRoute } from './MaritimeRoute';
import { CitadelMarker } from './CitadelMarker';
import { useArtAsset, useArtStyle } from '../../lib/art-preference.jsx';
import { PROP_PHOTOS } from '../../lib/realistic-art.js';

/**
 * Static pointy-top Catan board, driven by the server `gameState`.
 *
 * Phase 1.10a — this is the pure render path (no clicks, no gestures). Vertex
 * and edge interactivity lands in 1.10b; pinch/pan in 1.10c.
 *
 * All strokes carry `vector-effect="non-scaling-stroke"` so when the outer
 * `<g transform=…>` is scaled by the gesture layer, strokes stay crisp.
 */

// DESIGN.md-aligned override of the engine's default terrain palette. The
// engine's colors are bright/video-game; this palette is "Tactile Naturalist".
const TERRAIN_FILL = {
  forest: '#154212',     // primary forest
  fields: '#a48a2e',     // faction gold (wheat)
  hills: '#9c4323',      // secondary brick
  pasture: '#6d9a4c',    // sage, distinct from forest
  mountains: '#4b4e44',  // slate
  desert: '#d7c8a0',     // warm tan paper
};

const TERRAIN_LABEL_FILL = {
  forest: '#fafaf3',
  fields: '#1a1c18',
  hills: '#fafaf3',
  pasture: '#1a1c18',
  mountains: '#fafaf3',
  desert: '#1a1c18',
};

// Six faction colors — mapped by seat index. Matches the Lobby's FACTIONS list.
const FACTION_COLORS = ['#9c4323', '#3b5f7a', '#a48a2e', '#154212', '#6b3b7a', '#2f7a73'];

// A deterministic, low-cost illustrated ocean. Tiny elongated crests and
// shadow troughs model wind ripples at two different spatial scales. They are
// painted as a handful of repeating SVG paths rather than hundreds of nodes.
function waterRandom(seed) {
  return () => { seed = (Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; };
}
function rippleTexture(seed,width,height,count,scale) {
  const random=waterRandom(seed);
  const shapes=[[],[],[]];
  for(let i=0;i<count;i++){
    const x=random()*width,y=random()*height;
    const length=(3+random()*19)*scale, h=(.35+random()*1.6)*scale;
    const bend=(random()-.5)*h*1.7;
    const d=(x,y)=>`M${x.toFixed(2)} ${y.toFixed(2)}q${(length*.4).toFixed(2)} ${(-h+bend).toFixed(2)} ${length.toFixed(2)} ${bend.toFixed(2)}q${(-length*.56).toFixed(2)} ${(h*.85-bend).toFixed(2)} ${(-length).toFixed(2)} ${(-bend).toFixed(2)}Z`;
    const group=shapes[i%3];
    group.push(d(x,y));
    if(x+length>width)group.push(d(x-width,y));
    if(y<h*2)group.push(d(x,y+height));
    if(y>height-h*2)group.push(d(x,y-height));
  }
  return shapes.map(p=>p.join(' '));
}
const OCEAN_CRESTS=rippleTexture(736,193,157,128,.87);
const OCEAN_FLECKS=rippleTexture(1848,127,111,112,.36);

// The game desk and map share a single ocean base. The map's own animated
// reflections and coastal foam are transparent above this fine water texture.
export function OceanDeskBackground(){
  return <svg className="islands-water-background" aria-hidden="true" focusable="false">
    <defs><pattern id="li-desk-water" width="193" height="157" patternUnits="userSpaceOnUse" patternTransform="rotate(-13)">
      <path d={OCEAN_CRESTS[0]} fill="#9ad5cf" opacity=".18"/>
      <path d={OCEAN_CRESTS[1]} fill="#123a53" opacity=".19"/>
      <path d={OCEAN_CRESTS[2]} fill="#b7ded8" opacity=".08"/>
    </pattern></defs>
    <rect width="100%" height="100%" fill="url(#li-desk-water)"/>
  </svg>;
}

// Broken, anisotropic sun reflections rather than a uniform bright overlay.
// One compound path keeps sparkles cheap even on the expanded board.
function sunGlints(bounds){
  const rng=waterRandom(3512),paths=[];
  const cx=bounds.x+bounds.width*.30,cy=bounds.y+bounds.height*.28;
  for(let i=0;i<150;i++){
    const angle=rng()*Math.PI*2,radius=Math.sqrt(rng());
    const x=cx+Math.cos(angle)*bounds.width*.43*radius;
    const y=cy+Math.sin(angle)*bounds.height*.35*radius;
    const len=3+rng()*13*(1-radius*.65);
    const h=.4+rng()*1.1;
    paths.push('M'+x.toFixed(2)+' '+y.toFixed(2)+'q'+(len*.45).toFixed(2)+' '+(-h).toFixed(2)+' '+len.toFixed(2)+' 0q'+(-len*.5).toFixed(2)+' '+(h*1.2).toFixed(2)+' '+(-len).toFixed(2)+' 0z');
  }
  return paths.join(' ');
}

const Ocean= memo(function Ocean({hexes,bounds}){
  // Count shared hex edges once, so only the genuine exterior coastline
  // receives water effects. Use integer geometric keys to avoid -0 rounding.
  const coastline=useMemo(()=>{
    const edges=new Map();
    const pointKey=p=>`${Math.round(p.x*100)},${Math.round(p.y*100)}`;
    hexes.forEach(h=>{
      const center=hexToPixel(h.q,h.r,HEX.SIZE);
      for(let i=0;i<6;i++){
        const {a,b}=edgeEndpoints(h.q,h.r,i,HEX.SIZE);
        const keys=[pointKey(a),pointKey(b)].sort();
        const key=keys.join('|');
        if(edges.has(key))edges.delete(key);
        else edges.set(key,{a,b,center});
      }
    });
    return [...edges.values()];
  },[hexes]);
  const rim=coastline.map(({a,b})=>`M${a.x} ${a.y}L${b.x} ${b.y}`).join(' ');
  const glints=useMemo(()=>sunGlints(bounds),[bounds]);
  const foam=useMemo(()=>{
    const random=waterRandom(617);
    const lines=[[],[]];
    coastline.forEach(({a,b,center})=>{
      const dx=b.x-a.x,dy=b.y-a.y,l=Math.hypot(dx,dy);
      let nx=dy/l,ny=-dx/l;
      if(nx*((a.x+b.x)/2-center.x)+ny*((a.y+b.y)/2-center.y)<0){nx=-nx;ny=-ny;}
      const p=(t,offset)=>[a.x+dx*t+nx*offset,a.y+dy*t+ny*offset];
      for(let j=0;j<3;j++){
        const start=j/3+.035+random()*.065,end=Math.min(.97,start+.12+random()*.13);
        const offset=3.8+random()*3.5;
        const line=(off)=>`M${p(start,off).join(' ')}Q${p((start+end)/2,off+1.6+random()*1.8).join(' ')} ${p(end,off+.4).join(' ')}`;
        lines[0].push(line(offset));
        if(random()>.3)lines[1].push(line(offset+5+random()*5));
      }
    });
    return lines.map(l=>l.join(' '));
  },[coastline]);
  return <g data-ocean="layered" pointerEvents="none">
    <defs>
      <radialGradient id="li-ocean-sun" gradientUnits="userSpaceOnUse" cx={bounds.x+bounds.width*.30} cy={bounds.y+bounds.height*.28} r={Math.max(bounds.width,bounds.height)*.56}>
        <stop stopColor="#fff0c8" stopOpacity=".15"/><stop offset=".46" stopColor="#bdece1" stopOpacity=".075"/><stop offset="1" stopColor="#c8ece1" stopOpacity="0"/>
      </radialGradient>
      <radialGradient id="li-specular-glints" gradientUnits="userSpaceOnUse" cx={bounds.x+bounds.width*.30} cy={bounds.y+bounds.height*.28} r={Math.max(bounds.width,bounds.height)*.46}>
        <stop stopColor="#fff6d5" stopOpacity=".74"/><stop offset=".5" stopColor="#d3f6e5" stopOpacity=".42"/><stop offset="1" stopColor="#cef2df" stopOpacity="0"/>
      </radialGradient>
      <linearGradient id="li-ocean-wind" x1="0" x2="0" y1="0" y2="1">
        <stop stopColor="#8cdacb" stopOpacity="0"/><stop offset=".42" stopColor="#86d7ca" stopOpacity=".10"/><stop offset=".72" stopColor="#0d334a" stopOpacity=".12"/><stop offset="1" stopColor="#0d334a" stopOpacity="0"/>
      </linearGradient>
      <pattern id="li-surface-swell" width="247" height="181" patternUnits="userSpaceOnUse" patternTransform="rotate(-15)">
        <path d="M-18 27Q19 11 62 23T138 21T265 27L265 43Q210 37 164 43T73 40T-18 44Z M-18 112Q25 96 77 108T157 109T265 115L265 132Q206 123 152 128T65 126T-18 132Z" fill="url(#li-ocean-wind)"/>
      </pattern>
      <pattern id="li-ocean-ripples" width="193" height="157" patternUnits="userSpaceOnUse" patternTransform="rotate(-13)">
        <g className="li-ocean-current"><path d={OCEAN_CRESTS[0]} fill="#9ad5cf" opacity=".30"/>
        <path d={OCEAN_CRESTS[1]} fill="#123a53" opacity=".34"/>
        <path d={OCEAN_CRESTS[2]} fill="#b7ded8" opacity=".14"/></g>
      </pattern>
      <pattern id="li-ocean-flecks" width="127" height="111" patternUnits="userSpaceOnUse" patternTransform="rotate(-21)">
        <g className="li-ocean-glints"><path d={OCEAN_FLECKS[0]} fill="#c8f1db" opacity=".40"/>
        <path d={OCEAN_FLECKS[1]} fill="#75b7bb" opacity=".35"/>
        <path d={OCEAN_FLECKS[2]} fill="#183f5b" opacity=".38"/></g>
      </pattern>
    </defs>
    <rect x="-3000" y="-3000" width="6000" height="6000" fill="url(#li-surface-swell)"/>
    <rect x="-3000" y="-3000" width="6000" height="6000" fill="url(#li-ocean-sun)" data-water-lighting="northwest"/>
    {/* Many translucent contour strokes create a soft turquoise bathymetry
        gradient instead of hard parallel stripes around every hex. */}
    <g data-coastline="shallows" fill="none" strokeLinecap="round" strokeLinejoin="round">
      {Array.from({length:12},(_,i)=><path key={i} d={rim} stroke={i<5?'#46b9b3':i<9?'#64dbbe':'#b4e8cb'} strokeWidth={54-i*4.2} opacity={.063+i*.007}/>)}
    </g>
    <rect x="-3000" y="-3000" width="6000" height="6000" fill="url(#li-ocean-ripples)" opacity=".6" data-water-ripples="wind"/>
    <rect x="-3000" y="-3000" width="6000" height="6000" fill="url(#li-ocean-flecks)" opacity=".65" data-water-ripples="glints"/>
    <path d={glints} fill="url(#li-specular-glints)" data-water-reflection="sun" className="li-ocean-glints"/>
    {/* Contact shadow and exposed sand are confined to the actual coastline;
        no decoration is present on the internal buildable tile boundaries. */}
    <g data-coastal-depth="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={rim} transform="translate(3 5)" stroke="#203c4d" strokeWidth="8" opacity=".20"/>
      <path d={rim} stroke="#ddc99d" strokeWidth="5.5" opacity=".70"/>
      <path d={rim} stroke="#fff0c8" strokeWidth="2" opacity=".80"/>
    </g>
    <g data-water-foam="coastal" fill="none" strokeLinecap="round" className="li-ocean-foam">
      <path d={foam[1]} stroke="#b0e0d2" strokeWidth=".95" opacity=".3"/>
      <path d={foam[0]} stroke="#eaf5dc" strokeWidth="1.65" opacity=".74"/>
      <path d={rim} stroke="#e6ecd0" strokeWidth="1.5" opacity=".36"/>
    </g>
  </g>;
});

// The title screen is a decorative, fixed diorama, not a saved or live game.
// Both art styles and the same terrain, coastline, roads and buildings are used.
const SHOWCASE_HEXES=[
  {q:0,r:-1,terrain:'fields',number:9},
  {q:1,r:-1,terrain:'mountains',number:4},
  {q:-1,r:0,terrain:'forest',number:8},
  {q:0,r:0,terrain:'pasture',number:6},
  {q:1,r:0,terrain:'fields',number:10},
  {q:-1,r:1,terrain:'hills',number:5},
  {q:0,r:1,terrain:'forest',number:11},
];
const SHOWCASE_BOUNDS={x:-205,y:-166,width:480,height:342};
const SHOWCASE_ROADS=[['e_0_0_0',{owner:1}],['e_0_0_1',{owner:1}],['e_0_0_3',{owner:0}],['e_0_0_4',{owner:0}],['e_-1_1_2',{owner:0}]];
const SHOWCASE_PORT={type:'GENERIC',vertices:['v_1_0_1','v_1_0_2']};
const showcaseSeat=seat=>seat;
function BoardArtDefs(){
  return <defs>
        <radialGradient id="li-token-ivory" cx="27%" cy="18%" r="100%">
          <stop stopColor="#fffdf0"/><stop offset=".62" stopColor="#fff2d4"/><stop offset="1" stopColor="#ddb982"/>
        </radialGradient>
        <linearGradient id="li-fort-stone" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fae9bf"/><stop offset=".6" stopColor="#d8bf93"/><stop offset="1" stopColor="#ae936e"/></linearGradient>
        <linearGradient id="li-port-reflection" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#ead6aa" stopOpacity=".36"/><stop offset="1" stopColor="#c9e5c8" stopOpacity="0"/></linearGradient>
      </defs>;
}
function ShowcaseDie({x,y,angle,gold=false,points}){
  return <g transform={`translate(${x} ${y}) rotate(${angle})`} className="home-die">
    <rect x="-23" y="-19" width="46" height="46" rx="10" fill="#123846" opacity=".43"/>
    <rect x="-23" y="-23" width="46" height="46" rx="10" fill={gold?'#dfb65d':'#fff1d4'} stroke={gold?'#a67a38':'#b7a17c'} strokeWidth="1.6"/>
    <rect x="-20" y="-20" width="40" height="40" rx="8" fill="none" stroke="#fff8e4" opacity=".72" strokeWidth="1.3"/>
    {points.map(([px,py],i)=><circle key={i} cx={px} cy={py} r="3.7" fill="#265149"/>)}
  </g>;
}
export function IslandShowcase(){
  const artStyle=useArtStyle();
  return <svg className="home-island-art" viewBox={`${SHOWCASE_BOUNDS.x} ${SHOWCASE_BOUNDS.y} ${SHOWCASE_BOUNDS.width} ${SHOWCASE_BOUNDS.height}`}
    preserveAspectRatio="xMidYMid meet" data-home-island={artStyle} aria-hidden="true" focusable="false">
    <TerrainTileDefs/><BoardArtDefs/>
    <Ocean hexes={SHOWCASE_HEXES} bounds={SHOWCASE_BOUNDS}/>
    <g className="home-island-tiles">
      {SHOWCASE_HEXES.map(h=><HexTile key={`${h.q},${h.r}`} hex={h} hKey={`${h.q},${h.r}`}/>)}
      <ConnectedRoadBeds roads={SHOWCASE_ROADS} colorOf={showcaseSeat}/>
      {SHOWCASE_ROADS.map(([key,e])=><Road key={key} eKey={key} ownerIndex={e.owner}/>)}
      {SHOWCASE_HEXES.map(h=><NumberToken key={`${h.q},${h.r}`} hex={h}/>)}
      <PortMarker port={SHOWCASE_PORT}/>
      <BuildingArt vKey="v_0_0_0" kind="city" ownerIndex={1}/>
      <BuildingArt vKey="v_0_0_3" kind="settlement" ownerIndex={0}/>
      <BuildingArt vKey="v_-1_1_3" kind="settlement" ownerIndex={0}/>
    </g>
    <g data-home-dice="true">
      <ShowcaseDie x={-160} y={-84} angle={-16} points={[[-11,-11],[0,0],[11,11]]}/>
      <ShowcaseDie x={-171} y={-36} angle={14} gold points={[[-11,-11],[11,-11],[0,0],[-11,11],[11,11]]}/>
    </g>
  </svg>;
}

export function HexBoard({ game, playerId, highlights, pending, onVertexClick, onEdgeClick, onHexClick, status, rollControl, toolbarHost, placementActions }) {
  useLanguage();
  const artStyle=useArtStyle();
  useArtAsset(PROP_PHOTOS.ship); // Ready before the first real maritime exchange.
  if (!game?.hexes) return null;

  const hexes = useMemo(() => Object.values(game.hexes), [game.hexes]);
  const bounds = useMemo(() => boardBounds(hexes, HEX.SIZE, HEX.SIZE * 1.8), [hexes]);
  const archipelago=isArchipelago(game);
  const landHexes=useMemo(()=>hexes.filter(h=>!isSea(h)),[hexes]);

  const touchTap = target => {
    const hit=target?.closest?.('[data-vertex],[data-edge],[data-hex]');
    if(!hit)return false;
    const {vertex,edge,hex}=hit.dataset;
    if(vertex&&onVertexClick&&game.vertices?.[vertex]){onVertexClick(vertex,game.vertices[vertex]);return true;}
    if(edge&&onEdgeClick&&game.edges?.[edge]){onEdgeClick(edge);return true;}
    if(hex&&onHexClick&&game.hexes?.[hex]){onHexClick(hex,game.hexes[hex]);return true;}
    return false;
  };
  const camera = useBoardCamera(bounds,touchTap);
  const portVoyages=useGameStore(s=>s.portVoyages);
  const buildEffects=useGameStore(s=>s.buildEffects);
  const harvestEffect=useGameStore(s=>s.harvestEffect);
  const [motion, setMotion] = useState(() => !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  const [zoomOpen,setZoomOpen]=useState(false);
  const zoomRoot=useRef(null),zoomTrigger=useRef(null);
  useEffect(()=>{
    if(!zoomOpen)return;
    const outside=e=>{if(!zoomRoot.current?.contains(e.target))setZoomOpen(false);};
    const key=e=>{if(e.key==='Escape'){setZoomOpen(false);zoomTrigger.current?.focus();}};
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',key);
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);};
  },[zoomOpen]);

  // Vertices that have buildings and edges that have roads — iterate engine
  // state rather than recomputing neighbors.
  const settlements = useMemo(
    () => Object.entries(game.vertices ?? {}).filter(([, v]) => v.building),
    [game.vertices]
  );
  const roads = useMemo(
    () => Object.entries(game.edges ?? {}).filter(([, e]) => e.road),
    [game.edges]
  );

  const allVertices = useMemo(() => Object.entries(game.vertices ?? {}).filter(([key])=>!archipelago||getVertexAdjacentHexes(game,key).some(h=>!isSea(h))), [game.vertices,game.hexes,archipelago]);
  const allEdges = useMemo(() => Object.entries(game.edges ?? {}), [game.edges]);

  const robberHex = game.robber ? game.hexes[game.robber] : null;
  const rolledNumber = game.phase==='playing' && game.hasRolledThisTurn && game.turnPhase!=='roll' ? game.diceRoll?.total : null;
  const myIndex = game.players?.findIndex((p) => p.id === playerId) ?? -1;
  // Pieces are drawn in their owner's lobby colour, not by seat (U10).
  const colorOf = (seat) => colorSeat(game.players?.[seat], seat ?? 0);

  const zoomText=Math.round(camera.zoom*100)+'%';
  const previousZoom=useRef(zoomText);
  const [zoomFeedback,setZoomFeedback]=useState(false);
  useEffect(()=>{
    if(previousZoom.current===zoomText)return;
    previousZoom.current=zoomText;
    setZoomFeedback(true);
    const t=setTimeout(()=>setZoomFeedback(false),1500);
    return ()=>clearTimeout(t);
  },[zoomText]);
  const mapTools=<div className="map-tools" aria-label={tr("Map controls")}>
    <button type="button" className="map-motion-button" aria-label={tr("Toggle terrain animation")} aria-pressed={motion} onClick={()=>setMotion(m=>!m)} title={motion?tr("Pause animation"):tr("Resume animation")}>{motion?'Ⅱ':'▶'}</button>
    <div className="map-zoom-group" data-open={zoomOpen} ref={zoomRoot}>
      <button type="button" className="map-zoom-trigger" aria-label={phrase('Zoom controls','Масштаб','Масштаб')} aria-expanded={zoomOpen} ref={zoomTrigger} onClick={()=>setZoomOpen(v=>!v)}>
        <svg width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.8" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="5"/><path d="M12 12l5 5"/></svg>
      </button>
      {zoomFeedback&&!zoomOpen?<output className="map-zoom-feedback" data-zoom-feedback aria-hidden="true">{zoomText}</output>:null}
      <div className="map-zoom-controls" role="group" aria-label={phrase('Manual zoom','Ручной масштаб','Ручний масштаб')}>
        <button type="button" aria-label={tr("Zoom out")} disabled={camera.zoom<=1.001} onClick={()=>camera.change(1/1.4)}>−</button>
        <button type="button" className="map-fit-button" aria-label={tr("Fit board")} onClick={()=>{camera.reset();setZoomOpen(false);}} title={tr("Reset zoom")}>{zoomText}</button>
        <button type="button" aria-label={tr("Zoom in")} disabled={camera.zoom>=MAX_ZOOM-.001} onClick={()=>camera.change(1.4)}>+</button>
      </div>
    </div>
  </div>;
  return (
    <div className="island-map" data-map-mode={game.mode??"classic"} data-external-toolbar={toolbarHost!==undefined?true:undefined}>
      {toolbarHost===undefined?<div className="map-toolbar">
        {status?<div className="map-caption"><span title={status} data-turn-caption="true">{status}</span></div>:null}
        {mapTools}
      </div>:toolbarHost?createPortal(mapTools,toolbarHost):null}
    <svg
      ref={camera.svg}
      {...camera.handlers}
      role="img"
      data-art-style={artStyle}
      aria-label={tr("Catan board")}
      viewBox={camera.viewBox}
      preserveAspectRatio="xMidYMid meet"
      className={`island-map-svg ${motion?'':'living-paused'}`}
      style={{touchAction:'none'}}
    >
      {/* Shared defs for every living terrain tile */}
      <TerrainTileDefs />
      <BoardArtDefs />
      <Ocean hexes={landHexes} bounds={bounds}/>

      {/* GROUP-A: hex tiles + number tokens */}
      <g>
        {landHexes.map((h) => {
          // Engine's hexKey() returns `${q},${r}` (NOT `h_q_r` — that bit us
          // when moveRobber started rejecting every hex as invalid).
          const hKey = `${h.q},${h.r}`;
          const isRobber = game.robber === hKey;
          const highlighted = !!highlights?.hexes?.[hKey];
          return (
            <HexTile
              key={hKey}
              hex={h}
              hKey={hKey}
              highlighted={highlighted}
              isRobber={isRobber}
              onClick={onHexClick}
            />
          );
        })}
      </g>

      {motion&&harvestEffect&&<g key={harvestEffect.id} pointerEvents="none">
        {harvestEffect.hexKeys.map(k=>{
          const h=game.hexes[k];
          if(!h)return null;
          return <polygon key={k} data-harvest-hex={k} className="li-harvest-glow" points={hexPolygonPoints(h.q,h.r,HEX.SIZE)} fill="#ffe7a1" stroke="#fff0ad" strokeWidth="4" vectorEffect="non-scaling-stroke"/>;
        })}
      </g>}

      {/* GROUP-B: roads (rendered below vertices so settlement icons overlap road ends cleanly) */}
      <g>
        <ConnectedRoadBeds roads={roads.filter(([k])=>routeKindForEdge(game,k)!=='ship')} colorOf={colorOf}/>
        {roads.map(([eKey,e])=>routeKindForEdge(game,eKey)==='ship'
          ?<MaritimeRoute key={eKey} eKey={eKey} colorIndex={colorOf(e.owner)} color={FACTION_COLORS[colorOf(e.owner)]} build={motion&&buildEffects.some(b=>b.kind==='road'&&b.key===eKey)}/>
          :<Road key={eKey} eKey={eKey} ownerIndex={colorOf(e.owner)} build={motion&&buildEffects.some(b=>b.kind==='road'&&b.key===eKey)}/>)}
      </g>

      {/* GROUP-C: number tokens above tiles but below buildings. Decorative
          for input: taps pass through to the hex underneath, so tapping the
          number in robber mode selects the hex (F23/U08). */}
      <g pointerEvents="none">
        {hexes.map((h) => (h.number ? <NumberToken key={`n_${h.q}_${h.r}`} hex={h} rolled={h.number===rolledNumber} blocked={game.robber===`${h.q},${h.r}`} /> : null))}
      </g>

      {/* GROUP-C2: port markers (rendered above tiles, below buildings). */}
      {Array.isArray(game.ports) ? (
        <g pointerEvents="none">
          {game.ports.map((p, idx) => <PortMarker key={`port_${idx}`} port={p} voyages={portVoyages.filter(v=>v.portIndex===idx)} />)}
        </g>
      ) : null}

      {/* GROUP-D: robber */}
      {robberHex ? <g pointerEvents="none"><Robber hex={robberHex} /></g> : null}

      {/* GROUP-E: settlements + cities */}
      <g>
        {settlements.map(([vKey, v]) => (
          <Building key={vKey} vKey={vKey} v={v} colorIndex={colorOf(v.owner)} build={motion&&buildEffects.some(b=>b.kind===v.building&&b.key===vKey)} />
        ))}
        {settlements.filter(([,v])=>v.building==='city'&&v.citadel).map(([vKey,v])=><CitadelMarker key={'defense-'+vKey} vKey={vKey} state={v.citadel}/>)}
      </g>

      {motion&&harvestEffect&&<g key={`harvest-${harvestEffect.id}`} pointerEvents="none">
        {harvestEffect.flights.map((f,i)=><ResourceFlight key={`${f.hKey}-${f.vKey}-${i}`} flight={f} hex={game.hexes[f.hKey]} index={i}/>)}
      </g>}

      {/* GROUP-F: interactive overlay (edges first so vertex hit-discs win on overlap) */}
      {onEdgeClick ? (
        <g>
          {allEdges.filter(([key])=>highlights?.edges?.[key]||pending?.edge===key).map(([eKey, e]) => (
            <EdgeHit
              key={`hit_${eKey}`}
              eKey={eKey}
              occupied={!!e.road}
              highlighted={!!highlights?.edges?.[eKey] && pending?.edge !== eKey && !pending?.edge}
              onClick={onEdgeClick}
            />
          ))}
        </g>
      ) : null}

      {onVertexClick ? (
        <g>
          {allVertices.filter(([key])=>highlights?.vertices?.[key]||pending?.vertex===key).map(([vKey, v]) => (
            <VertexHit
              key={`hit_${vKey}`}
              vKey={vKey}
              v={v}
              myIndex={myIndex}
              highlighted={!!highlights?.vertices?.[vKey] && pending?.vertex !== vKey && !pending?.vertex}
              onClick={onVertexClick}
            />
          ))}
        </g>
      ) : null}
      {/* Selected pieces are the highest visual layer, not washed-out
          ghosts underneath the legal-move hints. Transparent to all taps. */}
      <g pointerEvents="none" aria-label={phrase('Selected placement','Выбранное размещение','Вибране розміщення')}>
        {pending?.edge ? (routeKindForEdge(game,pending.edge)==='ship'?<MaritimeRoute eKey={pending.edge} colorIndex={colorOf(pending.ownerIndex??0)} color={FACTION_COLORS[colorOf(pending.ownerIndex??0)]} ghost/>:<GhostRoad eKey={pending.edge} ownerIndex={colorOf(pending.ownerIndex ?? 0)} />) : null}
        {pending?.vertex ? <GhostBuilding vKey={pending.vertex} kind={pending.vertexKind ?? 'settlement'} ownerIndex={colorOf(pending.ownerIndex ?? 0)} /> : null}
      </g>
    </svg>
    {placementActions?<PlacementActions svgRef={camera.svg} viewBox={camera.viewBox} pending={pending} highlightedEdges={highlights?.edges} actions={placementActions}/>:null}
    {rollControl ? <div className="map-roll-overlay">{rollControl}</div> : null}
    </div>
  );
}

// HTML buttons stay a consistent touch size regardless of the SVG zoom.
function PlacementActions({svgRef,viewBox,pending,highlightedEdges,actions}){
  const key=pending?.edge??pending?.vertex;
  const target=useMemo(()=>{
    if(pending?.edge){
      const e=parseEdgeKey(pending.edge);
      if(!e)return null;
      const {a,b}=edgeEndpoints(e.q,e.r,e.dir,HEX.SIZE);
      return {x:(a.x+b.x)/2,y:(a.y+b.y)/2};
    }
    const v=parseVertexKey(pending?.vertex);
    return v?vertexPixel(v.q,v.r,v.dir,HEX.SIZE):null;
  },[pending?.edge,pending?.vertex]);
  // In setup, keep neighbouring legal road targets tappable while the
  // confirmation is disabled awaiting the second piece.
  const avoid=useMemo(()=>actions.confirmDisabled?Object.keys(highlightedEdges??{}).filter(k=>highlightedEdges[k]).map(k=>{
    const e=parseEdgeKey(k);
    if(!e)return null;
    const {a,b}=edgeEndpoints(e.q,e.r,e.dir,HEX.SIZE);
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2};
  }).filter(Boolean):[],[actions.confirmDisabled,highlightedEdges]);
  const [position,setPosition]=useState(null);
  useLayoutEffect(()=>{
    const svg=svgRef.current;
    if(!svg||!target)return;
    const place=()=>{
      const matrix=svg.getScreenCTM(),container=svg.parentElement;
      if(!matrix||!container)return;
      const rect=svg.getBoundingClientRect(),parent=container.getBoundingClientRect();
      const point=svg.createSVGPoint();
      point.x=target.x;point.y=target.y;
      const screen=point.matrixTransform(matrix);
      const width=96,height=44,pad=6,gap=30;
      const minX=rect.left-parent.left+pad,maxX=Math.max(minX,rect.right-parent.left-width-pad);
      const minY=rect.top-parent.top+pad,maxY=Math.max(minY,rect.bottom-parent.top-height-pad);
      const x=screen.x-parent.left,y=screen.y-parent.top;
      const candidates=[
        {left:x+gap,top:y-height/2},
        {left:x-gap-width,top:y-height/2},
        {left:x-width/2,top:y-gap-height},
        {left:x-width/2,top:y+gap}
      ];
      const clampPosition=p=>({left:Math.max(minX,Math.min(maxX,p.left)),top:Math.max(minY,Math.min(maxY,p.top))});
      const protectedPoints=avoid.map(p=>{
        point.x=p.x;point.y=p.y;
        const s=point.matrixTransform(matrix);
        return {x:s.x-parent.left,y:s.y-parent.top};
      });
      const score=q=>{
        const c=clampPosition(q);
        const covered=protectedPoints.filter(p=>p.x>=c.left-10&&p.x<=c.left+width+10&&p.y>=c.top-10&&p.y<=c.top+height+10).length;
        return covered*1000+Math.hypot(q.left-c.left,q.top-c.top);
      };
      const next=clampPosition(candidates.reduce((best,p)=>score(p)<score(best)?p:best));
      setPosition(old=>old&&Math.abs(old.left-next.left)<.5&&Math.abs(old.top-next.top)<.5?old:next);
    };
    place();
    const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(place):null;
    observer?.observe(svg);
    window.addEventListener('resize',place);
    return ()=>{observer?.disconnect();window.removeEventListener('resize',place);};
  },[svgRef,viewBox,target,avoid]);
  if(!position||!target)return null;
  return <div className="map-placement-actions" style={position} data-placement-target={key} role="group" aria-label={phrase('Placement actions','Действия постройки','Дії будівництва')}>
    <button type="button" className="map-placement-cancel" aria-label={tr('Reset')} title={phrase('Cancel placement','Отменить постройку','Скасувати будівництво')} disabled={actions.locked} onClick={actions.onReset}>×</button>
    <button type="button" className="map-placement-confirm" aria-label={tr('Confirm')} title={tr('Confirm')} disabled={actions.locked||actions.confirmDisabled} aria-busy={actions.busy||undefined} onClick={actions.onConfirm}><Icons.Check size={23}/></button>
  </div>;
}

// ---------- Interactive overlays --------------------------------------------

/**
 * Invisible hit disc over every vertex. Touch-friendly (~44px at default scale)
 * and rendered above buildings so tap-to-upgrade works on existing settlements.
 * Shows a subtle ring when `highlighted` (parent decides what's placeable).
 */
const VertexHit = memo(function VertexHit({ vKey, v, myIndex, highlighted, onClick }) {
  const parsed = parseVertexKey(vKey);
  if (!parsed) return null;
  const { x, y } = vertexPixel(parsed.q, parsed.r, parsed.dir, HEX.SIZE);
  const isMine = v.owner === myIndex;
  const r = HEX.SIZE * 0.30;
  return (
    <g data-vertex={vKey} transform={`translate(${x} ${y})`} onClick={() => onClick(vKey, v)} style={{ cursor: 'pointer' }}>
      {highlighted ? (
        <circle r={HEX.SIZE * 0.22} fill="#154212" fillOpacity={0.18} stroke="#154212" strokeWidth={2} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
      ) : null}
      {isMine && v.building === 'settlement' ? (
        <circle r={HEX.SIZE * 0.24} fill="none" stroke="#fafaf3" strokeWidth={1} strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
      ) : null}
      {highlighted && !v.building ? <circle r={HEX.SIZE*.1} fill="#fff6d8" stroke="#275849" strokeWidth={1.5} pointerEvents="none" /> : null}
      {/* Transparent, enlarged hit target — always on top for reliable tap */}
      <circle r={r} fill="transparent" pointerEvents="all" />
    </g>
  );
});

const EdgeHit = memo(function EdgeHit({ eKey, occupied, highlighted, onClick }) {
  const parsed = parseEdgeKey(eKey);
  if (!parsed) return null;
  const { a, b } = edgeEndpoints(parsed.q, parsed.r, parsed.dir, HEX.SIZE);
  return (
    <g data-edge={eKey} onClick={() => onClick(eKey)} style={{ cursor: occupied ? 'default' : 'pointer' }}>
      {highlighted ? (
        <line
          x1={a.x}
          y1={a.y}
          x2={b.x}
          y2={b.y}
          stroke="#fff0b4"
          strokeWidth={5}
          strokeOpacity={0.95}
          strokeLinecap="round"
          strokeDasharray="4 3"
          vectorEffect="non-scaling-stroke"
        />
      ) : null}
      <line
        x1={a.x}
        y1={a.y}
        x2={b.x}
        y2={b.y}
        stroke="transparent"
        pointerEvents="stroke"
        strokeWidth={HEX.SIZE * 0.28}
        strokeLinecap="round"
      />
    </g>
  );
});

// ---------- Hex tile ---------------------------------------------------------

const HexTile = memo(function HexTile({ hex, hKey, highlighted, isRobber, onClick }) {
  const points = hexPolygonPoints(hex.q, hex.r, HEX.SIZE);
  const handleClick = onClick ? () => onClick(hKey, hex) : undefined;
  const center = hexToPixel(hex.q, hex.r, HEX.SIZE);

  return (
    <g data-hex={hKey} onClick={handleClick} style={{ cursor: onClick ? 'pointer' : 'default' }}>
      {/* Original animated terrain, clipped to the pointy-top hex. */}
      <TerrainTile terrain={hex.terrain} cx={center.x} cy={center.y} />
      {/* Cream border outlining the hex so adjacent tiles read as distinct. */}
      <polygon
        points={points}
        fill="none"
        stroke="#f4e6c5"
        strokeWidth={highlighted ? 4 : 1.3}
        vectorEffect="non-scaling-stroke"
        pointerEvents="none"
      />
      {highlighted ? (
        <polygon
          points={points}
          fill="none"
          stroke="#154212"
          strokeWidth={3}
          strokeDasharray="4 3"
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />
      ) : null}
    </g>
  );
});

// ---------- Number token ----------------------------------------------------

const NumberToken = memo(function NumberToken({ hex, rolled, blocked }) {
  const c = hexToPixel(hex.q, hex.r, HEX.SIZE);
  const n = hex.number;
  const isHot = n === 6 || n === 8;
  const dots = dotsForNumber(n);
  return (
    <g transform={`translate(${c.x} ${c.y})`} data-roll-match={rolled?n:undefined} data-roll-blocked={rolled&&blocked?true:undefined}>
      {rolled ? <g className="li-current-roll-ring" pointerEvents="none">
        <circle r={HEX.SIZE*.375} fill="none" stroke="#193b38" strokeWidth="5" vectorEffect="non-scaling-stroke"/>
        <circle r={HEX.SIZE*.375} fill="none" stroke={blocked?'#eee4be':'#ffe16c'} strokeWidth="3" strokeDasharray={blocked?'3 3':undefined} vectorEffect="non-scaling-stroke"/>
      </g> : null}
      <circle cy={HEX.SIZE*.028} cx={HEX.SIZE*.022} r={HEX.SIZE*.31} fill="#233a32" opacity=".37"/>
      <circle r={HEX.SIZE * 0.30} fill="url(#li-token-ivory)" stroke="#82663e" strokeOpacity=".72" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      <circle r={HEX.SIZE*.266} fill="none" stroke="#fffcee" strokeOpacity=".77" strokeWidth=".8" vectorEffect="non-scaling-stroke"/>
      <text
        textAnchor="middle"
        dominantBaseline="central"
        fontFamily='"Manrope Variable", Manrope, system-ui, sans-serif'
        fontWeight={800}
        fontSize={HEX.SIZE * 0.34}
        fill={isHot ? '#9c4323' : '#1a1c18'}
        y={-HEX.SIZE * 0.06}
      >
        {n}
      </text>
      <g transform={`translate(0 ${HEX.SIZE * 0.16})`}>
        {Array.from({ length: dots }, (_, i) => (
          <circle
            key={i}
            cx={(i - (dots - 1) / 2) * HEX.SIZE * 0.07}
            cy={0}
            r={HEX.SIZE * 0.025}
            fill={isHot ? '#9c4323' : '#1a1c18'}
          />
        ))}
      </g>
    </g>
  );
});

/**
 * Standard Catan probability dot count:
 *   2,12 → 1  |  3,11 → 2  |  4,10 → 3  |  5,9 → 4  |  6,8 → 5
 */
function dotsForNumber(n) {
  const map = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };
  return map[n] ?? 0;
}

// ---------- Robber ----------------------------------------------------------

// ---------- Port marker -----------------------------------------------
// Each port has two vertex keys. We draw a small rounded badge at the
// midpoint, shifted outward along the vector from the hexes' center so
// the marker sits on the water side of the board edge.

const PORT_BADGE = {
  GENERIC: { ratio: '3:1', Icon: Icons.Anchor, color:'#527b86' },
  BRICK:   { ratio: '2:1', Icon: ResourceIcons.brick, color:'#b55738' },
  LUMBER:  { ratio: '2:1', Icon: ResourceIcons.lumber, color:'#34704a' },
  WOOL:    { ratio: '2:1', Icon: ResourceIcons.wool, color:'#849e64' },
  GRAIN:   { ratio: '2:1', Icon: ResourceIcons.grain, color:'#bd892a' },
  ORE:     { ratio: '2:1', Icon: ResourceIcons.ore, color:'#587587' },
};

// A plank gangway in port-local coordinates. Both shoreline connections
// remain on the canonical engine vertices. The extra quay of the 3:1 port
// points seawards, not at a third buildable location.
function DockWalkway({x1,y1,x2,y2,width=11,role='shore'}){
  const dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy),angle=Math.atan2(dy,dx)*180/Math.PI;
  const count=Math.max(2,Math.round(len/4));
  return <g data-dock-walkway={role} transform={`translate(${x1} ${y1}) rotate(${angle})`}>
    <rect x="-1" y={-width/2+2.5} width={len+2} height={width+3} rx="2" fill="#183c45" opacity=".65"/>
    <rect x="-1" y={-width/2} width={len+2} height={width} rx="1.5" fill="#9b633d" stroke="#60452f" strokeWidth="1.2"/>
    {Array.from({length:count},(_,i)=><rect key={i} x={i*len/count+.25} y={-width/2+1} width={len/count-.5} height={width-2} rx=".5" fill={i%3===0?'#c9945c':i%3===1?'#e2b97e':'#d2a56c'} stroke="#8b5d3c" strokeWidth=".35"/>)}
    <path d={`M0 ${-width/2+1}H${len} M0 ${width/2-1}H${len}`} stroke="#f4d19e" strokeWidth="1"/>
    {[0,len/2,len].map((x,i)=><g key={i}>{[-1,1].map(sign=><g key={sign}>
      <circle cx={x} cy={sign*width/2} r="2.1" fill="#6f482e" stroke="#49392a" strokeWidth=".7"/>
      <circle cx={x-.25} cy={sign*width/2-.4} r="1.15" fill="#e9c28a"/>
    </g>)}</g>)}
  </g>;
}
function DockPlatform({wide}){
  const w=wide?55:36,h=wide?15:11;
  return <g transform="translate(0 23)">
    <rect x={-w/2-1} y={-h/2+3} width={w+2} height={h+3} rx="2" fill="#153844" opacity=".65"/>
    <rect x={-w/2} y={-h/2} width={w} height={h} rx="1.5" fill="#bb8650" stroke="#64462f" strokeWidth="1.4"/>
    {Array.from({length:Math.floor(w/4)},(_,i)=><path key={i} d={`M${-w/2+3+i*4} ${-h/2}v${h}`} stroke="#815735" strokeWidth=".65"/>)}
    <path d={`M${-w/2+1} ${-h/2+1}h${w-2}`} stroke="#f4d9a4" strokeWidth="1.3"/>
    {[-1,1].map(sign=><g key={sign}><rect x={sign*w/2-2} y={-h/2-1} width="4" height={h+2} rx="1.3" fill="#6c472b" stroke="#513823" strokeWidth=".75"/><circle cx={sign*w/2} cy={-h/2} r="1.5" fill="#f1ca91"/></g>)}
  </g>;
}
// Neutral trading buildings stand on their own sea platforms, distinct from
// faction-coloured houses on land. The exchange sign is part of the facade.
function PortHouse({wide,Icon,ratio,color}){
  const photo=wide?PROP_PHOTOS.fortLarge:PROP_PHOTOS.fortSmall;
  const ready=useArtAsset(photo);
  return <g data-port-building={wide?'fort':'mini-fort'} strokeLinejoin="round" strokeLinecap="round" transform={wide?undefined:"scale(.82)"}>
    <g data-water-reflection="harbor" fill="url(#li-port-reflection)" opacity=".82">
      <path d="M-47 25Q-4 23 46 25L43 28Q3 29-43 28ZM-43 30L37 30 30 33-35 34ZM-34 36L24 36 16 39-26 39ZM-20 42L10 42 7 45-14 45Z"/>
    </g>
    <ellipse cx="3" cy="21" rx="47" ry="10" fill="#153c51" opacity=".48"/>
    <path d="M-42 14L-32 6H40L49 20 36 27H-38Z" fill="#a69778" stroke="#594a38" strokeWidth="1.3"/>
    {ready?<image data-port-photo={wide?'fort':'mini-fort'} href={photo} x="-49" y="-61" width="98" height="98" preserveAspectRatio="xMidYMid meet" pointerEvents="none"/>:<g>
      {/* Limestone fort wall, two or three towers and a crenellated parapet. */}
      <path d="M-38-13L-29-21H36L43-12V19L35 24H-38Z" fill="#a58e6c" stroke="#67543d" strokeWidth="1.2"/>
      <path d="M-31-14H35V19H-31Z" fill="url(#li-fort-stone)" stroke="#695940" strokeWidth="1"/>
      <path d="M-31-9H35M-31-2H35M-31 5H35M-31 12H35M-23-14v5M-8-14v5M7-14v5M22-14v5M-16-9v7M0-9v7M16-9v7M-23-2v7M-8-2v7M7-2v7M22-2v7" stroke="#977d57" strokeWidth=".6" opacity=".47" fill="none"/>
      <path d="M-36-16v-8h8v5h7v-5h8v5h7v-5h8v5h7v-5h8v5h7v-5h9v8Z" fill="#efe0bc" stroke="#776044" strokeWidth="1.1"/>
      {wide&&<g data-port-tower="keep">
        <path d="M-12-25H12V19H-12Z" fill="#d5be96" stroke="#6d5c45" strokeWidth="1.1"/>
        <path d="M5-25H12V19H5Z" fill="#a9916d"/>
        <path d="M-14-25v-9h6v4h5v-4h6v4h5v-4h6v9Z" fill="#f1dfb8" stroke="#6d5c45" strokeWidth="1.1"/>
        <path d="M-2-24h4v8h-4Z" fill="#48605e"/>
        <path d="M-12-13H12M-12-6H12" stroke="#8d7758" strokeWidth=".65" opacity=".65"/>
      </g>}
      {[-34,34].map((x,i)=><g key={i} data-port-tower="side" transform={`translate(${x} 0)`}>
        <path d="M-8-14H8V20H-8Z" fill="url(#li-fort-stone)" stroke="#6d5c45" strokeWidth="1"/>
        <path d="M3-14H8V20H3Z" fill="#ab946c"/>
        <path d="M-10-14v-10h5v4h4v-4h4v4h4v-4h4v10Z" fill="#e8d5ae" stroke="#6d5c45" strokeWidth="1"/>
        <path d="M-2-11h4v7h-4Z" fill="#48605e"/>
        <path d="M-8-3H8M-8 4H8M-8 12H8M-3-3V4M3 4V12M-3 12V20" stroke="#8d7758" strokeWidth=".6" opacity=".6"/>
      </g>)}
      <g transform={wide?"translate(0 -10)":undefined}>
        <path d="M0-24v-13" stroke="#654f35" strokeWidth="1.6"/>
        <path d="M0-37L15-33 0-29Z" fill={wide?"#527b86":color} stroke="#2d555f" strokeWidth=".8"/>
        <path d="M0-36l7 3-7 3" fill="#e6c46e"/>
        <circle cx="0" cy="-37" r="1.15" fill="#f7d685"/>
      </g>
    </g>}
    {/* A recessed, enamel resource sign on the actual wall. */
    }
    <g data-port-sign={ratio} transform="translate(0 4)">
      <rect x="-30" y="-11" width="60" height="25" rx="3" fill="#8f7754" stroke="#5e513b" strokeWidth=".8"/>
      <rect x="-28.5" y="-10.5" width="57" height="23" rx="3" fill="#fff4d8" stroke={color} strokeWidth="1.6"/>
      <Icon size={22} x={-27} y={-10}/>
      <text x="12" y="1" dominantBaseline="central" textAnchor="middle" fontFamily="Manrope,system-ui,sans-serif" fontSize="16.5" fontWeight="900" fill="#25434a">{ratio}</text>
    </g>
  </g>;
}
// A merchant vessel with a raised mainsail, cargo deck and a foamy wake.
// Its travel path is along the port's outward sea normal, never across land.
function TradeShip({wide,color,id}){
  const photo=PROP_PHOTOS.ship,ready=useArtAsset(photo);
  return <g data-port-voyage={id} transform={`translate(${wide?46:39} ${wide?57:43})`} pointerEvents="none">
    <g className="li-trade-ship">
      <g transform={wide?'scale(1.1)':'scale(.94)'}>
        <g className="li-trade-wake" fill="none" strokeLinecap="round">
          <path d="M-4-12Q-7-21-13-32M4-12Q7-21 13-32" stroke="#cee9d9" strokeWidth="1.3" opacity=".8"/>
          <path d="M-3-17Q-6-26-7-39M3-17Q6-26 7-39" stroke="#e6f7ee" strokeWidth=".8" opacity=".48"/>
          <path d="M0-16Q2-23-1-35" stroke="#b4d9da" strokeWidth="1" opacity=".6"/>
        </g>
        <ellipse cx="1" cy="1" rx="10" ry="19" fill="#112e41" opacity=".5"/>
        {ready?<image data-ship-photo="true" href={photo} x="-24" y="-29" width="48" height="48" preserveAspectRatio="xMidYMid meet"/>:<>
        <path d="M0 20Q-10 11-9 2L-8-12Q0-17 8-12L9 2Q10 11 0 20Z" fill="#69472f" stroke="#41372a" strokeWidth="1.2"/>
        <path d="M0 16Q-7 10-6.5 1L-6-10Q0-13 6-10L6.5 1Q7 10 0 16Z" fill="#d8b47b" stroke="#9a653c" strokeWidth=".8"/>
        <path d="M-6-6H6M-7 5H7" stroke="#9c6c42" strokeWidth="1"/>
        <rect x="-4.5" y="-10" width="9" height="6" rx="1" fill={color} stroke="#4a3e31" strokeWidth=".8"/>
        <path d="M0-7V14M0-5l-13 12L0 11Z" fill="#f8e9b9" stroke="#735c39" strokeWidth=".9"/>
        <path d="M0-5l10 11L0 11Z" fill="#fff4d5" stroke="#735c39" strokeWidth=".85"/>
        <path d="M0-7v-7l7 2-7 2" stroke="#6b5037" strokeWidth=".85" fill={color}/>
        <path d="M0 16v4" stroke="#d9b984" strokeWidth="1"/>
        </>}
      </g>
    </g>
  </g>;
}
const PortMarker = memo(function PortMarker({ port, voyages=[] }) {
  const a = parseVertexKey(port.vertices[0]);
  const b = parseVertexKey(port.vertices[1]);
  if (!a || !b) return null;
  const pa = vertexPixel(a.q, a.r, a.dir, HEX.SIZE);
  const pb = vertexPixel(b.q, b.r, b.dir, HEX.SIZE);
  const mid = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
  const dx=pb.x-pa.x,dy=pb.y-pa.y,edgeLen=Math.hypot(dx,dy)||1;
  const ux=dx/edgeLen,uy=dy/edgeLen;
  let nx=uy,ny=-ux;
  if(nx*mid.x+ny*mid.y<0){nx=-nx;ny=-ny;}
  const {ratio,Icon,color}=PORT_BADGE[port.type]??PORT_BADGE.GENERIC;
  const wide=ratio==='3:1', half=edgeLen/2, end=wide?21:14;
  // Upright, readable trading sign; separate from the rotated port artwork.
  const signOffset=wide?70:57;
  const px=mid.x+nx*signOffset,py=mid.y+ny*signOffset;
  return (
    <g data-port={port.type} data-port-size={wide?'large':'small'} aria-hidden="true" pointerEvents="none">
      <g transform={`matrix(${ux} ${uy} ${nx} ${ny} ${mid.x} ${mid.y})`}>
        <DockWalkway x1={-half} y1={0} x2={-end} y2={23} width={wide?13:10}/>
        <DockWalkway x1={half} y1={0} x2={end} y2={23} width={wide?13:10}/>
        {wide?<DockWalkway x1={0} y1={23} x2={0} y2={60} width={14} role="quay"/>:
          <g transform="translate(0 17)"><DockPlatform wide={false}/></g>}
        <DockPlatform wide={wide}/>
        {voyages.map(v=><TradeShip key={v.id} id={v.id} wide={wide} color={color}/>)}
      </g>
      <g transform={`translate(${px} ${py})`}>
        <PortHouse wide={wide} Icon={Icon} ratio={ratio} color={color}/>
      </g>
    </g>
  );
});

// A miniature forest outlaw rather than a generic black pawn. This original
// vector art stays sharp when zooming; the number token remains readable.
const Robber = memo(function Robber({ hex }) {
  const photo=PROP_PHOTOS.bandit,ready=useArtAsset(photo);
  const c = hexToPixel(hex.q, hex.r, HEX.SIZE);
  return (
    <g data-robber="outlaw" data-robber-hex={`${hex.q},${hex.r}`}
       transform={`translate(${c.x + HEX.SIZE * .51} ${c.y + HEX.SIZE * .38})`}
       pointerEvents="none" strokeLinejoin="round" strokeLinecap="round">
      <ellipse cx="1" cy="11" rx="15.5" ry="6" fill="#253d36" opacity=".42"/>
      <ellipse cx="0" cy="8" rx="15" ry="5.5" fill="#e8c684" stroke="#563c2d" strokeWidth="1.3"/>
      {ready?<image data-robber-photo="true" href={photo} x="-24" y="-40" width="48" height="48" preserveAspectRatio="xMidYMid meet"/>:<>
      {/* Two boots and an asymmetrical evergreen travelling cloak. */}
      <path d="M-8 4l-1 7h8l2-7M4 4l1 7h8l-3-7" fill="#634735" stroke="#332d27" strokeWidth="1.2"/>
      <path d="M-7-17Q-13-13-14-4L-16 5Q-6 12 14 6L12-9 7-17Z" fill="#246358" stroke="#203d35" strokeWidth="1.5"/>
      <path d="M-6-14L-10 7 0 8 3-9 8 7 13 6 7-14Z" fill="#398b77"/>
      <path d="M-13-1Q-3 5 7 1M-11 3L-6 7M8-9l3 12" fill="none" stroke="#18493f" strokeWidth="1" opacity=".75"/>
      {/* Burgundy hood, lit fold and a warm-toned face with a cloth mask. */}
      <path d="M-12-15Q-13-26-4-30Q0-34 5-29Q13-25 12-16L7-11-7-11Z" fill="#983f31" stroke="#56332d" strokeWidth="1.5"/>
      <path d="M-10-17Q-10-27-2-29L2-31-2-23-5-13Z" fill="#c46b42"/>
      <path d="M-7-20Q-2-25 6-20L7-15Q2-10-5-14Z" fill="#e9ba84" stroke="#653d2d" strokeWidth=".9"/>
      <path d="M-7-16Q0-12 7-16L6-11Q0-7-6-12Z" fill="#3d4b46" stroke="#312e28" strokeWidth=".8"/>
      <path d="M-4-19l2 1M3-18l2-1" stroke="#2e2825" strokeWidth="1.4"/>
      <path d="M-7-12Q0-8 7-12L8-8 0-5-8-9Z" fill="#c26842" stroke="#5e3d2d" strokeWidth=".8"/>
      <path d="M-12-2Q0 2 10-3L10 1Q0 5-12 1Z" fill="#725033" stroke="#3e3828" strokeWidth=".8"/>
      <rect x="-2.5" y="-1.8" width="5.5" height="4.5" rx="1" fill="#e4ad50" stroke="#704f2d" strokeWidth=".8"/>
      {/* A pouch slung over one shoulder: recognizable even in overview. */}
      <path d="M-5-10L8 1" stroke="#c99b5a" strokeWidth="2.6"/>
      <path d="M6-1q6-2 9 2l-1 6q-4 3-8 0Z" fill="#ca9350" stroke="#67442b" strokeWidth="1.1"/>
      <path d="M6 1q4 2 9 0" stroke="#f3cd7c" strokeWidth="1.1"/>
      </>}
    </g>
  );
});

// ---------- Road ------------------------------------------------------------

// Shared renderers for real and provisional pieces. Every stone and roof
// is vector artwork, not a bitmap: details grow naturally with map zoom.
// Draw each faction's road network as unified nested strokes. Junctions
// share the same pavement and curbs, so adjoining tiles do not have two
// individually outlined endcaps. Canonical vertex coordinates make aliases
// of the same physical corner join correctly.
function ConnectedRoadBeds({roads,colorOf}){
  const factions=new Map();
  for(const [key,edge] of roads){
    const parsed=parseEdgeKey(key);
    if(!parsed)continue;
    const seat=colorOf(edge.owner);
    if(!factions.has(seat))factions.set(seat,{segments:[],vertices:new Map()});
    const group=factions.get(seat);
    const {a,b}=edgeEndpoints(parsed.q,parsed.r,parsed.dir,HEX.SIZE);
    group.segments.push(`M${a.x.toFixed(3)} ${a.y.toFixed(3)}L${b.x.toFixed(3)} ${b.y.toFixed(3)}`);
    for(const pt of [a,b]){
      const vertex=`${Math.round(pt.x*100)},${Math.round(pt.y*100)}`;
      const old=group.vertices.get(vertex);
      group.vertices.set(vertex,{...pt,count:(old?.count??0)+1});
    }
  }
  return <g pointerEvents="none">
    {[...factions.entries()].map(([seat,{segments,vertices}])=>{
      const d=segments.join(' '),color=FACTION_COLORS[seat??0];
      return <g key={seat} data-road-network={seat} fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={d} transform="translate(0 2)" stroke="#263d37" strokeWidth="20" opacity=".36"/>
        <path d={d} stroke="#534b38" strokeWidth="19.5"/>
        <path d={d} stroke="#f7ecd1" strokeWidth="17.5"/>
        <path d={d} stroke={color} strokeWidth="14.8"/>
        <path d={d} stroke="#94826a" strokeWidth="9.4"/>
        {[...vertices.entries()].filter(([,p])=>p.count>1).map(([vertex,p])=><g key={vertex} data-road-junction={p.count} transform={`translate(${p.x} ${p.y})`}>
          <circle r="4.4" fill="#94826a"/>
          <path d="M-4-1L-1-3.7 2-2.5 1 0-3 1Z" fill="#e9d8b6" stroke="#83715a" strokeWidth=".35"/>
          <path d="M2-2.5L4-.3 3 2.8 0 2.2 1 0Z" fill="#c9b38f" stroke="#83715a" strokeWidth=".35"/>
          <path d="M-3 1L1 0 0 2.2-2 3.5-4 2Z" fill="#d8c5a1" stroke="#83715a" strokeWidth=".35"/>
        </g>)}
      </g>;
    })}
  </g>;
}
function StoneRoad({eKey,ownerIndex,ghost=false,build=false}){
  const parsed=parseEdgeKey(eKey);
  if(!parsed)return null;
  const {a,b}=edgeEndpoints(parsed.q,parsed.r,parsed.dir,HEX.SIZE);
  const len=Math.hypot(b.x-a.x,b.y-a.y), angle=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;
  const color=FACTION_COLORS[ownerIndex??0];
  const stones=['#e9d8b6','#c9b38f','#d8c5a1','#bba985','#efe3c9'];
  const count=Math.floor(len/8);
  const step=(len-8)/count;
  return <g data-road={ghost?'ghost':'built'} data-placement-preview={ghost?"road":undefined} data-selected-key={ghost?eKey:undefined} pointerEvents="none" opacity="1" transform={`translate(${a.x} ${a.y}) rotate(${angle})`}>
    {ghost&&<g>
      <rect x="-5" y="-11" width={len+10} height="22" rx="9" fill="none" stroke="#142b35" strokeWidth="6" vectorEffect="non-scaling-stroke"/>
      <rect x="-5" y="-11" width={len+10} height="22" rx="9" fill="none" stroke="#ffdc46" strokeWidth="3.5" vectorEffect="non-scaling-stroke"/>
    </g>}
    {/* Built beds are unified above; the provisional road has its own bed. */}
    {ghost&&<g><rect x="-3" y="-7.5" width={len+6} height="19" rx="8" fill="#263d37" opacity=".36"/>
    <rect x="-3" y="-9" width={len+6} height="18" rx="7.5" fill="#f7ecd1" stroke="#534b38" strokeWidth="1.1"/>
    <rect x="-1.5" y="-7.8" width={len+3} height="15.6" rx="6" fill={color}/>
    <rect x=".5" y="-4.7" width={len-1} height="9.4" rx="3" fill="#94826a"/></g>}
    {build&&<g className="li-road-work" data-construction="road"><path d={`M3 0H${len-3}`} stroke="#ccb48b" strokeWidth="10" strokeLinecap="round"/><circle cx={len-4} r="4" fill="#f8e4b9"/></g>}
    <g className={build?'li-road-stones':undefined}>{Array.from({length:count},(_,i)=>{
      const x=4+i*step, w=step-.6;
      return <g key={i}>
        <rect x={x} y="-4.4" width={w} height="4.1" rx="1.1" fill={stones[i%stones.length]} stroke="#83715a" strokeWidth=".35"/>
        <rect x={x+(i%2 ? .2 : 0)} y=".15" width={w-.2} height="4.1" rx="1" fill={stones[(i+2)%stones.length]} stroke="#83715a" strokeWidth=".35"/>
        <path d={`M${x+1} -3.9h${Math.max(1,w-2)}`} stroke="#fff5db" strokeWidth=".45" opacity=".7"/>
      </g>;
    })}
    </g>
    {ghost&&<path d={`M4 -6H${len-4} M4 6H${len-4}`} stroke="#fff6da" strokeOpacity=".45" strokeWidth=".7" strokeLinecap="round"/>}
    {ghost&&<g transform={`translate(${len/2} 0) rotate(${-angle})`}><SelectionBadge x={0} y={0} kind="road"/></g>}
  </g>;
}
const Road=memo(function Road(props){return <StoneRoad {...props}/>;});
const GhostRoad=memo(function GhostRoad(props){return <StoneRoad {...props} ghost/>;});

// Isometric masonry buildings, roofs painted in the owner's faction. Larger
// silhouettes and cream foundation make buildings readable at overview scale.
function Cottage({color,transform}){
  return <g data-cottage="hex-house" transform={transform} strokeLinejoin="round" strokeLinecap="round">
    {/* Hexagonal footprint and three visible limestone walls. The doorway
        faces the viewer; short chamfered walls align the three approach roads. */}
    <path d="M-17-11L-10-3H10L17-11V0L10 10H-10L-17 0Z" fill="#d8c09a" stroke="#674e37" strokeWidth="1"/>
    <path d="M-17-11L-10-3V10L-17 0Z" fill="#ddc8a8" stroke="#674e37" strokeWidth=".8"/>
    <path d="M10-3L17-11V0L10 10Z" fill="#bba17f" stroke="#674e37" strokeWidth=".8"/>
    <path d="M-10-3H10V10H-10Z" fill="url(#li-fort-stone)" stroke="#674e37" strokeWidth=".9"/>
    <path d="M-10-3L0-19 10-3Z" fill="#f5e2bc" stroke="#674e37" strokeWidth=".8"/>
    {/* A true gabled roof: rear ridge, front gable, two broad tiled slopes. */}
    <path d="M0-30L-20-14 -12-3 0-19Z" fill={color} stroke="#403d30" strokeWidth="1.15"/>
    <path d="M0-30L20-14 12-3 0-19Z" fill={color} stroke="#403d30" strokeWidth="1.15"/>
    <path d="M0-30L-20-14 -12-3 0-19Z" fill="#fff0d3" opacity=".23"/>
    <path d="M0-30L20-14 12-3 0-19Z" fill="#211f21" opacity=".17"/>
    <path d="M0-30V-19M-20-14L-12-3 0-19 12-3 20-14" fill="none" stroke="#4c4331" strokeWidth="1.1"/>
    <path d="M-4-27L-17-12M-8-24L-14-8M4-27L17-12M8-24L14-8" stroke="#fff4d6" opacity=".4" strokeWidth=".62"/>
    <path d="M-9-4L0-17 9-4" fill="none" stroke="#bca47d" strokeWidth="1"/>
    <circle cx="0" cy="-9" r="2" fill="#58767a" stroke="#795d40" strokeWidth=".7"/>
    <path d="M-3.3 10V3Q0-.5 3.3 3V10Z" fill="#795438" stroke="#634833" strokeWidth=".8"/>
    <circle cx="1.7" cy="6" r=".6" fill="#eed18b"/>
    <rect x="-8.7" y="1.1" width="4.3" height="4.6" rx=".6" fill="#53737a" stroke="#775c43" strokeWidth=".65"/>
    <rect x="4.4" y="1.1" width="4.3" height="4.6" rx=".6" fill="#53737a" stroke="#775c43" strokeWidth=".65"/>
    <path d="M-6.55 1.4v4M6.55 1.4v4" stroke="#f7e6bc" strokeWidth=".65"/>
    <path d="M-15-4l3 3v4l-3-3zM12-1l3-3v4l-3 3z" fill="#53737a" stroke="#775c43" strokeWidth=".55"/>
    <path d="M-10 7h6M4 7h6M-17-1l7 6M10 5l7-6M-10-.2h6M4-.2h6M-9 7v3M7 7v3M-5.1-4v4M5.1-4v4" stroke="#9b805b" strokeWidth=".55" opacity=".58"/>
    <path d="M-6.55 1.4v4M6.55 1.4v4" stroke="#fff4ca" strokeWidth=".55" opacity=".7"/>
  </g>;
}
function TownTower({color}){
  return <g strokeLinejoin="round" strokeLinecap="round">
    <path d="M-9-14L0-9 0 12-9 7Z" fill="#ead4ae" stroke="#594534" strokeWidth="1.1"/>
    <path d="M0-9L12-14V8L0 12Z" fill="#bfa27d" stroke="#594534" strokeWidth="1.1"/>
    <path d="M-11-14L1-29 14-14 1-8Z" fill={color} stroke="#473f31" strokeWidth="1.2"/>
    <path d="M1-29L14-14 1-8Z" fill="#fff4d8" opacity=".22"/>
    <path d="M-3-18L1-29 14-14" fill="none" stroke="#fff0d1" strokeOpacity=".6" strokeWidth=".9"/>
    <path d="M1-29v-7l9 2-9 3" stroke="#473f31" strokeWidth=".9" fill={color}/>
    <path d="M2 6v-6q3-4 5-2v6" fill="#594534"/>
    <path d="M3-7l4-1v4l-4 1zM-7-7l4 2v4l-4-2z" stroke="#594534" strokeWidth=".5" fill="#526f78"/>
    <path d="M-9-2L0 3l12-4M-9 3l9 5 12-4" stroke="#806749" strokeWidth=".6" opacity=".4" fill="none"/>
  </g>;
}
function BuildingArt({vKey,kind,ownerIndex,ghost=false,build=false}){
  const city=kind==='city',seat=ownerIndex??0;
  const photo=(city?PROP_PHOTOS.cities:PROP_PHOTOS.cottages)[seat];
  const ready=useArtAsset(photo);
  const parsed=parseVertexKey(vKey);
  if(!parsed)return null;
  const {x,y}=vertexPixel(parsed.q,parsed.r,parsed.dir,HEX.SIZE);
  const color=FACTION_COLORS[seat];
  return <g data-building={kind} data-ghost={ghost?'true':undefined} data-placement-preview={ghost?kind:undefined} data-selected-key={ghost?vKey:undefined} pointerEvents="none" opacity="1" transform={`translate(${x} ${y})`}>
    {ghost&&<g>
      <ellipse cx="0" cy="-5" rx={city?28:25} ry={city?34:28} fill="#ffdf62" fillOpacity=".27" stroke="#142b35" strokeWidth="6" vectorEffect="non-scaling-stroke"/>
      <ellipse cx="0" cy="-5" rx={city?28:25} ry={city?34:28} fill="none" stroke="#ffdc46" strokeWidth="3.5" vectorEffect="non-scaling-stroke"/>
    </g>}
    {build&&<g data-construction={kind} className="li-construction-dust" fill="#e9d8ac">
      {[-19,-10,0,10,19].map((x,i)=><circle key={x} cx={x} cy={i%2?5:9} r={4+i%3} style={{animationDelay:`${i*.05}s`}}/>)}
    </g>}
    <g data-building-foundation="hex" transform={city?"scale(1.22 1.12)":undefined}>
      <path d="M-11-10H11L21 0 11 11H-11L-21 0Z" transform="translate(1 5)" fill="#243d35" opacity=".42"/>
      <path d="M-11-10H11L21 0V4L11 15H-11L-21 4V0Z" fill="#ab9777" stroke="#645642" strokeWidth="1"/>
      <path d="M-11-10H11L21 0 11 11H-11L-21 0Z" fill="#e8dec2" stroke={color} strokeWidth="2.4"/>
    </g>
    <g className={build?'li-build-rise':undefined}>{ready?<image data-building-photo={kind} data-owner-color={seat} href={photo} x={city?-33:-25} y={city?-53:-38} width={city?66:50} height={city?66:50} preserveAspectRatio="xMidYMid meet"/>:city?<><Cottage color={color} transform="translate(9 0) scale(.78)"/><TownTower color={color}/><Cottage color={color} transform="translate(-9 5) scale(.7)"/></>:<Cottage color={color} transform="translate(0 0)"/>}
    </g>
    {ghost&&<SelectionBadge x={0} y={ready?(city?-56:-43):(city?-39:-36)} kind={kind}/>}
  </g>;
}
// A solid, high-contrast map pin distinguishes a selected piece from
// the unselected gold hints. Symbols correspond to the confirmation strip.
function SelectionBadge({x,y,kind}){
  return <g transform={`translate(${x} ${y})`} data-selection-badge={kind}>
    <circle r="11" fill="#ffdd48" stroke="#142b35" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
    <path d="M-5 0l3 4 7 -8" fill="none" stroke="#142b35" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
  </g>;
}
const Building=memo(function Building({vKey,v,colorIndex,build}){return <BuildingArt vKey={vKey} kind={v.building} ownerIndex={colorIndex??v.owner} build={build}/>;});
const GhostBuilding=memo(function GhostBuilding({vKey,kind,ownerIndex}){return <BuildingArt vKey={vKey} kind={kind} ownerIndex={ownerIndex} ghost/>;});

// The resource token follows a short arc from the producing field to the
// actual receiving settlement. One bundle badge reflects the exact payout.
function ResourceFlight({flight,hex,index}){
  const v=parseVertexKey(flight.vKey), Icon=ResourceIcons[flight.resource];
  if(!v||!hex||!Icon)return null;
  const start=hexToPixel(hex.q,hex.r,HEX.SIZE), end=vertexPixel(v.q,v.r,v.dir,HEX.SIZE);
  const dx=end.x-start.x,dy=end.y-start.y-14;
  return <g transform={`translate(${start.x} ${start.y})`} data-resource-flight={flight.resource} data-resource-destination={flight.vKey} data-resource-amount={flight.amount}>
    <g className="li-resource-flight" style={{'--dx':`${dx}px`,'--dy':`${dy}px`,'--mid-x':`${dx*.5}px`,'--mid-y':`${dy*.5-26}px`,animationDelay:`${1.92+(index%5)*.065}s`}}>
      <circle r="17" fill="#fff1d1" stroke="#9b7944" strokeWidth="1.6"/>
      <Icon size={24} x="-12" y="-12"/>
      {flight.amount>1&&<g transform="translate(13 -12)"><circle r="8" fill="#275b42" stroke="#f8ecd1"/><text y="3.6" textAnchor="middle" fill="#fff" fontSize="10" fontWeight="bold">{flight.amount}</text></g>}
    </g>
  </g>;
}

// ---------- Key parsing -----------------------------------------------------

/** `v_<q>_<r>_<dir>` → { q, r, dir } */
function parseVertexKey(k) {
  const m = /^v_(-?\d+)_(-?\d+)_(\d)$/.exec(k);
  if (!m) return null;
  return { q: +m[1], r: +m[2], dir: +m[3] };
}

/** `e_<q>_<r>_<dir>` → { q, r, dir } */
function parseEdgeKey(k) {
  const m = /^e_(-?\d+)_(-?\d+)_(\d)$/.exec(k);
  if (!m) return null;
  return { q: +m[1], r: +m[2], dir: +m[3] };
}

export default HexBoard;
