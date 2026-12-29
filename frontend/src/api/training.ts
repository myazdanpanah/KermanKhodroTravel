import api from './client'

export interface TrainingGuideSummary {
  scenario_id: string
  title: string
  module: string
  module_label: string
  goal: string
  roles: string[]
  role_labels: string[]
}

export interface TrainingStep {
  index: number | null
  narration: string
  ui_text: string | null
  image_url: string | null
}

export interface TrainingCommonError {
  problem?: string
  solution?: string
}

export interface TrainingVideos {
  narrated_url: string | null
  subtitle_only_url: string | null
  srt_url: string | null
  vtt_url: string | null
}

export interface TrainingGuideDetail extends TrainingGuideSummary {
  description: string
  preconditions: string[]
  steps: TrainingStep[]
  expected_result: string
  common_errors: TrainingCommonError[]
  security_note: string
  videos: TrainingVideos
  pdf_url: string | null
  generated_at: string
  system_version: string
}

export const ROLE_LABELS: Record<string, string> = {
  finance: 'امور مالی',
  sales: 'فروش',
  deputy: 'معاونت',
  ceo: 'مدیرعامل',
  admin: 'مدیر سیستم',
  shareholder: 'سهام‌دار',
  chairman: 'رئیس هیئت‌مدیره',
}

export function roleLabel(role?: string | null): string {
  if (!role) return ''
  return ROLE_LABELS[role] || role
}

export const trainingApi = {
  list: () => api.get<TrainingGuideSummary[]>('/training/guides/'),
  detail: (scenarioId: string) =>
    api.get<TrainingGuideDetail>(`/training/guides/${encodeURIComponent(scenarioId)}/`),
  pageGuides: (path: string, tab?: string) =>
    api.get<{ guides: TrainingGuideSummary[] }>('/training/page-guide/', {
      params: { path, ...(tab ? { tab } : {}) },
    }),
}
