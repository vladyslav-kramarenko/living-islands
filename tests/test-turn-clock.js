import assert from 'node:assert/strict';
import { refreshTurnClock, decisionState, clockSeconds, clockLabel } from '../shared/turn-clock.js';
import { createGame, settingsError, updateSettings, getPlayerView } from '../shared/gameLogic.js';

const state = {
  phase: 'setup', setupPhase: 0, turnNumber: 0, currentPlayerIndex: 0,
  players: [{ id: 'A' }, { id: 'B' }, { id: 'C' }],
  settings: { clockMode: 'live' }
};
const at = 10000;
assert.deepEqual(decisionState(state), { key: 'setup:0:A', players: ['A'] });
assert.equal(refreshTurnClock(state, at).deadline, 130000);
assert.equal(refreshTurnClock(state, at + 10000).deadline, 130000, 'action by same player does not reset');
state.currentPlayerIndex = 1;
assert.deepEqual(refreshTurnClock(state, at + 10000), {
  key: 'setup:0:B', players: ['B'], mode: 'live', deadline: 140000
});
state.setupPhase = 1;
assert.equal(refreshTurnClock(state, at + 20000).deadline, 150000, 'snake setup gives a new clock');
state.phase = 'playing';
state.turnPhase = 'roll';
state.turnNumber = 3;
state.currentPlayerIndex = 2;
const first = refreshTurnClock(state, at + 30000);
state.turnPhase = 'main';
assert.equal(refreshTurnClock(state, at + 40000).deadline, first.deadline, 'rolling does not reset the turn');
state.turnPhase = 'discard';
state.discardingPlayers = [{ playerIndex: 0 }, { playerIndex: 1 }];
const discarding = refreshTurnClock(state, at + 50000);
assert.deepEqual(discarding.players, ['A', 'B']);
state.discardingPlayers.shift();
const remaining = refreshTurnClock(state, at + 60000);
assert.equal(remaining.deadline, discarding.deadline, 'other discard cannot restart deadline');
assert.deepEqual(remaining.players, ['B']);
state.turnPhase = 'robber';
assert.deepEqual(refreshTurnClock(state, at + 70000).players, ['C']);
state.turnPhase = 'main';
assert.deepEqual(refreshTurnClock(state, at + 75000).players, ['C']);
state.specialBuildingPhase = true;
state.specialBuildIndex = 0;
const special = refreshTurnClock(state, at + 80000);
assert.deepEqual(special.players, ['A']);
state.settings.clockMode = 'async';
assert.equal(refreshTurnClock(state, at).deadline, at + 86400000);
const restored = JSON.parse(JSON.stringify(state));
assert.deepEqual(refreshTurnClock(restored, at + 1000), state.turnClock, 'durable snapshot survives reconnect');
assert.equal(clockSeconds(state.turnClock, at + 86402000), -2);
assert.equal(clockLabel(-2), '+0:02');
assert.equal(clockLabel(86400), '24:00:00');
assert.equal(clockLabel(65), '1:05');
assert.equal(clockLabel(0), '0:00');
state.phase = 'finished';
assert.equal(refreshTurnClock(state, at), null);
assert.equal(state.turnClock, undefined);
state.phase = 'setup';
state.settings.clockMode = 'off';
assert.equal(refreshTurnClock(state, at), null);
assert.equal(state.turnClock, undefined);
assert.equal(settingsError({clockMode:'async'}), null);
assert.equal(settingsError({clockMode:'off'}), null);
assert.match(settingsError({clockMode:'instant'}), /Invalid value/);
const game = createGame('CLOCK', {id:'A',name:'Alice',secret:'s'});
assert.equal(game.settings.clockMode, 'off');
assert.equal(updateSettings(game, 'A', {clockMode:'async'}).success, true);
assert.equal(getPlayerView(game,'A').settings.clockMode,'async');
console.log('turn clock tests passed');
