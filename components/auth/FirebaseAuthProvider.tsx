'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  type User,
  EmailAuthProvider,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  linkWithCredential,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import {
  Cloud,
  KeyRound,
  LogIn,
  Mail,
  ShieldCheck,
  UserPlus,
  X,
  AlertCircle,
  Loader2,
  Smartphone,
} from 'lucide-react';
import {
  firebaseConfig,
  getFirebaseAuth,
  getGoogleProvider,
  isCapacitorNative,
  isEmbeddedWebView,
} from '@/lib/firebase';

interface PasswordActionResult {
  ok: boolean;
  message: string;
}

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  authError: string | null;
  isNativeOrWebView: boolean;
  hasPasswordProvider: boolean;
  hasGoogleProvider: boolean;
  showAuthModal: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<boolean>;
  signInWithEmail: (email: string, password: string) => Promise<boolean>;
  signUpWithEmail: (email: string, password: string, displayName?: string) => Promise<boolean>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  linkPasswordToCurrentUser: (newPassword: string) => Promise<PasswordActionResult>;
  changePasswordForCurrentUser: (
    currentPassword: string,
    newPassword: string
  ) => Promise<PasswordActionResult>;
  logOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useFirebaseAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useFirebaseAuth must be used inside FirebaseAuthProvider');
  }
  return ctx;
}

function formatFriendlyAuthError(err: unknown, isWebView: boolean): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  const message = err instanceof Error ? err.message : String(err);

  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    /cancel|dismiss|12501|no credential/i.test(message)
  ) {
    return 'Google sign-in was cancelled before completing.';
  }
  if (/default_web_client_id|developer_error|sha-?1|\b10\b:|google-services|unregistered/i.test(message)) {
    return 'Native Google Sign-In needs google-services.json and your permanent keystore SHA-1 registered in Firebase Console once. Check the GitHub Actions setup guide, or sign in with Email & Password below.';
  }
  if (
    code === 'auth/popup-blocked' ||
    code === 'auth/unauthorized-domain' ||
    code === 'auth/operation-not-supported-in-this-environment' ||
    code === 'auth/web-storage-unsupported' ||
    code === 'auth/missing-or-invalid-nonce' ||
    /missing initial state|session storage/i.test(message) ||
    (isWebView && code.includes('internal-error'))
  ) {
    return 'Google Sign-In cannot use web popups inside this embedded browser. Open the app in Chrome or install the latest APK build, or sign in below with Email & Password.';
  }
  if (code === 'auth/invalid-action-code' || code === 'auth/expired-action-code') {
    return 'That reset link expired or was already opened once. Request a new link, or set a password inside Chrome under Settings → Cloud Sync.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Incorrect email or password. If you signed in with Google in Chrome before, set a password in Settings → Cloud Sync first.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Switch to Sign In instead.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 6 characters.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method).';
  }
  if (code === 'auth/network-request-failed') {
    return 'No internet connection. Your local gym data continues saving offline — sign in once back on Wi-Fi.';
  }
  return message || 'Authentication failed. Please try again.';
}

