import { useRef, useSyncExternalStore } from 'react';
import translations from './translations.json';
const KEY='living-islands:language';
let language='en';
try { const stored=localStorage.getItem(KEY); if (['en','ru','uk'].includes(stored)) language=stored; } catch {}
document.documentElement.lang=language;
const listeners=new Set();
const subscribe=fn=>{ listeners.add(fn);return ()=>listeners.delete(fn); };
const snapshot=()=>language;
export const useLanguage=()=>useSyncExternalStore(subscribe,snapshot,snapshot);
export function setLanguage(next){
  if(!['en','ru','uk'].includes(next)||next===language)return;
  language=next;document.documentElement.lang=next;
  try{localStorage.setItem(KEY,next)}catch{}
  for(const fn of listeners)fn();
}
export const tr=(en)=>language==='en'?en:(translations[en]?.[language==='ru'?0:1]??en);
export const phrase=(en,ru,uk)=>language==='ru'?ru:language==='uk'?uk:en;
export function LanguageSwitch(){
  const value=useLanguage();
  const pointerSelection=useRef(false);
  return <label className="islands-language" title={phrase('Language','Язык','Мова')}>
    <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="1.8" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></svg>
    <select aria-label={phrase('Language','Язык','Мова')} value={value} onPointerDown={()=>{pointerSelection.current=true}} onKeyDown={()=>{pointerSelection.current=false}} onChange={e=>{setLanguage(e.currentTarget.value);if(pointerSelection.current)e.currentTarget.blur();pointerSelection.current=false}}><option value="en">EN</option><option value="ru">RU</option><option value="uk" lang="uk">UA</option></select>
  </label>
}
