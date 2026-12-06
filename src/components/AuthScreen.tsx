import React, { useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
  IdCard,
  Upload,
} from 'lucide-react';
import { auth, FIREBASE_CONSOLE_AUTH_URL, googleProvider } from '../lib/firebase';
import { AdminSession } from '../lib/api';
import { upsertUserProfile } from '../lib/firestoreService';
import { AdminLoginPanel } from './AdminLoginPanel';

interface AuthScreenProps {
  pendingVerificationUser: User | null;
  onVerifiedRefresh: () => Promise<void>;
  onAuthComplete: () => Promise<void>;
  onAdminAuthenticated: (session: AdminSession) => void;
}

type AuthMode = 'login' | 'register' | 'forgot' | 'admin';

export const AuthScreen: React.FC<AuthScreenProps> = ({
  pendingVerificationUser,
  onVerifiedRefresh,
  onAuthComplete,
  onAdminAuthenticated,
}) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [studentId, setStudentId] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [showEmailProviderHint, setShowEmailProviderHint] = useState(false);

  const handleAvatarSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setError('Profile picture must be smaller than 4 MB.');
      return;
    }
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setInfoMessage(null);
    setShowEmailProviderHint(false);
    setLoading(true);
    try {
      await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
      const result = await signInWithPopup(auth, googleProvider);
      await upsertUserProfile({
        uid: result.user.uid,
        fullName: result.user.displayName || result.user.email?.split('@')[0] || 'Friend',
        email: result.user.email || '',
        photoUrl: result.user.photoURL || '',
      });
      await onAuthComplete();
    } catch (err) {
      const code = (err as { code?: string }).code || '';
      if (code === 'auth/popup-closed-by-user') {
        setError('Sign-in popup was closed before completing.');
      } else {
        setError(err instanceof Error ? err.message : 'Unable to sign in with Google.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setShowEmailProviderHint(false);
    setLoading(true);

    try {
      await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);

      if (mode === 'forgot') {
        if (!email.trim()) {
          setError('Enter your registered email address.');
          setLoading(false);
          return;
        }
        await sendPasswordResetEmail(auth, email.trim());
        setInfoMessage('Password reset link sent. Check your inbox and spam folder.');
        setLoading(false);
        return;
      }

      if (mode === 'register') {
        if (!fullName.trim() || !email.trim() || !mobileNumber.trim() || password.length < 6) {
          setError('Please enter your full name, email, mobile number, and a password (6+ characters).');
          setLoading(false);
          return;
        }
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: fullName.trim() });

        // Store optional registration fields cleanly in local sessionStorage until verified,
        // or upload avatar right after verification
        sessionStorage.setItem(
          'friendly_pending_reg',
          JSON.stringify({
            fullName: fullName.trim(),
            mobileNumber: mobileNumber.trim(),
            studentId: studentId.trim(),
            email: email.trim(),
          }),
        );

        await sendEmailVerification(cred.user);
        setInfoMessage('Account created! Please verify your email address using the link sent to your inbox.');
        if (avatarFile) {
          sessionStorage.setItem('friendly_has_pending_avatar', '1');
        }
        setLoading(false);
        return;
      }

      // Login mode
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      if (cred.user.emailVerified) {
        await upsertUserProfile({
          uid: cred.user.uid,
          fullName: cred.user.displayName || email.split('@')[0],
          email: cred.user.email || email.trim(),
          photoUrl: cred.user.photoURL || '',
        });
        await onAuthComplete();
      }
    } catch (err) {
      const code = (err as { code?: string }).code || '';
      if (code === 'auth/operation-not-allowed') {
        setShowEmailProviderHint(true);
        setError(
          'Email/Password sign-in is not yet enabled in your Firebase project. Enable it in Firebase Console or use Google Sign-In below.',
        );
      } else if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        setError('Invalid email or password. Please try again.');
      } else if (code === 'auth/email-already-in-use') {
        setError('An account with this email already exists. Try signing in instead.');
      } else {
        setError(err instanceof Error ? err.message : 'Authentication failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!pendingVerificationUser) return;
    setLoading(true);
    setError(null);
    try {
      await sendEmailVerification(pendingVerificationUser);
      setInfoMessage('Verification email resent. Open the link and click "I have verified".');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend verification email.');
    } finally {
      setLoading(false);
    }
  };

  if (pendingVerificationUser) {
    return (
      <div className="min-h-screen bg-[#0B162C] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl p-8 border border-slate-200 shadow-xl">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center mb-5">
            <Mail className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mb-2">Verify your email</h1>
          <p className="text-sm text-slate-600 leading-relaxed mb-6">
            We sent a verification link to <span className="font-semibold text-slate-900">{pendingVerificationUser.email}</span>.
            Verified accounts keep your group ledger protected.
          </p>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
          )}
          {infoMessage && (
            <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700">
              {infoMessage}
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              onClick={onVerifiedRefresh}
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-[#0F1E3D] text-white text-sm font-semibold hover:bg-[#162B54] transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              I have verified — Continue
            </button>
            <button
              type="button"
              onClick={handleResendVerification}
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Resend verification email
            </button>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="w-full py-2 text-xs text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
            >
              Sign out and use another account
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 grid lg:grid-cols-12">
      {/* Left Brand & Editorial Showcase */}
      <div className="hidden lg:flex lg:col-span-5 bg-[#0B162C] text-white p-10 flex-col justify-between relative overflow-hidden">
        <div>
          <div className="flex items-center gap-3 mb-12">
            <img
              src="/src/assets/images/friendly_group_emblem_1796557149011.jpg"
              alt="FRIENDLY emblem"
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-xl object-cover border border-white/15"
            />
            <span className="font-display text-xl font-bold tracking-tight">FRIENDLY</span>
          </div>

          <h1 className="font-display text-3xl xl:text-4xl font-bold tracking-tight leading-tight text-balance mb-4">
            Clear shared finances for close-knit student &amp; friend groups.
          </h1>
          <p className="text-slate-300 text-sm leading-relaxed max-w-md mb-8">
            Track ₹50 subject contributions, store verified UPI QR codes, maintain one transparent group ledger, and split uploaded bills automatically.
          </p>

          <div className="rounded-2xl overflow-hidden border border-white/10 bg-[#0F1E3D] mb-8">
            <img
              src="/src/assets/images/friendly_auth_illustration_1796557148505.jpg"
              alt="Receipt splitting and ledger cards"
              referrerPolicy="no-referrer"
              className="w-full h-56 object-cover"
            />
          </div>
        </div>

        <div className="space-y-2.5 border-t border-white/10 pt-6 text-xs text-slate-300">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0" />
            <span>Admin-verified UPI contribution confirmations</span>
          </div>
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0" />
            <span>AI receipt extraction with manual edit &amp; equal paise-safe splitting</span>
          </div>
        </div>
      </div>

      {/* Right Authentication Form */}
      <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-10">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="flex items-center justify-between mb-6 lg:hidden">
            <div className="flex items-center gap-2.5">
              <img
                src="/src/assets/images/friendly_group_emblem_1796557149011.jpg"
                alt="FRIENDLY"
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-lg object-cover"
              />
              <span className="font-display text-lg font-bold text-[#0F1E3D]">FRIENDLY</span>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setInfoMessage(null);
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
                setInfoMessage(null);
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('admin');
                setError(null);
                setInfoMessage(null);
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                mode === 'admin' ? 'bg-[#0F1E3D] text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Admin Login
            </button>
          </div>

          <h2 className="text-xl font-bold text-slate-900 mb-1">
            {mode === 'login'
              ? 'Welcome back to FRIENDLY'
              : mode === 'register'
                ? 'Register your friend profile'
                : mode === 'admin'
                  ? 'Administrator Sign In'
                  : 'Reset your password'}
          </h2>
          <p className="text-xs text-slate-500 mb-5">
            {mode === 'login'
              ? 'Sign in to access your private group fund and splits.'
              : mode === 'register'
                ? 'Create a unique account to join or start a 4–6 member group.'
                : mode === 'admin'
                  ? 'Access the protected FRIENDLY Admin Console.'
                  : 'We will email you a secure password reset link.'}
          </p>

          {error && mode !== 'admin' && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
              <p>{error}</p>
              {showEmailProviderHint && (
                <a
                  href={FIREBASE_CONSOLE_AUTH_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block mt-1.5 font-semibold underline text-red-800"
                >
                  Open Firebase Auth Sign-in Providers
                </a>
              )}
            </div>
          )}

          {infoMessage && mode !== 'admin' && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 leading-relaxed">
              {infoMessage}
            </div>
          )}

          {mode === 'admin' ? (
            <AdminLoginPanel
              onAdminAuthenticated={onAdminAuthenticated}
              onGoogleAdminSignedIn={handleGoogleSignIn}
            />
          ) : (
            <>

          {mode !== 'forgot' && (
            <>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                  />
                </svg>
                Continue with Google
              </button>

              <div className="relative my-5">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white px-3 text-slate-400">or use email &amp; password</span>
                </div>
              </div>
            </>
          )}

          <form onSubmit={handleEmailAuth} className="space-y-3.5">
            {mode === 'register' && (
              <>
                <div className="flex items-center gap-3 pb-1">
                  <label className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0 cursor-pointer hover:border-blue-500 transition-colors">
                    {avatarPreview ? (
                      <img src={avatarPreview} alt="Avatar preview" className="w-full h-full object-cover" />
                    ) : (
                      <Upload className="w-4 h-4 text-slate-500" />
                    )}
                    <input type="file" accept="image/*" onChange={handleAvatarSelect} className="hidden" />
                  </label>
                  <div className="text-xs">
                    <p className="font-medium text-slate-800">Profile Picture (Optional)</p>
                    <p className="text-slate-500">JPG or PNG under 4 MB</p>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Aarav Sharma"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Mobile Number</label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        required
                        value={mobileNumber}
                        onChange={(e) => setMobileNumber(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Student ID / Roll No.</label>
                    <div className="relative">
                      <IdCard className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={studentId}
                        onChange={(e) => setStudentId(e.target.value)}
                        placeholder="Optional (e.g. CS204)"
                        className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                      />
                    </div>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@college.edu"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            </div>

            {mode !== 'forgot' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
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
            )}

            {mode === 'login' && (
              <div className="flex items-center justify-between text-xs pt-1">
                <label className="flex items-center gap-2 text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Remember me</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setMode('forgot');
                    setError(null);
                  }}
                  className="text-blue-700 font-medium hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-[#0F1E3D] hover:bg-[#162B54] text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 mt-2"
            >
              <span>
                {loading
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign In'
                    : mode === 'register'
                      ? 'Create Account'
                      : 'Send Reset Link'}
              </span>
              {!loading && <ArrowRight className="w-4 h-4" />}
            </button>

            {mode === 'forgot' && (
              <button
                type="button"
                onClick={() => setMode('login')}
                className="w-full py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Back to Sign In
              </button>
            )}
          </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
