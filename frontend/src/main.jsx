import React from 'react';
import ReactDOM from 'react-dom/client';
import App from '@/app/App';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { ConfirmHost } from '@/components/ui/confirm';
import './index.css';

// Chunk JS gagal diunduh (jaringan putus / versi lama setelah deploy): muat ulang sekali.
// Guard 10 detik mencegah loop reload; jika gagal lagi, errorElement router yang tampil.
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem('chunk-reload-at') || 0);
  if (Date.now() - last < 10_000) return;
  sessionStorage.setItem('chunk-reload-at', String(Date.now()));
  event.preventDefault();
  window.location.reload();
});

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element not found in DOM');
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <ToastProvider><App /><ConfirmHost /></ToastProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