export function FirebaseAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [providerVersion, setProviderVersion] = useState(0);
  const isNativeOrWebView = typeof window !== 'undefined' ? isCapacitorNative() || isEmbeddedWebView() : false;

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) {
      const timer = window.setTimeout(() => setAuthReady(true), 0);
      return () => window.clearTimeout(timer);
    }
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);
  const openAuthModal = useCallback(() => {
    setAuthError(null);
    setShowAuthModal(true);
  }, []);
  const closeAuthModal = useCallback(() => {
    setShowAuthModal(false);
    setAuthError(null);
  }, []);

  const isNativeApp = typeof window !== 'undefined' ? isCapacitorNative() : false;

  const signInWithGoogle = useCallback(async () => {
    const auth = getFirebaseAuth();
    const provider = getGoogleProvider();
    if (!auth || !provider) {
      setAuthError('Firebase is not initialized yet.');
      return false;
    }
    setBusyAction(true);
    setAuthError(null);
    try {
      if (isCapacitorNative()) {
        const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
        const result = await FirebaseAuthentication.signInWithGoogle({
          skipNativeAuth: true,
        });
        const idToken = result.credential?.idToken;
        if (!idToken) {
          throw new Error('Native Google Sign-In did not return an ID token.');
        }
        const credential = GoogleAuthProvider.credential(idToken);
        await signInWithCredential(auth, credential);
      } else {
        await signInWithPopup(auth, provider);
      }
      setShowAuthModal(false);
      return true;
    } catch (err) {
      setAuthError(formatFriendlyAuthError(err, isNativeOrWebView));
      return false;
    } finally {
      setBusyAction(false);
    }
  }, [isNativeOrWebView]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      const auth = getFirebaseAuth();
      if (!auth) {
        setAuthError('Firebase is not initialized yet.');
        return false;
      }
      setBusyAction(true);
      setAuthError(null);
      try {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        setShowAuthModal(false);
        return true;
      } catch (err) {
        setAuthError(formatFriendlyAuthError(err, isNativeOrWebView));
        return false;
      } finally {
        setBusyAction(false);
      }
    },
    [isNativeOrWebView]
  );

  const signUpWithEmail = useCallback(
    async (email: string, password: string, displayName?: string) => {
      const auth = getFirebaseAuth();
      if (!auth) {
        setAuthError('Firebase is not initialized yet.');
        return false;
      }
      setBusyAction(true);
      setAuthError(null);
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (displayName && displayName.trim()) {
          await updateProfile(cred.user, { displayName: displayName.trim() });
        }
        setShowAuthModal(false);
        return true;
      } catch (err) {
        setAuthError(formatFriendlyAuthError(err, isNativeOrWebView));
        return false;
      } finally {
        setBusyAction(false);
      }
    },
    [isNativeOrWebView]
  );

  const sendPasswordReset = useCallback(
    async (email: string) => {
      const auth = getFirebaseAuth();
      if (!auth || !email.trim()) {
        setAuthError('Enter your email address first to send a reset link.');
        return false;
      }
      setBusyAction(true);
      setAuthError(null);
      try {
        const continueUrl = firebaseConfig.authDomain
          ? `https://${firebaseConfig.authDomain}`
          : undefined;
        await sendPasswordResetEmail(
          auth,
          email.trim(),
          continueUrl ? { url: continueUrl, handleCodeInApp: false } : undefined
        );
        return true;
      } catch (err) {
        setAuthError(formatFriendlyAuthError(err, isNativeOrWebView));
        return false;
      } finally {
        setBusyAction(false);
      }
    },
    [isNativeOrWebView]
  );

  const linkPasswordToCurrentUser = useCallback(
    async (newPassword: string): Promise<PasswordActionResult> => {
      const auth = getFirebaseAuth();
      const activeUser = auth?.currentUser;
      if (!auth || !activeUser || !activeUser.email) {
        return {
          ok: false,
          message: 'Please sign in first with an account that has an email address.',
        };
      }
      if (newPassword.length < 6) {
        return {
          ok: false,
          message: 'Password must be at least 6 characters.',
        };
      }

      const cred = EmailAuthProvider.credential(activeUser.email, newPassword);
      try {
        await linkWithCredential(activeUser, cred);
        await activeUser.reload();
        setUser(auth.currentUser);
        setProviderVersion((v) => v + 1);
        return {
          ok: true,
          message: `Password saved! On any other phone, type ${activeUser.email} + this password to stay signed in permanently.`,
        };
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';

        if (code === 'auth/provider-already-linked' || code === 'auth/email-already-in-use') {
          await activeUser.reload().catch(() => undefined);
          setUser(auth.currentUser);
          setProviderVersion((v) => v + 1);
          return {
            ok: false,
            message:
              'A password is already attached to this email. Use Change Password below or tap Send Reset Email.',
          };
        }

        if (code === 'auth/requires-recent-login') {
          const googleProvider = getGoogleProvider();
          const hasGoogle = activeUser.providerData?.some((p) => p.providerId === 'google.com');
          if (hasGoogle && googleProvider) {
            try {
              await reauthenticateWithPopup(activeUser, googleProvider);
              await linkWithCredential(activeUser, cred);
              await activeUser.reload();
              setUser(auth.currentUser);
              setProviderVersion((v) => v + 1);
              return {
                ok: true,
                message: `Password saved! On any other phone, type ${activeUser.email} + this password to stay signed in permanently.`,
              };
            } catch {
              return {
                ok: false,
                message:
                  'For security, tap "Send Reset Email Instead" below or sign out & back in with Google once, then save your password.',
              };
            }
          }
          return {
            ok: false,
            message:
              'Please sign out and sign back in once, or tap "Send Reset Email Instead" below.',
          };
        }

        return {
          ok: false,
          message: formatFriendlyAuthError(err, isNativeOrWebView),
        };
      }
    },
    [isNativeOrWebView]
  );

  const changePasswordForCurrentUser = useCallback(
    async (currentPassword: string, newPassword: string): Promise<PasswordActionResult> => {
      const auth = getFirebaseAuth();
      const activeUser = auth?.currentUser;
      if (!auth || !activeUser || !activeUser.email) {
        return {
          ok: false,
          message: 'Please sign in first to update your password.',
        };
      }
      if (newPassword.length < 6) {
        return {
          ok: false,
          message: 'New password must be at least 6 characters.',
        };
      }

      try {
        if (currentPassword.trim()) {
          const currentCred = EmailAuthProvider.credential(activeUser.email, currentPassword);
          await reauthenticateWithCredential(activeUser, currentCred);
        }
        await updatePassword(activeUser, newPassword);
        return {
          ok: true,
          message: `Password updated! Use ${activeUser.email} + your new password on any other phone.`,
        };
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';

        if (code === 'auth/requires-recent-login') {
          const googleProvider = getGoogleProvider();
          const hasGoogle = activeUser.providerData?.some((p) => p.providerId === 'google.com');
          if (!currentPassword.trim() && hasGoogle && googleProvider) {
            try {
              await reauthenticateWithPopup(activeUser, googleProvider);
              await updatePassword(activeUser, newPassword);
              return {
                ok: true,
                message: `Password updated! Use ${activeUser.email} + your new password on any other phone.`,
              };
            } catch {
              return {
                ok: false,
                message:
                  'Enter your current password above, or tap "Send Reset Email" to update it safely.',
              };
            }
          }
          return {
            ok: false,
            message:
              'Enter your current password above, or tap "Send Reset Email" to set a new one.',
          };
        }

        if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
          return {
            ok: false,
            message: 'Current password did not match. Try again or tap "Send Reset Email".',
          };
        }

        return {
          ok: false,
          message: formatFriendlyAuthError(err, isNativeOrWebView),
        };
      }
    },
    [isNativeOrWebView]
  );

  const logOut = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    if (isCapacitorNative()) {
      try {
        const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
        await FirebaseAuthentication.signOut();
      } catch {
        // Ignore native sign-out errors and still clear JS SDK session
      }
    }
    await signOut(auth);
  }, []);

  const hasPasswordProvider = useMemo(() => {
    void providerVersion;
    return Boolean(user?.providerData?.some((p) => p.providerId === 'password'));
  }, [user, providerVersion]);

  const hasGoogleProvider = useMemo(() => {
    void providerVersion;
    return Boolean(user?.providerData?.some((p) => p.providerId === 'google.com'));
  }, [user, providerVersion]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      authReady,
      authError,
      isNativeOrWebView,
      hasPasswordProvider,
      hasGoogleProvider,
      showAuthModal,
      openAuthModal,
      closeAuthModal,
      clearAuthError,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      linkPasswordToCurrentUser,
      changePasswordForCurrentUser,
      logOut,
    }),
    [
      user,
      authReady,
      authError,
      isNativeOrWebView,
      hasPasswordProvider,
      hasGoogleProvider,
      showAuthModal,
      openAuthModal,
      closeAuthModal,
      clearAuthError,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      linkPasswordToCurrentUser,
      changePasswordForCurrentUser,
      logOut,
    ]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      <AuthModal
        open={showAuthModal}
        busy={busyAction}
        error={authError}
        isNativeApp={isNativeApp}
        isNativeOrWebView={isNativeOrWebView}
        onClose={closeAuthModal}
        onGoogle={signInWithGoogle}
        onEmailSignIn={signInWithEmail}
        onEmailSignUp={signUpWithEmail}
        onResetPassword={sendPasswordReset}
      />
    </AuthContext.Provider>
  );
}

