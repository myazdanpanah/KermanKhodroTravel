/** Shared role constants used across the application. */
export const ALL_ROLES = [
  { value: 'ceo', label: 'مدیرعامل', color: 'bg-purple-100 text-purple-700' },
  { value: 'deputy', label: 'قائم مقام', color: 'bg-indigo-100 text-indigo-700' },
  { value: 'finance', label: 'مالی', color: 'bg-blue-100 text-blue-700' },
  { value: 'sales', label: 'فروش', color: 'bg-emerald-100 text-emerald-700' },
  { value: 'chairman', label: 'رئیس هیئت مدیره', color: 'bg-purple-100 text-purple-800' },
  { value: 'shareholder', label: 'سهامدار', color: 'bg-amber-100 text-amber-700' },
  { value: 'admin', label: 'مدیر سیستم', color: 'bg-nx-warning-100 text-nx-warning-700' },
] as const

export type RoleValue = typeof ALL_ROLES[number]['value']

export const ROLE_MAP = Object.fromEntries(
  ALL_ROLES.map((r) => [r.value, r])
) as Record<string, typeof ALL_ROLES[number]>
