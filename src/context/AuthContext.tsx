import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import type { Language } from '../i18n/translations';
import { api, setApiToken } from '../lib/api';
import type { Doctor, Patient, User, UserRole } from '../types';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  patientProfile: Patient | null;
  doctorProfile: Doctor | null;
  language: Language;
  setLanguage: (lang: Language) => void;
  login: (email: string, password: string, role?: UserRole) => Promise<User>;
  register: (payload: Record<string, unknown>) => Promise<{ pendingApproval?: boolean; message?: string; user?: User }>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  // JWT stays strictly in React memory (never written to localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [patientProfile, setPatientProfile] = useState<Patient | null>(null);
  const [doctorProfile, setDoctorProfile] = useState<Doctor | null>(null);
  const [language, setLanguage] = useState<Language>('en');

  const applySession = useCallback(
    (nextToken: string, nextUser: User, pat: Patient | null, doc: Doctor | null) => {
      setApiToken(nextToken);
      setToken(nextToken);
      setUser(nextUser);
      setPatientProfile(pat);
      setDoctorProfile(doc);
    },
    []
  );

  const login = useCallback(
    async (email: string, password: string, role?: UserRole) => {
      const { data } = await api.post('/auth/login', { email, password, role });
      applySession(data.token, data.user, data.patientProfile || null, data.doctorProfile || null);
      return data.user as User;
    },
    [applySession]
  );

  const register = useCallback(
    async (payload: Record<string, unknown>) => {
      const { data } = await api.post('/auth/register', payload);
      if (data.pendingApproval) {
        return { pendingApproval: true, message: data.message };
      }
      applySession(data.token, data.user, data.patientProfile || null, data.doctorProfile || null);
      return { user: data.user as User };
    },
    [applySession]
  );

  const logout = useCallback(async () => {
    try {
      if (token) {
        await api.post('/auth/logout');
      }
    } catch {
      // Ignore logout network error
    } finally {
      setApiToken(null);
      setToken(null);
      setUser(null);
      setPatientProfile(null);
      setDoctorProfile(null);
    }
  }, [token]);

  const refreshProfile = useCallback(async () => {
    if (!token) return;
    const { data } = await api.get('/auth/me');
    setUser(data.user);
    setPatientProfile(data.patientProfile || null);
    setDoctorProfile(data.doctorProfile || null);
  }, [token]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        patientProfile,
        doctorProfile,
        language,
        setLanguage,
        login,
        register,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
