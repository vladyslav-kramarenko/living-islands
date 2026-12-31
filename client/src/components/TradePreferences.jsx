import {useEffect,useRef,useState} from 'react';
import {phrase,tr,useLanguage} from '../lib/i18n.jsx';
import {ResourceIcons} from './ui/icons';
import {TRADE_RESOURCES,readTradePrefs,writeTradePrefs,normalizeTradePrefs,shouldAutoDecline} from '../lib/trade-preferences.js';
import {RESOURCE_LABELS} from '../lib/game-ui.js';

export function useTradePreferences(playerId,game,me,client,online,notify){
  const [prefs,setPrefs]=useState(()=>readTradePrefs(playerId));
  const tried=useRef(null);
  useEffect(()=>{setPrefs(readTradePrefs(playerId));tried.current=null;},[playerId]);
  const update=patch=>setPrefs(old=>{
    const next=normalizeTradePrefs({...old,...patch});
    writeTradePrefs(playerId,next);return next;
  });
  const t=game?.tradeOffer;
  useEffect(()=>{
    if(!online||!client||!playerId||!me||!t?.id||game.myIndex<0||t.from===game.myIndex||t.responses?.[playerId]||tried.current===t.id)return;
    if(!shouldAutoDecline(t,prefs,me.resources))return;
    tried.current=t.id; // Never resend the same decline on every snapshot.
    client.call('respondToTrade',{accept:false,tradeId:t.id}).catch(()=>notify(phrase('Could not auto-decline; review the offer manually.','Не удалось отклонить автоматически; проверьте обмен.','Не вдалося відхилити автоматично; перевірте обмін.')));
  },[t,prefs,me,game?.myIndex,client,online,playerId,notify]);
  return [prefs,update];
}

export function TradePreferences({prefs,update}){
  useLanguage();
  const option=(key,label)=><label className="flex gap-2 items-start text-sm"><input type="checkbox" checked={prefs[key]} onChange={e=>update({[key]:e.target.checked})}/><span>{label}</span></label>;
  const row=(key,label)=><fieldset className="mt-2"><legend className="text-xs font-semibold text-on-surface-variant">{label}</legend><div className="flex flex-wrap gap-1.5">
  {TRADE_RESOURCES.map(r=>{
    const on=prefs[key].includes(r),Icon=ResourceIcons[r];
    return <button type="button" key={r} aria-label={label+': '+tr(RESOURCE_LABELS[r])} aria-pressed={on} onClick={()=>update({[key]:on?prefs[key].filter(x=>x!==r):[...prefs[key],r]})}
    className={'flex h-10 w-10 items-center justify-center rounded-md border-2 '+(on?'border-primary bg-primary/15':'border-transparent bg-surface-high opacity-70')}><Icon size={25}/></button>;
  })}</div></fieldset>;
  return <details className="rounded-lg bg-surface-low p-3">
    <summary className="font-bold cursor-pointer text-sm">{phrase('Incoming trade preferences','Настройки входящих обменов','Налаштування вхідних обмінів')}</summary>
    <p className="text-xs my-2 text-on-surface-variant">{phrase('Private to this device. No selection means any resource. A matching offer contains at least one selected resource on each selected side.','Только на этом устройстве. Пустой список означает любые ресурсы. Обмен подходит, если есть хотя бы один выбранный ресурс на каждой выбранной стороне.','Лише на цьому пристрої. Порожній список означає будь-які ресурси. Обмін підходить, якщо є хоча б один вибраний ресурс на кожній вибраній стороні.')}</p>
    {row('receive',phrase('I want to receive','Хочу получить','Хочу отримати'))}
    {row('give',phrase('I am willing to give','Готов отдать','Готовий віддати'))}
    <div className="mt-3 flex flex-col gap-2">
      {option('quiet',phrase('Keep all offers minimized','Сворачивать все предложения','Згортати всі пропозиції'))}
      {option('autoDecline',phrase('Automatically decline nonmatching offers','Автоматически отклонять неподходящие обмены','Автоматично відхиляти невідповідні обміни'))}
      {option('declineUnaffordable',phrase('Automatically decline offers I cannot afford','Автоматически отклонять обмены, для которых нет ресурсов','Автоматично відхиляти обміни, для яких бракує ресурсів'))}
    </div>
  </details>;
}
export function TradeCountdown({expiresAt}){
  useLanguage();
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{
    if(!expiresAt)return;
    setNow(Date.now());
    const timer=setInterval(()=>setNow(Date.now()),1000);
    return ()=>clearInterval(timer);
  },[expiresAt]);
  if(!expiresAt)return null;
  const n=Math.max(0,Math.ceil((expiresAt-now)/1000));
  return <span className="rounded-full bg-surface-container px-2 py-0.5 text-xs font-bold tabular-nums" aria-label={phrase('Time remaining','Осталось времени','Залишилося часу')}>{n}s</span>;
}
