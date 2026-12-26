import { create } from 'zustand'
import api from '../api/client'
import { BRAND_COLOR, PWA_INK } from '../lib/themeTokens'

/**
 * System-wide branding — company logo + brand colors.
 *
 * The single source of truth is the backend (`/auth/company/branding/`), edited by a
 * CEO/Admin in Settings → Branding. Colors are applied as CSS variables that the
 * Tailwind tokens (`nx-blue`, `nx-teal`) resolve to, so a change is instant and
 * needs no rebuild.
 */

export interface Branding {
  logoUrl: string | null
  primaryColor: string
  accentColor: string
  name: string
  heroImageUrl: string | null
  loginBackgroundUrl: string | null
  launcherUserReorder: boolean
}

export const BRAND_DEFAULTS: Branding = {
  logoUrl: null,
  primaryColor: BRAND_COLOR.primary,
  accentColor: BRAND_COLOR.accent,
  name: 'NEXIVO',
  heroImageUrl: null,
  loginBackgroundUrl: null,
  launcherUserReorder: false,
}

export const DEFAULT_MARK = '/brand/nexivo-mark.png'
export const DEFAULT_LOCKUP = '/brand/nexivo-logo.png'

const CACHE_KEY = 'nexivo-brand'

function hexToChannels(hex: string): string | null {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || '').trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`
}

export function applyBranding(b: Branding) {
  const root = document.documentElement
  const primary = hexToChannels(b.primaryColor)
  const accent = hexToChannels(b.accentColor)
  if (primary) root.style.setProperty('--nx-blue', primary)
  if (accent) root.style.setProperty('--nx-teal', accent)
}

function readCache(): Branding {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (raw) return { ...BRAND_DEFAULTS, ...JSON.parse(raw) }
  } catch {
    /* ignore corrupt cache */
  }
  return BRAND_DEFAULTS
}

export function fromApi(data: any): Branding {
  return {
    logoUrl: data?.logo_url ?? null,
    primaryColor: data?.primary_color || BRAND_DEFAULTS.primaryColor,
    accentColor: data?.accent_color || BRAND_DEFAULTS.accentColor,
    name: data?.name || BRAND_DEFAULTS.name,
    heroImageUrl: data?.launcher_hero_url ?? null,
    loginBackgroundUrl: data?.login_background_url ?? null,
    launcherUserReorder: Boolean(data?.launcher_user_reorder),
  }
}

function setFaviconLink(href: string, type = 'image/png') {
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
  if (!link) {
    link = document.createElement('link')
    link.rel = 'icon'
    document.head.appendChild(link)
  }
  link.type = type
  link.href = href

  // Update Apple touch icon for iOS devices
  let appleLink = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]')
  if (!appleLink) {
    appleLink = document.createElement('link')
    appleLink.rel = 'apple-touch-icon'
    document.head.appendChild(appleLink)
  }
  appleLink.href = href

  const applePrecomposed = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon-precomposed"]')
  if (applePrecomposed) {
    applePrecomposed.href = href
  }
}

/** One square icon drawn from the organization's own logo. */
function drawIcon(image: HTMLImageElement, size: number, inset: number): string | null {
  if (!image.width || !image.height) return null
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const scale = Math.min((size - inset * 2) / image.width, (size - inset * 2) / image.height)
  const width = image.width * scale
  const height = image.height * scale
  ctx.clearRect(0, 0, size, size)
  ctx.drawImage(image, (size - width) / 2, (size - height) / 2, width, height)
  try {
    return canvas.toDataURL('image/png')
  } catch {
    // A cross-origin logo taints the canvas; the logo URL itself still works.
    return null
  }
}

/**
 * Replaces the web app manifest with one built from the organization's logo.
 *
 * "Add to home screen" takes its icon from the manifest, not the tab icon, so
 * a static manifest kept installing the vendor's mark on Android. Handing the
 * browser a manifest of the tenant's own icons is what makes the installed app
 * carry the organization's brand.
 */
function publishManifest(
  name: string,
  icons: { src: string; sizes: string; purpose?: string }[]
) {
  const manifest = {
    name,
    short_name: name,
    description: name,
    lang: 'fa',
    dir: 'rtl',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: PWA_INK.background,
    theme_color: PWA_INK.theme,
    icons: icons.map((icon) => ({
      src: icon.src,
      sizes: icon.sizes,
      type: 'image/png',
      purpose: icon.purpose ?? 'any',
    })),
  }
  let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')
  if (!link) {
    link = document.createElement('link')
    link.rel = 'manifest'
    document.head.appendChild(link)
  }
  link.href = `data:application/manifest+json;charset=utf-8,${encodeURIComponent(
    JSON.stringify(manifest)
  )}`
}

export function applyMetadata(b: Branding) {
  if (b.name) {
    let titleMeta = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]')
    if (!titleMeta) {
      titleMeta = document.createElement('meta')
      titleMeta.name = 'apple-mobile-web-app-title'
      document.head.appendChild(titleMeta)
    }
    titleMeta.content = b.name

    let appNameMeta = document.querySelector<HTMLMetaElement>('meta[name="application-name"]')
    if (!appNameMeta) {
      appNameMeta = document.createElement('meta')
      appNameMeta.name = 'application-name'
      document.head.appendChild(appNameMeta)
    }
    appNameMeta.content = b.name

    if (!document.title.includes(b.name)) {
      document.title = `${b.name} | سامانه مدیریت سازمانی`
    }
  }
}

/**
 * Point the browser tab icon and iOS Apple Touch icon at the uploaded organizational logo.
 *
 * Uses 192x192 canvas with `contain` scaling and padding so it looks crisp on
 * Retina iOS home screen icons, Safari webclips, and browser tabs.
 */
function applyFavicon(b: Branding) {
  const src = b.logoUrl
  const name = b.name || 'سفرهای کرمان خودرو'
  if (!src) {
    setFaviconLink('/brand/nexivo-favicon.png')
    publishManifest(name, [
      { src: '/brand/nexivo-favicon.png', sizes: '192x192' },
      { src: '/brand/nexivo-mark.png', sizes: '512x512', purpose: 'any maskable' },
    ])
    return
  }

  const image = new Image()
  image.crossOrigin = 'anonymous'
  image.onload = () => {
    const icon192 = drawIcon(image, 192, 12)
    const icon512 = drawIcon(image, 512, 32)
    const tabIcon = icon192 || src
    setFaviconLink(tabIcon)
    publishManifest(name, [
      { src: tabIcon, sizes: '192x192' },
      { src: icon512 || tabIcon, sizes: '512x512', purpose: 'any' },
      { src: icon512 || tabIcon, sizes: '512x512', purpose: 'maskable' },
    ])
  }
  image.onerror = () => {
    setFaviconLink(src)
    publishManifest(name, [
      { src, sizes: '192x192' },
      { src, sizes: '512x512', purpose: 'any maskable' },
    ])
  }
  image.src = src
}

function persist(b: Branding) {
  applyBranding(b)
  applyFavicon(b)
  applyMetadata(b)
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(b))
  } catch {
    /* storage may be unavailable */
  }
}

interface BrandingState {
  branding: Branding
  loaded: boolean
  load: () => Promise<void>
  setBranding: (b: Branding) => void
}

export const useBrandingStore = create<BrandingState>((set, get) => ({
  branding: readCache(),
  loaded: false,

  load: async () => {
    try {
      // Public endpoint: the login screen needs branding before authentication.
      const res = await api.get('/auth/branding/public/')
      const b = fromApi(res.data)
      persist(b)
      set({ branding: b, loaded: true })
    } catch {
      persist(get().branding)
      set({ loaded: true })
    }
  },

  setBranding: (b) => {
    persist(b)
    set({ branding: b })
  },
}))

/** Logo for dark surfaces / loaders — falls back to the Nexivo mark. */
export const useBrandLogo = (fallback: string = DEFAULT_MARK) =>
  useBrandingStore((s) => s.branding.logoUrl || fallback)
