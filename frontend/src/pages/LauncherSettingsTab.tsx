import { useRef, useState } from 'react'
import api from '../api/client'
import { useToast } from '../components/Toast'
import { useBrandingStore, fromApi } from '../store/brandingStore'
import { Button, Surface, Switch } from '../components/ui'
import { Image as ImageIcon, Upload, Trash2, Save, LayoutGrid } from 'lucide-react'

const HERO_DEFAULT = '/launcher/kerman-hero.webp'
const LOGIN_DEFAULT = '/brand/login-hero.webp'
const MAX_BYTES = 5 * 1024 * 1024

/**
 * Settings → تنظیمات لانچر
 *
 * Lets the system administrator allow users to reorder launcher cards and
 * replace the launcher hero image and the login backdrop. The login backdrop
 * morphs into the hero banner (shared view-transition); when it is not set,
 * the hero image is used on the login screen too.
 */
export default function LauncherSettingsTab() {
  const { toast } = useToast()
  const branding = useBrandingStore((s) => s.branding)
  const setBranding = useBrandingStore((s) => s.setBranding)

  const [reorder, setReorder] = useState(branding.launcherUserReorder)
  const [heroFile, setHeroFile] = useState<File | null>(null)
  const [loginFile, setLoginFile] = useState<File | null>(null)
  const [heroPreview, setHeroPreview] = useState(branding.heroImageUrl || HERO_DEFAULT)
  const [loginPreview, setLoginPreview] = useState(
    branding.loginBackgroundUrl || branding.heroImageUrl || LOGIN_DEFAULT,
  )
  const [heroStored, setHeroStored] = useState(Boolean(branding.heroImageUrl))
  const [loginStored, setLoginStored] = useState(Boolean(branding.loginBackgroundUrl))
  const [clearHero, setClearHero] = useState(false)
  const [clearLogin, setClearLogin] = useState(false)
  const [saving, setSaving] = useState(false)
  const heroRef = useRef<HTMLInputElement>(null)
  const loginRef = useRef<HTMLInputElement>(null)

  const pickImage = (
    kind: 'hero' | 'login',
    file: File | undefined,
  ) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast('فقط فایل تصویری پذیرفته می‌شود', 'error')
      return
    }
    if (file.size > MAX_BYTES) {
      toast('حجم تصویر باید کمتر از ۵ مگابایت باشد', 'error')
      return
    }
    const url = URL.createObjectURL(file)
    // Login follows the hero image while no dedicated login image is chosen.
    const loginUsesHero = clearLogin || (!loginStored && !loginFile)
    if (kind === 'hero') {
      setHeroFile(file)
      setHeroPreview(url)
      setClearHero(false)
      if (loginUsesHero) setLoginPreview(url)
    } else {
      setLoginFile(file)
      setLoginPreview(url)
      setClearLogin(false)
    }
  }

  const clearImage = (kind: 'hero' | 'login') => {
    if (kind === 'hero') {
      setHeroFile(null)
      setHeroPreview(HERO_DEFAULT)
      setClearHero(heroStored)
      const loginUsesHero = clearLogin || (!loginStored && !loginFile)
      if (loginUsesHero) setLoginPreview(HERO_DEFAULT)
    } else {
      setLoginFile(null)
      setLoginPreview(heroPreview || HERO_DEFAULT)
      setClearLogin(loginStored)
    }
  }

  const save = async () => {
    setSaving(true)
    try {
      const fd = new FormData()
      fd.append('launcher_user_reorder', reorder ? 'true' : 'false')
      if (heroFile) fd.append('launcher_hero', heroFile)
      if (loginFile) fd.append('login_background', loginFile)
      if (clearHero) fd.append('clear_launcher_hero', 'true')
      if (clearLogin) fd.append('clear_login_background', 'true')

      const res = await api.put('/auth/company/branding/', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      const next = fromApi(res.data)
      setBranding(next)
      setHeroFile(null)
      setLoginFile(null)
      setClearHero(false)
      setClearLogin(false)
      setHeroStored(Boolean(next.heroImageUrl))
      setLoginStored(Boolean(next.loginBackgroundUrl))
      setHeroPreview(next.heroImageUrl || HERO_DEFAULT)
      setLoginPreview(next.loginBackgroundUrl || next.heroImageUrl || LOGIN_DEFAULT)
      setReorder(next.launcherUserReorder)
      toast('تنظیمات لانچر ذخیره شد', 'success')
    } catch (err: unknown) {
      const apiError = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast(apiError || 'خطا در ذخیره تنظیمات لانچر', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <Surface padding="lg" className="space-y-6 lg:col-span-3">
        <div className="flex items-center gap-2">
          <LayoutGrid className="h-5 w-5 text-nx-blue" />
          <h2 className="text-lg font-bold text-nx-navy dark:text-white">تنظیمات لانچر</h2>
        </div>

        <div className="flex items-start justify-between gap-4 rounded-xl border border-nx-border p-4 dark:border-nx-navy-border">
          <div className="space-y-1">
            <label className="block text-sm font-semibold text-nx-navy dark:text-white">
              اجازه جابجایی ترتیب کارت‌ها به کاربران
            </label>
            <p className="max-w-2xl text-xs leading-6 text-nx-muted dark:text-nx-mist">
              اگر فعال باشد، همهٔ کاربران می‌توانند با کشیدن و رها کردن کارت‌ها ترتیب کارت‌های لانچر را
              تغییر دهند؛ ترتیب ذخیره‌شده برای همه اعمال می‌شود. مدیر سیستم همیشه این دسترسی را دارد.
            </p>
          </div>
          <Switch checked={reorder} onCheckedChange={setReorder} aria-label="اجازه جابجایی ترتیب کارت‌ها" />
        </div>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <div className="rounded-xl border border-nx-border p-4 dark:border-nx-navy-border">
            <div className="mb-2 flex items-center gap-2">
              <ImageIcon className="h-4 w-4 text-nx-blue" />
              <h3 className="text-sm font-bold text-nx-navy dark:text-white">تصویر هیرو لانچر</h3>
            </div>
            <p className="mb-3 text-[11px] leading-5 text-nx-muted dark:text-nx-mist">
              تصویر بنر بالای صفحهٔ لانچر با نسبت ۸:۳ — اندازهٔ پیشنهادی ۱۶۰۰×۶۰۰ پیکسل، JPG یا WebP یا PNG تا ۵ مگابایت. اگر برای پس‌زمینهٔ ورود تصویر جداگانه‌ای بارگذاری نشود، همین تصویر در صفحهٔ ورود هم نمایش داده می‌شود.
            </p>
            <div className="mb-3 overflow-hidden rounded-lg border border-nx-border bg-nx-cream/40 dark:border-nx-navy-border dark:bg-nx-navy">
              <img src={heroPreview} alt="پیش‌نمایش هیرو لانچر" className="aspect-[8/3] w-full object-cover" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={heroRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  pickImage('hero', e.target.files?.[0])
                  e.target.value = ''
                }}
              />
              <Button variant="secondary" icon={Upload} onClick={() => heroRef.current?.click()}>
                انتخاب تصویر هیرو
              </Button>
              {heroStored && !clearHero && (
                <Button variant="ghost" icon={Trash2} onClick={() => clearImage('hero')}>
                  حذف تصویر
                </Button>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-nx-border p-4 dark:border-nx-navy-border">
            <div className="mb-2 flex items-center gap-2">
              <ImageIcon className="h-4 w-4 text-nx-blue" />
              <h3 className="text-sm font-bold text-nx-navy dark:text-white">تصویر پس‌زمینهٔ ورود</h3>
            </div>
            <p className="mb-3 text-[11px] leading-5 text-nx-muted dark:text-nx-mist">
              تصویر پس‌زمینهٔ صفحهٔ ورود که هنگام ورود به تصویر هیرو مورف می‌شود. برای مورف دقیق‌تر، تصویر بزرگ
              افقی با نسبت ۱۶:۱۰ (مثلاً ۱۹۲۰×۱۲۰۰) یا ۴:۳ (مثلاً ۱۶۰۰×۱۲۰۰) بارگذاری کنید؛ در نسخهٔ موبایل تصویر
              خودکار برش می‌خورد. اگر تصویری بارگذاری نشود، تصویر هیرو لانچر نمایش داده می‌شود.
            </p>
            <div className="mb-3 overflow-hidden rounded-lg border border-nx-border bg-nx-cream/40 dark:border-nx-navy-border dark:bg-nx-navy">
              <img
                src={loginPreview}
                alt="پیش‌نمایش پس‌زمینهٔ ورود"
                className="aspect-[16/10] w-full object-cover"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={loginRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  pickImage('login', e.target.files?.[0])
                  e.target.value = ''
                }}
              />
              <Button variant="secondary" icon={Upload} onClick={() => loginRef.current?.click()}>
                انتخاب تصویر ورود
              </Button>
              {loginStored && !clearLogin && (
                <Button variant="ghost" icon={Trash2} onClick={() => clearImage('login')}>
                  حذف تصویر
                </Button>
              )}
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <Button icon={Save} onClick={() => void save()} loading={saving} disabled={saving}>
            ذخیره تنظیمات لانچر
          </Button>
        </div>
      </Surface>
    </div>
  )
}
