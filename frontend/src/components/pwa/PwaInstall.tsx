'use client';

import '@/styles/pwa.css';
import { useEffect, useRef, useState } from 'react';

const DISMISSED_KEY = 'pwa_install_dismissed_until';
const DISMISS_DAYS = 7;

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function dismiss() {
  try {
    localStorage.setItem(DISMISSED_KEY, String(Date.now() + DISMISS_DAYS * 86_400_000));
  } catch {
    /* tryb prywatny */
  }
}
function recentlyDismissed() {
  try {
    const until = Number(localStorage.getItem(DISMISSED_KEY));
    return !!until && Date.now() < until;
  } catch {
    return false;
  }
}

/**
 * Rejestracja service workera + własny baner instalacji PWA
 * (port `pwa_install.js`: Android/Chrome `beforeinstallprompt` + instrukcja dla iOS Safari).
 */
export function PwaInstall() {
  const [banner, setBanner] = useState(false);
  const [iosModal, setIosModal] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const deferred = useRef<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone || recentlyDismissed()) return;

    const onPrompt = (e: Event) => {
      e.preventDefault();
      deferred.current = e as BeforeInstallPromptEvent;
      setBanner(true);
    };
    const onInstalled = () => {
      setBanner(false);
      dismiss();
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);

    let timer: ReturnType<typeof setTimeout> | undefined;
    if (/iPad|iPhone|iPod/.test(navigator.userAgent)) {
      timer = setTimeout(() => {
        setIsIos(true);
        setBanner(true);
      }, 1500);
    }
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      if (timer) clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = iosModal ? 'hidden' : '';
  }, [iosModal]);

  const install = async () => {
    const ev = deferred.current;
    if (ev) {
      await ev.prompt();
      const { outcome } = await ev.userChoice;
      deferred.current = null;
      setBanner(false);
      if (outcome === 'accepted') dismiss();
    } else if (isIos) {
      setBanner(false);
      setIosModal(true);
    }
  };
  const closeIos = () => {
    setIosModal(false);
    dismiss();
  };

  return (
    <>
      <div className={`pwa-install-banner${banner ? ' pwa-banner-visible' : ''}`} role="alert" aria-live="polite">
        <div className="pwa-banner-content">
          <div className="pwa-banner-icon"><i className="fa-solid fa-futbol" /></div>
          <div className="pwa-banner-text">
            <strong>VARify</strong>
            <span>Zainstaluj aplikację na swoim urządzeniu!</span>
          </div>
          <button className="pwa-banner-btn-install" onClick={() => void install()}>Instaluj</button>
          <button
            className="pwa-banner-btn-dismiss"
            aria-label="Zamknij"
            onClick={() => {
              setBanner(false);
              dismiss();
            }}
          >
            <i className="fa-solid fa-xmark" />
          </button>
        </div>
      </div>

      <div
        className={`pwa-ios-modal${iosModal ? ' pwa-ios-modal-visible' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Instrukcja instalacji"
        onClick={(e) => e.target === e.currentTarget && closeIos()}
      >
        <div className="pwa-ios-modal-box">
          <button className="pwa-ios-close-btn" aria-label="Zamknij" onClick={closeIos}><i className="fa-solid fa-xmark" /></button>
          <div className="pwa-ios-icon"><i className="fa-solid fa-futbol" /></div>
          <h3>Zainstaluj VARify</h3>
          <p>Dodaj aplikację do ekranu głównego, aby mieć ją zawsze pod ręką.</p>
          <ol className="pwa-ios-steps">
            <li><span className="pwa-ios-step-icon"><i className="fa-solid fa-arrow-up-from-bracket" /></span><span>Naciśnij ikonę <strong>Udostępnij</strong> w Safari</span></li>
            <li><span className="pwa-ios-step-icon"><i className="fa-solid fa-square-plus" /></span><span>Wybierz <strong>&quot;Dodaj do ekranu początkowego&quot;</strong></span></li>
            <li><span className="pwa-ios-step-icon"><i className="fa-solid fa-check" /></span><span>Naciśnij <strong>&quot;Dodaj&quot;</strong> w prawym górnym rogu</span></li>
          </ol>
        </div>
      </div>
    </>
  );
}
