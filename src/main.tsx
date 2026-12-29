import { createRoot } from 'react-dom/client';
import './ui/fonts';
import './ui/base.css';
import './ui/screens.css';
import './ui/app.css';
import { App } from './app/App';
import { boot } from './app/store';

void boot();
createRoot(document.getElementById('root')!).render(<App />);
if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => void navigator.serviceWorker.register('/sw.js'));
