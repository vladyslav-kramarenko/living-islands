import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import {phrase,useLanguage,tr} from '../lib/i18n.jsx';
import {ResourceIcons} from './ui/icons';
import {NatureRules} from './landing/ExpansionChoice';
import {weatherForGame,WEATHER_CYCLE} from '../../../shared/nature-rules.js';
import {RESOURCE_LABELS} from '../lib/game-ui';

const weatherName=id=>({
  rain:phrase('Warm rain','Тёплый дождь','Теплий дощ'),
  breeze:phrase('Forest breeze','Лесной ветер','Лісовий вітер'),
  sun:phrase('Bright sunshine','Ясная погода','Ясна погода'),
  cool:phrase('Mountain air','Горная прохлада','Гірська прохолода'),
  dry:phrase('Dry spell','Сухая погода','Суха погода'),
})[id];
function WeatherMark({weather,size=22}){
  const Icon=ResourceIcons[weather.resource];
  return <><span aria-hidden="true" className="nature-weather-glyph">{weather.glyph}</span><span className="nature-bonus"><Icon size={size}/><strong>+1</strong></span></>;
}

export function NatureHUD({game}){
  useLanguage();
  const [open,setOpen]=useState(false);
  const weather=weatherForGame(game);
  useEffect(()=>{
    if(!open)return;
    const escape=e=>{if(e.key==='Escape')setOpen(false);};
    document.addEventListener('keydown',escape);
    return ()=>document.removeEventListener('keydown',escape);
  },[open]);
  if(!weather)return null;
  const title=phrase('Living Nature','Живая природа','Жива природа');
  const label=weatherName(weather.id)+' · +1 '+tr(RESOURCE_LABELS[weather.resource]);
  return <>
    <button type="button" className="nature-weather-chip" data-testid="nature-weather" data-weather={weather.id} data-round={weather.round} aria-label={title+': '+label} aria-expanded={open} onClick={()=>setOpen(true)} title={label}>
      <WeatherMark weather={weather}/>
    </button>
    {open&&createPortal(<div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/50 p-3" onClick={()=>setOpen(false)}>
      <section role="dialog" aria-modal="true" aria-label={title} className="flex max-h-[calc(100dvh-24px)] w-full max-w-sm flex-col gap-3 overflow-y-auto rounded-2xl bg-surface p-4 shadow-ambient" onClick={e=>e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2"><h2 className="text-lg font-extrabold">{title}</h2><button type="button" className="min-h-[44px] min-w-[44px] rounded-xl bg-surface-low text-xl" aria-label={phrase('Close','Закрыть','Закрити')} onClick={()=>setOpen(false)}>×</button></div>
        <div className="rounded-xl bg-surface-low p-3">
          <p className="text-xs font-semibold text-on-surface-variant">{phrase('Round','Круг','Коло')} {weather.round}</p>
          <div className="mt-1 flex items-center justify-between gap-2"><strong>{weatherName(weather.id)}</strong><span className="nature-weather-preview" aria-label={label}><WeatherMark weather={weather} size={30}/></span></div>
        </div>
        <div className="grid grid-cols-5 gap-1" aria-label={phrase('Weather cycle','Цикл погоды','Цикл погоди')}>
          {WEATHER_CYCLE.map(w=><div key={w.id} aria-label={weatherName(w.id)} title={weatherName(w.id)} data-active={w.id===weather.id} className="nature-cycle-item"><WeatherMark weather={w} size={19}/></div>)}
        </div>
        <p className="text-xs text-on-surface-variant">{phrase('Next round','В следующий круг','Наступне коло')}: <strong>{weatherName(weather.next.id)}</strong></p>
        <NatureRules/>
      </section>
    </div>,document.body)}
  </>;
}
