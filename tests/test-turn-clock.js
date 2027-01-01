import assert from 'node:assert/strict';
import { refreshTurnClock, decisionState, clockSeconds, clockLabel, clockDurationSeconds, isClockSetting, clockSettingForSeconds, isAsyncClock, editClockDuration, clockDurationParts, clockDurationLabel } from '../shared/turn-clock.js';
import { createGame, settingsError, updateSettings, getPlayerView } from '../shared/gameLogic.js';
import { validate } from '../party/validate.js';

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
// Every whole second in range can be represented, including legacy aliases.
for (let seconds = 0; seconds <= 86400; seconds++) {
  const setting = clockSettingForSeconds(seconds);
  assert.equal(clockDurationSeconds(setting), seconds);
  assert.equal(isClockSetting(setting), true);
}
for (const bad of [-1, 86401, 1.5, NaN, Infinity, '3600', 'custom', true, null, [], {}]) {
  assert.equal(isClockSetting(bad), false);
  assert.match(settingsError({clockMode:bad}), /Invalid value/);
  assert.equal(validate('createGame', {playerName:'Alice', settings:{clockMode:bad}}).ok, false);
  assert.equal(validate('updateSettings', {settings:{clockMode:bad}}).ok, false);
}
for (const value of [0,1,79,120,3599,3600,5415,86400,'off','live','async']) {
  assert.equal(settingsError({clockMode:value}), null);
  assert.equal(validate('createGame', {playerName:'Alice', settings:{clockMode:value}}).payload.settings.clockMode, value);
  assert.equal(validate('updateSettings', {settings:{clockMode:value}}).payload.settings.clockMode, value);
}
assert.equal(isAsyncClock(3599), false);
assert.equal(isAsyncClock(3600), true);
assert.equal(isAsyncClock('async'), true);
assert.equal(isAsyncClock('live'), false);
assert.deepEqual(clockDurationParts(5415), {hours:1,minutes:30,seconds:15});
assert.equal(clockDurationLabel(5415), '01:30:15');
assert.equal(clockDurationLabel('live'), '00:02:00');
assert.equal(clockDurationLabel('async'), '24:00:00');
assert.equal(editClockDuration('off','seconds',79), 59);
assert.equal(editClockDuration('off','seconds',1), 1);
assert.equal(editClockDuration(5415,'hours',24), 'async');
assert.equal(editClockDuration('async','minutes',15), 'async');
assert.equal(editClockDuration('async','hours',0), 'off');
assert.equal(editClockDuration('live','minutes',0), 'off');
assert.equal(editClockDuration(5415,'hours',NaN), 1815);
assert.equal(editClockDuration(5415,'seconds',-1), 5400);
state.settings.clockMode = 5415;
state.phase = 'playing';
state.specialBuildingPhase = false;
state.turnPhase = 'roll';
state.turnNumber = 4;
const custom = refreshTurnClock(state, at);
assert.equal(custom.deadline, at + 5415000);
assert.equal(custom.mode, 5415);
assert.equal(refreshTurnClock(state, at + 5416000).deadline, custom.deadline, 'overtime never resets or forfeits a turn');
assert.equal(refreshTurnClock(JSON.parse(JSON.stringify(state)), at + 5416000).deadline, custom.deadline);
state.turnNumber++;
assert.equal(refreshTurnClock(state, at + 5416000).deadline, at + 5416000 + 5415000);
state.settings.clockMode = 'live';
const legacyDeadline = refreshTurnClock(state, at).deadline;
state.settings.clockMode = 120;
assert.equal(refreshTurnClock(state, at + 5000).deadline, legacyDeadline, 'legacy alias conversion preserves absolute deadline');
state.settings.clockMode = 0;
assert.equal(refreshTurnClock(state, at), null);
assert.equal(updateSettings(game, 'A', {clockMode:5415}).success, true);
assert.equal(getPlayerView(game, 'A').settings.clockMode, 5415);
assert.equal(updateSettings(game, 'guest', {clockMode:0}).success, false);
assert.equal(updateSettings(game, 'A', {clockMode:86401}).success, false);
assert.equal(game.settings.clockMode, 5415);
game.phase = 'playing';
assert.equal(updateSettings(game, 'A', {clockMode:0}).success, false);
console.log('turn clock tests passed (all 86401 durations, legacy compatibility, wire boundaries and saved deadlines)');
