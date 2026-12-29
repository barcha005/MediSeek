import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api from '../lib/api.js';
import { authErrorMessage } from '../lib/authErrors.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [profileError, setProfileError] = useState('');

  const applyProfile = useCallback((nextProfile) => {
    setUser(nextProfile);
    setProfile(nextProfile);
    setProfileError('');
  }, []);

  const refreshProfile = useCallback(async () => {
    const { data } = await api.get('/api/auth/me');
    applyProfile(data.profile);
    return data.profile;
  }, [applyProfile]);

  useEffect(() => {
    let active = true;
    api.get('/api/auth/me')
      .then(({ data }) => { if (active) applyProfile(data.profile); })
      .catch((error) => {
        if (!active || error.response?.status === 401) return;
        setProfileError(authErrorMessage(error));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [applyProfile]);

  const register = useCallback(async ({ email, password, confirmPassword, displayName, role = 'CUSTOMER', pharmacy }) => {
    const { data } = await api.post('/api/auth/register', {
      email, password, confirmPassword, displayName, role, ...(pharmacy ? { pharmacy } : {}),
    });
    applyProfile(data.profile);
    return data;
  }, [applyProfile]);

  const login = useCallback(async ({ email, password }) => {
    const { data } = await api.post('/api/auth/login', { email, password });
    applyProfile(data.profile);
    return data;
  }, [applyProfile]);

  const logout = useCallback(async () => {
    await api.post('/api/auth/logout');
    setUser(null);
    setProfile(null);
    setProfileError('');
  }, []);

  const sendPasswordReset = useCallback(async (email) => {
    const { data } = await api.post('/api/auth/password-reset/request', { email });
    return data;
  }, []);

  const confirmPasswordReset = useCallback(async ({ token, password, confirmPassword }) => {
    const { data } = await api.post('/api/auth/password-reset/confirm', { token, password, confirmPassword });
    applyProfile(data.profile);
    return data;
  }, [applyProfile]);

  const changePassword = useCallback(async ({ currentPassword, password, confirmPassword }) => {
    const { data } = await api.post('/api/auth/password/change', { currentPassword, password, confirmPassword });
    return data;
  }, []);

  const value = useMemo(() => ({
    user, profile, role: profile?.role || null, loading, profileError,
    configured: true, register, login, logout, sendPasswordReset,
    confirmPasswordReset, changePassword, refreshProfile,
  }), [user, profile, loading, profileError, register, login, logout, sendPasswordReset, confirmPasswordReset, changePassword, refreshProfile]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider.');
  return context;
}
