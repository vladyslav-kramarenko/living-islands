import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {phrase,tr,useLanguage} from '../lib/i18n.jsx';
import {Icons,ResourceIcons} from './ui/icons';
import {IndustryRules,moduleLabel} from './landing/ExpansionChoice';
import {FACTORY_COST,RECIPES,facilityFor,canBuildFacility,canRunFacility} from '../../../shared/industrial-rules.js';
import {RESOURCE_LABELS} from '../lib/game-ui';
const Icon=({r,size=30})=>{const R=ResourceIcons[r];return R?<R size={size}/>:null};
const bundle=cost=>Object.entries(cost).flatMap(([r,n])=>Array.from({length:n},(_,i)=><Icon key={r+i} r={r}/>));
function Recipe({output}){return <div className="flex items-center justify-center gap-2">{bundle(RECIPES[output])}<span aria-hidden className="text-lg font-extrabold">→</span><Icon r={output} size={36}/></div>}
function reason(error){return ({
  'Use your own main turn':phrase('After rolling, on your turn','После броска, в ваш ход','Після кидка, у ваш хід'),
  'Finish the trade first':phrase('Finish the trade first','Сначала завершите обмен','Спочатку завершіть обмін'),
  'Not enough materials':phrase('Not enough resources','Не хватает ресурсов','Бракує ресурсів'),
  'Ready on your next turn':phrase('Ready on your next turn','Готова со следующего хода','Готова з наступного ходу'),
  'Already run this turn':phrase('Used this turn','Уже использована в этот ход','Уже використана в цей хід'),
  'Bank has no output':phrase('Bank cannot supply the output','В банке нет ресурса','У банку немає ресурсу'),
})[error]??phrase('Action unavailable','Действие недоступно','Дія недоступна')}
export function IndustryHUD({game,playerId,client,locked=false}){
  useLanguage();
  const [open,setOpen]=useState(false),[choice,setChoice]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[receipt,setReceipt]=useState(null);
  const trigger=useRef(null),closeButton=useRef(null),pending=useRef(false);
  const close=()=>{setOpen(false);setError('');trigger.current?.focus()};
  useEffect(()=>{if(!open)return;closeButton.current?.focus();const esc=e=>{if(e.key==='Escape')close()};document.addEventListener('keydown',esc);return()=>document.removeEventListener('keydown',esc)},[open]);
  if(!game?.industry)return null;
  const facility=facilityFor(game.industry,playerId),title=moduleLabel('industry');
  const checked=facility?canRunFacility(game,playerId,game.bank):canBuildFacility(game,playerId,choice??'ore');
  const enabled=checked.valid&&!locked&&!busy&&!!client&&(!!facility||!!choice);
  const act=async()=>{
    if(!enabled||pending.current)return;pending.current=true;setBusy(true);setReceipt(null);setError('');
    try{const result=await client.call(facility?'runFacility':'buildFacility',facility?{}:{output:choice});setReceipt({output:result.output,built:!facility});setChoice(null)}
    catch(e){setError(reason(e?.message))}finally{pending.current=false;setBusy(false)}
  };
  return <><button ref={trigger} type="button" data-testid="industry-tool" className="discovery-chart-chip min-w-[44px]" aria-label={title} aria-expanded={open} title={title} onClick={()=>{setOpen(true);setReceipt(null);setError('')}}><Icons.Workshop size={22}/>{facility&&<Icon r={facility.output} size={21}/>}</button>
    {open&&createPortal(<div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/50 p-3" onClick={close}>
      <section role="dialog" aria-modal="true" aria-label={title} className="flex max-h-[calc(100dvh-24px)] w-full max-w-sm flex-col gap-2 overflow-y-auto rounded-2xl bg-surface p-3 shadow-ambient" onClick={e=>e.stopPropagation()}>
        <header className="flex items-center justify-between gap-2"><span className="flex items-center gap-2"><Icons.Workshop size={24}/><h2 className="text-base font-extrabold text-on-surface">{title}</h2></span><button ref={closeButton} type="button" aria-label={phrase('Close','Закрыть','Закрити')} onClick={close} className="min-h-[44px] min-w-[44px] rounded-xl bg-surface-low text-xl">×</button></header>
        {!facility?<><div className="flex items-center justify-between rounded-xl bg-surface-low px-2 py-1"><span className="text-xs font-bold">{phrase('Build cost','Цена постройки','Ціна будівництва')}</span><span className="flex items-center gap-1">{bundle(FACTORY_COST)}</span></div><p className="text-xs font-bold">{phrase('Choose one specialization','Выберите специализацию','Оберіть спеціалізацію')}</p>
          <div className="grid grid-cols-1 gap-1">{Object.keys(RECIPES).map(output=><button key={output} type="button" data-recipe={output} aria-label={tr(RESOURCE_LABELS[output])} aria-pressed={choice===output} disabled={locked||busy} onClick={()=>{setChoice(output);setReceipt(null);setError('')}} className="industry-recipe"><Recipe output={output}/></button>)}</div></>:<div className="rounded-xl bg-surface-low px-3 py-4"><p className="text-xs font-bold mb-2">{phrase('Your workshop','Ваша мастерская','Ваша майстерня')}</p><Recipe output={facility.output}/><p className="mt-2 text-xs text-center">{phrase('Completed batches','Переработано партий','Перероблено партій')}: {facility.runs}</p></div>}
        {game.industry.facilities.length>0&&<div className="flex flex-wrap gap-1" aria-label={phrase('Workshops','Мастерские','Майстерні')}>{game.industry.facilities.map(f=><span key={f.playerId} className="flex items-center gap-1 rounded-lg bg-surface-low px-1 text-xs"><span className="max-w-[65px] truncate">{game.players.find(p=>p.id===f.playerId)?.name??'?'}</span><Icon r={f.output} size={21}/></span>)}</div>}
        {receipt?<div role="status" className="flex items-center gap-1 rounded-lg bg-surface-low px-2 py-1 text-sm font-bold text-primary"><Icons.Check size={19}/>{receipt.built?phrase('Workshop built','Мастерская построена','Майстерню побудовано'):phrase('Processing complete','Переработка завершена','Переробку завершено')}<Icon r={receipt.output}/></div>:!checked.valid&&playerId?<p className="text-xs text-on-surface-variant" role="status">{reason(checked.error)}</p>:null}
        {error&&<p role="alert" className="text-xs font-bold text-secondary">{error}</p>}
        <button type="button" data-testid="industry-confirm" disabled={!enabled} onClick={act} className="min-h-[44px] rounded-xl bg-primary px-2 text-sm font-bold text-on-primary disabled:opacity-40">{busy?phrase('Working…','Выполняем…','Виконуємо…'):facility?phrase('Process resources','Переработать','Переробити'):phrase('Build workshop','Построить мастерскую','Побудувати майстерню')}</button>
        <details className="text-xs text-on-surface-variant"><summary className="cursor-pointer py-1 font-semibold">{phrase('Rules','Правила','Правила')}</summary><IndustryRules/></details>
      </section>
    </div>,document.body)}</>;
}
