import { useState, useEffect, useCallback } from 'react'
import { ssoApi, type SSOProvider, type SSOLoginAttempt, type SSOUserMapping } from '../../api/sso'
import { confirmAction } from '../../components/ConfirmDialog'
import { useActionLock } from '../../lib/useActionLock'
import { Select, Spinner, Button, Dialog, SegmentedTabs, Switch } from '../../components/ui'

// ─── Types ──────────────────────────────────────────────────────
type Tab = 'providers' | 'audit' | 'mappings' | 'settings'
type ProviderForm = Partial<SSOProvider> & { protocol: 'oidc' | 'saml' }

// ─── Provider Card ──────────────────────────────────────────────
function ProviderCard({
  provider,
  onEdit,
  onToggle,
  onTest,
  onDelete,
  deleting,
}: {
  provider: SSOProvider
  onEdit: (p: SSOProvider) => void
  onToggle: (id: number) => void
  onTest: (id: number) => void
  onDelete: (id: number) => void
  deleting?: boolean
}) {
  const statusColor = {
    active: 'bg-nx-teal/10 text-nx-teal dark:bg-nx-teal/30 dark:text-nx-teal',
    inactive: 'bg-nx-mist/10 text-nx-mist dark:bg-nx-navy dark:text-nx-mist',
    pending: 'bg-nx-warning-100 text-nx-warning-700 dark:bg-nx-warning-900/30 dark:text-nx-warning-400',
  }[provider.status]

  const protocolIcon = provider.protocol === 'oidc' ? '🔑' : '🛡️'

  return (
    <div className="bg-white dark:bg-nx-navy rounded-xl border border-nx-border dark:border-nx-navy-border p-5 hover:shadow-lg transition-shadow">
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-nx-blue/10 dark:bg-nx-blue/30 flex items-center justify-center text-2xl">
            {protocolIcon}
          </div>
          <div>
            <h3 className="font-semibold text-nx-navy dark:text-white">{provider.name}</h3>
            <div className="text-sm text-slate-600 dark:text-slate-200 flex items-center gap-2">
              <span>{provider.protocol.toUpperCase()}</span>
              <span className="w-1 h-1 rounded-full bg-nx-mist" />
              <span className="text-xs font-mono text-nx-mist">{provider.slug}</span>
            </div>
          </div>
        </div>
        <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${statusColor}`}>
          {provider.status}
        </span>
      </div>

      {provider.description && (
        <p className="text-sm text-slate-600 dark:text-slate-200 mb-3">{provider.description}</p>
      )}

      <div className="flex flex-wrap gap-2 mb-4">
        {provider.is_configured && (
          <span className="px-2 py-0.5 rounded text-xs bg-nx-teal/10 dark:bg-nx-teal/20 text-nx-teal dark:text-nx-teal">
            ✓ Configured
          </span>
        )}
        {provider.jit_provisioning && (
          <span className="px-2 py-0.5 rounded text-xs bg-nx-blue/10 dark:bg-nx-blue/20 text-nx-blue dark:text-nx-blue">
            JIT Provisioning
          </span>
        )}
        {provider.allowed_domains.length > 0 && (
          <span className="px-2 py-0.5 rounded text-xs bg-nx-blue/10 dark:bg-nx-blue/20 text-nx-blue dark:text-nx-blue">
            {provider.allowed_domains.length} domain{provider.allowed_domains.length !== 1 ? 's' : ''}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 pt-3 border-t border-nx-border dark:border-nx-navy-border">
        <Button size="sm" variant="ghost" onClick={() => onEdit(provider)}>
          Edit
        </Button>
        <Button size="sm" variant="secondary" onClick={() => onTest(provider.id)}>
          Test
        </Button>
        <Button size="sm" variant="secondary" onClick={() => onToggle(provider.id)}>
          {provider.status === 'active' ? 'Disable' : 'Enable'}
        </Button>
        <Button
          size="sm"
          variant="danger"
          className="ml-auto"
          onClick={() => onDelete(provider.id)}
          disabled={deleting}
        >
          Delete
        </Button>
      </div>
    </div>
  )
}

// ─── Provider Form Modal ────────────────────────────────────────
function ProviderFormModal({
  provider,
  onClose,
  onSave,
}: {
  provider: SSOProvider | null
  onClose: () => void
  onSave: (data: ProviderForm) => void
}) {
  const [form, setForm] = useState<ProviderForm>({
    name: '',
    slug: '',
    protocol: 'oidc',
    status: 'pending',
    description: '',
    saml_entity_id: '',
    saml_sso_url: '',
    saml_slo_url: '',
    saml_certificate: '',
    saml_metadata_url: '',
    saml_name_id_format: 'urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress',
    oidc_client_id: '',
    oidc_client_secret: '',
    oidc_discovery_url: '',
    oidc_authorization_url: '',
    oidc_token_url: '',
    oidc_userinfo_url: '',
    oidc_jwks_url: '',
    oidc_scopes: ['openid', 'email', 'profile'],
    jit_provisioning: true,
    default_role: 'updater',
    default_modules: [],
    attribute_mapping: { email: 'email', first_name: 'first_name', last_name: 'last_name' },
    allowed_domains: [],
    logo_url: '',
    ...provider,
  })

  const [domainsInput, setDomainsInput] = useState(form.allowed_domains?.join(', ') || '')
  const [scopesInput, setScopesInput] = useState(form.oidc_scopes?.join(', ') || '')

  useEffect(() => {
    if (provider) {
      setForm({ ...form, ...provider })
      setDomainsInput(provider.allowed_domains?.join(', ') || '')
      setScopesInput(provider.oidc_scopes?.join(', ') || '')
    }
  }, [provider])

  const handleSave = () => {
    onSave({
      ...form,
      allowed_domains: domainsInput.split(',').map(d => d.trim()).filter(Boolean),
      oidc_scopes: scopesInput.split(',').map(s => s.trim()).filter(Boolean),
    })
  }

  const update = (field: keyof ProviderForm, value: unknown) => setForm(f => ({ ...f, [field]: value }))

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      title={provider ? 'Edit Provider' : 'Add SSO Provider'}
      size="lg"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" onClick={handleSave} disabled={!form.name}>
            {provider ? 'Save Changes' : 'Add Provider'}
          </Button>
        </>
      }
    >
        <div className="space-y-6">
          {/* Basic Info */}
          <div>
            <h3 className="text-sm font-semibold text-nx-navy dark:text-nx-mist mb-3 uppercase tracking-wider">Basic Information</h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-nx-navy dark:text-nx-mist mb-1">Name *</label>
                <input
                  value={form.name || ''}
                  onChange={e => update('name', e.target.value)}
                  className="w-full px-3 py-2 border border-nx-mist dark:border-nx-muted rounded-lg bg-white dark:bg-nx-navy text-nx-navy dark:text-white text-sm focus:ring-2 focus:ring-nx-blue focus:border-transparent"
                  placeholder="e.g. Okta Production"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-nx-navy dark:text-nx-mist mb-1">Protocol *</label>
                <Select
                  value={form.protocol}
                  onChange={e => update('protocol', e.target.value)}
                  className="w-full px-3 py-2 border border-nx-mist dark:border-nx-muted rounded-lg bg-white dark:bg-nx-navy text-nx-navy dark:text-white text-sm focus:ring-2 focus:ring-nx-blue"
                >
                  <option value="oidc">OpenID Connect (OIDC)</option>
                  <option value="saml">SAML 2.0</option>
                </Select>
              </div>
              <div className="col-span-2">
                <label className="block text-sm font-medium text-nx-navy dark:text-nx-mist mb-1">Description</label>
                <input
                  value={form.description || ''}
                  onChange={e => update('description', e.target.value)}
                  className="w-full px-3 py-2 border border-nx-mist dark:border-nx-muted rounded-lg bg-white dark:bg-nx-navy text-nx-navy dark:text-white text-sm"
                  placeholder="Optional description"
                />
              </div>
            </div>
          </div>

          {/* OIDC Fields */}
          {form.protocol === 'oidc' && (
            <div>
              <h3 className="text-sm font-semibold text-nx-navy dark:text-nx-mist mb-3 uppercase tracking-wider">OpenID Connect</h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-nx-navy dark:text-nx-mist mb-1">Discovery URL *</label>
                  <input
                    value={form.oidc_discovery_url || ''}
                    onChange={e => update('oidc_discovery_url', e.target.value)}
                    className="w-full px-3 py-2 border border-nx-mist dark:border-nx-muted rounded-lg bg-white dark:bg-nx-navy text-nx-navy dark:text-white text-sm font-mono"
                    placeholder="https://your-idp.com/.well-known/openid-configuration"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-nx-navy dark:text-nx-mist mb-1">Client ID *</label>
                    <input
                      value={form.oidc_client_id || ''}
                      onChange={e => update('oidc_client_id', e.target.value)}
                      className="w-full px-3 py-2 border border-nx-mist dark:border-nx-muted rounded-lg bg-white dark:bg-nx-navy text-nx-navy dark:text-white text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-nx-navy dark:text-nx-mist mb-1">Client Secret *</label>
                    <input
                      type="password"
                      value={form.oidc_client_secret || ''}
                      onChange={e => update('oidc_client_secret', e.target.value)}
                      className="w-full px-3 py-2 border border-nx-mist dark:border-nx-muted rounded-lg bg-white dark:bg-nx-navy text-nx-navy dark:text-white text-sm font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-nx-navy dark:text-nx-mist mb-1">Scopes (comma-separated)</label>
                  <input
                    value={scopesInput}
                    onChange={e => setScopesInput(e.target.value)}
                    className="w-full px-3 py-2 border border-nx-mist dark:border-nx-muted rounded-lg bg-white dark:bg-nx-navy text-nx-navy dark:text-white text-sm"
                    placeholder="openid, email, profile"
                  />
                </div>
              </div>
            </div>
          )}

          {/* SAML Fields */}
          {form.protocol === 'saml' && (
            <div>
              <h3 className="text-sm font-semibold text-nx-navy dark:text-nx-mist mb-3 uppercase tracking-wider">SAML 2.0</h3>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-nx-navy dark:text-nx-mist mb-1">Entity ID *</label>
                    <input
                      value={form.saml_entity_id || ''}
                      onChange={e => update('saml_entity_id', e.target.value)}
                      className="w-full px-3 py-2 border border-nx-mist dark:border-nx-muted rounded-lg bg-white dark:bg-nx-navy text-nx-navy dark:text-white text-sm font-mono"
                      placeholder="https://your-app.com/saml/metadata"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-nx-navy dark:text-nx-mist mb-1">SSO URL *</label>
                    <input
                      value={form.saml_sso_url || ''}
                      onChange={e => update('saml_sso_url', e.target.value)}
                      className="w-full px-3 py-2 border border-nx-mist dark:border-nx-muted rounded-lg bg-white dark:bg-nx-navy text-nx-navy dark:text-white text-sm font-mono"
                      placeholder="https://your-idp.com/sso/saml"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-nx-navy dark:text-nx-mist mb-1">Metadata URL</label>
                  <input
                    value={form.saml_metadata_url || ''}
                    onChange={e => update('saml_metadata_url', e.target.value)}
                    className="w-full px-3 py-2 border border-nx-mist dark:border-nx-muted rounded-lg bg-white dark:bg-nx-navy text-nx-navy dark:text-white text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-nx-navy dark:text-nx-mist mb-1">X.509 Certificate (PEM)</label>
                  <textarea
                    value={form.saml_certificate || ''}
                    onChange={e => update('saml_certificate', e.target.value)}
                    rows={4}
                    className="w-full px-3 py-2 border border-nx-mist dark:border-nx-muted rounded-lg bg-white dark:bg-nx-navy text-nx-navy dark:text-white text-sm font-mono"
                    placeholder="-----BEGIN CERTIFICATE-----"
                  />
                </div>
              </div>
            </div>
          )}

          {/* User Provisioning */}
          <div>
            <h3 className="text-sm font-semibold text-nx-navy dark:text-nx-mist mb-3 uppercase tracking-wider">User Provisioning</h3>
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <Switch
                  checked={form.jit_provisioning}
                  onCheckedChange={(checked) => update('jit_provisioning', checked)}
                  aria-label="JIT provisioning"
                />
                <div>
                  <div className="text-sm font-medium text-nx-navy dark:text-white">JIT Provisioning</div>
                  <div className="text-xs text-nx-mist">Auto-create users on first SSO login</div>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-nx-navy dark:text-nx-mist mb-1">Allowed Email Domains (comma-separated)</label>
                <input
                  value={domainsInput}
                  onChange={e => setDomainsInput(e.target.value)}
                  className="w-full px-3 py-2 border border-nx-mist dark:border-nx-muted rounded-lg bg-white dark:bg-nx-navy text-nx-navy dark:text-white text-sm"
                  placeholder="acme.com, example.org"
                />
              </div>
            </div>
          </div>
        </div>

    </Dialog>
  )
}

// ─── Audit Table ────────────────────────────────────────────────
function AuditTable({ attempts }: { attempts: SSOLoginAttempt[] }) {
  const statusColor = (s: string) => ({
    success: 'text-nx-teal bg-nx-teal/10 dark:bg-nx-teal/20',
    failed: 'text-nx-danger-600 bg-nx-danger-50 dark:bg-nx-danger-900/20',
    error: 'text-nx-warning-600 bg-nx-warning-50 dark:bg-nx-warning-900/20',
  }[s] || 'text-nx-mist')

  if (!attempts.length) {
    return (
      <div className="text-center py-12 text-slate-600 dark:text-slate-200">
        <div className="text-3xl mb-2">📋</div>
        <div>No login attempts recorded yet</div>
      </div>
    )
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-nx-border dark:border-nx-navy-border">
            <th className="text-left py-3 px-4 font-medium text-nx-mist">Status</th>
            <th className="text-left py-3 px-4 font-medium text-nx-mist">Email</th>
            <th className="text-left py-3 px-4 font-medium text-nx-mist">Provider</th>
            <th className="text-left py-3 px-4 font-medium text-nx-mist">User</th>
            <th className="text-left py-3 px-4 font-medium text-nx-mist">IP</th>
            <th className="text-left py-3 px-4 font-medium text-nx-mist">Time</th>
          </tr>
        </thead>
        <tbody>
          {attempts.map(a => (
            <tr key={a.id} className="border-b border-nx-border dark:border-nx-navy-border hover:bg-white dark:hover:bg-nx-navy-elevated">
              <td className="py-3 px-4">
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColor(a.status)}`}>
                  {a.status}
                </span>
              </td>
              <td className="py-3 px-4 text-nx-navy dark:text-slate-100">{a.external_email || '—'}</td>
              <td className="py-3 px-4 text-slate-600 dark:text-slate-200">{a.provider_name}</td>
              <td className="py-3 px-4 text-slate-600 dark:text-slate-200">{a.username || '—'}</td>
              <td className="py-3 px-4 text-nx-mist font-mono text-xs">{a.ip_address || '—'}</td>
              <td className="py-3 px-4 text-nx-mist text-xs">{new Date(a.created_at).toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ─── Main Page ──────────────────────────────────────────────────
export default function SSOSettingsPage() {
  const [tab, setTab] = useState<Tab>('providers')
  const [providers, setProviders] = useState<SSOProvider[]>([])
  const [attempts, setAttempts] = useState<SSOLoginAttempt[]>([])
  const [mappings, setMappings] = useState<SSOUserMapping[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [editingProvider, setEditingProvider] = useState<SSOProvider | null>(null)
  const [testResult, setTestResult] = useState<{ id: number; success: boolean; message: string } | null>(null)

  const fetchProviders = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await ssoApi.getProviders()
      setProviders((res.data as any)?.results || res.data || [])
    } catch {
      setError('Failed to load SSO providers')
    } finally {
      setLoading(false)
    }
  }, [])

  const fetchAttempts = useCallback(async () => {
    try {
      const res = await ssoApi.getAttempts()
      setAttempts((res.data as any)?.results || res.data || [])
    } catch { /* ignore */ }
  }, [])

  const fetchMappings = useCallback(async () => {
    try {
      const res = await ssoApi.getMappings()
      setMappings((res.data as any)?.results || res.data || [])
    } catch { /* ignore */ }
  }, [])

  useEffect(() => {
    fetchProviders()
    fetchAttempts()
    fetchMappings()
  }, [fetchProviders, fetchAttempts, fetchMappings])

  const handleSave = async (data: ProviderForm) => {
    try {
      if (editingProvider) {
        await ssoApi.updateProvider(editingProvider.id, data)
      } else {
        await ssoApi.createProvider(data)
      }
      setShowForm(false)
      setEditingProvider(null)
      fetchProviders()
    } catch (err) {
      setError('Failed to save provider')
    }
  }

  const handleTest = async (id: number) => {
    try {
      const res = await ssoApi.testConnection(id)
      setTestResult({ id, ...res.data })
      setTimeout(() => setTestResult(null), 5000)
    } catch {
      setTestResult({ id, success: false, message: 'Connection test failed' })
      setTimeout(() => setTestResult(null), 5000)
    }
  }

  const handleToggle = async (id: number) => {
    try {
      await ssoApi.toggleStatus(id)
      fetchProviders()
    } catch { /* ignore */ }
  }

  const { busy, runOnce } = useActionLock()
  const handleDelete = (id: number) => runOnce(async () => {
    if (!(await confirmAction({ message: 'این ارائه‌دهندهٔ SSO حذف شود؟ این عمل قابل بازگشت نیست.' }))) return
    try {
      await ssoApi.deleteProvider(id)
      fetchProviders()
    } catch { /* ignore */ }
  })

  const tabs: { key: Tab; label: string; icon: string }[] = [
    { key: 'providers', label: 'Providers', icon: '🏢' },
    { key: 'audit', label: 'Login Audit', icon: '📋' },
    { key: 'mappings', label: 'User Mappings', icon: '🔗' },
  ]

  return (
    <div className="space-y-6 p-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white dark:text-white">SSO & Identity</h1>
          <p className="text-slate-600 dark:text-slate-200 text-sm mt-1">
            Configure SAML and OIDC identity providers for single sign-on
          </p>
        </div>
        <Button onClick={() => { setEditingProvider(null); setShowForm(true) }}>
          Add Provider
        </Button>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="bg-nx-danger-50 dark:bg-nx-danger-900/20 border border-nx-danger-200 dark:border-nx-danger-800 rounded-xl p-4 flex items-center justify-between">
          <span className="text-nx-danger-700 dark:text-nx-danger-400 text-sm">{error}</span>
          <Button size="sm" variant="ghost" onClick={() => setError(null)} aria-label="بستن خطا">
            ×
          </Button>
        </div>
      )}

      {/* Test Result Toast */}
      {testResult && (
        <div className={`rounded-xl p-4 flex items-center gap-3 text-sm font-medium ${
          testResult.success
            ? 'bg-nx-teal/10 dark:bg-nx-teal/20 text-nx-teal dark:text-nx-teal border border-nx-teal/10 dark:border-nx-teal'
            : 'bg-nx-danger-50 dark:bg-nx-danger-900/20 text-nx-danger-700 dark:text-nx-danger-400 border border-nx-danger-200 dark:border-nx-danger-800'
        }`}>
          <span>{testResult.success ? '✅' : '❌'}</span>
          <span>{testResult.message}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="mb-6 min-w-0">
        <SegmentedTabs
          fit
          className="max-w-xl"
          label="بخش‌های SSO"
          value={tab}
          onChange={(next) => setTab(next as typeof tab)}
          items={tabs.map((t) => ({
            value: t.key,
            label: (
              <>
                <span>{t.icon}</span>
                {t.label}
                {t.key === 'audit' && attempts.length > 0 && (
                  <span className="rounded-full bg-black/10 px-1.5 text-[10px] dark:bg-white/10">
                    {attempts.length}
                  </span>
                )}
              </>
            ),
          }))}
        />
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center h-48">
          <Spinner size="sm" />
        </div>
      ) : (
        <>
          {/* Providers Tab */}
          {tab === 'providers' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {providers.map(p => (
                <ProviderCard
                  key={p.id}
                  provider={p}
                  onEdit={pp => { setEditingProvider(pp); setShowForm(true) }}
                  onToggle={handleToggle}
                  onTest={handleTest}
                  onDelete={handleDelete}
                  deleting={busy}
                />
              ))}
              {providers.length === 0 && (
                <div className="col-span-full text-center py-16 text-slate-600 dark:text-slate-200">
                  <div className="text-4xl mb-3">🔐</div>
                  <div className="text-lg font-medium mb-1">No SSO providers configured</div>
                  <div className="text-sm">Add an identity provider to enable single sign-on for your team</div>
                </div>
              )}
            </div>
          )}

          {/* Audit Tab */}
          {tab === 'audit' && (
            <div className="bg-white dark:bg-nx-navy rounded-xl border border-nx-border dark:border-nx-navy-border overflow-hidden">
              <AuditTable attempts={attempts} />
            </div>
          )}

          {/* Mappings Tab */}
          {tab === 'mappings' && (
            <div className="bg-white dark:bg-nx-navy rounded-xl border border-nx-border dark:border-nx-navy-border overflow-hidden">
              {mappings.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-nx-border dark:border-nx-navy-border">
                        <th className="text-left py-3 px-4 font-medium text-nx-mist">External ID</th>
                        <th className="text-left py-3 px-4 font-medium text-nx-mist">Email</th>
                        <th className="text-left py-3 px-4 font-medium text-nx-mist">Provider</th>
                        <th className="text-left py-3 px-4 font-medium text-nx-mist">Local User</th>
                        <th className="text-left py-3 px-4 font-medium text-nx-mist">Last Login</th>
                      </tr>
                    </thead>
                    <tbody>
                      {mappings.map(m => (
                        <tr key={m.id} className="border-b border-nx-border dark:border-nx-navy-border">
                          <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-200">{m.external_id}</td>
                          <td className="py-3 px-4 text-nx-navy dark:text-slate-100">{m.external_email}</td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-200">{m.provider_name}</td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-200">{m.username}</td>
                          <td className="py-3 px-4 text-xs text-nx-mist">{m.last_login_at ? new Date(m.last_login_at).toLocaleString() : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-center py-12 text-nx-mist">
                  <div className="text-3xl mb-2">🔗</div>
                  <div>No user mappings yet</div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Form Modal */}
      {showForm && (
        <ProviderFormModal
          provider={editingProvider}
          onClose={() => { setShowForm(false); setEditingProvider(null) }}
          onSave={handleSave}
        />
      )}
    </div>
  )
}
