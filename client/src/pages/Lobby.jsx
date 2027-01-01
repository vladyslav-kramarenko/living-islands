import {tr, phrase, useLanguage, LanguageSwitch} from '../lib/i18n.jsx';
import { moduleIds } from '../../../shared/module-registry.js';
import { modeLabel, moduleLabel, ModuleRules } from '../components/landing/ExpansionChoice';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useGameStore } from '../stores/gameStore';
import { TableRules } from '../components/settings/TableRules';
import { Button, Card, FactionStripe, PlayerAvatar } from '../components/ui';
import { Icons } from '../components/ui/icons';
import { colorSeat, factionForSeat, settingsPatch, settingsSummary, tableSettings, unofficialNote } from '../lib/game-ui';

/**
 * In-room, pre-start screen. Matches the "Multiplayer Lobby Var 1" mock at a
 * structural level: room code hero, settings card, expedition members list,
 * start button (for host).
 *
 * The server controls who is in the room; we just render state + expose
 * actions. Host gets the "Start" button; everyone else gets "Waiting…"
 */
export function Lobby({ roomCode, playerId, onStart, onLeave, onCopy, onUpdateSettings, onBotAction, busy }) {
  useLanguage();
  const game = useGameStore((s) => s.game);
  const players = game?.players ?? [];
  // hostId is stable; seat 0 is only the host until someone leaves the lobby.
  const hostId = game?.hostId ?? players[0]?.id;
  const host = players.find((p) => p.id === hostId) ?? players[0];
  const isHost = hostId === playerId;
  const isExtended = game?.isExtended ?? false;
  const maxPlayers = isExtended ? 6 : 4;
  const canStart = isHost && players.length >= 2 && !busy;
  const rules = settingsSummary(game?.settings);
  const [editing, setEditing] = useState(false);
  // Allowed, but labelled (F17): 2 players, or the big board with 2-4.
  const modules=moduleIds(game);
  const unofficial = players.length >= 2 && modules.length===0 ? unofficialNote({ isExtended, playerCount: players.length }) : null;

  const expeditionMembers = useMemo(() => {
    return Array.from({length:maxPlayers},(_,i)=>players.find((p,j)=>colorSeat(p,j)===i)??null);
  }, [players, maxPlayers]);

  return (
    <main className="min-h-dvh bg-surface pb-[env(safe-area-inset-bottom)]">
      {/* Top bar */}
      <header className="flex items-center justify-between px-6 pb-4 pt-[max(24px,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={onLeave}
          aria-label={tr("Leave")}
          className="rounded-full p-2 text-primary hover:bg-surface-container"
        >
          <Icons.ArrowLeft />
        </button>
        <span className="text-sm font-extrabold uppercase tracking-widest text-primary">{tr("Expedition")} {roomCode}
        </span>
        <LanguageSwitch />
      </header>

      <div className="mx-auto flex max-w-xl flex-col gap-6 px-6 pb-10">
        {/* Room code hero */}
        <Card tone="low" className="relative flex flex-col gap-4">
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-on-surface/60">{tr("Share to Invite")} </p>
          <h1 className="text-6xl font-extrabold tracking-display text-primary">{roomCode}</h1>
          <Button variant="secondary" icon={<Icons.Copy size={16} />} onClick={onCopy}>{tr("Copy Link")} </Button>
        </Card>

        {/* Settings summary */}
        <Card tone="surface" padded>
          <h2 className="mb-3 text-base font-bold text-on-surface">{tr("Expedition Charter")}</h2>
          <ul className="flex flex-col gap-2 text-sm">
            <SettingRow label={phrase('Mode','Режим','Режим')} value={modules.length?modules.map(moduleLabel).join(" + "):modeLabel("base")} />
            <SettingRow label={tr("Map")} value={isExtended ? tr("Large map") : tr("Small map")} />
            {rules.map((r) => (
              <SettingRow key={r.key} label={r.label} value={r.value} house={r.house} />
            ))}
          </ul>
          {modules.map(id=><ModuleRules key={id} id={id}/>)}
          {isHost && onUpdateSettings ? (
            <Button variant="secondary" className="mt-3 w-full" onClick={() => setEditing(true)} disabled={busy}>{tr("Change rules")} </Button>
          ) : null}
          {unofficial ? (
            <p role="note" data-testid="unofficial-note" className="mt-3 rounded-md bg-surface-container px-3 py-2 text-sm text-on-surface-variant">
              {unofficial}
            </p>
          ) : null}
        </Card>

        {/* Expedition members */}
        <section className="flex flex-col gap-3">
          <header className="flex items-baseline justify-between">
            <h2 className="text-xl font-bold text-on-surface">{tr("Expedition Members")}</h2>
            <span className="text-sm text-on-surface/50">
              ({players.length}/{maxPlayers})
            </span>
          </header>

          <div className="flex flex-col gap-2">
            {expeditionMembers.map((p, i) =>
              p ? (
                <PlayerRow
                  key={p.id}
                  player={p}
                  seatIndex={i}
                  isYou={p.id === playerId}
                  isHost={p.id === hostId}
                  manageBot={isHost&&p.botDifficulty&&onBotAction?onBotAction:null}
                  busy={busy}
                />
              ) : (
                <EmptySeat key={`empty-${i}`} index={i} addBot={isHost&&onBotAction?onBotAction:null} busy={busy} />
              )
            )}
          </div>
        </section>

        {/* Action */}
        <div className="pt-2">
          {isHost ? (
            <Button
              size="lg"
              className="w-full"
              icon={<Icons.Play size={18} />}
              disabled={!canStart}
              onClick={onStart}
            >
              {players.length < 2 ? tr("Waiting for a Friend") : tr("Start Expedition")}
            </Button>
          ) : (
            <Card tone="low" className="text-center text-sm text-on-surface-variant">{tr("Waiting for the host to begin the expedition…")} </Card>
          )}
        </div>
      </div>
      {editing ? (
        <RulesSheet current={game?.settings} onSave={onUpdateSettings} onClose={() => setEditing(false)} />
      ) : null}
    </main>
  );
}

