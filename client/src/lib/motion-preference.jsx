import {useState} from 'react';
import {phrase,useLanguage} from './i18n.jsx';

const KEY='islands-motion-v1';
const valid=new Set(['normal','fast','off']);
export function getMotionPreference(){
  try{
    const saved=localStorage.getItem(KEY);
    if(valid.has(saved))return saved;
  }catch{}
  return 'normal';
}
export function applyMotionPreference(value){
  const next=valid.has(value)?value:'normal';
  try{document.documentElement.dataset.islandsMotion=next;localStorage.setItem(KEY,next);}catch{}
  return next;
}
export function initMotionPreference(){
  // Do not persist the default; system reduced-motion is handled in CSS.
  document.documentElement.dataset.islandsMotion=getMotionPreference();
}
export function MotionPreference(){
  useLanguage();
  const [value,setValue]=useState(getMotionPreference);
  return <label className="flex flex-col gap-1 px-4 py-3 text-xs font-bold text-on-surface-variant">
    {phrase('Animations','Анимация','Анімація')}
    <select className="rounded-lg border border-outline-variant bg-surface p-2 text-sm text-on-surface" aria-label={phrase('Animation speed','Скорость анимаций','Швидкість анімацій')} value={value} onChange={e=>setValue(applyMotionPreference(e.target.value))}>
      <option value="normal">{phrase('Cinematic','Кинематографичная','Кінематографічна')}</option>
      <option value="fast">{phrase('Fast','Быстрая','Швидка')}</option>
      <option value="off">{phrase('Off','Без анимаций','Без анімацій')}</option>
    </select>
  </label>;
}
