'use client';

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  ReactNode,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { User } from './types';
import {
  loginWithMethod,
  registerComplete,
  getCurrentUser,
  logout as apiLogout,
  UserResponse,
  LoginPayload,
  SignUpPayload,
  ApiError,
} from './api-client';
import {
  COOKIE_SESSION_SENTINEL,
  clearStoredSession,
  setStoredToken,
  sleep,
  writeCachedUser,
} from './auth-session';
import { clearMemoryCache } from './local-cache';
import { syncCookieConsentWithServer } from './cookie-consent';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  /** True after /auth/me succeeds — gates API hooks that need a valid token. */
  sessionValidated: boolean;
  signUpComplete: (payload: SignUpPayload) => Promise<void>;
  signInWithMethod: (payload: LoginPayload) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
  isAuthenticated: boolean;
  isLoggingOut: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function convertUser(responseUser: UserResponse): User {
  return {
    id: responseUser.id,
    email: responseUser.email,
    full_name: responseUser.full_name || '',
    phone_number: responseUser.phone_number,
    profile_picture_svg: responseUser.profile_picture_svg ?? null,
    profile_picture_url: responseUser.profile_picture_url ?? null,
    role: responseUser.role,
    created_at: responseUser.created_at,
    mfa_totp_enabled: responseUser.mfa_totp_enabled,
    mfa_phone_otp_enabled: responseUser.mfa_phone_otp_enabled,
    login_email_password_enabled: responseUser.login_email_password_enabled,
    login_email_password_totp_enabled: responseUser.login_email_password_totp_enabled,
    login_phone_otp_enabled: responseUser.login_phone_otp_enabled,
    passkey_enabled: responseUser.passkey_enabled,
    primary_login_method: responseUser.primary_login_method,
  };
}

const LOGOUT_MIN_MS = 850;

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionValidated, setSessionValidated] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const loggingOutRef = useRef(false);

  const refreshUser = useCallback(async () => {
    try {
      const userResponse = await getCurrentUser();
      const nextUser = convertUser(userResponse);
      setUser(nextUser);
      writeCachedUser(nextUser);
      setStoredToken(COOKIE_SESSION_SENTINEL);
      setSessionValidated(true);
      void syncCookieConsentWithServer();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearStoredSession();
        setUser(null);
        setSessionValidated(false);
        return;
      }

      setSessionValidated(false);
    }
  }, []);

  useEffect(() => {
    const bootstrap = async () => {
      setSessionValidated(false);

      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          // Cookie/refresh-driven: apiFetch transparently refreshes an expired
          // access token via the httpOnly refresh cookie before failing.
          const userResponse = await Promise.race([
            getCurrentUser(),
            sleep(5000).then(() => {
              throw new ApiError('Auth check timed out', undefined, true);
            }),
          ]);
          const nextUser = convertUser(userResponse);
          setUser(nextUser);
          writeCachedUser(nextUser);
          setStoredToken(COOKIE_SESSION_SENTINEL);
          setSessionValidated(true);
          void syncCookieConsentWithServer();
          break;
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) {
            clearStoredSession();
            setUser(null);
            break;
          }
          if (attempt < 2) {
            await sleep(500);
          }
        }
      }

      setLoading(false);
    };

    bootstrap();

    const onOnline = () => {
      refreshUser();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [refreshUser]);

  const signUpComplete = async (payload: SignUpPayload) => {
    await registerComplete(payload);
  };

  const signInWithMethod = async (payload: LoginPayload) => {
    await loginWithMethod(payload);
    // Confirm httpOnly cookies work before marking the session valid.
    await refreshUser();
  };

  const signIn = async (email: string, password: string) => {
    await signInWithMethod({ email, method: 'email_password', password });
  };

  useEffect(() => {
    if (isLoggingOut && pathname.startsWith('/auth/')) {
      setIsLoggingOut(false);
      loggingOutRef.current = false;
    }
  }, [pathname, isLoggingOut]);

  const signOut = async () => {
    if (loggingOutRef.current) return;
    loggingOutRef.current = true;
    setIsLoggingOut(true);

    const started = Date.now();
    try {
      await apiLogout();
    } catch {
      // still clear local session if the network call fails
    }

    clearStoredSession();
    clearMemoryCache();
    setUser(null);
    setSessionValidated(false);

    const elapsed = Date.now() - started;
    if (elapsed < LOGOUT_MIN_MS) {
      await sleep(LOGOUT_MIN_MS - elapsed);
    }

    router.replace('/auth/login');
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        sessionValidated,
        signUpComplete,
        signInWithMethod,
        signIn,
        signOut,
        refreshUser,
        isAuthenticated: !!user && sessionValidated,
        isLoggingOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
