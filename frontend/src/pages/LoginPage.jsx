import { useEffect, useRef } from 'react';
import { Navigate } from 'react-router-dom';
import { ShieldCheck, AlertCircle, Settings } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getGoogleClientId } from '../services/api';

export function LoginPage() {
  const { user, loading, authError, isConfigured, signInWithGoogleCredential, signInDemo } = useAuth();
  const btnRef = useRef(null);

  useEffect(() => {
    if (!isConfigured || user || loading) return;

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
  }, [isConfigured, user, loading, signInWithGoogleCredential]);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-8 border border-slate-200">
        <div className="flex flex-col items-center text-center mb-8">
          <div className="h-12 w-12 rounded-xl bg-blue-600 flex items-center justify-center text-white mb-4 shadow-md">
            <ShieldCheck className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Scrutiny Support Management System</h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Sign in with your authorized Google workspace account to access the portal.
          </p>
        </div>

        {authError && (
          <div className="mb-6 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
            <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
            <span>{authError}</span>
          </div>
        )}

        {!isConfigured ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
              <p className="text-xs font-semibold text-slate-800">
                Local Preview Mode (Empty Browser Storage)
              </p>
              <p className="text-xs text-slate-600">
                Apps Script & Google OAuth are not configured yet. You can test the full application right now with empty local data:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => signInDemo('ADMIN')}
                  className="px-3 py-2.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-xs"
                >
                  Enter as Admin
                </button>
                <button
                  type="button"
                  onClick={() => signInDemo('TEAM')}
                  className="px-3 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-100"
                >
                  Enter as Team
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-left text-xs text-amber-900 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <Settings className="h-4 w-4 text-amber-700" />
                Connect Google Sheets (Production)
              </div>
              <p>
                Create <code className="bg-amber-100 px-1 py-0.5 rounded">frontend/.env</code> from{' '}
                <code className="bg-amber-100 px-1 py-0.5 rounded">.env.example</code> and set{' '}
                <code className="bg-amber-100 px-1 py-0.5 rounded">VITE_APPS_SCRIPT_URL</code> and{' '}
                <code className="bg-amber-100 px-1 py-0.5 rounded">VITE_GOOGLE_CLIENT_ID</code>.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4">
            {loading ? (
              <div className="flex items-center gap-2 text-sm text-slate-600 py-3">
                <div className="h-4 w-4 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
                Verifying account authorization...
              </div>
            ) : (
              <div ref={btnRef} className="min-h-[44px] flex items-center justify-center" />
            )}
            <p className="text-xs text-slate-400 text-center">
              Role permissions (Admin / Team) are verified server-side against the Employees sheet.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
