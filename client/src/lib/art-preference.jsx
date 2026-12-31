import {useEffect,useSyncExternalStore} from 'react';
import {phrase,useLanguage} from './i18n.jsx';
import {TERRAIN_PHOTOS} from './realistic-art.js';
import {terrainArt,WIDTH,HEIGHT} from './living-terrain.js';
const KEY='islands-art-style-v1';
const VALID=new Set(['illustrated','realistic']);
const normalize=value=>VALID.has(value)?value:'realistic';
let style='realistic';
try{style=normalize(localStorage.getItem(KEY))}catch{}
const subscribers=new Set();
const subscribe=fn=>{subscribers.add(fn);return ()=>subscribers.delete(fn)};
const get=()=>style;
export const useArtStyle=()=>useSyncExternalStore(subscribe,get,get);
export function initArtStyle(){document.documentElement.dataset.islandsArt=style}
export function setArtStyle(value){
  const next=normalize(value);
  if(next===style)return;
  style=next;
  try{localStorage.setItem(KEY,next)}catch{}
  initArtStyle();
  subscribers.forEach(fn=>fn());
}
export function ArtPreference(){
  useLanguage();
  const value=useArtStyle();
  const options=[
    ['illustrated',phrase('Illustrated','Мультяшная','Мультяшна')],
    ['realistic',phrase('Realistic','Реалистичная','Реалістична')],
  ];
  const label=phrase('Art style','Стиль графики','Стиль графіки');
  return <section className="settings-art" role="group" aria-label={label}>
    <h3>{label}</h3>
    <div className="settings-art-options">
      {options.map(([id,name])=><button type="button" key={id} className="settings-art-option" aria-label={name} aria-pressed={value===id} onClick={()=>setArtStyle(id)}>
        <span className="settings-art-preview">
          {id==='realistic'?<img src={TERRAIN_PHOTOS.forest} alt="" loading="lazy"/>:
            <svg className="settings-art-illustration" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
              <g dangerouslySetInnerHTML={{__html:terrainArt('forest',42)}}/>
            </svg>}
          {value===id&&<span className="settings-art-check" aria-hidden="true">✓</span>}
        </span>
        <span className="settings-art-label">{name}</span>
      </button>)}
    </div>
  </section>;
}

// Preload each unique local image at most once, and only when selected.
// Pending and failed downloads leave the original SVG representation visible.
const assets=new Map();
const listeners=new Set();
const listen=fn=>{listeners.add(fn);return ()=>listeners.delete(fn)};
function preload(url){
  if(!url||assets.has(url)||typeof Image==='undefined')return;
  const image=new Image();
  assets.set(url,'loading');
  const finish=status=>{assets.set(url,status);listeners.forEach(fn=>fn())};
  image.onload=()=>finish('ready');
  image.onerror=()=>finish('failed');
  image.src=url;
}
export function useArtAsset(url){
  const realistic=useArtStyle()==='realistic';
  const status=useSyncExternalStore(listen,()=>assets.get(url)??'idle',()=> 'idle');
  useEffect(()=>{if(realistic)preload(url)},[realistic,url]);
  return realistic&&status==='ready';
}
