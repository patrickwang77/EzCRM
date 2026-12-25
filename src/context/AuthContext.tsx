import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  type User as FirebaseUser,
} from 'firebase/auth';
import { db, STORAGE_MODE } from '../services/db';
import type { User } from '../services/db';
import { firebaseAuth, googleProvider } from '../services/firebase';

export type AuthStatus =
  | 'loading'
  | 'unauthenticated'
  | 'unverified'
  | 'unauthorized'
  | 'authenticated';

interface AuthContextType {
  currentUser: User | null;
  availableUsers: User[];
  loading: boolean;
  authMode: 'firebase' | 'local';
  authStatus: AuthStatus;
  firebaseEmail: string | null;
  authError: string | null;
  authNotice: string | null;
  canChangePassword: boolean;
  clearAuthFeedback: () => void;
  switchUser: (userId: string) => void;
  refreshUsers: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  resendVerificationEmail: () => Promise<void>;
  refreshEmailVerification: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  signOutUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const mapFirebaseAuthError = (code: string, fallback: string): string => {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email 或密碼不正確，請確認後再試。';
    case 'auth/invalid-email':
      return 'Email 格式不正確，請重新確認。';
    case 'auth/email-already-in-use':
      return '此 Email 已設定過密碼，請直接登入或使用「忘記密碼」。';
    case 'auth/weak-password':
      return '密碼強度不足，請設定至少 6 個字元的密碼。';
    case 'auth/too-many-requests':
      return '操作或寄信過於頻繁，請稍候幾分鐘後再試。';
    case 'auth/operation-not-allowed':
      return '專案尚未於 Firebase Console 啟用「電子郵件/密碼」登入，請聯繫管理員開啟。';
    case 'auth/unauthorized-domain':
      return '目前網域尚未加入 Firebase Auth 授權網域清單，請聯繫管理員設定。';
    case 'auth/popup-blocked':
      return '瀏覽器已封鎖登入彈窗，請允許彈出式視窗後再試一次。';
    case 'auth/network-request-failed':
      return '網路連線異常，請確認網路狀態後再試。';
    default:
      return fallback;
  }
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [availableUsers, setAvailableUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [authStatus, setAuthStatus] = useState<AuthStatus>('loading');
  const [firebaseEmail, setFirebaseEmail] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [canChangePassword, setCanChangePassword] = useState(false);
  const currentUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    currentUserIdRef.current = currentUser?.id ?? null;
  }, [currentUser]);

  const clearAuthFeedback = useCallback(() => {
    setAuthError(null);
    setAuthNotice(null);
  }, []);

  const loadLocalUsers = useCallback(async () => {
    try {
      const users = await db.getUsers();
      setAvailableUsers(users);

      const savedUserId = localStorage.getItem('current_mock_user_id');
      // 優先回溯上次身分；若失效則優先選第一位 ADMIN，避免誤切為一般使用者 (修復 B-3/B-1)
      const defaultUser =
        users.find(u => u.id === savedUserId) ||
        users.find(u => u.role === 'ADMIN') ||
        users[0] ||
        null;

      if (defaultUser) {
        setCurrentUser(defaultUser);
        db.setSessionUser(defaultUser);
        localStorage.setItem('current_mock_user_id', defaultUser.id);
      }
      setAuthStatus('authenticated');
    } catch (err) {
      console.error('Failed to load local users', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshFirebaseUsers = useCallback(async () => {
    if (STORAGE_MODE !== 'firebase') return;
    try {
      const users = await db.getUsers();
      setAvailableUsers(users);
      if (currentUserIdRef.current) {
        const refreshed = users.find(u => u.id === currentUserIdRef.current) || null;
        if (refreshed) {
          setCurrentUser(refreshed);
          db.setSessionUser(refreshed);
        }
      }
    } catch (err) {
      console.error('Failed to refresh Firebase users', err);
    }
  }, []);

  const authorizeFirebaseUser = useCallback(async (fbUser: FirebaseUser) => {
    setLoading(true);
    setFirebaseEmail(fbUser.email || null);
    const hasPasswordProvider = (fbUser.providerData || []).some(p => p.providerId === 'password');
    setCanChangePassword(hasPasswordProvider);

    if (!fbUser.email || !fbUser.emailVerified) {
      db.setSessionUser(null);
      setCurrentUser(null);
      setAvailableUsers([]);
      setAuthStatus('unverified');
      setLoading(false);
      return;
    }

    try {
      const authorizedUser = await db.resolveAuthorizedUser(
        fbUser.email,
        fbUser.uid,
        fbUser.photoURL
      );

      if (!authorizedUser) {
        db.setSessionUser(null);
        setCurrentUser(null);
        setAvailableUsers([]);
        setAuthStatus('unauthorized');
        setLoading(false);
        return;
      }

      db.setSessionUser(authorizedUser);
      if (authorizedUser.role === 'ADMIN') {
        await db.bootstrapCleanStartIfEmpty();
      }

      const users = await db.getUsers();
      const latestUser = users.find(u => u.id === authorizedUser.id) || authorizedUser;
      setAvailableUsers(users);
      setCurrentUser(latestUser);
      db.setSessionUser(latestUser);
      setAuthNotice(null);
      setAuthStatus('authenticated');
    } catch (err) {
      console.error('Firebase authorization check failed:', err);
      db.setSessionUser(null);
      setCurrentUser(null);
      setAvailableUsers([]);
      setAuthError('驗證帳號授權時發生錯誤，請確認網路連線或聯繫管理員。');
      setAuthStatus('unauthorized');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (STORAGE_MODE === 'local' || !firebaseAuth) {
      loadLocalUsers();

      const onUsersChanged = () => {
        loadLocalUsers();
      };
      const onStorage = (e: StorageEvent) => {
        if (e.key === 'crm_users' || e.key === 'current_mock_user_id') {
          loadLocalUsers();
        }
      };
      window.addEventListener('crm:users-changed', onUsersChanged);
      window.addEventListener('storage', onStorage);
      return () => {
        window.removeEventListener('crm:users-changed', onUsersChanged);
        window.removeEventListener('storage', onStorage);
      };
    }

    // Firebase Auth 監聽
    const unsubscribe = onAuthStateChanged(firebaseAuth, async fbUser => {
      setAuthError(null);
      if (!fbUser || !fbUser.email) {
        db.setSessionUser(null);
        setCurrentUser(null);
        setAvailableUsers([]);
        setFirebaseEmail(null);
        setCanChangePassword(false);
        setAuthStatus('unauthenticated');
        setLoading(false);
        return;
      }

      await authorizeFirebaseUser(fbUser);
    });

    const onUsersChanged = () => {
      refreshFirebaseUsers();
    };
    window.addEventListener('crm:users-changed', onUsersChanged);

    return () => {
      unsubscribe();
      window.removeEventListener('crm:users-changed', onUsersChanged);
    };
  }, [authorizeFirebaseUser, loadLocalUsers, refreshFirebaseUsers]);

  const switchUser = (userId: string) => {
    if (STORAGE_MODE !== 'local') return;
    const user = availableUsers.find(u => u.id === userId);
    if (user) {
      setCurrentUser(user);
      db.setSessionUser(user);
      localStorage.setItem('current_mock_user_id', user.id);
      window.location.reload();
    }
  };

  const signInWithGoogle = async () => {
    if (!firebaseAuth || !googleProvider) return;
    clearAuthFeedback();
    try {
      await signInWithPopup(firebaseAuth, googleProvider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      setAuthError(mapFirebaseAuthError(code, 'Google 登入失敗，請稍後再試。'));
      console.error('Google sign-in error:', err);
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    if (!firebaseAuth) return;
    clearAuthFeedback();
    try {
      await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      setAuthError(mapFirebaseAuthError(code, 'Email 登入失敗，請稍後再試。'));
      console.error('Email sign-in error:', err);
    }
  };

  const signUpWithEmail = async (email: string, password: string) => {
    if (!firebaseAuth) return;
    clearAuthFeedback();
    try {
      const cred = await createUserWithEmailAndPassword(firebaseAuth, email.trim(), password);
      await sendEmailVerification(cred.user, { url: window.location.origin });
      setAuthNotice(
        `驗證信已寄至 ${email.trim()}，請前往信箱點擊連結完成驗證後再點選「我已完成驗證，重新檢查」。`
      );
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      setAuthError(mapFirebaseAuthError(code, '帳號啟用失敗，請稍後再試。'));
      console.error('Email sign-up error:', err);
    }
  };

  const resendVerificationEmail = async () => {
    if (!firebaseAuth?.currentUser) return;
    clearAuthFeedback();
    try {
      await sendEmailVerification(firebaseAuth.currentUser, { url: window.location.origin });
      setAuthNotice('驗證信已重新寄出，請檢查收件匣或垃圾郵件資料夾。');
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      setAuthError(mapFirebaseAuthError(code, '重新寄送驗證信失敗，請稍後再試。'));
      console.error('Resend verification error:', err);
    }
  };

  const refreshEmailVerification = async () => {
    if (!firebaseAuth?.currentUser) return;
    clearAuthFeedback();
    try {
      await reload(firebaseAuth.currentUser);
      await firebaseAuth.currentUser.getIdToken(true);
      if (!firebaseAuth.currentUser.emailVerified) {
        setAuthNotice('尚未偵測到信箱驗證完成，請確認已點擊驗證信中的連結後再試一次。');
        return;
      }
      await authorizeFirebaseUser(firebaseAuth.currentUser);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      setAuthError(mapFirebaseAuthError(code, '重新檢查驗證狀態失敗，請稍後再試。'));
      console.error('Refresh verification error:', err);
    }
  };

  const sendPasswordReset = async (email: string): Promise<boolean> => {
    if (!firebaseAuth) return false;
    clearAuthFeedback();
    try {
      await sendPasswordResetEmail(firebaseAuth, email.trim(), { url: window.location.origin });
      setAuthNotice(`密碼重設信已寄至 ${email.trim()}，請依信中指示完成重設後再返回登入。`);
      return true;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      setAuthError(mapFirebaseAuthError(code, '寄送密碼重設信失敗，請稍後再試。'));
      console.error('Password reset error:', err);
      return false;
    }
  };

  const changePassword = async (currentPassword: string, newPassword: string) => {
    if (!firebaseAuth?.currentUser || !firebaseAuth.currentUser.email) {
      throw new Error('尚未登入，無法變更密碼。');
    }
    try {
      const credential = EmailAuthProvider.credential(
        firebaseAuth.currentUser.email,
        currentPassword
      );
      await reauthenticateWithCredential(firebaseAuth.currentUser, credential);
      await updatePassword(firebaseAuth.currentUser, newPassword);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        throw new Error('目前密碼不正確，請重新輸入。');
      }
      throw new Error(mapFirebaseAuthError(code, '變更密碼失敗，請稍後再試。'));
    }
  };

  const signOutUser = async () => {
    if (!firebaseAuth) return;
    clearAuthFeedback();
    await signOut(firebaseAuth);
    db.setSessionUser(null);
    setCurrentUser(null);
    setAvailableUsers([]);
    setFirebaseEmail(null);
    setCanChangePassword(false);
    setAuthStatus('unauthenticated');
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        availableUsers,
        loading,
        authMode: STORAGE_MODE,
        authStatus,
        firebaseEmail,
        authError,
        authNotice,
        canChangePassword,
        clearAuthFeedback,
        switchUser,
        refreshUsers: STORAGE_MODE === 'firebase' ? refreshFirebaseUsers : loadLocalUsers,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        resendVerificationEmail,
        refreshEmailVerification,
        changePassword,
        signOutUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
