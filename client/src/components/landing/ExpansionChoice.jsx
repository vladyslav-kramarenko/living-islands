import {phrase,useLanguage} from '../../lib/i18n.jsx';
import {MODE_VERSION,MODES} from '../../../../shared/expansion-rules.js';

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
  const options=[
    {id:'base',title:modeLabel('base'),text:phrase('One island, classic routes.','Один остров, обычные дороги.','Один острів, звичайні дороги.'),enabled:true},
    {id:'archipelago',title:modeLabel('archipelago'),text:phrase('Two islands, sea routes, discovery bonus.','Два острова, морские маршруты, бонус за освоение.','Два острови, морські маршрути, бонус за освоєння.'),enabled:true},
    {id:'citadel',title:modeLabel('citadel'),text:phrase('City projects, garrisons, recurring raids.','Развитие городов, гарнизоны и набеги.','Розвиток міст, гарнізони та набіги.'),enabled:true},
    {id:'combined',title:modeLabel('combined'),text:phrase('Both: voyage routes and city defenses.','Оба: морские маршруты и защита городов.','Обидва: морські маршрути та захист міст.'),enabled:true},
  ];
  return <fieldset className="flex flex-col gap-2 rounded-xl bg-surface-low p-2" data-testid="expansion-choices">
    <legend className="px-1 text-sm font-bold text-on-surface">{phrase('Game mode & expansions','Режим и дополнения','Режим і доповнення')}</legend>
    {options.map(({id,title,text,enabled})=><label key={id} className={`flex min-h-[62px] items-center gap-3 rounded-lg border-2 px-3 py-2 ${mode===id?'border-primary bg-surface-highest':'border-transparent bg-surface'} ${enabled?'cursor-pointer':'opacity-60'}`}>
      <input type="radio" name="game-mode" aria-label={title} checked={mode===id} disabled={disabled||!enabled||!MODES.includes(id)} onChange={()=>onChange(id,MODE_VERSION)} className="shrink-0 accent-primary"/>
      <div className="min-w-0 flex-1">
        <strong className="text-sm text-on-surface">{title}</strong>
        <p className="text-xs leading-snug text-on-surface-variant">{text}</p>
      </div>
      {enabled&&mode===id&&<span aria-hidden="true" className="text-primary font-extrabold">✓</span>}
    </label>)}
    {['archipelago','combined'].includes(mode)&&<ArchipelagoRules/>}
    {['citadel','combined'].includes(mode)&&<CitadelRules/>}
    <p className="px-1 text-xs text-on-surface-variant">{phrase('Select Classic, either expansion, or both.','Выберите классику, одно дополнение или оба.','Оберіть класику, одне доповнення або обидва.')}</p>
  </fieldset>;
}
