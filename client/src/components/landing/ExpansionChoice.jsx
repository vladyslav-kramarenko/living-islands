import {phrase,useLanguage} from '../../lib/i18n.jsx';
import {useState} from 'react';
import './expansion-choice.css';
import {MODULE_IDS,legacyModeFor} from '../../../../shared/module-registry.js';

export const modeLabel = id=>id==='combined'?phrase('Archipelago + Citadel','Архипелаг + Цитадель','Архіпелаг + Цитадель'):id==='archipelago'?phrase('Archipelago','Архипелаг','Архіпелаг'):id==='citadel'?phrase('Citadel','Цитадель','Цитадель'):phrase('Classic','Классика','Класика');
export function ArchipelagoRules(){
  useLanguage();
  return <div className="rounded-lg bg-surface-low px-3 py-2 text-xs text-on-surface-variant" data-mode-rules="archipelago">
    {phrase('Begin on the home island. Roads and ships share 15 route pieces and cost 1 wood + 1 brick. A first settlement across the channel gives +2 VP. Ships are fixed routes.','Начните на главном острове. Дороги и корабли используют общий запас из 15 маршрутов и стоят 1 дерево + 1 кирпич. Первое поселение за проливом даёт +2 очка. Корабли закреплены на маршруте.','Почніть на головному острові. Дороги та кораблі мають спільний запас із 15 маршрутів і коштують 1 дерево + 1 цеглу. Перше поселення за протокою дає +2 очки. Кораблі закріплені на маршруті.')}
  </div>;
}

export function CitadelRules(){
  useLanguage();
  return <div className="rounded-lg bg-surface-low px-3 py-2 text-xs text-on-surface-variant" data-mode-rules="citadel">
    {phrase('Matching dice fill the raid meter. At 3 marks, unguarded cities are damaged and yield 1 card instead of 2. Repair or build a garrison to restore full yield. Civic workshops add +1 VP per city.','Дубли на кубиках заполняют шкалу набегов. На 3-й отметке города без гарнизона повреждаются и дают 1 карту вместо 2. Ремонт или гарнизон восстанавливают добычу. Мастерская приносит +1 очко за город.','Дублі на кубиках заповнюють шкалу набігів. На 3-й позначці міста без гарнізону пошкоджуються і дають 1 картку замість 2. Ремонт або гарнізон відновлюють видобуток. Майстерня дає +1 очко за місто.')}
  </div>;
}

