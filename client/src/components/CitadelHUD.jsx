import {useState} from 'react';
import {createPortal} from 'react-dom';
import {phrase,useLanguage} from '../lib/i18n.jsx';
import {canDevelopCity,getVertexAdjacentHexes} from '../../../shared/gameLogic.js';
import {CITY_PROJECTS,RAID_LIMIT} from '../../../shared/citadel-rules.js';
import {isCitadel} from '../../../shared/expansion-rules.js';
import {ResourceIcons} from './ui/icons';
import {CitadelRules} from './landing/ExpansionChoice';
import {friendlyError} from '../lib/partykit-client';

const names=()=>({garrison:phrase('Garrison','Гарнизон','Гарнізон'),workshop:phrase('Workshop','Мастерская','Майстерня'),repair:phrase('Repair','Ремонт','Ремонт')});
export function CitadelHUD({game,playerId,client,locked=false}){
  useLanguage();
  const [open,setOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  if(!isCitadel(game))return null;
  const me=game.players.findIndex(p=>p.id===playerId);
  const cities=Object.entries(game.vertices??{}).filter(([,v])=>v.building==='city'&&v.owner===me);
  const marks=game.citadel?.marks??0,last=game.citadel?.lastRaid;
  const damaged=cities.filter(([,v])=>v.citadel?.damaged).length;
  const title=phrase('Citadel projects','Проекты цитадели','Проєкти цитаделі');
  const close=()=>{setOpen(false);setError('')};
  const build=async(key,project)=>{
    if(busy||locked||!client)return;
    setBusy(true);setError('');
    try{await client.call('developCity',{vertexKey:key,project});}
    catch(err){setError(friendlyError(err,phrase('Project unavailable','Проект недоступен','Проєкт недоступний')));}
    finally{setBusy(false)}
  };
  return <>
    <button type="button" aria-label={title} data-citadel-meter={marks} onClick={()=>setOpen(true)} className="flex min-h-[30px] w-full items-center justify-between gap-2 rounded-xl bg-surface-low px-3 py-1 text-xs text-on-surface">
      <span className="flex items-center gap-2 font-extrabold">
        <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="M12 2 21 6v7c0 4-5 7-9 9-4-2-9-5-9-9V6Z" fill="#d4b36f" stroke="#274a50" strokeWidth="1.8"/><path d="m8 12 3 3 5-7" stroke="#274a50" strokeWidth="2" fill="none"/></svg>
        {title}
      </span>
      <span className="flex items-center gap-1" title={phrase('Raid meter','Шкала набега','Шкала набігу')}>
        {Array.from({length:RAID_LIMIT},(_,i)=><span key={i} className={`h-2.5 w-2.5 rounded-full border border-secondary ${i<marks?'bg-secondary':'bg-transparent'}`}/>)}
        <strong>{marks}/{RAID_LIMIT}</strong>
      </span>
      {last&&last.turn===game.turnNumber?<span className="font-extrabold text-secondary">{phrase('Raid','Набег','Набіг')}: {last.affected}</span>:damaged>0?<span className="font-extrabold text-secondary">{damaged} {phrase('damaged','поврежд.','пошк.')}</span>:null}
    </button>
    {open&&createPortal(
      <div className="fixed inset-0 z-50 flex items-end justify-center bg-on-surface/50 px-3 pb-[max(16px,env(safe-area-inset-bottom))] sm:items-center" onClick={close}>
        <section role="dialog" aria-modal="true" aria-label={title} className="flex max-h-[calc(100dvh-32px)] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-xl bg-surface p-4 shadow-ambient" onClick={e=>e.stopPropagation()}>
          <div className="flex items-center justify-between"><h2 className="text-xl font-extrabold">{title}</h2><button type="button" aria-label={phrase('Close','Закрыть','Закрити')} onClick={close} className="min-h-[44px] min-w-[44px] rounded-xl text-xl">×</button></div>
          <CitadelRules/>
          {last&&<p className="text-xs text-on-surface-variant">{phrase('Last raid','Последний набег','Останній набіг')}: {last.affected} {phrase('cities damaged','городов повреждено','міст пошкоджено')}</p>}
          {cities.length===0&&<p className="rounded-lg bg-surface-low p-3 text-sm">{(me<0?phrase('Watch the raid meter and city defenses.','Следите за шкалой набега и защитой городов.','Стежте за шкалою набігу і захистом міст.'):phrase('Upgrade a settlement to a city to unlock its projects.','Улучшите поселение до города, чтобы открыть проекты.','Поліпшіть поселення до міста, щоб відкрити проєкти.'))}</p>}
          {cities.map(([key,v],i)=>{
            const c=v.citadel??{},tiles=getVertexAdjacentHexes(game,key);
            return <div className="rounded-xl bg-surface-low p-3" key={key} data-citadel-city={key}>
              <div className="mb-2 flex items-center justify-between gap-2"><strong>{phrase('City','Город','Місто')} {i+1}</strong>
                <span className="flex items-center gap-1">{tiles.map((tile,j)=>{const Icon=ResourceIcons[tile.resource];return Icon?<Icon key={j} size={20}/>:null;})}</span>
                <span className={`text-xs font-bold ${c.damaged?'text-secondary':'text-primary'}`}>{c.damaged?phrase('Damaged','Повреждён','Пошкоджено'):c.garrison?phrase('Guarded','Защищён','Захищено'):phrase('Unguarded','Без защиты','Без захисту')}</span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                {Object.entries(CITY_PROJECTS).map(([project,cost])=>{
                  const done=project==='garrison'?c.garrison:project==='workshop'?c.workshop:false;
                  if(project==='repair'&&!c.damaged)return null;
                  const legal=canDevelopCity(game,playerId,key,project).valid;
                  return <button key={project} type="button" disabled={done||!legal||busy||locked} aria-label={names()[project]+' '+(i+1)} onClick={()=>build(key,project)} className="flex min-h-[48px] items-center justify-between rounded-lg bg-surface px-3 text-left text-sm font-bold text-primary disabled:opacity-50" data-city-project={project}>
                    <span>{names()[project]} {project==='workshop'?'+1 VP':''}</span>
                    {done?<span aria-label={phrase('Completed','Готово','Готово')}>✓</span>:<span className="flex items-center gap-2">{Object.entries(cost).map(([r,n])=>{const Icon=ResourceIcons[r];return <span className="flex items-center" key={r}><Icon size={24}/><small>{n}</small></span>})}</span>}
                  </button>
                })}
              </div>
            </div>
          })}
          {error&&<p role="alert" className="text-sm text-secondary">{error}</p>}
        </section>
      </div>,document.body)}
  </>;
}
