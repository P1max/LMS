import React, { useEffect, useState } from 'react';

function initialTheme() {
  try {
    const saved = localStorage.getItem('lms-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch { /* хранилище недоступно — берём системную тему */ }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState(initialTheme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('lms-theme', theme); } catch { /* не критично */ }
  }, [theme]);
  const dark = theme === 'dark';
  return <button type="button" className="theme-toggle" aria-pressed={dark}
    aria-label={dark ? 'Включить светлую тему' : 'Включить тёмную тему'} title={dark ? 'Светлая тема' : 'Тёмная тема'}
    onClick={() => setTheme(dark ? 'light' : 'dark')}>
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      {dark ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>
        : <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />}
    </svg>
  </button>;
}
