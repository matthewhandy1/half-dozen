
import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Mail, Lock, User, LogIn, UserPlus, Loader2, ShieldCheck, AlertCircle, KeyRound, CheckCircle2 } from 'lucide-react';
import { User as UserType } from '../types';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: UserType) => void;
  initialMode?: AuthMode;
  migrationData?: boolean;
  resetToken?: string | null;
}

type AuthMode = 'login' | 'signup' | 'forgot' | 'reset';
const MIN_PASSWORD_LENGTH = 8;

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, onSuccess, initialMode = 'login', migrationData, resetToken }) => {
  const [mode, setModeState] = useState<AuthMode>(initialMode);
  const [notice, setNotice] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');
  const [website, setWebsite] = useState(''); // Honeypot field
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setMode = (m: AuthMode) => {
    setModeState(m);
    setError(null);
    setNotice(null);
    setPassword('');
    setConfirmPassword('');
  };

  // Start in the requested mode each time the window opens
  useEffect(() => {
    if (isOpen) setMode(initialMode);
  }, [isOpen, initialMode]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (!origin.endsWith('.run.app') && !origin.includes('localhost')) return;
      
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        fetchCurrentUser();
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const fetchCurrentUser = async () => {
    try {
      const res = await fetch('/api/auth/me');
      const data = await res.json();
      if (data.user) {
        onSuccess(data.user);
        onClose();
      }
    } catch (err) {
      console.error("Failed to fetch user after OAuth", err);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    setNotice(null);

    if ((mode === 'signup' || mode === 'reset') && password !== confirmPassword) {
      setError("Passwords do not match");
      setLoading(false);
      return;
    }
    if ((mode === 'signup' || mode === 'reset') && password.length < MIN_PASSWORD_LENGTH) {
      setError(`Use at least ${MIN_PASSWORD_LENGTH} characters for your password`);
      setLoading(false);
      return;
    }

    const endpoint = {
      login: '/api/auth/login',
      signup: '/api/auth/signup',
      forgot: '/api/auth/forgot',
      reset: '/api/auth/reset',
    }[mode];
    const body = {
      login: { email, password },
      signup: { email, password, name, website },
      forgot: { email },
      reset: { token: resetToken, password },
    }[mode];

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      
      const contentType = res.headers.get("content-type");
      let data;
      
      if (contentType && contentType.includes("application/json")) {
        data = await res.json();
      } else {
        const text = await res.text();
        console.error("Non-JSON response received:", text);
        throw new Error(`Server returned an unexpected response (${res.status}). Please try again later.`);
      }

      if (!res.ok) throw new Error(data.error || 'Authentication failed');

      if (mode === 'forgot') {
        setNotice("If an account uses that email, a reset link is on its way. Check your inbox (and spam folder). The link lasts an hour.");
        return;
      }
      if (mode === 'reset' && !data.user) {
        setMode('login');
        setNotice("Password changed. Sign in with your new password.");
        return;
      }
      onSuccess(data.user);
      onClose();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
      <motion.div 
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.9, y: 20 }}
        className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="p-6 border-b border-slate-800 flex items-center justify-between bg-slate-900/50">
          <div>
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              {mode === 'signup' ? <UserPlus className="w-5 h-5 text-emerald-400" /> : mode === 'login' ? <LogIn className="w-5 h-5 text-indigo-400" /> : <KeyRound className="w-5 h-5 text-indigo-400" />}
              {{ login: 'Welcome Back', signup: 'Create Architect Account', forgot: 'Reset Your Password', reset: 'Choose a New Password' }[mode]}
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              {{ login: 'Sign in to sync your teams', signup: 'Join the architect community', forgot: "We'll email you a link to choose a new one", reset: 'This signs you out everywhere else' }[mode]}
            </p>
          </div>
          <button 
            onClick={onClose}
            className="p-2 hover:bg-slate-800 rounded-full text-slate-400 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Migration Alert */}
        {migrationData && (mode === 'login' || mode === 'signup') && (
          <div className="mx-6 mt-6 p-4 bg-indigo-500/10 border border-indigo-500/20 rounded-xl flex gap-3">
            <ShieldCheck className="w-5 h-5 text-indigo-400 shrink-0" />
            <div className="text-xs text-indigo-200 leading-relaxed">
              <span className="font-bold text-indigo-300">Local Data Detected!</span> 
              {mode === 'signup' 
                ? ' Create an account to securely migrate your existing teams to the cloud.' 
                : ' Logging in will replace your local data with your cloud-saved teams.'}
            </div>
          </div>
        )}

        {/* Body */}
        <div className="p-6">
          {error && (
            <div className="mb-6 p-3 bg-red-500/10 border border-red-500/20 rounded-lg flex items-center gap-2 text-sm text-red-400">
              <AlertCircle className="w-4 h-4" />
              {error}
            </div>
          )}
          {notice && (
            <div className="mb-6 p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-lg flex items-start gap-2 text-sm text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              {notice}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider ml-1">Trainer Name</label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input 
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2.5 pl-10 pr-4 text-white focus:ring-2 focus:ring-indigo-500/50 outline-none transition-all"
                    placeholder="Red"
                  />
                </div>
              </div>
            )}

            {/* Honeypot field - hidden from users */}
            <div className="hidden" aria-hidden="true">
              <input 
                type="text" 
                name="website" 
                value={website} 
                onChange={(e) => setWebsite(e.target.value)} 
                tabIndex={-1} 
                autoComplete="off"
              />
            </div>

            {mode !== 'reset' && (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider ml-1">Email Address</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input 
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2.5 pl-10 pr-4 text-white focus:ring-2 focus:ring-indigo-500/50 outline-none transition-all"
                  placeholder="trainer@halfdozen.ca"
                />
              </div>
            </div>
            )}

            {mode !== 'forgot' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider ml-1">{mode === 'reset' ? 'New Password' : 'Password'}</label>
                {mode === 'login' && (
                  <button type="button" onClick={() => setMode('forgot')} className="text-xs text-indigo-400 hover:text-indigo-300 font-semibold">
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input 
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2.5 pl-10 pr-4 text-white focus:ring-2 focus:ring-indigo-500/50 outline-none transition-all"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  minLength={mode === 'login' ? undefined : MIN_PASSWORD_LENGTH}
                  placeholder="••••••••"
                />
              </div>
            </div>
            )}

            {(mode === 'signup' || mode === 'reset') && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider ml-1">Confirm Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input 
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2.5 pl-10 pr-4 text-white focus:ring-2 focus:ring-indigo-500/50 outline-none transition-all"
                    placeholder="••••••••"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:bg-indigo-800 text-white font-bold py-3 rounded-xl shadow-lg shadow-indigo-500/20 transition-all flex items-center justify-center gap-2"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : { login: 'Sign In', signup: 'Create Account', forgot: 'Email Me a Reset Link', reset: 'Save New Password' }[mode]}
            </button>
          </form>

          <div className="mt-8 text-center">
            {mode === 'forgot' || mode === 'reset' ? (
              <button
                onClick={() => setMode('login')}
                className="text-sm text-slate-400 hover:text-white transition-colors"
              >
                <span className="text-indigo-400 font-bold">Back to sign in</span>
              </button>
            ) : (
            <button 
              onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}
              className="text-sm text-slate-400 hover:text-white transition-colors"
            >
              {mode === 'login' ? "Don't have an account? " : "Already have an account? "}
              <span className="text-indigo-400 font-bold">{mode === 'login' ? 'Sign up' : 'Log in'}</span>
            </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
};
