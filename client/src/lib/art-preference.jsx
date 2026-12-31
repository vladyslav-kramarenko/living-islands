import {useEffect,useSyncExternalStore} from 'react';
import {phrase,useLanguage} from './i18n.jsx';
const KEY='islands-art-style-v1';
const VALID=new Set(['illustrated','realistic']);
const normalize=value=>VALID.has(value)?value:'illustrated';
let style='illustrated';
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
  return <label className="flex flex-col gap-1 px-4 py-3 text-xs font-bold text-on-surface-variant">
    {phrase('Art style','Стиль графики','Стиль графіки')}
    <select className="rounded-lg border border-outline-variant bg-surface p-2 text-sm text-on-surface" aria-label={phrase('Art style','Стиль графики','Стиль графіки')} value={value} onChange={e=>setArtStyle(e.currentTarget.value)}>
      <option value="illustrated">{phrase('Illustrated','Иллюстрации','Ілюстрації')}</option>
      <option value="realistic">{phrase('Realistic','Реалистичная','Реалістична')}</option>
    </select>
  </label>;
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
