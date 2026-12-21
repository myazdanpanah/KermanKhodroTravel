import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  getLLMProviders, createLLMProvider, deleteLLMProvider,
  activateLLMProvider, testLLMProvider, getLLMUsageStats
} from '../api/llm'
import { useToast } from '../components/Toast'
import {
  ArrowRight, Bot, Plus, Trash2, Check, Zap,
  Server, Activity
} from 'lucide-react'
import { confirmAction } from '../components/ConfirmDialog'
import { useActionLock } from '../lib/useActionLock'
import { Spinner, Button, Dialog, Field } from '../components/ui'

interface LLMProvider {
  id: number
  provider_type: string
  name: string
  model_name: string
  api_base_url: string
  has_key: boolean
  temperature: number
  max_tokens: number
  is_active: boolean
  is_default: boolean
  created_at: string
}

interface UsageStats {
  total_tokens: number
  total_requests: number
  avg_duration_ms: number
  by_feature: Array<{ feature: string; total: number; count: number }>
}

const PROVIDER_INFO: Record<string, { label: string; icon: string; color: string; defaultModel: string; defaultUrl: string }> = {
  ollama: { label: 'Ollama (Local)', icon: '🦙', color: 'from-nx-teal to-nx-teal', defaultModel: 'gemma3:1b', defaultUrl: 'http://localhost:11434' },
  openai: { label: 'OpenAI', icon: '🤖', color: 'from-nx-teal to-nx-teal', defaultModel: 'gpt-4o-mini', defaultUrl: '' },
  gemini: { label: 'Google Gemini', icon: '✨', color: 'from-nx-blue to-nx-blue', defaultModel: 'gemini-2.0-flash', defaultUrl: '' },
  anthropic: { label: 'Anthropic Claude', icon: '🧠', color: 'from-nx-warning-500 to-nx-warning-600', defaultModel: 'claude-3-5-sonnet-20241022', defaultUrl: '' },
  deepseek: { label: 'DeepSeek', icon: '🔍', color: 'from-nx-blue to-nx-blue', defaultModel: 'deepseek-chat', defaultUrl: '' },
}



