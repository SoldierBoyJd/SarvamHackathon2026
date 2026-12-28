import { Moon, Sun } from 'lucide-react';
import { useAppPreferences } from '@/offline/queue/syncStore';

export function ThemeSwitch({ label = false }: { label?: boolean }) {
  const setTheme = useAppPreferences(s => s.setTheme);
  return (
    <button className="theme-switch" aria-label="Toggle light and dark mode" title="Toggle light and dark mode"
      onClick={() => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark')}>
      <Sun size={18} /><Moon size={18} />
      {label && 'Change theme'}
    </button>
  );
}
