import {tr, phrase, useLanguage, LanguageSwitch} from '../../lib/i18n.jsx';
import { TABLE_RULES, VICTORY_POINT_RANGE, DEFAULT_TABLE_SETTINGS, tableSettings } from '../../lib/game-ui';
import { clockDurationParts, clockDurationSeconds, clockSettingForSeconds, editClockDuration } from '../../../../shared/turn-clock.js';

/**
 * The table-rule controls (Phase 2.5), shared by the Create screen and the
 * host's lobby sheet. Each rule shows its official value first and marks it.
 *
 *   <TableRules value={settings} onChange={(next) => ...} disabled={busy} />
 */
export function TableRules({ value, onChange, disabled = false }) {
  useLanguage();
  const s = tableSettings(value);
  const set = (key, v) => onChange({ ...s, [key]: v });
  return (
    <div className="flex flex-col gap-3" data-testid="table-rules">
      {TABLE_RULES.map((rule) => (
        <div key={rule.key} className="flex flex-col gap-1.5 rounded-md bg-surface p-3">
          <div className="flex items-baseline justify-between gap-2">
            <span id={`rule-${rule.key}`} className="text-sm font-bold text-on-surface">{tr(rule.label)}</span>
          </div>
          {rule.kind === 'duration' ? (
            <TurnDuration value={s[rule.key]} labelledBy={`rule-${rule.key}`} disabled={disabled} onChange={(v) => set(rule.key, v)} />
          ) : rule.options ? (
            <div role="radiogroup" aria-labelledby={`rule-${rule.key}`} className="grid grid-cols-2 gap-1 rounded-full bg-surface-high p-1">
              {rule.options.map(([v, text]) => {
                const active = s[rule.key] === v;
                const official = DEFAULT_TABLE_SETTINGS[rule.key] === v;
                return (
                  <button
                    key={String(v)}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={disabled}
                    onClick={() => set(rule.key, v)}
                    className={`min-h-[40px] rounded-full px-3 text-xs font-bold transition-colors disabled:opacity-40 ${
                      active ? 'bg-primary text-on-primary shadow-ambient' : 'text-on-surface-variant hover:bg-surface-highest'
                    }`}
                  >
                    {tr(text)}{official ? tr(" (official)") : ''}
                  </button>
                );
              })}
            </div>
          ) : (
            <Stepper
              labelledBy={`rule-${rule.key}`}
              value={s[rule.key]}
              min={VICTORY_POINT_RANGE.min}
              max={VICTORY_POINT_RANGE.max}
              official={DEFAULT_TABLE_SETTINGS[rule.key]}
              disabled={disabled}
              onChange={(v) => set(rule.key, v)}
            />
          )}
          <p className="text-xs text-on-surface-variant">{tr(rule.hint)}</p>
        </div>
      ))}
    </div>
  );
}

/** Three independent numeric fields cover every second from zero to 24h.
 * Presets are shortcuts, not a second setting. */
function TurnDuration({ value, labelledBy, disabled, onChange }) {
  const seconds = clockDurationSeconds(value);
  const parts = clockDurationParts(value);
  const units = [
    ['hours', phrase('Hours','Часы','Години'), 24],
    ['minutes', phrase('Minutes','Минуты','Хвилини'), 59],
    ['seconds', phrase('Seconds','Секунды','Секунди'), 59],
  ];
  const presets = [
    [0, phrase('Off','Выкл.','Вимк.')],
    [120, phrase('2 min','2 мин','2 хв')],
    [600, phrase('10 min','10 мин','10 хв')],
    [3600, phrase('1 h','1 ч','1 год')],
    [86400, phrase('24 h','24 ч','24 год')],
  ];
  return <div className="flex min-w-0 flex-col gap-2" role="group" aria-labelledby={labelledBy} data-testid="turn-duration">
    <div className="grid grid-cols-3 gap-2">
      {units.map(([unit,label,max]) => <label key={unit} className="flex min-w-0 flex-col gap-1 text-center">
        <span className="text-[11px] font-semibold text-on-surface-variant">{label}</span>
        <input type="number" inputMode="numeric" min="0" max={max} step="1"
          value={parts[unit]} aria-label={label} data-clock-unit={unit}
          disabled={disabled || (parts.hours === 24 && unit !== 'hours')}
          onFocus={(event)=>event.currentTarget.select()}
          onChange={(event)=>onChange(editClockDuration(value,unit,event.currentTarget.valueAsNumber))}
          className="min-h-[44px] w-full min-w-0 rounded-lg border border-outline-variant bg-surface-low px-1 text-center text-lg font-extrabold text-primary tabular-nums disabled:opacity-45"
        />
      </label>)}
    </div>
    <div className="grid grid-cols-5 gap-1">
      {presets.map(([duration,label]) => <button type="button" key={duration} disabled={disabled}
        aria-pressed={seconds === duration} onClick={()=>onChange(clockSettingForSeconds(duration))}
        className={`min-h-[44px] min-w-0 rounded-lg px-1 text-xs font-bold transition-colors disabled:opacity-40 ${seconds === duration ? 'bg-primary text-on-primary' : 'bg-surface-high text-on-surface-variant hover:bg-surface-highest'}`}>
        {label}
      </button>)}
    </div>
  </div>;
}

function Stepper({ labelledBy, value, min, max, official, disabled, onChange }) {
  useLanguage();
  const btn = 'flex h-10 w-10 items-center justify-center rounded-full bg-surface-high text-lg font-extrabold text-on-surface disabled:opacity-40';
  return (
    <div className="flex items-center gap-3" role="group" aria-labelledby={labelledBy}>
      <button type="button" className={btn} aria-label={tr("Fewer points")} disabled={disabled || value <= min} onClick={() => onChange(value - 1)}>−</button>
      <span className="min-w-[5.5rem] text-center text-base font-extrabold text-primary" aria-live="polite" data-testid="points-to-win">
        {value}{value === official ? tr(" (official)") : ''}
      </span>
      <button type="button" className={btn} aria-label={tr("More points")} disabled={disabled || value >= max} onClick={() => onChange(value + 1)}>+</button>
    </div>
  );
}

export default TableRules;
