import { useSyncExternalStore } from 'react';

const key = 'nash:diary-background';
const read = () => localStorage.getItem(key) === 'night';

function apply() {
  const dark = read();
  document.documentElement.dataset.theme = dark ? 'night' : 'mist';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#171719' : '#faf9f4');
}
apply();

function subscribe(update: () => void) {
  function sync() { apply(); update(); }
  window.addEventListener('storage', sync);
  window.addEventListener('nash-theme', sync);
  return () => {
    window.removeEventListener('storage', sync);
    window.removeEventListener('nash-theme', sync);
  };
}

export function ThemeSwitch() {
  const dark = useSyncExternalStore(subscribe, read);
  return <button className="theme-switch" type="button" role="switch" aria-label="Modo noche"
    aria-checked={dark} title={dark ? 'Cambiar a Bruma' : 'Cambiar a Noche'}
    onClick={() => {
      localStorage.setItem(key, dark ? 'mist' : 'night');
      window.dispatchEvent(new Event('nash-theme'));
    }}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>
    </svg>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 14A9.3 9.3 0 0 1 10 3a9.2 9.2 0 1 0 11 11Z"/>
    </svg>
  </button>;
}