function SettingRow({ label, value, house = false }) {
  useLanguage();
  return (
    <li className="flex items-center justify-between gap-3" data-setting={label}>
      <span className="text-xs font-bold uppercase tracking-wider text-on-surface/60">{tr(label)}</span>
      <span className="flex items-center gap-2 text-sm font-semibold text-on-surface">
        {house ? (
          <span className="rounded-full bg-secondary/15 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-secondary">{tr("House rule")} </span>
        ) : null}
        <span data-setting-value>{tr(value)}</span>
      </span>
    </li>
  );
}

/** Host's sheet for changing the table rules before Start (Phase 2.5). */
function RulesSheet({ current, onSave, onClose }) {
  useLanguage();
  const [draft, setDraft] = useState(() => tableSettings(current));
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    const ok = await onSave(settingsPatch(current, draft));
    setSaving(false);
    if (ok) onClose();
  };
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-on-surface/50 px-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="rules-title"
        className="flex max-h-[calc(100dvh-32px)] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-xl bg-surface-low p-5 shadow-ambient"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="rules-title" className="text-xl font-bold text-on-surface">{tr("Table rules")}</h2>
        <TableRules value={draft} onChange={setDraft} disabled={saving} />
        <div className="flex justify-end gap-2">
          <Button variant="tertiary" onClick={onClose} disabled={saving}>{tr("Cancel")}</Button>
          <Button onClick={save} disabled={saving}>{saving ? tr("Saving…") : tr("Save rules")}</Button>
        </div>
      </div>
    </div>,
    document.body
  );
}


