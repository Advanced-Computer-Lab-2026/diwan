import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../hooks/use-theme.js';

// Light/dark switch used in the top bar and on the sign-in pages
export function ThemeToggle({ className = '' }) {
  const { theme, toggleTheme } = useTheme();
  const dark = theme === 'dark';
  return (
    <button className={`icon-button theme-toggle ${className}`.trim()} type="button" aria-label="Dark mode" aria-pressed={dark} title={dark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={(event) => toggleTheme(event.currentTarget)}>
      {dark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  );
}
