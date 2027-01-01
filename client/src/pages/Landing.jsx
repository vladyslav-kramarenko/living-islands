import {tr, phrase, useLanguage, LanguageSwitch} from '../lib/i18n.jsx';
import { useState } from 'react';
import { Card } from '../components/ui';
import { Icons } from '../components/ui/icons';
import { IslandShowcase, OceanDeskBackground } from '../components/board/HexBoard';
import PWAInstallHint from '../components/PWAInstallHint';
import './landing.css';
import { CreateExpeditionForm } from '../components/landing/CreateExpeditionForm';
import { JoinExpeditionForm } from '../components/landing/JoinExpeditionForm';

/**
 * First-run / pre-room screen. The user enters a name, then either creates a
 * new expedition or joins an existing one by code.
 *
 * Pure presentational — all async work (opening a PartyKit room, RPC-ing the
 * server) happens in App.jsx via `onCreate`/`onJoin` callbacks.
 */
export function Landing({
  defaultName = '',
  invitedCode = null,
  onCreate,
  onJoin,
  busy,
  error = null,
  online = true,
  onRetry,
  onDismissError,
  recentGames = [],
  onRejoin,
}) {
  useLanguage();
  // A shared `?room=XXXXXX` link drops straight into Join mode with the code
  // pre-filled. User only has to type their name. This screen stays mounted
  // while a create/join is in flight, so a failure keeps the form as filled.
  const [mode, setMode] = useState(invitedCode ? 'join' : null);

  return (
    <main className="home-screen" data-home-mode={mode??'menu'}>
      <OceanDeskBackground />
      <div className="home-inner">
        <header className="home-header">
          <div className="home-brand">
            <h1>Living Islands</h1>
            <p>{phrase('Online strategy for 2–6 players','Онлайн-стратегия для 2–6 игроков','Онлайн-стратегія для 2–6 гравців')}</p>
          </div>
        </header>
        <div className="home-scene">
          <IslandShowcase />
        </div>
        <div className="home-actions">
        {error ? (
          <div role="alert" className="home-entry-notice flex items-center gap-2 rounded-xl border-l-4 border-secondary bg-surface-container px-3 py-2 text-on-surface">
            <p className="flex-1 text-sm font-semibold">{entryNotice(error.text)}</p>
            {error.retry && online ? (
              <button
                type="button"
                onClick={onRetry}
                disabled={busy}
                className="min-h-[44px] shrink-0 rounded-full bg-secondary px-4 text-sm font-extrabold text-on-secondary disabled:opacity-40"
              >{tr("Retry")}</button>
            ) : null}
            <button
              type="button"
              onClick={onDismissError}
              aria-label={tr("Dismiss")}
              className="-m-1 shrink-0 rounded-full p-3 text-on-surface-variant"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6l-12 12" />
              </svg>
            </button>
          </div>
        ) : null}

        {!online ? (
          <p role="status" className="home-entry-notice rounded-xl bg-surface-container px-3 py-2 text-sm font-semibold text-on-surface-variant">{tr("You’re offline. Creating or joining a game needs a connection.")} </p>
        ) : null}

        {mode === null ? (
          <>
            {recentGames.length>0?<RecentGameChooser games={recentGames} onRejoin={onRejoin} busy={busy}/>:null}
            <div className="home-main-buttons">
              <button type="button" className="home-menu-button home-create" onClick={() => setMode('create')}>
                <Icons.Home size={21}/><span>{phrase("Create game","Создать игру","Створити гру")}</span>
              </button>
              <button type="button" className="home-menu-button home-join" onClick={() => setMode('join')}>
                <Icons.UserPlus size={21}/><span>{phrase("Join by code","Войти по коду","Увійти за кодом")}</span>
              </button>
            </div>
          </>
        ) : (
          <Card tone="low" className="home-form flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMode(null)}
                aria-label={tr("Back")}
                className="home-form-back rounded-full p-2 text-on-surface-variant hover:bg-surface-container"
              >
                <Icons.ArrowLeft size={18} />
              </button>
              <h2 className="text-xl font-bold text-on-surface">
                {mode === 'create' ? tr("Plan an Expedition") : tr("Join an Expedition")}
              </h2>
            </div>

            {mode === 'create' ? (
              <CreateExpeditionForm
                defaultName={defaultName}
                onCreate={onCreate}
                busy={busy}
                offline={!online}
              />
            ) : (
              <JoinExpeditionForm
                defaultName={defaultName}
                invitedCode={invitedCode}
                onJoin={onJoin}
                busy={busy}
                offline={!online}
              />
            )}
          </Card>
        )}
        </div>
        <HomeFooter />
      </div>
    </main>
  );
}

