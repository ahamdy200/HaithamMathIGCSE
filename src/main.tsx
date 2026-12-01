import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Load KaTeX math stylesheet asynchronously post-hydration to keep initial render non-blocking & CSP-clean
if (typeof document !== 'undefined') {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://cdn.jsdelivr.net/npm/katex@0.16.8/dist/katex.min.css';
  document.head.appendChild(link);
}

createRoot(document.getElementById('root')!).render(<App />);
