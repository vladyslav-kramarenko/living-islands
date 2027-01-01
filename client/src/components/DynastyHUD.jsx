import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {phrase,useLanguage,tr} from '../lib/i18n.jsx';
import {ResourceIcons,Icons} from './ui/icons';
import {DynastyRules,moduleLabel} from './landing/ExpansionChoice';
import {canFulfillContract,contractCount,CONTRACT_TYPES,CONTRACT_LIMIT} from '../../../shared/dynasty-rules.js';
import {RESOURCE_LABELS} from '../lib/game-ui';

function ContractMark({size=23}){
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 3h13v13l-4 4H4zM8 7h6M8 11h5"/><path d="M14 20l3-4h-3z"/><circle cx="19" cy="17" r="3.5" fill="currentColor" stroke="none"/></svg>;
}
function contractName(kind){
  return ({harbor:phrase('Harbor supplies','Снабжение порта','Постачання порту'),granary:phrase('Granary order','Заказ амбара','Замовлення комори'),shipyard:phrase('Shipyard order','Заказ верфи','Замовлення верфі'),foundry:phrase('Foundry order','Заказ литейной','Замовлення ливарні'),textiles:phrase('Textile order','Заказ ткацкой','Замовлення ткацької')})[kind]??phrase('Contract','Контракт','Контракт');
}
function reasonText(error){
  return ({
    'Deliver on your own main turn':phrase('After rolling, on your turn','После броска, в ваш ход','Після кидка, у ваш хід'),
    'Finish the trade first':phrase('Finish the trade first','Сначала завершите обмен','Спочатку завершіть обмін'),
    'One contract per turn':phrase('One delivery per turn','Одна поставка за ход','Одна поставка за хід'),
    'Contract limit reached':phrase('All deliveries completed','Все поставки выполнены','Усі поставки виконано'),
    'Contract no longer available':phrase('Contract already replaced','Контракт уже заменён','Контракт уже замінено'),
    'Not enough cargo':phrase('Not enough cargo','Не хватает ресурсов','Бракує ресурсів'),
  })[error]??phrase('Delivery unavailable','Поставка недоступна','Поставка недоступна');
}
export function DynastyHUD({game,playerId,client,locked=false}){
  useLanguage();
  const [open,setOpen]=useState(false),[selected,setSelected]=useState(null),[busy,setBusy]=useState(false),[receipt,setReceipt]=useState(null),[error,setError]=useState('');
  const trigger=useRef(null),closeButton=useRef(null),pending=useRef(false);
  const state=game?.dynasties;
  const close=()=>{setOpen(false);setSelected(null);setError('');trigger.current?.focus()};
  useEffect(()=>{
    if(!open)return;
    closeButton.current?.focus();
    const escape=e=>{if(e.key==='Escape')close()};
    document.addEventListener('keydown',escape);
    return ()=>document.removeEventListener('keydown',escape);
  },[open]);
  if(!state)return null;
  const title=moduleLabel('dynasties'),count=contractCount(state,playerId);
  const offers=state.offers.map(offer=>({offer,checked:canFulfillContract(game,playerId,offer.id)}));
  const any=offers.some(o=>o.checked.valid);
  const choice=offers.find(o=>o.offer.id===selected);
  const ready=choice?.checked.valid&&!locked&&!busy&&client;
  const deliver=async()=>{
    if(!ready||pending.current)return;
    pending.current=true;setBusy(true);setError('');setReceipt(null);
    try{
      const result=await client.call('fulfillContract',{contractId:selected});
      setReceipt(result);setSelected(null);
    }catch(err){setError(reasonText(err?.message));}
    finally{pending.current=false;setBusy(false)}
  };
  return <>
    <button ref={trigger} type="button" className="discovery-chart-chip dynasty-chip" data-testid="dynasty-market" data-ready={any&&!locked} aria-label={title} aria-expanded={open} title={title} onClick={()=>{setOpen(true);setReceipt(null);setError('')}}><ContractMark/><strong>{count}/{CONTRACT_LIMIT}</strong></button>
    {open&&createPortal(<div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/50 p-3" onClick={close}>
      <section role="dialog" aria-modal="true" aria-label={title} className="flex max-h-[calc(100dvh-24px)] w-full max-w-sm flex-col gap-2 overflow-y-auto rounded-2xl bg-surface p-3 shadow-ambient" onClick={e=>e.stopPropagation()}>
        <header className="flex items-center justify-between gap-2"><span className="flex min-w-0 items-center gap-2"><ContractMark size={26}/><h2 className="text-base font-extrabold text-on-surface">{title}</h2></span><button ref={closeButton} type="button" aria-label={phrase('Close','Закрыть','Закрити')} onClick={close} className="min-h-[44px] min-w-[44px] rounded-xl bg-surface-low text-xl">×</button></header>
        <div className="flex items-center justify-between text-xs font-bold"><span>{phrase('Your deliveries','Ваши поставки','Ваші поставки')} {count}/{CONTRACT_LIMIT}</span><span className="text-primary">+{count} {phrase('VP','очк.','очк.')}</span></div>
        <div className="flex flex-col gap-2" data-testid="dynasty-offers">
          {offers.map(({offer,checked})=>{
            const cost=CONTRACT_TYPES[offer.kind],enabled=checked.valid&&!busy&&!locked;
            if(!cost)return null;
            const label=Object.entries(cost).map(([r,n])=>n+' '+tr(RESOURCE_LABELS[r])).join(', ');
            return <button type="button" key={offer.id} data-contract-id={offer.id} aria-label={contractName(offer.kind)+': '+label} aria-pressed={selected===offer.id} disabled={!enabled} onClick={()=>{setSelected(offer.id);setReceipt(null);setError('')}} className="dynasty-contract">
              <span className="min-w-0 flex-1"><span className="block text-left text-xs font-bold">{contractName(offer.kind)}</span><span className="mt-1 flex items-center gap-1">{Object.entries(cost).flatMap(([r,n])=>Array.from({length:n},(_,i)=>{const Icon=ResourceIcons[r];return <Icon key={r+i} size={30}/>;}))}</span></span>
              <strong className="rounded-lg bg-primary/10 px-2 py-2 text-sm text-primary whitespace-nowrap">+1 ★</strong>
            </button>
          })}
        </div>
        {receipt&&<div data-contract-receipt role="status" className="flex items-center gap-2 rounded-xl bg-surface-low px-3 py-2 text-sm font-bold text-primary"><Icons.Check size={20}/><span className="flex-1">{phrase('Delivered','Поставка выполнена','Постачання виконано')}</span><strong>+1 ★</strong></div>}
        {error&&<p role="alert" className="text-xs font-bold text-secondary">{error}</p>}
        {!any&&!receipt&&<p role="status" className="text-xs text-on-surface-variant">{playerId?reasonText(offers[0]?.checked.error):phrase('Spectating','Наблюдение','Спостереження')}</p>}
        <button type="button" data-testid="confirm-contract" disabled={!ready} onClick={deliver} className="min-h-[46px] rounded-xl bg-primary px-3 text-sm font-bold text-on-primary disabled:opacity-40">{busy?phrase('Delivering…','Доставляем…','Доставляємо…'):phrase('Deliver cargo','Доставить груз','Доставити вантаж')}</button>
        <details className="text-xs text-on-surface-variant"><summary className="cursor-pointer py-1 font-semibold">{phrase('Rules','Правила','Правила')}</summary><DynastyRules/></details>
      </section>
    </div>,document.body)}
  </>;
}
