import {phrase,useLanguage} from '../../lib/i18n.jsx';
import {MODE_VERSION,modeFromExpansions} from '../../../../shared/expansion-rules.js';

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

export function ExpansionChoice({mode,onChange,disabled=false}){
  useLanguage();
  const archipelago=mode==='archipelago'||mode==='combined';
  const citadel=mode==='citadel'||mode==='combined';
  const options=[
    {id:'archipelago',active:archipelago,description:phrase('Sea routes and island discovery','Морские маршруты и освоение островов','Морські маршрути й освоєння островів'),toggle:active=>onChange(modeFromExpansions(active,citadel),MODE_VERSION)},
    {id:'citadel',active:citadel,description:phrase('City projects and defense','Развитие и защита городов','Розвиток і захист міст'),toggle:active=>onChange(modeFromExpansions(archipelago,active),MODE_VERSION)},
  ];
  return <fieldset className="flex min-w-0 flex-col gap-2" data-testid="expansion-choices" data-expansion-mode={mode}>
    <legend className="mb-1 w-full text-sm font-bold text-on-surface">{phrase('Expansions','Дополнения','Доповнення')}</legend>
    {options.map(({id,active,description,toggle})=><label key={id} className={`flex min-h-[52px] cursor-pointer items-center gap-3 rounded-xl border-2 px-3 py-2 transition-colors ${active?'border-primary bg-surface-highest':'border-outline-variant bg-surface'} ${disabled?'opacity-50':''}`}>
      <div className="min-w-0 flex-1">
        <strong className="text-sm text-on-surface">{modeLabel(id)}</strong>
        <p className="text-xs leading-snug text-on-surface-variant">{description}</p>
      </div>
      <input type="checkbox" aria-label={modeLabel(id)} checked={active} disabled={disabled} onChange={e=>toggle(e.currentTarget.checked)} className="h-5 w-5 shrink-0 accent-primary"/>
    </label>)}
    {!archipelago&&!citadel&&<p className="px-1 text-xs text-on-surface-variant">{phrase('Classic game with no expansions','Классическая игра без дополнений','Класична гра без доповнень')}</p>}
    {(archipelago||citadel)&&<details className="px-1 text-xs text-on-surface-variant">
      <summary className="min-h-[36px] cursor-pointer py-2 font-semibold">{phrase('Expansion rules','Правила дополнений','Правила доповнень')}</summary>
      <div className="flex flex-col gap-1">{archipelago&&<ArchipelagoRules/>}{citadel&&<CitadelRules/>}</div>
    </details>}
  </fieldset>;
}
