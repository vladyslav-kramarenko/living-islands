/**
 * A friendly, advisory decision clock, never an automatic move/forfeit.
 * The room persists the absolute deadline. Clients render it without writing
 * each second; pausing a tab or reconnecting does not restart the clock.
 */
// Keep the three legacy wire values valid for existing rooms and clients.
export const CLOCK_MODES = Object.freeze({ off: 0, live: 120, async: 86400 });
export const MAX_CLOCK_SECONDS = 24 * 60 * 60;
export const ASYNC_CLOCK_SECONDS = 60 * 60;

export function isClockSetting(value) {
  return (typeof value === 'string' && Object.hasOwn(CLOCK_MODES, value)) ||
    (Number.isInteger(value) && value >= 0 && value <= MAX_CLOCK_SECONDS);
}
export function clockDurationSeconds(value) {
  if (!isClockSetting(value)) return 0;
  return typeof value === 'string' ? CLOCK_MODES[value] : value;
}
// Keep the old presets' wire representation; arbitrary durations are seconds.
export function clockSettingForSeconds(seconds) {
  if (!Number.isInteger(seconds) || seconds < 0 || seconds > MAX_CLOCK_SECONDS) {
    throw new RangeError('Invalid clock duration');
  }
  return Object.keys(CLOCK_MODES).find(mode => CLOCK_MODES[mode] === seconds) ?? seconds;
}
export function isAsyncClock(value) {
  return clockDurationSeconds(value) >= ASYNC_CLOCK_SECONDS;
}

export function clockDurationParts(value) {
  const seconds = clockDurationSeconds(value);
  return { hours: Math.floor(seconds / 3600), minutes: Math.floor(seconds / 60) % 60, seconds: seconds % 60 };
}
export function editClockDuration(value, part, input) {
  const parts = clockDurationParts(value);
  if (!Object.hasOwn(parts, part)) throw new RangeError('Unknown clock unit');
  const max = part === 'hours' ? 24 : 59;
  parts[part] = Math.max(0, Math.min(max, Number.isFinite(input) ? Math.trunc(input) : 0));
  return clockSettingForSeconds(Math.min(MAX_CLOCK_SECONDS, parts.hours * 3600 + parts.minutes * 60 + parts.seconds));
}
export function clockDurationLabel(value) {
  const { hours, minutes, seconds } = clockDurationParts(value);
  return [hours, minutes, seconds].map(n => String(n).padStart(2, '0')).join(':');
}

/** Public action-holder(s), for clocks and in-tab alerts. No hand information. */
export function decisionState(game) {
  if (!game || !['setup', 'playing'].includes(game.phase)) return null;
  const players = game.players ?? [];
  const turn = game.turnNumber ?? 0;
  if (game.phase === 'setup') {
    const active = players[game.currentPlayerIndex];
    return active ? { key: `setup:${game.setupPhase ?? 0}:${active.id}`, players: [active.id] } : null;
  }
  if (game.turnPhase === 'discard') {
    // Several players may owe discards simultaneously. Removing one from
    // the list must not grant those remaining a new deadline.
    const pending = (game.discardingPlayers ?? []).map(d => players[d.playerIndex]?.id).filter(Boolean);
    return pending.length ? { key: `discard:${turn}`, players: pending } : null;
  }
  if (game.specialBuildingPhase) {
    const active = players[game.specialBuildIndex];
    return active ? { key: `special:${turn}:${active.id}`, players: [active.id] } : null;
  }
  const active = players[game.currentPlayerIndex];
  // Rolling, moving the robber, building and trading belong to the same turn.
  return active ? { key: `turn:${turn}:${active.id}`, players: [active.id] } : null;
}

export function refreshTurnClock(game, now = Date.now()) {
  if (!game) return null;
  const mode = game.settings?.clockMode ?? 'off';
  const seconds = clockDurationSeconds(mode);
  const decision = decisionState(game);
  if (!seconds || !decision) {
    delete game.turnClock;
    return null;
  }
  const old = game.turnClock;
  const same = old?.key === decision.key && clockDurationSeconds(old.mode) === seconds && Number.isFinite(old.deadline);
  game.turnClock = {
    ...decision,
    mode,
    deadline: same ? old.deadline : now + seconds * 1000,
  };
  return game.turnClock;
}

/** Signed seconds: positive before deadline, negative for friendly overtime. */
export function clockSeconds(clock, now = Date.now()) {
  if (!Number.isFinite(clock?.deadline)) return null;
  return Math.ceil((clock.deadline - now) / 1000);
}

export function clockLabel(seconds) {
  if (!Number.isFinite(seconds)) return '';
  let left = Math.abs(seconds);
  const hours = Math.floor(left / 3600);
  left %= 3600;
  const minutes = Math.floor(left / 60);
  const sec = left % 60;
  const pad = n => String(n).padStart(2, '0');
  return (seconds < 0 ? '+' : '') + (hours ? `${hours}:${pad(minutes)}:${pad(sec)}` : `${minutes}:${pad(sec)}`);
}
