import { create } from 'zustand';
import type { User } from '../types/user';
import {
  sendCode as sendCodeApi,
  verifyCode as verifyCodeApi,
  register as registerApi,
  login as loginApi,
  refreshSession,
  deleteAccountByPhone as deleteAccountByPhoneApi,
} from '../services/auth.service';
import type { VerifyCodeResult } from '../services/auth.service';
import { setAccessToken, setRefreshToken, getRefreshToken, clearTokens } from '../services/api.client';
import { connectSocket, disconnectSocket } from '../services/socket.client';

export interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isInitialized: boolean;
  error: string | null;

  sendCode: (phone: string, type: 'register' | 'login') => Promise<void>;
  verifyCode: (phone: string, code: string, type: 'register' | 'login') => Promise<VerifyCodeResult>;
  deleteAccountByPhone: (phone: string) => Promise<void>;
  register: (phone: string, password: string, nickname: string, gpsCountry?: string) => Promise<void>;
  login: (phone: string, password: string) => Promise<void>;
  refresh: () => Promise<void>;
  logout: () => void;
  setUser: (user: User | null) => void;
  clearError: () => void;
}

// Synchronously check if tokens exist on module load for optimistic auth
const _hasStoredToken = !!getRefreshToken();

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  // Optimistically set authenticated if tokens exist (prevents flash of login page)
  isAuthenticated: _hasStoredToken,
  isLoading: false,
  isInitialized: !_hasStoredToken, // Already initialized if no tokens (go straight to login)
  error: null,

  sendCode: async (phone: string, type: 'register' | 'login') => {
    set({ isLoading: true, error: null });
    try {
      await sendCodeApi({ phone, type });
      set({ isLoading: false });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? '인증번호 전송에 실패했습니다';
      set({ isLoading: false, error: message });
      throw err;
    }
  },

  verifyCode: async (phone: string, code: string, type: 'register' | 'login') => {
    set({ isLoading: true, error: null });
    try {
      const result = await verifyCodeApi({ phone, code, type });
      set({ isLoading: false });
      return result.data;
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? '유효하지 않은 인증번호입니다';
      set({ isLoading: false, error: message });
      throw err;
    }
  },

  deleteAccountByPhone: async (phone: string) => {
    set({ isLoading: true, error: null });
    try {
      await deleteAccountByPhoneApi({ phone });
      set({ isLoading: false });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? '계정 삭제에 실패했습니다';
      set({ isLoading: false, error: message });
      throw err;
    }
  },

  register: async (phone: string, password: string, nickname: string, gpsCountry?: string) => {
    set({ isLoading: true, error: null });
    try {
      const result = await registerApi({ phone, password, nickname, gpsCountry });
      setAccessToken(result.data.tokens.accessToken);
      setRefreshToken(result.data.tokens.refreshToken);
      set({
        user: result.data.user,
        isAuthenticated: true,
        isLoading: false,
      });
      connectSocket();
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? '회원가입에 실패했습니다';
      set({ isLoading: false, error: message });
      throw err;
    }
  },

  login: async (phone: string, password: string) => {
    // Clear any stale tokens before login attempt
    clearTokens();
    set({ isLoading: true, error: null });
    try {
      const result = await loginApi({ phone, password });
      setAccessToken(result.data.tokens.accessToken);
      setRefreshToken(result.data.tokens.refreshToken);
      set({
        user: result.data.user,
        isAuthenticated: true,
        isLoading: false,
      });
      connectSocket();
    } catch (err: any) {
      let message = '로그인에 실패했습니다';
      if (err.response?.data?.error?.message) {
        message = err.response.data.error.message;
      } else if (err.code === 'ERR_NETWORK' || err.message === 'Network Error') {
        message = '서버에 연결할 수 없습니다. 네트워크 상태를 확인해주세요.';
      } else if (err.code === 'ECONNABORTED') {
        message = '서버 응답 시간이 초과되었습니다. 잠시 후 다시 시도해주세요.';
      }
      set({ isLoading: false, error: message });
      throw err;
    }
  },

  refresh: async () => {
    const token = getRefreshToken();
    if (!token) {
      set({ isLoading: false, isInitialized: true, isAuthenticated: false });
      return;
    }
    set({ isLoading: true });
    try {
      const result = await refreshSession(token);
      setAccessToken(result.data.tokens.accessToken);
      setRefreshToken(result.data.tokens.refreshToken);
      set({
        user: result.data.user,
        isAuthenticated: true,
        isLoading: false,
        isInitialized: true,
        error: null,
      });
      connectSocket();
    } catch {
      clearTokens();
      disconnectSocket();
      set({ user: null, isAuthenticated: false, isLoading: false, isInitialized: true, error: null });
    }
  },

  logout: () => {
    clearTokens();
    disconnectSocket();
    set({
      user: null,
      isAuthenticated: false,
      isLoading: false,
      error: null,
    });
  },

  setUser: (user: User | null) => {
    set({ user, isAuthenticated: user !== null });
  },

  clearError: () => {
    set({ error: null });
  },
}));
