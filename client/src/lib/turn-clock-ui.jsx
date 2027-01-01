import { useEffect, useRef, useState } from 'react';
import { phrase, useLanguage } from './i18n.jsx';
import { clockSeconds, clockLabel, decisionState, isAsyncClock } from '../../../shared/turn-clock.js';

const ALERT_KEY = 'islands-local-turn-alerts-v1';

function enabledLocally() {
  try { return localStorage.getItem(ALERT_KEY) === 'on'; }
  catch { return false; }
}

function savePreference(enabled) {
  try { localStorage.setItem(ALERT_KEY, enabled ? 'on' : 'off'); }
  catch {}
}

export function TurnClockBadge({ game, playerId }) {
  useLanguage();
  const clock = game?.turnClock;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!clock) return;
    const update = () => setNow(Date.now());
    update();
    const interval = setInterval(update, 500);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', update);
    };
  }, [clock?.deadline]);
  const seconds = clockSeconds(clock, now);
  if (seconds == null) return null;
  const overdue = seconds <= 0;
  const self = clock.players?.includes(playerId);
  const title = overdue
    ? phrase('Overtime · play may continue', 'Время вышло · ходить можно', 'Час вичерпано · можна ходити')
    : self
      ? phrase('Your time to act', 'Ваше время на ход', 'Ваш час на хід')
      : phrase('Time to act', 'Время на ход', 'Час на хід');
  return <div className="mx-auto mb-1 flex w-fit items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold"
    style={{ color: overdue ? '#8a4d19' : '#235845', backgroundColor: overdue ? '#fff0d1' : '#e4eee5', borderColor: overdue ? '#d9ad74' : '#b8d0bb' }}
    data-testid="turn-clock" data-mode={clock.mode} data-deadline={clock.deadline} data-overdue={overdue ? 'true' : 'false'} title={title}>
    <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <circle cx="10" cy="10" r="7.5"/><path d="M10 5.5v5l3.5 2"/>
    </svg>
    <span>{overdue ? phrase('Overtime','Сверх времени','Понад час') : isAsyncClock(clock.mode) ? phrase('Async','Асинхронно','Асинхронно') : phrase('Clock','Таймер','Таймер')}</span>
    <span role="timer" aria-label={title} style={{fontVariantNumeric:'tabular-nums'}}>{clockLabel(seconds)}</span>
  </div>;
}

async function showTurnAlert(roomCode, actionKey) {
  // Called only after explicit browser permission, and only while this
  // document is hidden. There is no server push subscription or email service.
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const title = phrase('Your move · Living Islands','Ваш ход · Living Islands','Ваш хід · Living Islands');
  const options = {
    body: phrase('Return to the game when ready.', 'Вернитесь в игру, когда будете готовы.', 'Поверніться до гри, коли будете готові.'),
    tag: `islands-${roomCode}-${actionKey}`,
  };
  try {
    // Installed mobile PWAs require registration.showNotification rather
    // than the desktop Notification constructor. Never ask for permission here.
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration?.active && registration.showNotification) {
      await registration.showNotification(title, options);
      return;
    }
  } catch {}
  try { new Notification(title, options); } catch {}
}

export function useTurnAlerts({ game, playerId, roomCode, ready }) {
  const last = useRef({ initialized: false, key: null, roomCode: null });
  useEffect(() => {
    if (!ready || !game || !playerId) {
      last.current = { initialized: false, key: null, roomCode: null };
      return;
    }
    const state = decisionState(game);
    const key = state?.players.includes(playerId) ? state.key : null;
    const previous = last.current;
    last.current = { initialized: true, key, roomCode };
    if (!previous.initialized || previous.roomCode !== roomCode || !key || key === previous.key) return;
    if (document.hidden && enabledLocally()) void showTurnAlert(roomCode, key);
  }, [game, playerId, roomCode, ready]);
}

export function TurnAlertPreference() {
  useLanguage();
  const supported = typeof Notification !== 'undefined' && typeof Notification.requestPermission === 'function';
  const [permission, setPermission] = useState(() => supported ? Notification.permission : 'unavailable');
  const [enabled, setEnabled] = useState(enabledLocally);
  const [pending, setPending] = useState(false);
  const toggle = async () => {
    if (enabled && permission === 'granted') {
      savePreference(false);
      setEnabled(false);
      return;
    }
    if (!supported || permission === 'denied') return;
    setPending(true);
    try {
      const grant = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      const allow = grant === 'granted';
      setPermission(grant);
      savePreference(allow);
      setEnabled(allow);
    } catch {
      savePreference(false);
      setEnabled(false);
    } finally { setPending(false); }
  };
  const active = enabled && permission === 'granted';
  const label = phrase('Hidden-tab turn alerts', 'Уведомления о ходе', 'Сповіщення про хід');
  const hint = permission === 'denied'
    ? phrase('Blocked in browser settings.', 'Запрещено в настройках браузера.', 'Заборонено в налаштуваннях браузера.')
    : !supported
      ? phrase('Not supported by this browser.', 'Браузер не поддерживает уведомления.', 'Браузер не підтримує сповіщення.')
      : phrase('Only while the game tab stays open and connected.', 'Только пока вкладка открыта и подключена.', 'Лише доки вкладка відкрита й підключена.');
  return <div className="flex flex-col gap-1 px-4 py-2 text-xs text-on-surface-variant">
    <button type="button" role="switch" aria-checked={active} aria-label={label} onClick={toggle}
      disabled={pending || !supported || permission === 'denied'}
      className="flex items-center justify-between gap-2 rounded-lg border border-outline-variant bg-surface px-2 py-2 font-bold text-on-surface disabled:opacity-50">
      <span>{label}</span><span aria-hidden="true">{active ? '✓' : '○'}</span>
    </button>
    <p className="text-[10px] leading-tight">{hint}</p>
  </div>;
}
