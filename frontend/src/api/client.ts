import axios, { type InternalAxiosRequestConfig } from 'axios'
import { useAuthStore } from '../store/authStore'

const api = axios.create({ baseURL: '/api/v1' })

// In-flight request deduplication and short-lived in-memory cache (2.5s)
const inFlightRequests = new Map<string, Promise<any>>()
const memoryCache = new Map<string, { timestamp: number; data: any }>()
export const CACHE_TTL_MS = 2500

export function getCachedData(url: string, params?: any) {
  const cacheKey = `${url}?${JSON.stringify(params || {})}`
  const cached = memoryCache.get(cacheKey)
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.data
  }
  return null
}

export function clearApiCache() {
  memoryCache.clear()
  inFlightRequests.clear()
}

// Attach JWT token to every request and normalize duplicate baseURL prefixes
api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (config.url && config.url.startsWith('/api/v1/')) {
    config.url = config.url.slice('/api/v1'.length)
  }
  const reqUrl = config.url || ''
  const isPublicAuth =
    reqUrl.startsWith('/auth/branding/public') ||
    reqUrl.startsWith('/auth/login') ||
    reqUrl.startsWith('/auth/refresh') ||
    reqUrl.startsWith('/auth/register')
  const token = useAuthStore.getState().token
  if (token && !isPublicAuth) {
    config.headers.Authorization = `Bearer ${token}`
  }
  // A JSON content type on a multipart body hides the boundary from Django,
  // so request.FILES stays empty and uploads fail with 422. Let the browser
  // set the multipart header (and boundary) itself.
  if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
    delete config.headers['Content-Type']
  }

  // Clear cache on mutations (POST, PUT, PATCH, DELETE)
  const method = (config.method || 'get').toLowerCase()
  if (method !== 'get') {
    clearApiCache()
  }

  return config
})

// A 6-hour access token is renewed with the refresh token. Only one refresh
// call runs at a time, so parallel 401s share the same new token.
let refreshPromise: Promise<string | null> | null = null

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = useAuthStore.getState().refreshToken
  if (!refreshToken) return null
  try {
    const res = await axios.post('/api/v1/auth/refresh/', { refresh: refreshToken })
    const data = res.data || {}
    const newToken = data.token || data.access || null
    if (!newToken) return null
    const store = useAuthStore.getState()
    store.setAccessToken(newToken)
    if (data.user) store.updateUser({ ...data.user, isStaff: data.user.is_staff })
    if (data.refresh) store.setAuth(newToken, store.user || data.user, data.refresh)
    return newToken
  } catch {
    return null
  }
}

// Handle 401 responses and caching
api.interceptors.response.use(
  (response) => {
    // Cache successful GET responses in memory for short duration
    const method = (response.config.method || 'get').toLowerCase()
    if (method === 'get' && response.config.url) {
      const cacheKey = `${response.config.url}?${JSON.stringify(response.config.params || {})}`
      memoryCache.set(cacheKey, { timestamp: Date.now(), data: response.data })
    }
    return response
  },
  async (error) => {
    const status = error.response?.status
    const detail = String(error.response?.data?.detail || '')
    const isAuthFailure =
      status === 401 ||
      (status === 403 && /token has expired|invalid token|user not found|disabled/i.test(detail))
    // A failed sign-in (the login screen, or the lock screen's password check)
    // is a credentials error to show, not an expired session to wipe.
    const reqUrl = String(error.config?.url || '')
    const isLoginCall = reqUrl.startsWith('/auth/login') || reqUrl.startsWith('/auth/refresh')
    if (isAuthFailure && !isLoginCall) {
      const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined
      if (original && !original._retry) {
        original._retry = true
        if (!refreshPromise) {
          refreshPromise = refreshAccessToken().finally(() => {
            refreshPromise = null
          })
        }
        const newToken = await refreshPromise
        if (newToken) {
          original.headers = original.headers || {}
          original.headers.Authorization = `Bearer ${newToken}`
          return api(original)
        }
      }
      clearApiCache()
      useAuthStore.getState().logout()
      if (window.location.pathname !== '/login') {
        window.location.href = '/login'
      }
    }
    return Promise.reject(error)
  }
)

export default api
