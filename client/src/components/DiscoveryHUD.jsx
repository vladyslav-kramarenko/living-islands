import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import {phrase,useLanguage,tr} from '../lib/i18n.jsx';
import {ResourceIcons,Icons} from './ui/icons';
import {DiscoveryRules} from './landing/ExpansionChoice';
import {canSurvey,isSurveyFrontier,surveyCount,SURVEY_LIMIT,ISLAND_TYPES} from '../../../shared/discovery-rules.js';
import {RESOURCE_LABELS} from '../lib/game-ui';

function Compass({size=23}){
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" fill="currentColor"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3" strokeLinecap="round"/></svg>;
}
const islandName=id=>({
  timber:phrase('Timber island','Лесной остров','Лісовий острів'),
  orchard:phrase('Orchard island','Плодородный остров','Родючий острів'),
  meadow:phrase('Meadow island','Остров лугов','Острів луків'),
  clay:phrase('Clay coast','Глиняный берег','Глиняний берег'),
  summit:phrase('Summit island','Горный остров','Гірський острів'),
})[id]??phrase('Island','Остров','Острів');
function reasonText(error){
  const labels={
    'Survey on your own main turn':phrase('After rolling, on your turn','После броска, в ваш ход','Після кидка, у ваш хід'),
    'Finish the trade first':phrase('Finish the trade first','Сначала завершите обмен','Спочатку завершіть обмін'),
    'One survey per turn':phrase('One expedition per turn','Одна экспедиция за ход','Одна експедиція за хід'),
    'Survey limit reached':phrase('All four surveys completed','Все четыре открытия сделаны','Усі чотири відкриття зроблено'),
    'Not enough supplies':phrase('Not enough supplies','Не хватает припасов','Бракує припасів'),
    'Survey an uncharted frontier':phrase('Choose a highlighted sector','Выберите выделенный сектор','Оберіть виділений сектор'),
  };
  return labels[error]??phrase('Expedition unavailable','Экспедиция недоступна','Експедиція недоступна');
}

