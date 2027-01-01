import { useEffect, useRef, useState } from 'react';
import { phrase, useLanguage } from '../lib/i18n.jsx';

const DISMISS_KEY = 'pwa:installHintDismissed';
const IOS_RE = /iPhone|iPad|iPod/i;

/** iPadOS 13+ reports itself as a Mac; a touch screen gives it away. */
function isIOSDevice() {
  if (typeof navigator === 'undefined') return false;
  if (IOS_RE.test(navigator.userAgent)) return true;
  return /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
}

/** Add to Home Screen only exists in Safari on iOS (other iOS browsers can't). */
function isIOSSafari() {
  const ua = navigator.userAgent;
  return /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA|YaBrowser|DuckDuckGo/.test(ua);
}

function isStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

/** Compact, opt-in home-screen install help. It must never obscure the
 * create, join or rejoin controls on a small phone. */
export default function PWAInstallHint() {
  useLanguage();
  const root=useRef(null),button=useRef(null);
  const [open,setOpen]=useState(false);
  useEffect(()=>{
    if(!open)return;
    const outside=e=>{if(!root.current?.contains(e.target))setOpen(false);};
    const key=e=>{if(e.key==='Escape'){setOpen(false);button.current?.focus();}};
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',key);
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);};
  },[open]);
  const [prompt, setPrompt] = useState(null); // BeforeInstallPromptEvent | null
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; }
  });
  const [standalone, setStandalone] = useState(() => {
    try { return isStandalone(); } catch { return false; }
  });

  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setPrompt(e);
    };
    const onInstalled = () => {
      setPrompt(null);
      setStandalone(true);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (standalone || dismissed) return null;

  const isIOS = isIOSDevice();

  const dismiss = () => {
    try { localStorage.setItem(DISMISS_KEY, '1'); } catch {}
    setDismissed(true);
  };

  const install = async () => {
    if (!prompt) return;
    prompt.prompt();
    try { await prompt.userChoice; } catch {}
    setPrompt(null);
    setOpen(false);
  };

  if (!prompt&&!isIOS) return null;
  const title=phrase('Install Living Islands','Установить Living Islands','Встановити Living Islands');
  const body=prompt
    ?phrase('Open the game full-screen from your home screen.','Игра будет открываться на весь экран с домашнего экрана.','Гра відкриватиметься на весь екран з домашнього екрана.')
    :!isIOSSafari()
      ?phrase('Open this page in Safari to add the game to your home screen.','Откройте страницу в Safari, чтобы добавить игру на домашний экран.','Відкрийте сторінку в Safari, щоб додати гру на домашній екран.')
      :<>{phrase('Tap','Нажмите','Натисніть')} <ShareIcon/> {phrase('Share, then Add to Home Screen. Install before joining: Safari and the installed game may have separate storage.','«Поделиться», затем «На экран Домой». Установите до входа в партию: хранилище Safari и приложения может отличаться.','«Поширити», потім «На початковий екран». Встановіть до входу в партію: сховища Safari та застосунку можуть відрізнятися.')}</>;

  return <div className="home-install" ref={root}>
    <button type="button" ref={button} className="home-install-trigger" aria-label={title} title={title} aria-expanded={open} onClick={()=>setOpen(v=>!v)}>
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>
    </button>
    {open?<div className="home-install-popover" role="dialog" aria-labelledby="pwa-install-title">
      <div className="home-install-title-row">
        <h2 id="pwa-install-title">{title}</h2>
        <button type="button" className="home-install-dismiss" onClick={dismiss} aria-label={phrase('Dismiss','Скрыть','Приховати')}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </div>
      <p>{body}</p>
      {prompt?<button className="home-install-primary" type="button" onClick={install}>{phrase('Install','Установить','Встановити')}</button>:null}
    </div>:null}
  </div>;
}

function ShareIcon() {
  return (
    <svg
      aria-hidden="true"
      className="inline-block align-text-bottom mx-0.5"
      width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
    >
      <path d="M12 3v13" />
      <path d="M7 8l5-5 5 5" />
      <rect x="4" y="14" width="16" height="7" rx="2" />
    </svg>
  );
}
