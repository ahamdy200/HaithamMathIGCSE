import React, { Suspense, lazy } from 'react';
import { AuthProvider, useAuth } from './educato/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';

const Layout = lazy(() => import('./educato/Layout').then((m) => ({ default: m.Layout })));
const LoginPage = lazy(() => import('./educato/LoginPage').then((m) => ({ default: m.LoginPage })));

function ScreenFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F7F6F2]">
      <div className="animate-spin w-8 h-8 border-4 border-[#163252] border-t-transparent rounded-full" />
    </div>
  );
}

function AppContent() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return <ScreenFallback />;
  }

  return (
    <Suspense fallback={<ScreenFallback />}>
      {user ? <Layout /> : <LoginPage />}
    </Suspense>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ErrorBoundary>
  );
}
