import React, { useState } from 'react';
import { AuthProvider, useAuth } from './educato/AuthContext';
import { isTestStudentUsername, LoginPage } from './educato/LoginPage';
import { Layout } from './educato/Layout';
import { ErrorBoundary } from './components/ErrorBoundary';
import { UnderConstructionPage } from './components/UnderConstructionPage';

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

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="animate-spin w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full" />
      </div>
    );
  }

  if (user && isEducatorOrTestSession(user)) return <Layout />;
  if (showPortalLogin) {
    return (
      <LoginPage
        restrictedUnderConstruction
        onBackToUnderConstruction={() => setShowPortalLogin(false)}
      />
    );
  }
  return <UnderConstructionPage onOpenPortalLogin={() => setShowPortalLogin(true)} />;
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
