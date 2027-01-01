import {tr, phrase, useLanguage, LanguageSwitch} from '../../lib/i18n.jsx';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui';
import { LandingField } from './LandingField';
import { useRoomAdmission } from '../../hooks/useRoomAdmission.js';
import { ExpansionChoice } from './ExpansionChoice';
import { MODULE_PROTOCOL_VERSION, legacyModeFor } from '../../../../shared/module-registry.js';
import { LandingToggle } from './LandingToggle';
import { TableRules } from '../settings/TableRules';
import { DEFAULT_TABLE_SETTINGS, houseRuleCount } from '../../lib/game-ui';

/**
 * Special Building (5-6 player rule) is switched off until the game screen
 * has Build / Pass controls for it (Phase 4). With it on, the first End Turn
 * froze every 5-6 player game (F02). The toggle returns, defaulting on, then.
 */
const SPECIAL_BUILD_AVAILABLE = false;

export function CreateExpeditionForm({ defaultName = '', onCreate, busy, offline = false }) {
  const language=useLanguage();
  const admission=useRoomAdmission(offline,language);
  const submitting=useRef(false);
  const [name, setName] = useState(defaultName);
  const [extended, setExtended] = useState(false);
  const [modules,setModules]=useState([]);
  const [specialBuild, setSpecialBuild] = useState(false);
  // Table rules start official; the section opens on request so the form
  // stays short on a phone.
  const [settings, setSettings] = useState({ ...DEFAULT_TABLE_SETTINGS });
  const [rulesOpen, setRulesOpen] = useState(false);

  // The saved name loads from IndexedDB after mount; fill it in unless the
  // player has already typed.
  const nameTouched = useRef(false);
  useEffect(() => {
    if (!nameTouched.current && defaultName) setName(defaultName);
  }, [defaultName]);

  const canSubmit = name.trim().length > 0 && admission.ready;

  const submit = async (e) => {
    e.preventDefault();
    if (!canSubmit || busy || submitting.current) return;
    submitting.current=true;

    // Special Building only applies in 5-6 player expansion. Force off for base.
    try { await onCreate({
      playerName: name.trim(),
      isExtended: extended,
      enableSpecialBuild: SPECIAL_BUILD_AVAILABLE && extended ? specialBuild : false,
      settings,
      mode:legacyModeFor(modules),
      modeVersion:1,
      modules,
      moduleVersion:MODULE_PROTOCOL_VERSION,
      turnstileToken:admission.token,
    }); } finally { submitting.current=false; if(admission.config?.required)admission.reset(); }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <LandingField label={tr("Your name")}>
        <input
          className="field-input"
          value={name}
          onChange={(e) => { nameTouched.current = true; setName(e.target.value); }}
          autoFocus
          autoComplete="nickname"
          placeholder={tr("Name or nickname")}
          maxLength={24}
        />
      </LandingField>

      <ExpansionChoice modules={modules} onChange={setModules} disabled={busy}/>
      <div className="flex flex-col gap-3">
        <fieldset className="map-size-field">
          <legend>{tr("Map size")}</legend>
          <div className="map-size-options">
            <MapChoice archipelago={modules.includes('archipelago')} extended={false} selected={!extended} onSelect={()=>setExtended(false)} disabled={busy}/>
            <MapChoice archipelago={modules.includes('archipelago')} extended selected={extended} onSelect={()=>setExtended(true)} disabled={busy}/>
          </div>
        </fieldset>
        {SPECIAL_BUILD_AVAILABLE ? (
          <LandingToggle
            label={tr("Special Building phase")}
            hint={extended
              ? tr("Between turns, others may build with their own resources.")
              : tr("Only available in 5-6 player mode.")}
            checked={extended && specialBuild}
            onChange={setSpecialBuild}
            disabled={!extended}
          />
        ) : null}
      </div>

      <div className="flex flex-col gap-3">
        <button
          type="button"
          aria-expanded={rulesOpen}
          aria-controls="create-table-rules"
          onClick={() => setRulesOpen((o) => !o)}
          className="flex min-h-[44px] items-center justify-between rounded-md bg-surface px-3 text-left hover:bg-surface-container"
        >
          <span className="text-sm font-bold text-on-surface">{tr("Table rules")}</span>
          <span className="text-xs font-semibold text-on-surface-variant">
            {houseRuleCount(settings)} · {rulesOpen ? tr("Hide") : tr("Change")}
          </span>
        </button>
        {rulesOpen ? (
          <div id="create-table-rules">
            <TableRules value={settings} onChange={setSettings} disabled={busy} />
          </div>
        ) : null}
      </div>

      {!offline && (admission.failed || !admission.config || (admission.config.required && !admission.token)) ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm" role="status">
          <span>{admission.failed
            ? phrase('Security check unavailable.','Проверка недоступна.','Перевірка недоступна.')
            : phrase('Security check…','Проверка безопасности…','Перевірка безпеки…')}</span>
          {admission.failed ? <button type="button" className="min-h-[44px] font-bold underline" onClick={admission.retry}>{tr('Retry')}</button> : null}
        </div>
      ) : null}
      {admission.config?.required ? <div ref={admission.container} className="w-full" /> : null}
      <Button size="lg" type="submit" disabled={!canSubmit || busy}>
        {busy ? tr("Connecting…") : tr("Start Planning")}
      </Button>
    </form>
  );
}


function MapChoice({extended,selected,onSelect,disabled,archipelago=false}){
  const rows=extended?[3,4,5,6,5,4,3]:[3,4,5,4,3];
  const colors=['#2d7650','#d1a852','#9ab671','#ba7751','#66838e'];
  return <label className={`map-size-option ${selected?'selected':''}`}>
    <input type="radio" name="map-size" checked={selected} onChange={onSelect} disabled={disabled} aria-label={tr(extended?'Large map':'Small map')}/>
    <svg className="map-size-preview" viewBox="0 0 120 94" aria-hidden="true">
      <rect width="120" height="94" rx="12" fill="#406e79"/>
      {rows.flatMap((count,row)=>Array.from({length:count},(_,i)=>{
        const size=extended?8:10,shift=archipelago?(i>=Math.ceil(count/2)?1:-1)*size*.6:0,x=60+(i-(count-1)/2)*Math.sqrt(3)*size+shift,y=47+(row-(rows.length-1)/2)*1.5*size;
        const points=Array.from({length:6},(_,k)=>{const a=k*Math.PI/3-Math.PI/2;return `${x+size*Math.cos(a)},${y+size*Math.sin(a)}`}).join(' ');
        return <polygon key={`${row}-${i}`} points={points} fill={colors[(row*3+i*2)%colors.length]} stroke="#f0e5ca" strokeWidth=".6"/>;
      }))}
    </svg>
    <strong>{tr(extended?'Large map':'Small map')}</strong>
    <span>{archipelago?(extended?phrase('30 land tiles · 2–6 players','30 сухопутных плиток · 2–6 игроков','30 суходільних плиток · 2–6 гравців'):phrase('19 land tiles · 2–4 players','19 сухопутных плиток · 2–4 игрока','19 суходільних плиток · 2–4 гравці')):tr(extended?'30 tiles · 2–6 players':'19 tiles · 2–4 players')}</span>
    <span className="map-size-selected" aria-hidden="true">{selected?'✓':''}</span>
  </label>;
}
