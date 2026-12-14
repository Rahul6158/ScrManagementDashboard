import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, clearAuthTokens, isBackendConfigured, setAuthTokens } from '../services/api';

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
      setAuthTokens({ idToken: token });
      const res = await api.verifySession(token);
      setUser(res.user);
      const dd = await api.getDropdownOptions();
      setDropdowns(dd);
    } catch (err) {
      clearAuthTokens();
      setUser(null);
      setAuthError(err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const existingToken = sessionStorage.getItem('scrutiny_id_token');
    const existingSession = sessionStorage.getItem('scrutiny_session_token');
    const storedUserRaw = sessionStorage.getItem('scrutiny_user');

    if (existingToken && isBackendConfigured()) {
      loadSession(existingToken);
    } else if (existingSession && storedUserRaw && isBackendConfigured()) {
      (async () => {
        setLoading(true);
        try {
          const parsedUser = JSON.parse(storedUserRaw);
          const dd = await api.getDropdownOptions();
          setDropdowns(dd);
          setUser(parsedUser);
        } catch {
          clearAuthTokens();
          sessionStorage.removeItem('scrutiny_user');
          setUser(null);
        } finally {
          setLoading(false);
        }
      })();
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
    setAuthTokens({ idToken: credential });
    await loadSession(credential);
  }, [loadSession]);

  const signInWithPasscode = useCallback(async (email, passcode) => {
    setLoading(true);
    setAuthError('');
    try {
      sessionStorage.removeItem('scrutiny_demo_role');
      const res = await api.loginWithPasscode(email, passcode);
      if (res?.sessionToken) {
        setAuthTokens({ sessionToken: res.sessionToken });
      }
      sessionStorage.setItem('scrutiny_user', JSON.stringify(res.user));
      setUser(res.user);
      const dd = await api.getDropdownOptions();
      setDropdowns(dd);
    } catch (err) {
      clearAuthTokens();
      sessionStorage.removeItem('scrutiny_user');
      setUser(null);
      setAuthError(err.message || 'Invalid email or passcode.');
    } finally {
      setLoading(false);
    }
  }, []);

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
    } catch {
      // ignore
    }
  }, []);

  const signOut = useCallback(() => {
    clearAuthTokens();
    sessionStorage.removeItem('scrutiny_demo_role');
    sessionStorage.removeItem('scrutiny_user');
    setUser(null);
    setDropdowns(null);
    setAuthError('');
    if (window.google?.accounts?.id) {
      window.google.accounts.id.disableAutoSelect();
    }
  }, []);

  const hasAction = useCallback(
    (actionKey) => Boolean(user && Array.isArray(user.actions) && user.actions.includes(actionKey)),
    [user]
  );

  const canAccessPermit = useCallback(
    (permitType) => {
      if (!user) return false;
      const permits = user.allowedPermits || ['ALL'];
      return permits.includes('ALL') || permits.includes(String(permitType || '').toUpperCase());
    },
    [user]
  );

  const isOwnRecord = useCallback(
    (record) => {
      if (!user || !record) return false;
      const me = String(user.name || '').trim().toLowerCase();
      return (
        me !== '' &&
        (String(record.supportedBy || '').trim().toLowerCase() === me ||
          String(record.assignedTo || '').trim().toLowerCase() === me)
      );
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        dropdowns,
        loading,
        authError,
        isConfigured: isBackendConfigured(),
        signInWithGoogleCredential,
        signInWithPasscode,
        signInDemo,
        refreshDropdowns,
        signOut,
        hasAction,
        canAccessPermit,
        isOwnRecord,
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