export function DiscoveryHUD({game,playerId,client,locked=false}){
  useLanguage();
  const [open,setOpen]=useState(false),[selected,setSelected]=useState(null),[busy,setBusy]=useState(false),[receipt,setReceipt]=useState(null),[error,setError]=useState('');
  const atlas=game?.discovery;
  useEffect(()=>{
    if(!open)return;
    const close=e=>{if(e.key==='Escape'){setOpen(false);setSelected(null);}};
    document.addEventListener('keydown',close);
    return ()=>document.removeEventListener('keydown',close);
  },[open]);
  if(!atlas)return null;
  const title=phrase('Age of Discovery','Эпоха открытий','Епоха відкриттів');
  const count=surveyCount(atlas,playerId),charted=atlas.sites.filter(s=>s.owner).length;
  const candidates=atlas.sites.filter(s=>isSurveyFrontier(atlas,s.id));
  const ability=candidates.length?canSurvey(game,playerId,candidates[0].id):{valid:false,error:'Survey limit reached'};
  const ready=selected!==null&&canSurvey(game,playerId,selected).valid&&!locked&&!busy&&client;
  const close=()=>{setOpen(false);setSelected(null);setError('')};
  const survey=async()=>{
    if(!ready)return;
    setBusy(true);setReceipt(null);setError('');
    try{
      const result=await client.call('surveySite',{siteId:selected});
      setReceipt(result);setSelected(null);
    }catch(err){setError(reasonText(err?.message));}
    finally{setBusy(false)}
  };
  const Wool=ResourceIcons.wool,Grain=ResourceIcons.grain;
  return <>
    <button type="button" data-testid="discovery-chart" className="discovery-chart-chip" onClick={()=>{setOpen(true);setReceipt(null);setError('')}} aria-label={title} aria-expanded={open} title={title}><Compass/><strong>{charted}/{atlas.sites.length}</strong></button>
    {open&&createPortal(<div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/50 p-3" onClick={close}>
      <section role="dialog" aria-modal="true" aria-label={title} className="flex max-h-[calc(100dvh-24px)] w-full max-w-sm flex-col gap-2 overflow-y-auto rounded-2xl bg-surface p-3 shadow-ambient" onClick={e=>e.stopPropagation()}>
        <header className="flex items-center justify-between gap-2"><span className="flex min-w-0 items-center gap-2"><Compass size={28}/><h2 className="text-base font-extrabold text-on-surface">{title}</h2></span><button type="button" onClick={close} aria-label={phrase('Close','Закрыть','Закрити')} className="min-h-[44px] min-w-[44px] rounded-xl bg-surface-low text-xl">×</button></header>
        <div className="flex items-center justify-between gap-2 text-xs font-bold"><span>{phrase('Your surveys','Ваши открытия','Ваші відкриття')} {count}/{SURVEY_LIMIT}</span><span className="text-primary">+{Math.floor(count / 2)} {phrase('VP','очк.','очк.')}</span></div>
        <div className="discovery-atlas" data-testid="discovery-atlas" style={{gridTemplateColumns:'repeat('+atlas.width+',minmax(0,1fr))'}}>
          {atlas.sites.map(s=>{
            const info=s.owner?ISLAND_TYPES[s.type]:null,Resource=info?ResourceIcons[info.resource]:null;
            const owner=game.players.find(p=>p.id===s.owner);
            const frontier=isSurveyFrontier(atlas,s.id),active=selected===s.id;
            if(s.owner)return <div key={s.id} data-site={s.id} data-revealed="true" aria-label={islandName(s.type)+' · '+(owner?.name??'')} className="discovery-island revealed" style={{'--survey-owner':owner?.color??'#e2c790'}} title={islandName(s.type)+' · '+(owner?.name??'')}><span className="discovery-land" data-terrain={info?.terrain}/>{Resource&&<Resource size={26}/>}<span className="discovery-owner">{(owner?.name??'?').slice(0,1).toUpperCase()}</span></div>;
            return <button type="button" key={s.id} data-site={s.id} data-revealed="false" data-frontier={frontier} aria-label={phrase('Uncharted sector','Неизведанный сектор','Невідомий сектор')+' '+(s.id+1)} aria-pressed={active} disabled={!frontier||!ability.valid||locked||busy} onClick={()=>{setSelected(s.id);setReceipt(null);setError('')}} className="discovery-island fog"><span aria-hidden="true">?</span></button>;
          })}
        </div>
        {receipt&&<div role="status" className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-low px-3 py-2 text-sm font-bold" data-survey-receipt>
          <Icons.Check size={20}/><span className="flex-1">{islandName(receipt.type)}</span>
          {receipt.resource&&(()=>{const R=ResourceIcons[receipt.resource];return <span className="flex items-center gap-1" aria-label={'+1 '+tr(RESOURCE_LABELS[receipt.resource])}><R size={25}/>+1</span>})()}
          {receipt.point>0&&<span className="text-primary">+1 {phrase('VP','очк.','очк.')}</span>}
        </div>}
        {error&&<p role="alert" className="text-xs font-bold text-secondary">{error}</p>}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl bg-surface-low px-2 py-2" aria-label={phrase('Cost: one wool, one grain','Цена: овца и зерно','Ціна: вовна й зерно')}><Wool size={27}/><Grain size={27}/></div>
          <button type="button" data-testid="confirm-survey" disabled={!ready} onClick={survey} className="min-h-[46px] flex-1 rounded-xl bg-primary px-2 text-sm font-bold text-on-primary disabled:opacity-40">{busy?phrase('Surveying…','Открываем…','Відкриваємо…'):phrase('Survey island','Открыть остров','Відкрити острів')}</button>
        </div>
        {!ability.valid&&!receipt&&<p className="text-xs text-on-surface-variant" role="status">{playerId?reasonText(ability.error):phrase('Spectating','Наблюдение','Спостереження')}</p>}
        {ability.valid&&selected===null&&!receipt&&<p className="text-xs text-on-surface-variant">{phrase('Choose a highlighted sector','Выберите выделенный сектор','Оберіть виділений сектор')}</p>}
        <details className="text-xs text-on-surface-variant"><summary className="cursor-pointer py-1 font-semibold">{phrase('Rules','Правила','Правила')}</summary><DiscoveryRules/></details>
      </section>
    </div>,document.body)}
  </>;
}
