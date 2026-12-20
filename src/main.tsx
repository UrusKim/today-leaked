import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import 'bootstrap-icons/font/bootstrap-icons.min.css';
import './styles.css';

const AdminPage = lazy(() => import('./components/AdminPage'));
const isAdminRoute =
  typeof window !== 'undefined' && /^\/boadmin\/?$/i.test(window.location.pathname);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isAdminRoute ? (
      <Suspense fallback={<div className="adm-login-shell">불러오는 중...</div>}>
        <AdminPage />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>
);
