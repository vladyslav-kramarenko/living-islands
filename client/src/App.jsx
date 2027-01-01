import {MODULE_PROTOCOL_VERSION} from '../../shared/module-registry.js';
import {tr, phrase, useLanguage, LanguageSwitch} from './lib/i18n.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Landing } from './pages/Landing';
import { Lobby } from './pages/Lobby';
import { Board } from './pages/Board';
import { useGameStore } from './stores/gameStore';
import { useRoom, leaveRoom } from './hooks/useRoom';
import { friendlyError, OFFLINE, TIMEOUT } from './lib/partykit-client';
import { useScreenWakeLock } from './hooks/useScreenWakeLock';
import { useOnline } from './hooks/useOnline';
import { generateRoomCode } from './lib/room-code';
import { describeEntryError, isRoomTaken, OFFLINE_HINT } from './lib/entry-errors';
import { checkClientRelease, reloadClient, CLIENT_UPDATE_REQUIRED, PREVIEW_AUTH_REQUIRED } from './lib/release-check.js';
import {
  getActiveGame,
  saveActiveGame,
  getProfile,
  saveProfile,
  upsertRecentRoom,
  getRecentRooms,
  forgetRecentRoom,
  clearActiveGame,
} from './lib/cache';

const SESSION_KEY = 'clubcatan:session';

/**
 * Per-room join token (U53). Sent with joinGame; the server hands back the
 * same seat for a repeated join from this phone instead of a duplicate.
 */
function joinTokenFor(roomCode) {
  const key = `clubcatan:joinToken:${roomCode}`;
  try {
    let t = localStorage.getItem(key);
    if (!t) {
      t = globalThis.crypto?.randomUUID?.() ?? null;
      if (t) localStorage.setItem(key, t);
    }
    return t ?? undefined;
  } catch { return undefined; }
}

/** Re-bind errors that mean the seat really is gone; everything else is retried. */
const SEAT_GONE_ERRORS = new Set(['Game not found', 'Player not found in game', 'Invalid seat secret']);
const RETRY_DELAYS_MS = [2000, 4000, 8000];

/** How long a fresh create/join waits for its socket to open (U22). */
const OPEN_TIMEOUT_MS = 12_000;

function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function saveSession(session) {
  if (!session) {
    localStorage.removeItem(SESSION_KEY);
    return;
  }
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch {}
}

/**
 * Root of the ClubCatan client.
 *
 * Routing is state-driven (not URL-driven — PartyKit's single-room URL already
 * identifies the game). The three screens:
 *
 *   Landing  — no active room. User creates or joins.
 *   Lobby    — in a room, game.phase === 'waiting'.
 *   Board    — in a room, game.phase in { 'setup' | 'playing' | 'finished' }.
 *
 * Session (roomCode + playerId + name) persists in localStorage so a hard
 * reload auto-reconnects. The gameStore is rehydrated from IndexedDB
 * `activeGame` while the socket handshakes, then overwritten by the server's
 * authoritative view.
 */