interface AuthModalProps {
  open: boolean;
  busy: boolean;
  error: string | null;
  isNativeApp: boolean;
  isNativeOrWebView: boolean;
  onClose: () => void;
  onGoogle: () => Promise<boolean>;
  onEmailSignIn: (email: string, password: string) => Promise<boolean>;
  onEmailSignUp: (email: string, password: string, name?: string) => Promise<boolean>;
  onResetPassword: (email: string) => Promise<boolean>;
}

const AuthModal: React.FC<AuthModalProps> = ({
  open,
  busy,
  error,
  isNativeApp,
  isNativeOrWebView,
  onClose,
  onGoogle,
  onEmailSignIn,
  onEmailSignUp,
  onResetPassword,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [resetSent, setResetSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetSent(false);
    if (mode === 'signin') {
      await onEmailSignIn(email, password);
    } else {
      await onEmailSignUp(email, password, displayName);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-3">
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-[#121217] p-5 shadow-2xl text-zinc-100 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#d4b26f]/15 border border-[#d4b26f]/30 flex items-center justify-center text-[#d4b26f]">
                  <Cloud className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white">Cloud Sync Account</h3>
                  <p className="text-[11px] text-zinc-400">
                    Isolated personal backup & multi-device sync
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-zinc-400 hover:text-white transition cursor-pointer"
                aria-label="Close sign in dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              {isNativeOrWebView && !isNativeApp ? (
                <div className="flex items-start gap-2 rounded-xl bg-amber-500/10 border border-amber-500/25 p-2.5 text-[11px] text-amber-200/95 leading-relaxed">
                  <Smartphone className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Embedded Browser Detected:</strong> Google popups are blocked here. Open this page in <strong>Chrome</strong> or use the installed Android app for one-tap Google Sign-In, or sign in below with Email &amp; Password.
                  </span>
                </div>
              ) : (
                <>
                  {/* Google Sign-In (Primary on Web & Native Android APK) */}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onGoogle()}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#d4b26f] text-black py-2.5 px-4 text-xs font-black uppercase hover:bg-[#e2c487] active:scale-[0.98] transition cursor-pointer disabled:opacity-50"
                  >
                    {busy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <LogIn className="w-4 h-4 stroke-[2.5]" />
                    )}
                    <span>Continue with Google</span>
                  </button>

                  <div className="flex items-center gap-2 text-[10px] uppercase font-bold tracking-wider text-zinc-500">
                    <span className="h-px flex-1 bg-zinc-800" />
                    <span>Or Email &amp; Password</span>
                    <span className="h-px flex-1 bg-zinc-800" />
                  </div>
                </>
              )}

              {/* Mode toggle */}
              <div className="grid grid-cols-2 rounded-xl bg-zinc-900/90 p-1 border border-zinc-800">
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setResetSent(false);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition cursor-pointer ${
                    mode === 'signin'
                      ? 'bg-zinc-800 text-[#eed891]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setResetSent(false);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition cursor-pointer ${
                    mode === 'signup'
                      ? 'bg-zinc-800 text-[#eed891]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Create Account</span>
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-2.5">
                {mode === 'signup' && (
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Athlete Name (optional)"
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950/90 px-3 py-2 text-xs text-white focus:border-[#d4b26f] focus:outline-none"
                  />
                )}
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email address"
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950/90 pl-8 pr-3 py-2 text-xs text-white focus:border-[#d4b26f] focus:outline-none"
                  />
                </div>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password (min 6 chars)"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950/90 px-3 py-2 text-xs text-white focus:border-[#d4b26f] focus:outline-none"
                />

                {error && (
                  <div className="flex items-start gap-2 rounded-xl bg-red-500/10 border border-red-500/25 p-2.5 text-[11px] text-red-300">
                    <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                {resetSent && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-2.5 text-[11px] text-emerald-300">
                    Password reset email sent. Check your inbox.
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className={`w-full flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs transition cursor-pointer disabled:opacity-50 ${
                    isNativeOrWebView
                      ? 'bg-[#d4b26f] text-black font-black uppercase hover:bg-[#e2c487]'
                      : 'bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-white font-bold'
                  }`}
                >
                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                  <span>{mode === 'signin' ? 'Sign In with Email' : 'Create Free Account'}</span>
                </button>
              </form>

              {isNativeOrWebView && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-[11px] text-zinc-400 leading-relaxed">
                  Once signed in with Email &amp; Password here, your phone stays signed in permanently and syncs automatically—even after closing the app.
                </div>
              )}

              {mode === 'signin' && (
                <div className="flex items-center justify-between text-[11px] text-zinc-400 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      const ok = await onResetPassword(email);
                      if (ok) setResetSent(true);
                    }}
                    className="hover:text-[#eed891] transition cursor-pointer"
                  >
                    Forgot password?
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="hover:text-white transition cursor-pointer"
                  >
                    Stay Offline
                  </button>
                </div>
              )}

              <div className="flex items-start gap-2 rounded-xl bg-zinc-900/70 border border-zinc-800/80 p-2.5 text-[11px] text-zinc-400">
                <ShieldCheck className="w-4 h-4 text-[#d4b26f] shrink-0 mt-0.5" />
                <span>
                  Workouts always save locally on your phone at 0ms speed. Signing in backs up your history and syncs when Wi-Fi is available.
                </span>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
