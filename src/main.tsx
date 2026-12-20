import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Activate non-render-blocking Google Fonts stylesheet once CSSOM is ready
const fontsLink = document.getElementById('na-fonts-css') as HTMLLinkElement | null;
if (fontsLink) {
  const activateFonts = () => {
    fontsLink.media = 'all';
  };
  if (fontsLink.sheet) {
    activateFonts();
  } else {
    fontsLink.addEventListener('load', activateFonts, { once: true });
    // Safety fallback in case load fired before listener attached
    setTimeout(activateFonts, 1200);
  }
}

createRoot(document.getElementById('root')!).render(<App />);

// Defer service worker registration until after window load + idle time
// so it never competes with first paint / LCP or breaks PWA offline installability.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const scheduleRegister = () => {
    const run = () => {
      void import('virtual:pwa-register').then(({ registerSW }) => {
        registerSW({ immediate: false });
      });
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    };
    if (typeof w.requestIdleCallback === 'function') {
      w.requestIdleCallback(run, { timeout: 2500 });
    } else {
      window.setTimeout(run, 1500);
    }
  };

  if (document.readyState === 'complete') {
    scheduleRegister();
  } else {
    window.addEventListener('load', scheduleRegister, { once: true });
  }
}
