import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck, ArrowRight } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  AdminSession,
  AdminStatusResponse,
  bootstrapAdminAccount,
  fetchAdminStatus,
  loginAdminPortal,
} from '../lib/api';

interface AdminLoginPanelProps {
  onAdminAuthenticated: (session: AdminSession) => void;
  onGoogleAdminSignedIn?: () => Promise<void>;
}

export const AdminLoginPanel: React.FC<AdminLoginPanelProps> = ({
  onAdminAuthenticated,
  onGoogleAdminSignedIn,
}) => {
  const [status, setStatus] = useState<AdminStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    fetchAdminStatus()
      .then((res) => {
        if (!mounted) return;
        setStatus(res);
        if (res.claimedEmail) {
          setEmail(res.claimedEmail);
        }
      })
      .catch((err) => {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Unable to check admin portal status.');
        }
      })
      .finally(() => {
        if (mounted) setLoadingStatus(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Admin password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const session = await bootstrapAdminAccount(email.trim(), password);
      onAdminAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to initialize admin account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!password) {
      setError('Enter your administrator password.');
      return;
    }
    setSubmitting(true);
    try {
      const session = await loginAdminPortal(email.trim(), password);
      onAdminAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid admin credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleAdmin = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await signInWithPopup(auth, googleProvider);
      if (onGoogleAdminSignedIn) {
        await onGoogleAdminSignedIn();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingStatus) {
    return (
      <div className="py-10 text-center text-xs text-slate-500">
        Checking administrator portal status...
      </div>
    );
  }

  const needsSetup = status && !status.configured;

  return (
    <div className="space-y-4">
      <div className="p-3.5 rounded-xl bg-[#0F1E3D]/5 border border-[#0F1E3D]/15 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[#0F1E3D] shrink-0 mt-0.5" />
        <div className="text-xs text-slate-700 leading-relaxed">
          {needsSetup ? (
            <>
              <p className="font-bold text-slate-900">First-Run Admin Setup</p>
              <p className="mt-0.5">
                Claim the primary administrator password below (stored as a salted scrypt hash on the server), or configure{' '}
                <code className="font-mono-num text-[11px] bg-white px-1 py-0.5 rounded border border-slate-200">
                  ADMIN_PASSCODE
                </code>{' '}
                in Secrets.
              </p>
            </>
          ) : (
            <>
              <p className="font-bold text-slate-900">Administrator Portal</p>
              <p className="mt-0.5">
                Sign in with your server administrator credentials
                {status?.source === 'env' ? ' (configured via environment secret)' : ''}.
              </p>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
      )}

      <form onSubmit={needsSetup ? handleBootstrap : handleLogin} className="space-y-3.5">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Administrator Email {status?.source === 'env' ? '(Optional)' : ''}
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="email"
              required={needsSetup || status?.source === 'claimed'}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@college.edu"
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            {needsSetup ? 'Create Admin Password (8+ characters)' : 'Admin Password / Passcode'}
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={needsSetup ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={needsSetup ? 'Minimum 8 characters' : 'Enter admin password'}
              className="w-full pl-9 pr-10 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label="Toggle password visibility"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {needsSetup && (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Confirm Admin Password</label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter admin password"
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 px-4 rounded-xl bg-[#0F1E3D] hover:bg-[#162B54] text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          <span>
            {submitting
              ? 'Verifying...'
              : needsSetup
                ? 'Claim Admin Access & Sign In'
                : 'Sign In to Admin Console'}
          </span>
          {!submitting && <ArrowRight className="w-4 h-4" />}
        </button>
      </form>

      {onGoogleAdminSignedIn && (
        <>
          <div className="relative my-3">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-white px-3 text-slate-400">or Firebase admin account</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleGoogleAdmin}
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 text-blue-700" />
            Sign In with Firebase Admin Google Account
          </button>
        </>
      )}
    </div>
  );
};
