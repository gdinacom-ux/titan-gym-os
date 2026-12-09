import { create } from 'zustand';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  company: string;
  role: 'admin' | 'client';
  authorized: boolean;
  accessCredential?: string;
  createdAt: string;
}

const TOKEN_STORAGE_KEY = 'pcs_auth_token_v1';

interface AuthState {
  token: string | null;
  user: AuthUser | null;
  checking: boolean;
  initAuth: () => Promise<void>;
  setSession: (token: string, user: AuthUser) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  token: localStorage.getItem(TOKEN_STORAGE_KEY),
  user: null,
  checking: true,

  initAuth: async () => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token) {
      set({ token: null, user: null, checking: false });
      return;
    }
    try {
      const resp = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
        set({ token: null, user: null, checking: false });
        return;
      }
      const data = (await resp.json()) as { user: AuthUser };
      set({ token, user: data.user, checking: false });
    } catch {
      set({ checking: false });
    }
  },

  setSession: (token, user) => {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
    set({ token, user, checking: false });
  },

  logout: () => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    set({ token: null, user: null, checking: false });
  },
}));

export function getAuthHeaders(): Record<string, string> {
  const token = useAuthStore.getState().token || localStorage.getItem(TOKEN_STORAGE_KEY);
  return token ? { Authorization: `Bearer ${token}` } : {};
}
