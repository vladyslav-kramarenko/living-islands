import {useCallback,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {phrase,useLanguage,tr} from '../lib/i18n.jsx';
import {Button} from './ui';
import {Icons,ResourceIcons} from './ui/icons';
import {boardBounds,hexPolygonPoints,hexToPixel,vertexPixel,edgeEndpoints,parseVertexKey,parseEdgeKey} from '../lib/hex-math';
import {colorSeat} from '../lib/game-ui';
import {hasModule} from '../../../shared/module-registry.js';
import {isArchipelago, isCitadel, isSea, routeKindForEdge} from '../../../shared/expansion-rules.js';

const P='font-bold text-sm';
const COLORS=['#9c4323','#3b5f7a','#a48a2e','#154212','#6b3b7a','#2f7a73'];
const TERRAINS={sea:'#276d84',forest:'#548352',fields:'#b99b44',hills:'#bc7951',pasture:'#99b55f',mountains:'#788c91',desert:'#dcbd80'};
const RESOURCES=['brick','lumber','wool','grain','ore'];
const color=(players,i)=>COLORS[colorSeat(players[i],i)]??'#555';
const nameOf=(players,id)=>players.find(p=>p.id===id)?.name??phrase('Player','Игрок','Гравець');
const eventText=(e,players)=>{
  const n=nameOf(players,e.playerId);
  const event={
    gameStarted:()=>phrase('Expedition started','Игра началась','Гра почалася'),
    diceRolled:()=>phrase(n+' rolled '+e.total,n+' — бросок '+e.total,n+' — кидок '+e.total),
    settlementPlaced:()=>phrase(n+' built a settlement',n+' — поселение',n+' — поселення'),
    roadPlaced:()=>phrase(n+' built a road',n+' — дорога',n+' — дорога'),
    cityBuilt:()=>phrase(n+' built a city',n+' — город',n+' — місто'),
    siteSurveyed:()=>phrase(n+' surveyed an island',n+' — открытие острова',n+' — відкриття острова'),
    facilityBuilt:()=>phrase(n+' built a workshop',n+' — построена мастерская',n+' — побудовано майстерню'),
    facilityRun:()=>phrase(n+' processed supplies',n+' — переработка ресурсов',n+' — переробка ресурсів'),
    contractFulfilled:()=>phrase(n+' delivered a contract',n+' — поставка по контракту',n+' — поставка за контрактом'),
    cityDeveloped:()=>phrase(n+' developed a city',n+' — проект города',n+' — проєкт міста'),
    robberMoved:()=>phrase(n+' moved the robber',n+' — разбойник',n+' — розбійник'),
    cardsDiscarded:()=>phrase(n+' discarded cards',n+' сбросил карты',n+' скинув карти'),
    devCardBought:()=>phrase(n+' bought a card',n+' купил карту',n+' придбав карту'),
    devCardPlayed:()=>phrase(n+' played a card',n+' разыграл карту',n+' зіграв карту'),
    bankTrade:()=>phrase(n+' traded with the bank',n+' — обмен с банком',n+' — обмін з банком'),
    portTrade:()=>phrase(n+' traded at a port',n+' — обмен в порту',n+' — обмін у порту'),
    tradeProposed:()=>phrase(n+' proposed a trade',n+' — предложение обмена',n+' — пропозиція обміну'),
    tradeAccepted:()=>phrase(n+' completed a trade',n+' — обмен завершён',n+' — обмін завершено'),
    tradeDeclined:()=>phrase(n+' declined a trade',n+' отказался от обмена',n+' відхилив обмін'),
    tradeCancelled:()=>phrase(n+' cancelled a trade',n+' отменил обмен',n+' скасував обмін'),
    tradeVoided:()=>phrase('Trade withdrawn','Обмен отозван','Обмін відкликано'),
    turnEnded:()=>phrase(n+' ended their turn',n+' — ход завершён',n+' — хід завершено'),
    specialBuildEnded:()=>phrase(n+' finished special building',n+' завершил строительство',n+' завершив будівництво'),
  }[e.type];
  return event?.()??phrase('Move','Ход','Хід');
}

/** Read-only, simplified replay map. Does not mount the interactive live map
 * (which owns a camera, effects and fixed SVG definition IDs). */
function ReplayMap({frame,game}){
  if(!frame||!game?.hexes)return null;
  const tiles=Object.entries(game.hexes), size=44;
  const bounds=boardBounds(tiles.map(([,h])=>h),size,size*.45);
  const players=game.players??[];
  return <div className="rounded-xl overflow-hidden bg-[#173d54]">
    <svg data-replay-board role="img" aria-label={phrase('Board at selected move','Карта выбранного хода','Карта вибраного ходу')} viewBox={[bounds.x,bounds.y,bounds.width,bounds.height].join(' ')} className="w-full max-h-[32dvh] block">
      {tiles.map(([key,h])=>{const c=hexToPixel(h.q,h.r,size);return <g key={key}>
        <polygon points={hexPolygonPoints(h.q,h.r,size)} fill={TERRAINS[h.terrain]??'#829f83'} stroke={isSea(h)?'#276d84':'#e9dfbf'} strokeWidth="1.5"/>
        {h.number>0?<g><circle cx={c.x} cy={c.y} r="13" fill="#f5ecd1"/><text x={c.x} y={c.y+5} textAnchor="middle" fontSize="14" fontWeight="bold" fill={h.number===6||h.number===8?'#a22d21':'#222'}>{h.number}</text></g>:null}
        {frame.robber===key?<g transform={`translate(${c.x+16},${c.y+13})`}><circle cy="-6" r="6" fill="#282528" stroke="#fff"/><path d="M-8,8 Q-10,-1 0,-3 Q10,-1 8,8Z" fill="#282528" stroke="#fff"/></g>:null}
      </g>})}
      {frame.roads.map(([key,owner])=>{const e=parseEdgeKey(key);if(!e)return null;const {a,b}=edgeEndpoints(e.q,e.r,e.dir,size);return <g key={key}><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#222" strokeWidth="7" strokeLinecap="round"/><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color(players,owner)} strokeDasharray={routeKindForEdge(game,key)==='ship'?'4 3':undefined} strokeWidth="4.5" strokeLinecap="round"/></g>})}
      {frame.vertices.map(([key,kind,owner,citadel])=>{const v=parseVertexKey(key);if(!v)return null;const p=vertexPixel(v.q,v.r,v.dir,size);return <g key={key} transform={`translate(${p.x},${p.y})`}>
        <path d={kind==='city'?'M-13 8V-6L-6-14 1-6V-12H9V8Z':'M-8 7V-3L0-11 8-3V7Z'} fill={color(players,owner)} stroke="#fcf7e5" strokeWidth="1.7"/>
        {citadel&&(citadel.garrison||citadel.damaged||citadel.workshop)&&<g transform="translate(12 -11)"><circle r="5.5" fill={citadel.damaged?"#9c4323":"#dcbd80"} stroke="#fff" strokeWidth="1"/><text y="3" textAnchor="middle" fontSize="8" fontWeight="bold" fill={citadel.damaged?"#fff":"#203b39"}>{citadel.damaged?"!":citadel.garrison?"✓":"+"}</text></g>}
      </g>})}
    </svg>
    {frame.citadel&&<div className="px-2 text-xs text-white">{phrase('Raid meter','Шкала набега','Шкала набігу')} {frame.citadel.marks} / 3 · {phrase('Raids','Набеги','Набіги')}: {frame.citadel.raids}</div>}
    <div className="flex flex-wrap gap-x-3 gap-y-1 p-2 text-xs text-white">
      {players.map((p,i)=><span key={p.id} className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full border border-white/80" style={{background:color(players,i)}}/>{p.name} · {frame.scores[i]??0} {tr('VP')}</span>)}
    </div>
  </div>;
}
function Stats({stats,players,partial,archipelago=false,citadel=false,discovery=false,dynasties=false,industry=false}){
  if(!stats)return <p>{phrase('No recorded statistics for this game.','Для этой игры статистика не записана.','Для цієї гри статистика не записана.')}</p>;
  const rolls=stats.dice.reduce((sum,n)=>sum+n,0);
  const expected=n=>rolls*(6-Math.abs(n-7))/36;
  const max=Math.max(1,...stats.dice,...Array.from({length:11},(_,i)=>expected(i+2)));
  return <div data-match-stats className="flex flex-col gap-4">
    {partial?<p className="text-xs">{phrase('Only actions recorded after history became available are counted.','Учтены только действия после появления истории.','Враховано лише дії після появи історії.')}</p>:null}
    <section className="rounded-xl bg-surface-low p-3">
      <h3 className={P}>{phrase('Dice distribution','Распределение кубиков','Розподіл кубиків')} · {rolls}</h3>
      <div className="flex items-end gap-1 mt-3" role="img" aria-label={Array.from({length:11},(_,i)=>`${i+2}: ${stats.dice[i+2]}`).join(', ')}>
        {Array.from({length:11},(_,i)=>{const n=i+2,count=stats.dice[n];return <div key={n} className="flex-1 min-w-0 text-center text-[10px]"><div className="relative h-24 flex items-end justify-center"><div className="absolute w-full border-t border-dashed border-on-surface/70" style={{bottom:(expected(n)/max*100)+'%'}}/><div className="relative rounded-t bg-primary/70 w-[83%] min-h-[2px]" style={{height:(count/max*100)+'%'}}/><span className="absolute text-[10px] font-bold text-on-surface" style={{bottom:Math.min(87,count/max*100)+'%'}}>{count}</span></div><span>{n}</span></div>})}
      </div>
      <p className="text-[11px] text-on-surface-variant mt-2">{phrase('Dashed: expected frequency from two fair dice.','Пунктир: ожидание для двух честных кубиков.','Пунктир: очікування для двох чесних кубиків.')}</p>
    </section>
    {players.map((p,i)=>{
      const s=stats.players[p.id];if(!s)return null;
      const metrics=[...(industry?[[phrase('Workshops','Мастерские','Майстерні'),s.facilities??0],[phrase('Processing','Переработки','Переробки'),s.factoryRuns??0]]:[]),...(dynasties?[[phrase('Contracts','Контракты','Контракти'),s.contracts??0]]:[]),...(discovery?[[phrase('Surveys','Открытия','Відкриття'),s.surveys??0]]:[]),[phrase('Settlements','Поселения','Поселення'),s.settlements],[phrase('Cities','Города','Міста'),s.cities],...(citadel?[[phrase('City projects','Проекты городов','Проєкти міст'),s.cityProjects??0]]:[]),[archipelago?phrase('Routes','Маршруты','Маршрути'):phrase('Roads','Дороги','Дороги'),s.roads],[phrase('Cards bought','Куплено карт','Придбано карт'),s.devCards],[phrase('Bank trades','Банк','Банк'),s.bankTrades],[phrase('Port trades','Порты','Порти'),s.portTrades],[phrase('Player trades','Обмены','Обміни'),s.playerTrades],[tr('VP'),p.victoryPoints??0]];
      return <section key={p.id} className="rounded-xl bg-surface-low p-3">
        <h3 className="flex items-center gap-2 font-bold"><span className="w-3 h-3 rounded-full" style={{background:color(players,i)}}/>{p.name}</h3>
        <p className="text-xs text-on-surface-variant mt-2">{phrase('Resources produced by dice','Ресурсы с кубиков','Ресурси з кубиків')}</p>
        <div className="flex flex-wrap gap-3 my-2">{RESOURCES.map(r=>{const Icon=ResourceIcons[r];return <span key={r} className="flex items-center gap-1 text-sm font-bold" aria-label={r+': '+s.production[r]}>{Icon?<Icon size={25}/>:r}{s.production[r]}</span>})}</div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1">{metrics.map(([label,n])=><div key={label} className="flex justify-between text-xs border-t border-on-surface/10 pt-1"><span>{label}</span><b>{n}</b></div>)}</div>
      </section>;
    })}
  </div>;
}
export function HistoryPanel({game,client,onClose,showStats=false}){
  useLanguage();
  const [page,setPage]=useState(null),[records,setRecords]=useState([]),[selected,setSelected]=useState(null);
  const [tab,setTab]=useState(showStats?'stats':'history');
  const [busy,setBusy]=useState(false),[error,setError]=useState(false);
  const alive=useRef(true),inFlight=useRef(false);
  const load=useCallback(async(before,quiet=false)=>{
    if(inFlight.current)return;
    inFlight.current=true;if(!quiet)setBusy(true);
    try{
      const data=await client.call('getHistory',before?{before}:{});
      if(!alive.current)return;
      setPage(data);setError(false);
      setRecords(old=>{
        const map=new Map(old.filter(r=>r.seq>=data.first).map(r=>[r.seq,r]));
        for(const r of data.records??[])map.set(r.seq,r);
        return [...map.values()].sort((a,b)=>a.seq-b.seq);
      });
    }catch{if(alive.current)setError(true);}
    finally{inFlight.current=false;if(alive.current)setBusy(false);}
  },[client]);
  useEffect(()=>{
    alive.current=true;load(undefined);
    const timer=game?.phase==='finished'?null:setInterval(()=>load(undefined,true),5000);
    return()=>{alive.current=false;if(timer)clearInterval(timer);};
  },[load,game?.phase]);
  const title=phrase('Game log','Журнал игры','Журнал гри');
  const active=records.find(r=>r.seq===selected)??records.at(-1);
  const index=records.findIndex(r=>r.seq===active?.seq);
  const more=records.length>0&&records[0].seq>(page?.first??1);
  const players=game?.players??[];
  return createPortal(<div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-on-surface/50 backdrop-blur-sm pb-[max(12px,env(safe-area-inset-bottom))]" onClick={onClose}>
    <section role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-xl mx-2 rounded-xl bg-surface p-4 max-h-[88dvh] overflow-y-auto" onClick={e=>e.stopPropagation()}>
      <header className="sticky -top-4 bg-surface z-10 pt-2 pb-2 flex items-center justify-between"><h2 className="font-extrabold text-lg">{title}</h2><button type="button" aria-label={tr('Close')} onClick={onClose} className="p-2"><Icons.X/></button></header>
      {game?.phase==='finished'?<nav className="flex gap-2 mb-3"><Button variant={tab==='history'?'primary':'secondary'} onClick={()=>setTab('history')}>{phrase('Replay','Повтор','Повтор')}</Button><Button variant={tab==='stats'?'primary':'secondary'} onClick={()=>setTab('stats')}>{phrase('Statistics','Статистика','Статистика')}</Button></nav>:null}
      {error?<p className="text-xs text-secondary mb-2">{phrase('History is temporarily unavailable.','История временно недоступна.','Історія тимчасово недоступна.')} <button className="underline" onClick={()=>load(undefined)}>{phrase('Retry','Повторить','Повторити')}</button></p>:null}
      {tab==='stats'?<Stats stats={page?.stats} players={players} partial={page?.partial} archipelago={isArchipelago(game)} citadel={isCitadel(game)} discovery={hasModule(game,'discovery')} dynasties={hasModule(game,'dynasties')} industry={hasModule(game,'industry')}/>:<>
        <p className="text-xs text-on-surface-variant pb-2">{phrase('Saved on the server. Choose any recorded action to view the board.','Сохранено на сервере. Выберите действие, чтобы увидеть карту.','Збережено на сервері. Виберіть дію, щоб побачити карту.')}</p>
        {page?.partial?<p className="text-xs mb-2">{phrase('This game started before history was available.','Эта игра началась до появления истории.','Ця гра почалася до появи історії.')}</p>:null}
        {page?.first>1?<p className="text-xs mb-2">{phrase('Earliest moves expired from the replay window.','Самые ранние ходы вышли из окна повтора.','Найраніші ходи вийшли з вікна повтору.')}</p>:null}
        {active?<div className="flex flex-col gap-2 mb-3">
          <ReplayMap frame={active.frame} game={game}/>
          <div className="flex items-center justify-between gap-1">
            <Button variant="secondary" disabled={index<=0} onClick={()=>setSelected(records[index-1].seq)} aria-label={phrase('Previous move','Предыдущий ход','Попередній хід')}>←</Button>
            <span className="text-center text-xs font-bold">#{active.seq} / {page?.latest??active.seq}<br/>{eventText(active,players)}</span>
            <Button variant="secondary" disabled={index>=records.length-1} onClick={()=>setSelected(records[index+1].seq)} aria-label={phrase('Next move','Следующий ход','Наступний хід')}>→</Button>
          </div>
          <input type="range" aria-label={phrase('Replay move','Ход повтора','Хід повтору')} min={0} max={Math.max(0,records.length-1)} value={Math.max(0,index)} onChange={e=>setSelected(records[+e.currentTarget.value]?.seq??null)} className="w-full"/>
          <button type="button" disabled={selected===null} onClick={()=>{setSelected(null);load(undefined);}} className="text-primary text-xs font-bold underline disabled:opacity-40">{phrase('Follow latest move','К последнему ходу','До останнього ходу')}</button>
        </div>:null}
        {records.length?<ol className="flex flex-col gap-1">{[...records].reverse().map(e=><li key={e.seq}><button type="button" data-history-seq={e.seq} aria-pressed={e.seq===active?.seq} onClick={()=>setSelected(e.seq)} className={`w-full flex text-left items-center gap-2 rounded-lg px-3 py-2 text-sm ${e.seq===active?.seq?'bg-primary/15 font-bold':'bg-surface-low'}`}><span className="text-xs text-on-surface-variant tabular-nums">#{e.seq}</span><span>{eventText(e,players)}</span></button></li>)}</ol>:<p className="text-sm">{busy?phrase('Loading…','Загрузка…','Завантаження…'):phrase('No recorded actions yet','Пока нет записанных действий','Поки немає записаних дій')}</p>}
        {more?<Button variant="secondary" disabled={busy} className="w-full mt-2" onClick={()=>load(records[0].seq)}>{phrase('Load older actions','Предыдущие действия','Попередні дії')}</Button>:null}
      </>}
    </section>
  </div>,document.body);
}
