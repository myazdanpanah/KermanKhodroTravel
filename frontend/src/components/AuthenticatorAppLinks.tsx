/**
 * QR codes and links to install Google Authenticator on iOS and Android.
 * Shown in the 2FA setup areas (user settings and the setup page).
 */
import { useEffect, useState } from 'react'
import { ExternalLink, Smartphone } from 'lucide-react'
import api from '../api/client'

interface AppLink {
  label: string
  url: string
  qr_data_url: string
}

interface AppLinks {
  ios: AppLink
  android: AppLink
}

export default function AuthenticatorAppLinks({ className = '' }: { className?: string }) {
  const [links, setLinks] = useState<AppLinks | null>(null)

  useEffect(() => {
    let alive = true
    api
      .get('/auth/2fa/app-links/')
      .then((res) => {
        if (alive && res.data?.ios && res.data?.android) setLinks(res.data)
      })
      .catch(() => {
        // Keep the setup flow usable even if the links fail to load.
      })
    return () => {
      alive = false
    }
  }, [])

  if (!links) return null

  return (
    <div className={`rounded-xl border border-slate-200 p-4 dark:border-nx-navy-border ${className}`}>
      <p className="mb-3 flex items-center gap-2 text-xs font-semibold text-nx-navy dark:text-white">
        <Smartphone className="h-4 w-4 text-nx-blue" />
        نصب برنامه Google Authenticator (کد QR را با دوربین گوشی اسکن کنید)
      </p>
      <div className="flex flex-wrap gap-4">
        <a
          href={links.ios.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 transition hover:border-nx-blue hover:bg-nx-blue/5 dark:border-nx-navy-border"
        >
          <img
            src={links.ios.qr_data_url}
            alt="QR دانلود Google Authenticator برای iOS"
            className="h-24 w-24 rounded-lg bg-white p-1"
          />
          <span className="space-y-1">
            <span className="block text-sm font-semibold text-nx-navy dark:text-white">iPhone (iOS)</span>
            <span className="flex items-center gap-1 text-xs text-nx-blue">
              {links.ios.label}
              <ExternalLink className="h-3 w-3" />
            </span>
          </span>
        </a>
        <a
          href={links.android.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 transition hover:border-nx-blue hover:bg-nx-blue/5 dark:border-nx-navy-border"
        >
          <img
            src={links.android.qr_data_url}
            alt="QR دانلود Google Authenticator برای Android"
            className="h-24 w-24 rounded-lg bg-white p-1"
          />
          <span className="space-y-1">
            <span className="block text-sm font-semibold text-nx-navy dark:text-white">Android</span>
            <span className="flex items-center gap-1 text-xs text-nx-blue">
              {links.android.label}
              <ExternalLink className="h-3 w-3" />
            </span>
          </span>
        </a>
      </div>
    </div>
  )
}
