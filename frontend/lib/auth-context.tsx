'use client';

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  ReactNode,
} from 'react';
import { User } from './types';
import {
  loginWithMethod,
  registerComplete,
  getCurrentUser,
  UserResponse,
  LoginPayload,
  SignUpPayload,
  ApiError,
} from './api-client';
import {
  clearStoredSession,
  getStoredToken,
  isStoredTokenExpired,
  readCachedUser,
  setStoredToken,
  sleep,
  writeCachedUser,
} from './auth-session';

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
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function convertUser(responseUser: UserResponse): User {
  return {
    id: responseUser.id,
    email: responseUser.email,
    full_name: responseUser.full_name || '',
    phone_number: responseUser.phone_number,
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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionValidated, setSessionValidated] = useState(false);

  const refreshUser = useCallback(async () => {
    const token = getStoredToken();
    if (!token || isStoredTokenExpired(token)) {
      clearStoredSession();
      setUser(null);
      setSessionValidated(false);
      return;
    }

    try {
      const userResponse = await getCurrentUser();
      const nextUser = convertUser(userResponse);
      setUser(nextUser);
      writeCachedUser(nextUser);
      setSessionValidated(true);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearStoredSession();
        setUser(null);
        setSessionValidated(false);
        return;
      }

      setSessionValidated(false);
      const cached = readCachedUser();
      if (cached) {
        setUser(cached);
      }
    }
  }, []);

  useEffect(() => {
    const bootstrap = async () => {
      setSessionValidated(false);

      for (let attempt = 0; attempt < 5; attempt++) {
        if (!getStoredToken() || isStoredTokenExpired()) {
          clearStoredSession();
          setUser(null);
          break;
        }

        try {
          const userResponse = await getCurrentUser();
          const nextUser = convertUser(userResponse);
          setUser(nextUser);
          writeCachedUser(nextUser);
          setSessionValidated(true);
          break;
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) {
            clearStoredSession();
            setUser(null);
            break;
          }
          if (attempt < 4) {
            await sleep(1000);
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
    const response = await loginWithMethod(payload);
    setStoredToken(response.access_token);
    const nextUser = convertUser(response.user);
    setUser(nextUser);
    writeCachedUser(nextUser);
    setSessionValidated(true);
  };

  const signIn = async (email: string, password: string) => {
    await signInWithMethod({ email, method: 'email_password', password });
  };

  const signOut = async () => {
    clearStoredSession();
    setUser(null);
    setSessionValidated(false);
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