function Chevron({reverse=false}){
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d={reverse?'M15 6l-6 6 6 6':'M9 6l6 6-6 6'}/></svg>;
}

function RecentGameChooser({games,onRejoin,busy}){
  const [selected,setSelected]=useState(0);
  const index=Math.min(selected,games.length-1);
  const g=games[index];
  const name=g.name??tr('you');
  return <section className="home-recent" aria-labelledby="your-games">
    <div className="home-recent-heading">
      <h2 id="your-games">{tr('Your games')}</h2>
      {games.length>1?<div className="home-recent-controls">
        <button type="button" onClick={()=>setSelected((index+games.length-1)%games.length)} aria-label={phrase('Previous game','Предыдущая игра','Попередня гра')}><Chevron reverse/></button>
        <span aria-live="polite">{index+1}/{games.length}</span>
        <button type="button" onClick={()=>setSelected((index+1)%games.length)} aria-label={phrase('Next game','Следующая игра','Наступна гра')}><Chevron/></button>
      </div>:null}
    </div>
    <button type="button" className="home-resume" disabled={busy} data-recent-code={g.code}
      onClick={()=>onRejoin?.(g)} aria-label={phrase(`Rejoin ${g.code} as ${name}`,`Вернуться в ${g.code} как ${name}`,`Повернутися до ${g.code} як ${name}`)}>
      <span className="home-seat-icon" aria-hidden="true"><Icons.Home size={22}/></span>
      <span className="home-seat-info"><strong>{g.code}</strong><small>{tr('as')} {name}</small></span>
      <span className="home-resume-label">{tr('Rejoin')}<Chevron/></span>
    </button>
  </section>;
}

/** Which release this phone is running, linked to its notes on GitHub. */
function HomeFooter() {
  useLanguage();
  const version = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';
  const commit = typeof __APP_COMMIT__ === 'string' ? __APP_COMMIT__ : 'dev';
  return (
    <footer className="home-version">
      <div className="home-footer-language"><LanguageSwitch /></div>
      <a
        href="https://github.com/vladyslav-kramarenko/living-islands"
        target="_blank"
        rel="noopener noreferrer"
        data-testid="app-version"
        className="home-version-link"
      >
        v{version} · {commit}
      </a>
      <div className="home-footer-install"><PWAInstallHint /></div>
    </footer>
  );
}

export default Landing;

function entryNotice(code) {
  switch(code) {
    case 'ROOM_CHALLENGE': return phrase('Please complete a new security check and try again.','Пройдите проверку безопасности ещё раз.','Пройдіть перевірку безпеки ще раз.');
    case 'ROOM_RATE_LIMIT': return phrase('Too many requests. Wait a minute and try again.','Слишком много запросов. Подождите минуту.','Забагато запитів. Зачекайте хвилину.');
    case 'ROOM_CAPACITY': return phrase('All guest rooms are occupied. Try again later or join a game.','Все игровые комнаты заняты. Попробуйте позже или войдите по коду.','Усі ігрові кімнати зайняті. Спробуйте пізніше або увійдіть за кодом.');
    case 'ROOM_DAILY_LIMIT': return phrase('Guest room limit reached. Try again later. You can still join a game.','Лимит новых комнат исчерпан. Попробуйте позже или войдите по коду.','Ліміт нових кімнат вичерпано. Спробуйте пізніше або увійдіть за кодом.');
    case 'ROOM_ORIGIN':
    case 'ROOM_BAD_REQUEST':
    case 'ROOM_PROTECTION_UNAVAILABLE': return phrase('Room creation is temporarily unavailable. Refresh or try again later.','Создание комнат временно недоступно. Обновите страницу или попробуйте позже.','Створення кімнат тимчасово недоступне. Оновіть сторінку або спробуйте пізніше.');
    default: return code;
  }
}
