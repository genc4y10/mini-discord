import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { applyTheme, getStoredThemeId } from './lib/themes';
import './index.css';

// Apply saved theme immediately before first render to prevent flicker
applyTheme(getStoredThemeId());

createRoot(document.getElementById('root')!).render(<App />);