export default function LLMSettingsPage() {
  const { toast } = useToast()
  const [providers, setProviders] = useState<LLMProvider[]>([])
  const [stats, setStats] = useState<UsageStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [testing, setTesting] = useState<number | null>(null)
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null)

  const [form, setForm] = useState({
    provider_type: 'ollama',
    name: '',
    model_name: '',
    api_base_url: '',
    api_key: '',
    temperature: 0.7,
    max_tokens: 4096,
  })

  useEffect(() => { fetchData() }, [])

  const fetchData = async () => {
    try {
      const [pRes, sRes] = await Promise.all([getLLMProviders(), getLLMUsageStats()])
      setProviders(pRes.data)
      setStats(sRes.data)
    } catch { /* silent */ }
    finally { setLoading(false) }
  }

  const handleTypeChange = (type: string) => {
    const info = PROVIDER_INFO[type]
    setForm(f => ({
      ...f,
      provider_type: type,
      model_name: info?.defaultModel || '',
      api_base_url: info?.defaultUrl || '',
    }))
  }

  const [nameError, setNameError] = useState('')
  const [modelError, setModelError] = useState('')
  const [attempt, setAttempt] = useState(0)

  const handleCreate = async () => {
    const nextName = form.name.trim() ? '' : 'نام مستعار را وارد کنید.'
    const nextModel = form.model_name.trim() ? '' : 'نام مدل را وارد کنید.'
    if (nextName || nextModel) {
      setNameError(nextName)
      setModelError(nextModel)
      setAttempt((n) => n + 1)
      toast('نام و مدل الزامی هستند', 'error')
      return
    }
    setNameError('')
    setModelError('')
    try {
      await createLLMProvider(form)
      toast('ارائه‌دهنده LLM ایجاد شد', 'success')
      setShowCreate(false)
      setForm({ provider_type: 'ollama', name: '', model_name: '', api_base_url: '', api_key: '', temperature: 0.7, max_tokens: 4096 })
      fetchData()
    } catch {
      toast('خطا در ایجاد', 'error')
    }
  }

  const handleActivate = async (id: number) => {
    try {
      await activateLLMProvider(id)
      toast('ارائه‌دهنده فعال شد', 'success')
      fetchData()
    } catch {
      toast('خطا در فعال‌سازی', 'error')
    }
  }

  const handleTest = async (id: number) => {
    setTesting(id)
    setTestResult(null)
    try {
      const res = await testLLMProvider(id)
      setTestResult({ success: res.data.success, message: res.data.success ? res.data.response : res.data.error })
    } catch {
      setTestResult({ success: false, message: 'خطا در اتصال' })
    } finally {
      setTesting(null)
    }
  }

  const { busy, runOnce } = useActionLock()
  const handleDelete = (id: number) => runOnce(async () => {
    if (!(await confirmAction({ message: 'آیا از حذف این ارائه‌دهنده مطمئن هستید؟' }))) return
    try {
      await deleteLLMProvider(id)
      toast('حذف شد', 'success')
      fetchData()
    } catch {
      toast('خطا در حذف', 'error')
    }
  })

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    )
  }

  return (
    <div className="p-6 space-y-6" dir="rtl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">تنظیمات هوش مصنوعی</h1>
          <p className="text-nx-muted dark:text-nx-mist mt-1">مدیریت ارائه‌دهندگان LLM و نظارت بر مصرف</p>
        </div>
        <div className="flex items-center gap-3">
          <Link to="/settings" className="flex items-center gap-2 px-4 py-2 bg-nx-navy hover:bg-nx-navy text-nx-mist rounded-xl text-sm transition">
            <ArrowRight className="w-4 h-4" /> بازگشت
          </Link>
          <Button icon={Plus} onClick={() => setShowCreate(true)}>
            ارائه‌دهنده جدید
          </Button>
        </div>
      </div>

      {/* Usage Stats */}
      {stats && stats.total_requests > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-nx-navy-elevated border border-nx-navy-border rounded-2xl p-5">
            <div className="flex items-center gap-3 mb-2">
              <Activity className="w-5 h-5 text-nx-blue" />
              <span className="text-sm text-nx-muted dark:text-nx-mist">کل درخواست‌ها</span>
            </div>
            <p className="text-2xl font-bold text-white">{new Intl.NumberFormat('fa-IR').format(stats.total_requests)}</p>
          </div>
          <div className="bg-nx-navy-elevated border border-nx-navy-border rounded-2xl p-5">
            <div className="flex items-center gap-3 mb-2">
              <Zap className="w-5 h-5 text-nx-warning-400" />
              <span className="text-sm text-nx-muted dark:text-nx-mist">کل توکن‌ها</span>
            </div>
            <p className="text-2xl font-bold text-white">{new Intl.NumberFormat('fa-IR').format(stats.total_tokens)}</p>
          </div>
          <div className="bg-nx-navy-elevated border border-nx-navy-border rounded-2xl p-5">
            <div className="flex items-center gap-3 mb-2">
              <Server className="w-5 h-5 text-nx-blue" />
              <span className="text-sm text-nx-muted dark:text-nx-mist">میانگین پاسخ</span>
            </div>
            <p className="text-2xl font-bold text-white">{stats.avg_duration_ms}ms</p>
          </div>
        </div>
      )}

      {/* Provider List */}
      <div className="bg-nx-navy-elevated border border-nx-navy-border rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-nx-navy-border">
          <h3 className="font-bold text-white">ارائه‌دهندگان LLM</h3>
        </div>
        {providers.length === 0 ? (
          <div className="p-12 text-center text-nx-muted dark:text-nx-mist">
            <Bot className="w-16 h-16 mx-auto mb-4 text-nx-muted dark:text-nx-mist" />
            <p className="text-lg mb-2">هنوز ارائه‌دهنده‌ای تنظیم نشده</p>
            <p className="text-sm">برای شروع، اولین ارائه‌دهنده LLM را اضافه کنید</p>
          </div>
        ) : (
          <div className="divide-y divide-nx-navy">
            {providers.map(p => {
              const info = PROVIDER_INFO[p.provider_type] || PROVIDER_INFO.ollama
              return (
                <div key={p.id} className="px-6 py-4 hover:bg-nx-navy-elevated transition">
                  <div className="flex items-center gap-4">
                    <span className="text-2xl">{info.icon}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-white font-bold">{p.name}</span>
                        {p.is_active && (
                          <span className="px-2 py-0.5 bg-nx-teal/10 text-nx-teal-ink dark:text-nx-teal border border-nx-teal/20 rounded text-xs font-medium">
                            فعال
                          </span>
                        )}
                        <span className="text-xs text-nx-muted dark:text-nx-mist">{p.model_name}</span>
                      </div>
                      <div className="flex items-center gap-4 mt-1 text-xs text-nx-muted dark:text-nx-mist">
                        <span>دمای {p.temperature}</span>
                        <span>{p.max_tokens} توکن</span>
                        {p.has_key ? <span className="text-nx-teal-ink dark:text-nx-teal">🔑 کلید تنظیم شده</span> : <span className="text-nx-muted dark:text-nx-mist">بدون کلید (Ollama)</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {!p.is_active && (
                        <Button size="sm" variant="secondary" icon={Check} onClick={() => handleActivate(p.id)}>
                          فعال‌سازی
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={testing === p.id}
                        onClick={() => handleTest(p.id)}
                      >
                        تست
                      </Button>
                      <Button variant="danger" size="sm" icon={Trash2} onClick={() => handleDelete(p.id)} disabled={busy} title="حذف ارائه‌دهنده" aria-label="حذف ارائه‌دهنده" />
                    </div>
                  </div>
                  {/* Test result */}
                  {testResult && testing === null && (
                    <div className={`mt-3 p-3 rounded-xl text-sm ${testResult.success ? 'bg-nx-teal/10 text-nx-teal-ink dark:text-nx-teal' : 'bg-nx-danger-500/10 text-nx-danger-400'}`}>
                      {testResult.message}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Create Modal */}
      <Dialog
        open={showCreate}
        onOpenChange={setShowCreate}
        title="ارائه‌دهنده جدید"
        size="md"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setShowCreate(false)}>
              انصراف
            </Button>
            <Button size="sm" onClick={handleCreate}>
              ایجاد ارائه‌دهنده
            </Button>
          </>
        }
      >
            <div className="space-y-4">
              {/* Provider Type */}
              <div>
                <label className="block text-sm text-nx-muted dark:text-nx-mist mb-2">نوع ارائه‌دهنده</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {Object.entries(PROVIDER_INFO).map(([key, info]) => (
                    <Button
                      key={key}
                      variant={form.provider_type === key ? 'primary' : 'secondary'}
                      className="!h-auto !flex-col !items-start !gap-1 !py-2"
                      onClick={() => handleTypeChange(key)}
                    >
                      <span className="text-lg">{info.icon}</span>
                      <span className="text-xs">{info.label}</span>
                    </Button>
                  ))}
                </div>
              </div>
              <Field label="نام مستعار" required error={nameError} shakeKey={attempt}>
                <input type="text" value={form.name} onChange={e => { setForm(f => ({ ...f, name: e.target.value })); setNameError('') }}
                  placeholder="مثلاً Gemma 4 Local"
                  className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-blue" />
              </Field>
              <Field label="نام مدل" required error={modelError} shakeKey={attempt}>
                <input type="text" value={form.model_name} onChange={e => { setForm(f => ({ ...f, model_name: e.target.value })); setModelError('') }}
                  className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-blue" />
              </Field>
              {form.provider_type !== 'ollama' && (
                <div>
                  <label className="block text-sm text-nx-muted dark:text-nx-mist mb-1">API Key *</label>
                  <input type="password" value={form.api_key} onChange={e => setForm(f => ({ ...f, api_key: e.target.value }))}
                    className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-blue" />
                </div>
              )}
              {form.provider_type === 'ollama' && (
                <div>
                  <label className="block text-sm text-nx-muted dark:text-nx-mist mb-1">آدرس Ollama</label>
                  <input type="text" value={form.api_base_url} onChange={e => setForm(f => ({ ...f, api_base_url: e.target.value }))}
                    placeholder="http://localhost:11434"
                    className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-blue" />
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-nx-muted dark:text-nx-mist mb-1">Temperature</label>
                  <input type="number" step="0.1" min="0" max="2" value={form.temperature} onChange={e => setForm(f => ({ ...f, temperature: Number(e.target.value) }))}
                    className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-blue" />
                </div>
                <div>
                  <label className="block text-sm text-nx-muted dark:text-nx-mist mb-1">Max Tokens</label>
                  <input type="number" value={form.max_tokens} onChange={e => setForm(f => ({ ...f, max_tokens: Number(e.target.value) }))}
                    className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-blue" />
                </div>
              </div>
            </div>
      </Dialog>
    </div>
  )
}