function PlayerRow({ player, seatIndex, isYou, isHost, manageBot, busy }) {
  useLanguage();
  // The colour is fixed when the player joins and kept through the seat
  // shuffle at start (U10); older saved games fall back to the seat.
  const slot = colorSeat(player, seatIndex);
  const faction = factionForSeat(slot);
  return (
    <div data-player={player.name} data-faction={faction} className="relative overflow-hidden rounded-xl bg-surface-low p-3 pl-5">
      <FactionStripe faction={faction} />
      <div className="flex items-center gap-3">
        {/* Shared avatar primitive — same visual language as the Board top
            strip so players see one identity across screens. */}
        <PlayerAvatar
          seat={slot ?? 0}
          name={player.name}
          size={40}
          connected={player.connected !== false}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-base font-bold text-on-surface">{player.name}</p>
            {isHost ? <Badge>{tr("Host")}</Badge> : null}
            {isYou ? <Badge tone="secondary">{tr("You")}</Badge> : null}
            {player.botDifficulty?<Badge tone="secondary">{botLabel(player.botDifficulty)}</Badge>:null}
          </div>
          <p className="text-xs font-semibold uppercase tracking-wider text-on-surface/50">{tr("Faction:")} {faction}
          </p>
        </div>
        {manageBot?<div className="flex shrink-0 items-center gap-1">
          <select className="rounded-lg border border-outline-variant bg-surface px-2 py-2 text-xs font-bold" aria-label={phrase(`Difficulty ${player.name}`,`Сложность ${player.name}`,`Складність ${player.name}`)} value={player.botDifficulty} disabled={busy} onChange={e=>manageBot('changeBot',{playerId:player.id,difficulty:e.target.value})}>
            {['easy','medium','hard'].map(d=><option key={d} value={d}>{botLabel(d)}</option>)}
          </select>
          <button type="button" disabled={busy} className="rounded-lg bg-surface-high p-2 text-secondary font-bold" aria-label={phrase(`Remove ${player.name}`,`Удалить ${player.name}`,`Видалити ${player.name}`)} onClick={()=>manageBot('removeBot',{playerId:player.id})}>×</button>
        </div>:player.botDifficulty?<Badge>{phrase('AI','ИИ','ШІ')}</Badge>:<StatusBadge connected={player.connected !== false} />}
      </div>
    </div>
  );
}

function botLabel(d){
  return d==='easy'?phrase('Easy','Лёгкий','Легкий'):d==='medium'?phrase('Medium','Средний','Середній'):phrase('Hard','Сложный','Складний');
}
function EmptySeat({ index, addBot, busy }) {
  useLanguage();
  return (
    <div className={`flex items-center gap-3 rounded-xl bg-surface-low/50 p-3 pl-5 ${addBot?'':'opacity-60'}`} data-empty-seat={index}>
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-high text-on-surface/40">
        <Icons.UserPlus size={16} />
      </div>
      <p className="min-w-0 flex-1 text-sm italic text-on-surface/50">{tr("Seat")} {index + 1} {tr("open — send the code")}</p>
      {addBot?<select className="rounded-lg border border-outline-variant bg-surface px-2 py-2 text-sm font-bold text-primary" aria-label={phrase(`Add bot to seat ${index+1}`,`Бот в слот ${index+1}`,`Бот у слот ${index+1}`)} value="" disabled={busy} onChange={e=>{const difficulty=e.target.value;if(difficulty)addBot('addBot',{slot:index,difficulty});}}>
        <option value="" disabled>{phrase('+ Bot','+ Бот','+ Бот')}</option>
        {['easy','medium','hard'].map(d=><option key={d} value={d}>{botLabel(d)}</option>)}
      </select>:null}
    </div>
  );
}

function Badge({ children, tone = 'primary' }) {
  useLanguage();
  const cls = tone === 'primary'
    ? 'bg-primary/10 text-primary'
    : 'bg-secondary/15 text-secondary';
  return (
    <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${cls}`}>
      {children}
    </span>
  );
}

function StatusBadge({ connected }) {
  useLanguage();
  return (
    <span
      className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold ${
        connected ? 'bg-primary/5 text-primary' : 'bg-surface-container text-on-surface/50'
      }`}
    >
      <span
        className={`inline-block h-2 w-2 rounded-full ${connected ? 'bg-primary' : 'bg-on-surface/30'}`}
      />
      {connected ? tr("Online") : tr("Away")}
    </span>
  );
}

export default Lobby;
