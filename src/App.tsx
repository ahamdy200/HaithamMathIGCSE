import React, { Suspense, lazy, useState } from 'react';
import { AuthProvider, useAuth } from './educato/AuthContext';
import { isTestStudentUsername } from './utils/portalAuth';
import { ErrorBoundary } from './components/ErrorBoundary';

const Layout = lazy(() => import('./educato/Layout').then((m) => ({ default: m.Layout })));
const LoginPage = lazy(() => import('./educato/LoginPage').then((m) => ({ default: m.LoginPage })));
const UnderConstructionPage = lazy(() =>
  import('./components/UnderConstructionPage').then((m) => ({ default: m.UnderConstructionPage }))
);

function ScreenFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F7F6F2]">
      <div className="animate-spin w-8 h-8 border-4 border-[#163252] border-t-transparent rounded-full" />
    </div>
  );
}

function isLocalPreviewHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1';
}

function hasPortalBypassParam(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('portal') === '1';
  } catch {
    return false;
  }
}

function isEducatorOrTestSession(user: { role?: string; username?: string } | null | undefined): boolean {
  if (!user) return false;
  if (user.role === 'teacher') return true;
  return user.role === 'student' && isTestStudentUsername(user.username);
}

function AppContent() {
  const { user, isLoading } = useAuth();
  const [showPortalLogin, setShowPortalLogin] = useState<boolean>(hasPortalBypassParam);
  const localWelcomePreview = isLocalPreviewHost();

  if (isLoading) {
    return <ScreenFallback />;
  }

  return (
    <Suspense fallback={<ScreenFallback />}>
      {user && (localWelcomePreview || isEducatorOrTestSession(user)) ? (
        <Layout />
      ) : localWelcomePreview ? (
        <LoginPage />
      ) : showPortalLogin ? (
        <LoginPage
          restrictedUnderConstruction
          onBackToUnderConstruction={() => setShowPortalLogin(false)}
        />
      ) : (
        <UnderConstructionPage onOpenPortalLogin={() => setShowPortalLogin(true)} />
      )}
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
