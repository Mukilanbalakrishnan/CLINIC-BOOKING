import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  api,
  clearStoredTokens,
  getStoredTokens,
  setStoredTokens,
} from '../lib/api';
import { connectClinicSocket, disconnectClinicSocket } from '../lib/socket';
import type { AuthUser } from '../types';

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (payload: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    dateOfBirth?: string;
    gender?: 'FEMALE' | 'MALE' | 'OTHER' | 'PREFER_NOT_TO_SAY';
    skinType?: string;
    allergies?: string;
  }) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    const { accessToken } = getStoredTokens();
    if (!accessToken) {
      setUser(null);
      setIsLoading(false);
      return;
    }
    try {
      const res = await api.get<{ success: true; data: AuthUser }>('/auth/me');
      setUser(res.data.data);
      connectClinicSocket();
    } catch {
      clearStoredTokens();
      disconnectClinicSocket();
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (email: string, password: string): Promise<AuthUser> => {
    const res = await api.post<{
      success: true;
      data: { user: AuthUser; accessToken: string; refreshToken: string };
    }>('/auth/login', { email, password });

    const { user: loggedInUser, accessToken, refreshToken } = res.data.data;
    setStoredTokens(accessToken, refreshToken);
    setUser(loggedInUser);
    connectClinicSocket();
    return loggedInUser;
  };

  const register = async (payload: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    dateOfBirth?: string;
    gender?: 'FEMALE' | 'MALE' | 'OTHER' | 'PREFER_NOT_TO_SAY';
    skinType?: string;
    allergies?: string;
  }): Promise<AuthUser> => {
    const res = await api.post<{
      success: true;
      data: { user: AuthUser; accessToken: string; refreshToken: string };
    }>('/auth/register', payload);

    const { user: registeredUser, accessToken, refreshToken } = res.data.data;
    setStoredTokens(accessToken, refreshToken);
    setUser(registeredUser);
    connectClinicSocket();
    return registeredUser;
  };

  const logout = async () => {
    const { refreshToken } = getStoredTokens();
    try {
      if (refreshToken) {
        await api.post('/auth/logout', { refreshToken });
      }
    } catch {
      // Ignore logout network error
    } finally {
      clearStoredTokens();
      disconnectClinicSocket();
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
