import React, { useState } from 'react';
import {
  Building2,
  CheckCircle2,
  KeyRound,
  LogIn,
  LogOut,
  MailCheck,
  RefreshCw,
  ShieldAlert,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

type LoginViewMode = 'signin' | 'signup' | 'reset';

export const LoginScreen: React.FC = () => {
  const {
    authStatus,
    firebaseEmail,
    authError,
    authNotice,
    clearAuthFeedback,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    resendVerificationEmail,
    refreshEmailVerification,
    signOutUser,
  } = useAuth();

  const [viewMode, setViewMode] = useState<LoginViewMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const switchMode = (nextMode: LoginViewMode) => {
    setViewMode(nextMode);
    setLocalError(null);
    setPassword('');
    setConfirmPassword('');
    clearAuthFeedback();
  };

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSubmitting(true);
    try {
      await signInWithEmail(email, password);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (password.length < 6) {
      setLocalError('密碼長度至少需 6 個字元。');
      return;
    }
    if (password !== confirmPassword) {
      setLocalError('兩次輸入的密碼不一致，請重新確認。');
      return;
    }
    setSubmitting(true);
    try {
      await signUpWithEmail(email, password);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSubmitting(true);
    try {
      await sendPasswordReset(email);
    } finally {
      setSubmitting(false);
    }
  };

  const handleBusyAction = async (action: () => Promise<void>) => {
    setLocalError(null);
    setSubmitting(true);
    try {
      await action();
    } finally {
      setSubmitting(false);
    }
  };

  const displayedError = localError || authError;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4 font-outfit">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-xl p-8 space-y-6">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-blue-600 text-white shadow-sm shadow-blue-600/20">
            <Building2 className="w-6 h-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              ARM
            </h1>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Account Relationship Management
            </p>
          </div>
        </div>

        {authStatus === 'unverified' ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 flex items-start gap-3">
              <MailCheck className="w-5 h-5 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1 text-xs leading-relaxed text-blue-950 dark:text-blue-200">
                <p className="font-extrabold text-sm">請先完成信箱驗證</p>
                <p>
                  系統已將驗證信寄至{' '}
                  <span className="font-mono font-bold underline break-all">
                    {firebaseEmail}
                  </span>
                  。
                </p>
                <p className="text-blue-800/90 dark:text-blue-300/90">
                  請開啟公司信箱（如未看見請檢查垃圾信件匣）點擊驗證連結，完成後點擊下方「我已完成驗證，重新檢查」。若公司郵件閘道擋信未收到驗證信，請聯繫系統管理員直接協助啟用驗證。
                </p>
              </div>
            </div>

            {authNotice && (
              <div
                role="status"
                className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
              >
                {authNotice}
              </div>
            )}

            {displayedError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-xs font-semibold text-rose-700 dark:text-rose-300"
              >
                {displayedError}
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleBusyAction(refreshEmailVerification)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>我已完成驗證，重新檢查</span>
              </button>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleBusyAction(resendVerificationEmail)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-60 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>重新寄送驗證信</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleBusyAction(signOutUser)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-60 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>登出 / 切換帳號</span>
                </button>
              </div>
            </div>
          </div>
        ) : authStatus === 'unauthorized' ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                <p className="font-extrabold text-sm">此帳號尚未取得系統授權</p>
                <p>
                  您目前登入的帳號{' '}
                  <span className="font-mono font-bold underline break-all">
                    {firebaseEmail}
                  </span>{' '}
                  尚未列入 ARM 白名單。
                </p>
                <p className="text-amber-800/90 dark:text-amber-300/90">
                  請聯繫系統管理員至「系統設定 → 人員帳號管理」新增此 Email 後再重新登入。
                </p>
              </div>
            </div>

            {displayedError && (
              <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                {displayedError}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleBusyAction(signInWithGoogle)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm transition-colors"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>切換 Google 帳號</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleBusyAction(signOutUser)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-60 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>登出</span>
              </button>
            </div>
          </div>
        ) : viewMode === 'signin' ? (
          <div className="space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-extrabold text-slate-800 dark:text-slate-100">
                登入 ARM 工作台
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                支援經管理員授權的 Google 帳號，或使用管理員提供之初始密碼／公司 Email 登入（登入後可於右上角變更密碼）。
              </p>
            </div>

            {authNotice && (
              <div
                role="status"
                className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
              >
                {authNotice}
              </div>
            )}

            {displayedError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-xs font-semibold text-rose-700 dark:text-rose-300"
              >
                {displayedError}
              </div>
            )}

            <button
              type="button"
              disabled={submitting}
              onClick={() => handleBusyAction(signInWithGoogle)}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700/80 disabled:opacity-60 text-slate-800 dark:text-slate-100 text-xs font-bold shadow-xs transition-colors"
            >
              <LogIn className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>使用 Google 帳號登入</span>
            </button>

            <div className="relative flex items-center">
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              <span className="flex-shrink mx-3 text-[11px] font-semibold text-slate-400">
                或使用公司 Email 登入
              </span>
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
            </div>

            <form onSubmit={handleEmailSignIn} className="space-y-3.5">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5"
                >
                  公司 Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  spellCheck={false}
                  autoCapitalize="none"
                  required
                  placeholder="name@company.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5"
                >
                  密碼
                </label>
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm shadow-blue-600/20 transition-colors"
              >
                <LogIn className="w-4 h-4" aria-hidden="true" />
                <span>{submitting ? '登入中...' : '使用 Email 登入'}</span>
              </button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
              >
                <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>首次使用？啟用公司 Email 帳號</span>
              </button>
              <button
                type="button"
                onClick={() => switchMode('reset')}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:underline"
              >
                忘記密碼？
              </button>
            </div>
          </div>
        ) : viewMode === 'signup' ? (
          <div className="space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-extrabold text-slate-800 dark:text-slate-100">
                啟用公司 Email 帳號
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                請輸入管理員已新增至白名單的公司 Email 並設定密碼（至少 6 碼），送出後系統將寄出驗證信。
              </p>
            </div>

            {displayedError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-xs font-semibold text-rose-700 dark:text-rose-300"
              >
                {displayedError}
              </div>
            )}

            <form onSubmit={handleEmailSignUp} className="space-y-3.5">
              <div>
                <label
                  htmlFor="signup-email"
                  className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5"
                >
                  公司 Email
                </label>
                <input
                  id="signup-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  spellCheck={false}
                  autoCapitalize="none"
                  required
                  placeholder="name@company.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label
                  htmlFor="signup-password"
                  className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5"
                >
                  設定密碼（至少 6 個字元）
                </label>
                <input
                  id="signup-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={6}
                  required
                  placeholder="至少 6 個字元"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label
                  htmlFor="signup-confirm-password"
                  className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5"
                >
                  確認密碼
                </label>
                <input
                  id="signup-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={6}
                  required
                  placeholder="再次輸入密碼"
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm shadow-blue-600/20 transition-colors"
              >
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                <span>{submitting ? '建立中...' : '建立密碼並寄送驗證信'}</span>
              </button>
            </form>

            <div className="pt-1 text-center text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:underline"
              >
                已有帳號？返回登入
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-extrabold text-slate-800 dark:text-slate-100">
                重設登入密碼
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                請輸入您的公司 Email，系統將寄送密碼重設連結至您的信箱；若公司信箱無法接收外部重設信，請聯繫系統管理員協助重設。
              </p>
            </div>

            {authNotice && (
              <div
                role="status"
                className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
              >
                {authNotice}
              </div>
            )}

            {displayedError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-xs font-semibold text-rose-700 dark:text-rose-300"
              >
                {displayedError}
              </div>
            )}

            <form onSubmit={handlePasswordReset} className="space-y-3.5">
              <div>
                <label
                  htmlFor="reset-email"
                  className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5"
                >
                  公司 Email
                </label>
                <input
                  id="reset-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  spellCheck={false}
                  autoCapitalize="none"
                  required
                  placeholder="name@company.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm shadow-blue-600/20 transition-colors"
              >
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                <span>{submitting ? '寄送中...' : '寄送密碼重設信'}</span>
              </button>
            </form>

            <div className="pt-1 text-center text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:underline"
              >
                返回登入
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
