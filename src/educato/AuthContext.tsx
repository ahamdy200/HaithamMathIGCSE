import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { DOMAINS } from './students';
import { apiUrl } from '../utils/apiBase';
import { setEducatorApiToken, clearEducatorApiToken } from '../utils/educatorApi';
import { getPortalToken, setPortalToken, clearPortalToken } from '../utils/portalAuth';

export interface LinkedChildSummary {
  id: number;
  fullName: string;
  grade?: string;
  section?: string;
}

export interface AuthUser {
  id: number;
  domain?: string;
  username: string;
  fullName: string;
  role: 'student' | 'teacher' | 'parent';
  isAssistant?: boolean;
  grade?: string;
  section?: string;
  linkedStudentId?: number;
  linkedStudentIds?: number[];
  linkedStudentName?: string;
  linkedChildren?: LinkedChildSummary[];
  parentEmail?: string;
}

interface AuthContextType {
  user: AuthUser | null;
  loginWithDirectory: (
    username: string,
    password: string,
    domain?: string,
    portalMode?: 'student' | 'teacher' | 'assistant'
  ) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    try {
      localStorage.removeItem('educato_user');
      const saved = sessionStorage.getItem('educato_user');
      const token = getPortalToken();
      if (saved && token) {
        setUser(JSON.parse(saved));
      } else if (saved && !token) {
        sessionStorage.removeItem('educato_user');
      }
    } catch {}
    setIsLoading(false);
  }, []);

  const loginWithDirectory = async (
    username: string,
    password: string,
    domain = 'Mr.HaithamHusseinig',
    portalMode?: 'student' | 'teacher' | 'assistant'
  ) => {
    const cleanDomain = domain.trim() || DOMAINS[0];
    try {
      const res = await fetch(apiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain: cleanDomain,
          username: username.trim(),
          password: password.trim(),
          ...(portalMode ? { portalMode } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.user) {
        const u = data.user;
        const authUser: AuthUser = {
          id: Number(u.id ?? 0),
          domain: u.domain || cleanDomain,
          username: u.username,
          fullName: u.fullName,
          role: u.role,
          isAssistant: Boolean(u.isAssistant),
          grade: u.grade,
          section: u.section,
          linkedStudentId: u.linkedStudentId,
          linkedStudentIds: u.linkedStudentIds,
          linkedStudentName: u.linkedStudentName,
          linkedChildren: Array.isArray(u.linkedChildren) ? u.linkedChildren : undefined,
          parentEmail: u.parentEmail,
        };
        if (data.portalToken) {
          setPortalToken(String(data.portalToken));
        }
        if (data.educatorToken && authUser.role === 'teacher') {
          setEducatorApiToken(String(data.educatorToken), false);
        }
        setUser(authUser);
        try {
          sessionStorage.setItem('educato_user', JSON.stringify(authUser));
        } catch {}
        return { success: true };
      }
      if (res.status === 401) {
        return { success: false, error: data?.error || 'Invalid domain, username, or password' };
      }
      return {
        success: false,
        error:
          data?.error ||
          `Sign-in service unavailable (HTTP ${res.status}). Check that the backend server is updated and running.`,
      };
    } catch {
      return { success: false, error: 'Unable to reach server for sign-in' };
    }
  };

  const logout = () => {
    setUser(null);
    clearEducatorApiToken();
    clearPortalToken();
    try {
      sessionStorage.removeItem('educato_user');
      localStorage.removeItem('educato_user');
    } catch {}
  };

  return (
    <AuthContext.Provider value={{ user, loginWithDirectory, logout, isLoading }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