export const moduleLabel=id=>id==='industry'?phrase('Industrial Era','Промышленная эпоха','Промислова епоха'):id==='dynasties'?phrase('Trading Dynasties','Торговые династии','Торгові династії'):id==='discovery'?phrase('Age of Discovery','Эпоха открытий','Епоха відкриттів'):id==='nature'?phrase('Living Nature','Живая природа','Жива природа'):modeLabel(id);
export function NatureRules(){
  useLanguage();
  return <div className="rounded-lg bg-surface-low px-3 py-2 text-xs text-on-surface-variant" data-mode-rules="nature">
    {phrase('Weather changes each full round. The favored resource grants one extra card to each player who harvested it, only if the bank can pay everyone. Normal harvest is never reduced.','Погода меняется каждый полный круг. Игроки, добывшие благоприятный ресурс, получают ещё по одной карте, если банк может выдать бонус всем. Обычная добыча не уменьшается.','Погода змінюється щокола. Гравці, які отримали сприятливий ресурс, отримують ще по одній картці, якщо банк може видати бонус усім. Звичайний видобуток не зменшується.')}
  </div>;
}
export function DiscoveryRules(){
  useLanguage();
  return <div className="rounded-lg bg-surface-low px-3 py-2 text-xs text-on-surface-variant" data-mode-rules="discovery">
    {phrase('Explore a separate fog-covered island chart. On your main turn, survey one frontier island for 1 wool and 1 grain. It yields a sample if available; every two surveys earn 1 point, up to four surveys per player.','Исследуйте отдельную карту островов в тумане. В свой ход откройте один доступный остров за 1 овцу и 1 зерно. Получите образец ресурса при наличии в банке; каждые два открытия дают 1 очко, максимум четыре открытия на игрока.','Досліджуйте окрему карту островів у тумані. У свій хід відкрийте один доступний острів за 1 вовну й 1 зерно. Отримайте зразок ресурсу за наявності в банку; кожні два відкриття дають 1 очко, максимум чотири відкриття на гравця.')}
  </div>;
}
export function DynastyRules(){
  useLanguage();
  return <div className="rounded-lg bg-surface-low px-3 py-2 text-xs text-on-surface-variant" data-mode-rules="dynasties">
    {phrase('Three public contracts. Deliver the four pictured resources on your main turn to earn 1 point; each order is immediately replaced. One delivery per turn, up to two per player. Regular trade stays unchanged.','Три общих контракта. В свой ход сдайте четыре указанных ресурса и получите 1 очко. Выполненный заказ сразу заменяется. Одна поставка за ход, максимум две на игрока. Обычный обмен не меняется.','Три спільні контракти. У свій хід здайте чотири вказані ресурси й отримайте 1 очко. Виконане замовлення одразу замінюється. Одна поставка за хід, максимум дві на гравця. Звичайний обмін не змінюється.')}
  </div>;
}
export function IndustryRules(){
  useLanguage();
  return <div className="rounded-lg bg-surface-low px-3 py-2 text-xs text-on-surface-variant" data-mode-rules="industry">{phrase('Build one permanent workshop. Choose its specialization; from the next turn, exchange the two different pictured inputs for one output if the bank has it. Once per own main turn. No points for the workshop.','Постройте одну мастерскую и выберите специализацию. Со следующего хода обменивайте два разных указанных ресурса на один при наличии в банке. Один раз за свой ход. Мастерская не даёт очков.','Побудуйте одну майстерню й оберіть спеціалізацію. З наступного ходу обмінюйте два різні вказані ресурси на один за наявності в банку. Один раз за свій хід. Майстерня не дає очок.')}</div>;
}
export function ModuleRules({id}){
  return id==='archipelago'?<ArchipelagoRules/>:id==='citadel'?<CitadelRules/>:id==='nature'?<NatureRules/>:id==='discovery'?<DiscoveryRules/>:id==='dynasties'?<DynastyRules/>:id==='industry'?<IndustryRules/>:null;
}
export function ExpansionChoice({modules=[],onChange,disabled=false}){
  useLanguage();
  const [openId,setOpenId]=useState(null);
  const descriptions={
    archipelago:phrase('Sea routes and island discovery','Морские маршруты и освоение островов','Морські маршрути й освоєння островів'),
    citadel:phrase('City projects and defense','Развитие и защита городов','Розвиток і захист міст'),
    discovery:phrase('Hidden islands and survey expeditions','Неизведанные острова и экспедиции','Невідомі острови й експедиції'),
    industry:phrase('Specialized workshops and processing','Мастерские и переработка','Майстерні та переробка'),
    dynasties:phrase('Public cargo contracts','Торговые контракты','Торгові контракти'),
    nature:phrase('Changing weather and harvest bonuses','Меняющаяся погода и бонусы добычи','Мінлива погода й бонуси видобутку'),
  };
  const toggle=(id,active)=>onChange(MODULE_IDS.filter(m=>m===id?active:modules.includes(m)));
  return <fieldset className="flex min-w-0 flex-col gap-2" data-testid="expansion-choices" data-expansion-mode={legacyModeFor(modules)} data-modules={modules.join(',')}>
    <legend className="mb-1 w-full text-sm font-bold text-on-surface">{phrase('Expansions','Дополнения','Доповнення')}</legend>
    {MODULE_IDS.map(id=>{
      const active=modules.includes(id);
      const open=openId===id;
      const label=moduleLabel(id);
      const infoLabel=phrase(`About ${label}`,`Описание: ${label}`,`Опис: ${label}`);
      return <div key={id} data-expansion-id={id} className={`expansion-card ${active?'is-selected':''} ${disabled?'is-disabled':''}`}>
        <div className="expansion-card-row">
          <label className="expansion-select">
            <div className="min-w-0 flex-1">
              <strong className="text-sm text-on-surface">{label}</strong>
              <p className="text-xs leading-snug text-on-surface-variant">{descriptions[id]}</p>
            </div>
            <input type="checkbox" aria-label={label} checked={active} disabled={disabled} onChange={e=>toggle(id,e.currentTarget.checked)} className="h-5 w-5 shrink-0 accent-primary"/>
          </label>
          <button type="button" className="expansion-info" aria-label={infoLabel} aria-expanded={open} aria-controls={`expansion-info-${id}`} onClick={()=>setOpenId(open?null:id)}>
            <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></svg>
          </button>
        </div>
        <div id={`expansion-info-${id}`} className="expansion-info-panel" hidden={!open}>
          {open?<ModuleRules id={id}/>:null}
        </div>
      </div>;
    })}
    {!modules.length&&<p className="px-1 text-xs text-on-surface-variant">{phrase('Classic game with no expansions','Классическая игра без дополнений','Класична гра без доповнень')}</p>}

  </fieldset>;
}