function App() {
  useLanguage();
  const [session, setSession] = useState(loadSession);
  const [defaultName, setDefaultName] = useState('');
  const [busy, setBusy] = useState(false);
  // Home-screen failure banner: { text, retry, attempt } (U22).
  const [error, setError] = useState(null);
  const online = useOnline();

  // A create/join in flight. Its socket is open but there is no seat yet, so
  // the home screen (and the form the player filled in) stays up until the
  // server says yes. No room code is shown for a room that may never exist.
  const [pending, setPending] = useState(null); // { roomCode } | null
  const roomCode = session?.roomCode ?? pending?.roomCode ?? null;

  // Who this socket should be on the server: a seat (playerId + secret), a
  // spectator slot, or nobody yet (fresh create/join in progress). The socket
  // client re-binds this identity on every (re)open; see partykit-client.js.
  const identity = session?.playerId
    ? { playerId: session.playerId, secret: session.secret }
    : session?.spectator
      ? { spectator: true, name: session.name }
      : null;
  const sessionRef = useRef(session);
  sessionRef.current = session;

  // Re-bind trouble that is NOT "your seat is gone": slow ack, socket died
  // mid-bind, server hiccup. We keep the session and keep trying (F11).
  const [bindTrouble, setBindTrouble] = useState(false);
  const [recovery, setRecovery] = useState(null);
  const retryTimerRef = useRef(null);
  const retryAttemptRef = useRef(0);
  const clearRetry = () => {
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    retryTimerRef.current = null;
  };

  const onBound = useCallback((result) => {
    clearRetry();
    retryAttemptRef.current = 0;
    setBindTrouble(false);
    setRecovery(null);
    if (result?.gameState) useGameStore.getState().setGame(result.gameState);
    // A seat from before secrets existed gets one minted on first reconnect.
    const s = sessionRef.current;
    if (result?.secret && s?.playerId && !s.secret) {
      const upgraded = { ...s, secret: result.secret };
      setSession(upgraded);
      saveSession(upgraded);
      upsertRecentRoom({ code: upgraded.roomCode, playerId: upgraded.playerId, secret: upgraded.secret, name: upgraded.name }).catch(() => {});
    }
  }, []);

  const onBindError = useCallback(async (err) => {
    const s = sessionRef.current;
    if (!s?.roomCode) return;
    if (SEAT_GONE_ERRORS.has(err?.message)) {
      // The server says this seat no longer exists (room expired after 7 idle
      // days, or the secret doesn't match). Only now is the session stale.
      console.warn('[app] seat is gone — clearing session', err?.message);
      clearRetry();
      setBindTrouble(false);
      await leaveRoom(s.roomCode);
      forgetRecentRoom(s.roomCode).catch(() => {});
      saveSession(null);
      setSession(null);
      useGameStore.getState().pushNotification(tr("That game has ended."));
      return;
    }
    if (err?.message === 'Refresh to play this expansion') {
      clearRetry();
      setRecovery(describeEntryError(err));
      setBindTrouble(true);
      return; // compatibility error: don't endlessly retry the same build
    }
    // Anything else is transient: keep the seat, retry with backoff.
    setBindTrouble(true);
    // TIMEOUT already recycled the socket and OFFLINE means partysocket is
    // reconnecting on its own; both re-bind on the next open. Other errors
    // need a nudge.
    if (err?.message === TIMEOUT || err?.message === OFFLINE) return;
    clearRetry();
    const delay = RETRY_DELAYS_MS[Math.min(retryAttemptRef.current, RETRY_DELAYS_MS.length - 1)];
    retryAttemptRef.current += 1;
    retryTimerRef.current = setTimeout(() => clientRef.current?.reconnectNow(), delay);
  }, []);

  const retryNow = useCallback(() => {
    clearRetry();
    clientRef.current?.reconnectNow();
  }, []);

  const { client, status, bound } = useRoom(roomCode, { identity, onBound, onBindError });
  const clientRef = useRef(null);
  useEffect(() => { clientRef.current = client; }, [client]);
  // Dev-only escape hatch for poking the protocol from DevTools:
  //   __cc.call('placeRoad', { edgeKey: 'e_0_0_0' })
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.__cc = client ?? undefined;
  }, [client]);
  // Detect a stale cached page on landing and on foreground return.
  // Never interrupt a healthy, already-bound game for an optional update.
  useEffect(() => {
    if (session?.roomCode || !online) return;
    let cancelled = false;
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      const issue = await checkClientRelease(__APP_COMMIT__);
      if (!cancelled && (issue === CLIENT_UPDATE_REQUIRED || issue === PREVIEW_AUTH_REQUIRED)) {
        setError(previous => previous ?? describeEntryError(new Error(issue)));
      }
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => { cancelled = true; document.removeEventListener('visibilitychange', check); };
  }, [session?.roomCode, online]);

  // A failed re-bind can be an expired preview cookie or outdated client.
  // Keep the saved seat, and only offer reload/sign-in after a confirmed check.
  useEffect(() => {
    if (!session?.roomCode || bound || !online) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const issue = await checkClientRelease(__APP_COMMIT__);
      if (!cancelled && (issue === CLIENT_UPDATE_REQUIRED || issue === PREVIEW_AUTH_REQUIRED)) {
        setRecovery(describeEntryError(new Error(issue)));
      }
    }, 1500);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [session?.roomCode, status, bound, online]);

  const game = useGameStore((s) => s.game);
  const setGame = useGameStore((s) => s.setGame);
  const notifications = useGameStore((s) => s.notifications);
  const pushNotification = useGameStore((s) => s.pushNotification);

  // Keep the screen awake while actively in a room.
  useScreenWakeLock(!!session?.roomCode);

  // First-run: rehydrate profile name (for the landing form) and any cached
  // snapshot for the last active room (makes reload feel instant).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const profile = await getProfile();
      if (cancelled) return;
      if (profile?.nickname) setDefaultName(profile.nickname);
      if (session?.roomCode) {
        const cached = await getActiveGame(session.roomCode);
        if (!cancelled && cached?.snapshot) setGame(cached.snapshot);
      }
    })();
    return () => { cancelled = true; };
    // Only run on mount — we only care about boot-time rehydrate.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  // ---- Invite links -------------------------------------------------------
  // ?room=CODE from a shared link. Kept until the player is actually seated
  // in that game (or chooses otherwise), so a failed join can be retried.
  const [invitedCode, setInvitedCode] = useState(() => {
    try {
      return new URL(window.location.href).searchParams.get('room')?.toUpperCase() || null;
    } catch { return null; }
  });
  const clearInvite = useCallback(() => {
    setInvitedCode(null);
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('room')) {
        url.searchParams.delete('room');
        window.history.replaceState({}, '', url.toString());
      }
    } catch {}
  }, []);

  // ---- Create / join -----------------------------------------------------

  /** Wait for the socket of `code` (opened by useRoom) to be open. */
  const openClientFor = (code) =>
    waitFor(() => {
      const c = clientRef.current;
      return c && c.roomCode === code && c.isOpen ? c : null;
    }, { timeoutMs: OPEN_TIMEOUT_MS });

  /** A create/join failed: close its socket and say why on the home screen. */
  const failEntry = useCallback(async (err, attempt) => {
    const detail = describeEntryError(err, attempt);
    await leaveRoom();
    setPending(null);
    setError({ ...detail, attempt });
  }, []);

  /** The server gave us a seat: this is the moment the session exists. */
  const seatTaken = useCallback(async (roomCode, playerName, result, { host = false } = {}) => {
    if (result?.gameState) setGame(result.gameState);
    const s = { roomCode, playerId: result.playerId, secret: result.secret, name: playerName };
    clearInvite();
    setSession(s);
    saveSession(s);
    setPending(null);
    saveActiveGame(roomCode, result.gameState).catch(() => {});
    upsertRecentRoom({
      code: roomCode,
      ...(host ? { host: playerName } : {}),
      playerId: result.playerId,
      secret: result.secret,
      name: playerName,
    }).catch(() => {});
  }, [setGame, clearInvite]);

  const handleCreate = useCallback(async ({ playerName, isExtended, enableSpecialBuild, settings, mode, modeVersion, modules, moduleVersion }) => {
    const attempt = { kind: 'create', playerName, isExtended, enableSpecialBuild, settings, mode, modeVersion, modules, moduleVersion };
    if (!navigator.onLine) {
      setError({ text: OFFLINE_HINT, retry: false, attempt });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const issue = await checkClientRelease(__APP_COMMIT__);
      if (issue) throw new Error(issue);
      // IndexedDB is an optional cache. It can be blocked by another tab or
      // fail on mobile; never make the network handshake wait for it.
      saveProfile({ nickname: playerName }).catch(() => {});
      // The code names the room on the server, so the client picks it; it is
      // shown only once the server has created the game there.
      for (let tries = 0; ; tries++) {
        const roomCode = generateRoomCode();
        setPending({ roomCode });
        const c = await openClientFor(roomCode);
        try {
          const result = await c.call('createGame', { playerName, isExtended, enableSpecialBuild, ...(settings ? { settings } : {}), ...(mode?{mode,modeVersion}:{}), ...(modules?{modules,moduleVersion}:{}) });
          c.markBound();
          await seatTaken(roomCode, playerName, result, { host: true });
          break;
        } catch (err) {
          if (isRoomTaken(err) && tries < 2) continue; // vanishingly rare code clash
          throw err;
        }
      }
    } catch (err) {
      await failEntry(err, attempt);
    } finally {
      setBusy(false);
    }
  }, [seatTaken, failEntry]);

  // When a join is rejected because the game's already underway, we surface
  // a "Spectate instead?" prompt rather than bouncing back to Landing.
  const [spectatePrompt, setSpectatePrompt] = useState(null);

  const handleJoin = useCallback(async ({ roomCode, playerName }) => {
    const attempt = { kind: 'join', roomCode, playerName };
    if (!navigator.onLine) {
      setError({ text: OFFLINE_HINT, retry: false, attempt });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const issue = await checkClientRelease(__APP_COMMIT__);
      if (issue) throw new Error(issue);
      // IndexedDB is an optional cache. It can be blocked by another tab or
      // fail on mobile; never make the network handshake wait for it.
      saveProfile({ nickname: playerName }).catch(() => {});
      setPending({ roomCode });
      const c = await openClientFor(roomCode);
      const result = await c.call('joinGame', { playerName, joinToken: joinTokenFor(roomCode), modeVersion:1, moduleVersion:MODULE_PROTOCOL_VERSION });
      c.markBound();
      await seatTaken(roomCode, playerName, result);
    } catch (err) {
      if ((err?.message || '').startsWith('already_started:')) {
        // Keep the open socket: the player may watch instead. handleSpectate
        // or Cancel finishes the flow.
        setSpectatePrompt({ roomCode, playerName });
      } else {
        await failEntry(err, attempt);
      }
    } finally {
      setBusy(false);
    }
  }, [seatTaken, failEntry]);

  const handleSpectate = useCallback(async () => {
    if (!spectatePrompt) return;
    const { roomCode, playerName } = spectatePrompt;
    setSpectatePrompt(null);
    setBusy(true);
    try {
      const c = clientRef.current;
      if (!c?.isOpen) throw new Error(OFFLINE);
      const result = await c.call('joinAsSpectator', { playerName, modeVersion:1, moduleVersion:MODULE_PROTOCOL_VERSION });
      c.markBound();
      if (result?.gameState) setGame(result.gameState);
      const spectSession = { roomCode, playerId: null, name: playerName, spectator: true };
      clearInvite();
      setSession(spectSession);
      saveSession(spectSession);
      setPending(null);
    } catch (err) {
      await failEntry(err, { kind: 'join', roomCode, playerName });
    } finally {
      setBusy(false);
    }
  }, [spectatePrompt, setGame, clearInvite, failEntry]);

  const cancelSpectatePrompt = useCallback(async () => {
    setSpectatePrompt(null);
    await leaveRoom();
    setPending(null);
  }, []);

  /** Banner Retry: run the failed create/join again with the same details. */
  const retryEntry = useCallback(() => {
    const a = error?.attempt;
    if (!a) return;
    if (a.kind === 'create') handleCreate(a);
    else handleJoin(a);
  }, [error, handleCreate, handleJoin]);

  /**
   * Leave the current room. In the lobby the seat is given up on the server
   * (no ghost seat); once the game has started the seat stays and can be
   * rejoined from the home screen (F04).
   */
  const performLeave = useCallback(async () => {
    clearRetry();
    setBindTrouble(false);
    setRecovery(null);
    const s = sessionRef.current;
    const phase = useGameStore.getState().game?.phase;
    if (s?.roomCode && s.playerId && phase === 'waiting') {
      try { await clientRef.current?.call('leaveGame'); } catch { /* best effort */ }
      forgetRecentRoom(s.roomCode).catch(() => {});
    }
    if (s?.roomCode) await clearActiveGame(s.roomCode);
    await leaveRoom(s?.roomCode);
    setSession(null);
    saveSession(null);
    useGameStore.getState().reset();
  }, []);

  // Leave buttons ask first; a finished game needs no confirmation.
  const [leavePrompt, setLeavePrompt] = useState(null); // null | 'lobby' | 'game'
  const requestLeave = useCallback(() => {
    const g = useGameStore.getState().game;
    const s = sessionRef.current;
    if (!g || g.phase === 'finished' || s?.spectator) return performLeave();
    setLeavePrompt(g.phase === 'waiting' ? 'lobby' : 'game');
  }, [performLeave]);
  const handleLeave = requestLeave;

  // Home screen "Your games": seats this phone can rejoin.
  const [recentGames, setRecentGames] = useState([]);
  useEffect(() => {
    if (session?.roomCode) return;
    let cancelled = false;
    getRecentRooms()
      .then((rows) => { if (!cancelled) setRecentGames(rows.filter((r) => r.playerId && r.secret)); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [session?.roomCode]);

  const handleRejoin = useCallback((entry) => {
    setError(null);
    clearInvite(); // a deliberate Rejoin wins over a pending invite
    const s = { roomCode: entry.code, playerId: entry.playerId, secret: entry.secret, name: entry.name };
    setSession(s);
    saveSession(s);
  }, [clearInvite]);

  const handleCopy = useCallback(async () => {
    if (!session?.roomCode) return;
    const url = `${window.location.origin}?room=${session.roomCode}`;
    try {
      await navigator.clipboard.writeText(url);
      pushNotification(tr("Link copied."));
    } catch {
      pushNotification(`Code: ${session.roomCode}`);
    }
  }, [session, pushNotification]);

  /** Host changes the table rules in the lobby (Phase 2.5). */
  const handleUpdateSettings = useCallback(async (patch) => {
    if (!client || !patch || Object.keys(patch).length === 0) return true;
    try {
      await client.call('updateSettings', { settings: patch });
      return true;
    } catch (err) {
      pushNotification(friendlyError(err, tr("Could not change the rules")));
      return false;
    }
  }, [client, pushNotification]);

  const handleBotAction=useCallback(async(type,payload)=>{
    if(!client)return false;
    setBusy(true);
    try{await client.call(type,payload);return true;}
    catch(err){pushNotification(friendlyError(err,tr("Could not change the rules")));return false;}
    finally{setBusy(false);}
  },[client,pushNotification]);

  const handleStart = useCallback(async () => {
    if (!client) return;
    setBusy(true);
    try {
      await client.call('startGame');
    } catch (err) {
      pushNotification(friendlyError(err, tr("Could not start")));
    } finally {
      setBusy(false);
    }
  }, [client, pushNotification]);

  // An invite link for a different game than the one this phone is seated
  // in: ask before switching, instead of silently dropping the new code (U23).
  const [invitePrompt, setInvitePrompt] = useState(null); // { invited, current } | null
  useEffect(() => {
    if (!invitedCode || !session?.roomCode) return;
    if (invitedCode === session.roomCode) clearInvite(); // already there
    else setInvitePrompt({ invited: invitedCode, current: session.roomCode });
  }, [invitedCode, session?.roomCode, clearInvite]);

  const stayInCurrentGame = useCallback(() => {
    setInvitePrompt(null);
    clearInvite();
  }, [clearInvite]);

  const openInvitedGame = useCallback(async () => {
    // Same as a confirmed leave: a lobby seat is given up, a started game's
    // seat is kept for Rejoin. The invite stays, so the home screen opens on
    // the Join form with the new code filled in.
    setInvitePrompt(null);
    await performLeave();
  }, [performLeave]);

  // ---- Render ----
  const phase = game?.phase;

  // Global overlays — render regardless of which screen is below.
  const overlays = (
    <>
      {spectatePrompt ? (
        <SpectatePrompt
          name={spectatePrompt.playerName}
          onSpectate={handleSpectate}
          onCancel={cancelSpectatePrompt}
          busy={busy}
        />
      ) : null}
      {leavePrompt ? (
        <LeavePrompt
          kind={leavePrompt}
          onStay={() => setLeavePrompt(null)}
          onLeave={async () => { setLeavePrompt(null); await performLeave(); }}
        />
      ) : null}
      {invitePrompt && session?.roomCode ? (
        <InvitePrompt
          invited={invitePrompt.invited}
          current={invitePrompt.current}
          inLobby={phase === 'waiting' && !session.spectator}
          onStay={stayInCurrentGame}
          onOpen={openInvitedGame}
        />
      ) : null}
      {session?.roomCode && recovery ? (
        <div role="alert" className="fixed z-[70] top-[calc(env(safe-area-inset-top,0px)+12px)] inset-x-3 mx-auto max-w-md bg-surface text-on-surface rounded-xl shadow-ambient p-4 flex flex-col gap-3">
          <p className="text-sm font-semibold">{tr(recovery.text)}</p>
          <button type="button" onClick={reloadClient} className="min-h-[44px] rounded-full bg-primary text-on-primary font-bold px-4">{tr(recovery.action === 'signIn' ? 'Sign in again' : 'Update and reload')}</button>
        </div>
      ) : null}
      <NotificationsOverlay items={notifications} />
    </>
  );

  if (!session?.roomCode) {
    return (
      <>
        <Landing
          defaultName={defaultName}
          invitedCode={invitedCode}
          busy={busy}
          error={error}
          online={online}
          onRetry={retryEntry}
          onDismissError={() => setError(null)}
          onCreate={handleCreate}
          onJoin={handleJoin}
          recentGames={recentGames}
          onRejoin={handleRejoin}
        />
        {overlays}
      </>
    );
  }

  // While we have a session but haven't received the first gameState yet
  // (fresh create/join or a cold-DO reconnect), don't flash an empty Lobby
  // with "0 members." Explicit connecting card instead.
  if (!game) {
    return (
      <>
        <ConnectingCard code={session.roomCode} status={status} online={online} trouble={bindTrouble} onRetry={retryNow} onLeave={handleLeave} />
        {overlays}
      </>
    );
  }

  // Spectators jump straight to the Board — they never see Lobby.
  const inLobby = phase === 'waiting' && !session.spectator;

  return (
    <>
      {inLobby ? (
        <Lobby
          roomCode={session.roomCode}
          playerId={session.playerId}
          busy={busy}
          onStart={handleStart}
          onLeave={handleLeave}
          onCopy={handleCopy}
          onUpdateSettings={handleUpdateSettings}
          onBotAction={handleBotAction}
        />
      ) : (
        <Board
          roomCode={session.roomCode}
          playerId={session.playerId}
          client={client}
          connection={{ status, bound }}
          onLeave={handleLeave}
          spectator={!!session.spectator}
        />
      )}
      {overlays}
    </>
  );
}

function SpectatePrompt({ name, onSpectate, onCancel, busy }) {
  useLanguage();
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/50 backdrop-blur-sm px-4">
      <div className="w-full max-w-sm bg-surface rounded-xl p-6 shadow-ambient flex flex-col gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-on-surface/50">{tr("Game in progress")}</p>
          <h2 className="text-xl font-bold text-on-surface mt-1">{tr("This game has already started.")}</h2>
          <p className="text-sm text-on-surface-variant mt-2">{tr("You can still watch. Spectators see the board and moves but can't take actions.")} </p>
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-xl px-4 py-2 text-sm font-bold text-on-surface-variant hover:bg-surface-container disabled:opacity-40"
          >{tr("Cancel")}</button>
          <button
            type="button"
            onClick={onSpectate}
            disabled={busy}
            className="rounded-xl bg-primary px-5 py-2 text-sm font-extrabold text-on-primary shadow-ambient disabled:opacity-40"
          >{busy ? tr("Joining…") : `Watch as ${name || 'spectator'}`}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

function LeavePrompt({ kind, onStay, onLeave }) {
  useLanguage();
  const inLobby = kind === 'lobby';
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-on-surface/50 px-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:items-center">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="leave-title"
        aria-describedby="leave-body"
        className="w-full max-w-sm rounded-xl bg-surface p-6 shadow-ambient flex flex-col gap-4"
      >
        <div>
          <h2 id="leave-title" className="text-xl font-bold text-on-surface">{tr("Leave the game?")}</h2>
          <p id="leave-body" className="mt-2 text-sm text-on-surface-variant">
            {inLobby
              ? tr("You’ll give up your seat in this lobby. You can join again with the code.")
              : tr("Your seat stays and you can rejoin from the home screen. Nobody can play your turns while you’re away.")}
          </p>
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onStay}
            autoFocus
            className="min-h-[44px] rounded-xl px-5 text-sm font-bold text-on-surface-variant hover:bg-surface-container"
          >{tr("Stay")}</button>
          <button
            type="button"
            onClick={onLeave}
            className="min-h-[44px] rounded-xl bg-secondary px-5 text-sm font-extrabold text-on-secondary shadow-ambient"
          >{tr("Leave game")}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

function InvitePrompt({ invited, current, inLobby, onStay, onOpen }) {
  useLanguage();
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-on-surface/50 px-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:items-center">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="invite-title"
        aria-describedby="invite-body"
        className="w-full max-w-sm rounded-xl bg-surface p-6 shadow-ambient flex flex-col gap-4"
      >
        <div>
          <h2 id="invite-title" className="text-xl font-bold text-on-surface">{tr("You were invited to")} {invited}</h2>
          <p id="invite-body" className="mt-2 text-sm text-on-surface-variant">
            {`You\u2019re still seated in ${current}. `}
            {inLobby
              ? 'Opening the new game gives up your seat in that lobby.'
              : 'Your seat there stays, and you can rejoin it from the home screen.'}
          </p>
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onStay}
            className="min-h-[44px] rounded-xl px-5 text-sm font-bold text-on-surface-variant hover:bg-surface-container"
          >{tr("Stay")}</button>
          <button
            type="button"
            onClick={onOpen}
            autoFocus
            className="min-h-[44px] rounded-xl bg-primary px-5 text-sm font-extrabold text-on-primary shadow-ambient"
          >{tr("Open the new game")}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

function ConnectingCard({ code, status, online = true, trouble, onRetry, onLeave }) {
  useLanguage();
  // "Reconnecting" only for a socket that was open and dropped; useRoom
  // reports 'closed' only after a first open.
  const label =
    !online ? tr("You’re offline. Waiting for a connection…") :
    trouble ? tr("Still trying to reach the table…") :
    status === 'open' ? tr("Finding your seat…") :
    status === 'closed' ? tr("Reconnecting…") :
    tr("Connecting…");
  return (
    <main className="min-h-dvh bg-surface flex items-center justify-center px-6">
      <div className="max-w-sm w-full flex flex-col items-center gap-6 text-center">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-on-surface/50">{tr("Game")} {code}</p>
        <div className="flex items-center gap-3 text-on-surface-variant" role="status">
          <span className="inline-block h-3 w-3 rounded-full bg-outline animate-pulse" aria-hidden="true" />
          <span className="text-sm font-semibold">{label}</span>
        </div>
        {trouble ? (
          <button
            type="button"
            onClick={onRetry}
            className="rounded-full bg-primary px-6 py-3 text-sm font-extrabold text-on-primary shadow-ambient"
          >{tr("Retry")} </button>
        ) : null}
        <button
          type="button"
          onClick={onLeave}
          className="min-h-[44px] px-4 text-sm font-semibold text-on-surface-variant underline decoration-on-surface-variant/40 underline-offset-4 hover:decoration-on-surface-variant"
        >{tr("Cancel")} </button>
      </div>
    </main>
  );
}

function NotificationsOverlay({ items }) {
  useLanguage();
  if (!items?.length) return null;
  return createPortal(
    <div className="fixed inset-x-0 top-[calc(env(safe-area-inset-top,0px)+12px)] z-[60] flex flex-col items-center gap-2 px-4 pointer-events-none">
      {items.map((n) => (
        <div
          key={n.id}
          className="pointer-events-auto rounded-full bg-on-surface/90 px-4 py-2 text-sm font-semibold text-surface shadow-ambient backdrop-blur-sm"
        >
          {n.message}
        </div>
      ))}
    </div>,
    document.body
  );
}

/** Tiny polling helper — used to wait for the socket handshake right after we
 *  bind a roomCode to the session. Resolves with the value the predicate returns
 *  or rejects after `timeoutMs`. */
function waitFor(predicate, { timeoutMs = OPEN_TIMEOUT_MS, intervalMs = 50 } = {}) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const tick = () => {
      const v = predicate();
      if (v) return resolve(v);
      if (Date.now() - start > timeoutMs) return reject(new Error('Timed out'));
      setTimeout(tick, intervalMs);
    };
    tick();
  });
}

export default App;
