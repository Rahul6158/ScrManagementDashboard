import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, isBackendConfigured } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [dropdowns, setDropdowns] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  const loadSession = useCallback(async (token) => {
    if (!token || !isBackendConfigured()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setAuthError('');
    try {
      const res = await api.verifySession(token);
      setUser(res.user);
      const dd = await api.getDropdownOptions();
      setDropdowns(dd);
    } catch (err) {
      sessionStorage.removeItem('scrutiny_id_token');
      setUser(null);
      setAuthError(err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const existingToken = sessionStorage.getItem('scrutiny_id_token');
    if (existingToken && isBackendConfigured()) {
      loadSession(existingToken);
    } else if (!isBackendConfigured()) {
      (async () => {
        sessionStorage.setItem('scrutiny_demo_role', 'ADMIN');
        try {
          const res = await api.verifySession('demo');
          const dd = await api.getDropdownOptions();
          setDropdowns(dd);
          setUser(res.user);
        } catch {
          sessionStorage.removeItem('scrutiny_demo_role');
        } finally {
          setLoading(false);
        }
      })();
    } else {
      setLoading(false);
    }
  }, [loadSession]);

  const signInWithGoogleCredential = useCallback(async (credential) => {
    if (!credential) return;
    sessionStorage.removeItem('scrutiny_demo_role');
    sessionStorage.setItem('scrutiny_id_token', credential);
    await loadSession(credential);
  }, [loadSession]);

  const signInDemo = useCallback(async (role = 'ADMIN') => {
    if (isBackendConfigured()) return;
    setLoading(true);
    setAuthError('');
    sessionStorage.setItem('scrutiny_demo_role', role);
    try {
      const res = await api.verifySession('demo');
      const dd = await api.getDropdownOptions();
      setDropdowns(dd);
      setUser(res.user);
    } catch (err) {
      sessionStorage.removeItem('scrutiny_demo_role');
      setUser(null);
      setAuthError(err.message || 'Failed to enter local preview mode.');
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshDropdowns = useCallback(async () => {
    try {
      const dd = await api.getDropdownOptions();
      setDropdowns(dd);
    } catch (err) {
      // ignore
    }
  }, []);

  const signOut = useCallback(() => {
    sessionStorage.removeItem('scrutiny_id_token');
    sessionStorage.removeItem('scrutiny_demo_role');
    setUser(null);
    setDropdowns(null);
    setAuthError('');
    if (window.google?.accounts?.id) {
      window.google.accounts.id.disableAutoSelect();
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        dropdowns,
        loading,
        authError,
        isConfigured: isBackendConfigured(),
        signInWithGoogleCredential,
        signInDemo,
        refreshDropdowns,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
