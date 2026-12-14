import { useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { ShieldCheck, AlertCircle, Settings, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getGoogleClientId } from '../services/api';
import { getDefaultRoute } from '../components/common/ProtectedRoute';

export function LoginPage() {
  const {
    user,
    loading,
    authError,
    isConfigured,
    signInWithGoogleCredential,
    signInWithPasscode,
    signInDemo,
    hasAction,
  } = useAuth();
  const btnRef = useRef(null);
  const [email, setEmail] = useState('');
  const [passcode, setPasscode] = useState('');

  const isAppsScriptIframe =
    typeof window !== 'undefined' &&
    (window.location.hostname.includes('googleusercontent.com') ||
      window.location.hostname.includes('script.google.com'));

  useEffect(() => {
    if (!isConfigured || isAppsScriptIframe || user || loading) return;

    const initGsi = () => {
      if (!window.google?.accounts?.id || !btnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: getGoogleClientId(),
        callback: (response) => {
          if (response?.credential) {
            signInWithGoogleCredential(response.credential);
          }
        },
      });
      window.google.accounts.id.renderButton(btnRef.current, {
        theme: 'outline',
        size: 'large',
        width: 320,
        text: 'signin_with',
      });
    };

    if (window.google?.accounts?.id) {
      initGsi();
    } else {
      const timer = setInterval(() => {
        if (window.google?.accounts?.id) {
          clearInterval(timer);
          initGsi();
        }
      }, 250);
      return () => clearInterval(timer);
    }
  }, [isConfigured, isAppsScriptIframe, user, loading, signInWithGoogleCredential]);

  if (user) {
    return <Navigate to={getDefaultRoute(hasAction)} replace />;
  }

  const handlePasscodeSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !passcode.trim()) return;
    await signInWithPasscode(email.trim(), passcode.trim());
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-8 border border-[#DFD6C5]">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="h-12 w-12 rounded-xl bg-[#141414] flex items-center justify-center text-[#FAF7F2] mb-4 shadow-sm">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-[#141414]">APDPMS Scrutiny Management</h1>
          <p className="mt-1.5 text-sm text-[#57534E]">
            Sign in with your authorized workspace credentials to access the portal.
          </p>
        </div>

        {authError && (
          <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
            <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
            <span>{authError}</span>
          </div>
        )}

        {!isConfigured ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
              <p className="text-xs font-semibold text-slate-800">
                Local Preview Mode
              </p>
              <p className="text-xs text-slate-600">
                Apps Script is not configured yet. Test the application locally:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => signInDemo('ADMIN')}
                  disabled={loading}
                  className="px-4 py-2.5 rounded-lg bg-[#141414] text-white text-xs font-semibold hover:bg-[#27272A] disabled:opacity-50"
                >
                  Enter as Admin
                </button>
                <button
                  type="button"
                  onClick={() => signInDemo('SUPPORT_ENGINEER')}
                  disabled={loading}
                  className="px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                >
                  Enter as Engineer
                </button>
              </div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 flex items-start gap-2.5">
              <Settings className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Set <code>VITE_APPS_SCRIPT_URL</code> and <code>VITE_GOOGLE_CLIENT_ID</code> in <code>frontend/.env</code> for production.
              </span>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Email + Passcode Form (works inside Apps Script /exec & everywhere) */}
            <form onSubmit={handlePasscodeSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[#141414] mb-1">
                  Registered Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@organization.com"
                  className="w-full rounded-lg border-[1.5px] border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm text-[#141414] placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#141414] mb-1">
                  Passcode
                </label>
                <input
                  type="password"
                  required
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter your passcode"
                  className="w-full rounded-lg border-[1.5px] border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm text-[#141414] placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#141414] text-[#FAF7F2] text-sm font-semibold py-2.5 hover:bg-[#27272A] disabled:opacity-50"
              >
                <Lock className="h-4 w-4" />
                {loading ? 'Signing in...' : 'Sign In'}
              </button>
            </form>

            {!isAppsScriptIframe && (
              <>
                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-slate-200" />
                  <span className="shrink mx-3 text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                    Or
                  </span>
                  <div className="flex-grow border-t border-slate-200" />
                </div>
                <div className="flex justify-center">
                  <div ref={btnRef} />
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
