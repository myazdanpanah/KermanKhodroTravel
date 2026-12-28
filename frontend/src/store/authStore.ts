import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface User {
  id: number
  username: string
  email: string
  first_name: string
  last_name: string
  full_name?: string
  role: 'finance' | 'sales' | 'deputy' | 'ceo' | 'admin' | 'shareholder' | 'chairman'
  department: string
  /** Mobile number the user edits on their own settings page. */
  phone?: string
  isStaff?: boolean
  is_superuser?: boolean
  company_name?: string | null
  accessible_modules?: string[]
  /** Billing permission flags (spec §6.1); drives UI visibility. */
  permissions?: Record<string, boolean>
  avatar_url?: string | null
  totp_enabled?: boolean
}

interface AuthState {
  token: string | null
  refreshToken: string | null
  user: User | null
  setAuth: (token: string, user: User, refreshToken?: string | null) => void
  setAccessToken: (token: string) => void
  updateUser: (patch: Partial<User>) => void
  logout: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      refreshToken: null,
      user: null,
      setAuth: (token, user, refreshToken) =>
        set((state) => ({
          token,
          user,
          refreshToken: refreshToken === undefined ? state.refreshToken : refreshToken,
        })),
      setAccessToken: (token) => set({ token }),
      updateUser: (patch) =>
        set((state) => ({ user: state.user ? { ...state.user, ...patch } : state.user })),
      logout: () => set({ token: null, refreshToken: null, user: null }),
    }),
    {
      name: 'nexivo-auth',
    }
  )
)
