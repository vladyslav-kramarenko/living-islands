/**
 * A friendly, advisory decision clock, never an automatic move/forfeit.
 * The room persists the absolute deadline. Clients render it without writing
 * each second; pausing a tab or reconnecting does not restart the clock.
 */
export const CLOCK_MODES = Object.freeze({ off: 0, live: 120, async: 86400 });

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
  const seconds = Object.hasOwn(CLOCK_MODES, mode) ? CLOCK_MODES[mode] : 0;
  const decision = decisionState(game);
  if (!seconds || !decision) {
    delete game.turnClock;
    return null;
  }
  const old = game.turnClock;
  const same = old?.key === decision.key && old.mode === mode && Number.isFinite(old.deadline);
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
