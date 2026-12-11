/** API client for the team task boards (Office automation). */
import apiClient from './client'

export type BoardVisibility = 'company' | 'division' | 'team' | 'members'

export interface BoardMemberDto {
  id: number
  user: number
  user_name: string
  role: 'manager' | 'member'
  role_display: string
}

export interface BoardCardDto {
  id: number
  board: number
  column: number
  title: string
  description: string
  priority: 'low' | 'normal' | 'high' | 'urgent'
  priority_display: string
  assignee: number | null
  assignee_name: string
  created_by_name: string
  due_at: string | null
  due_at_jalali: string
  position: number
  is_done: boolean
  is_overdue: boolean
  is_archived: boolean
  time_estimate_minutes: number | null
  time_spent_minutes: number
  running_entry_id: number | null
  running_started_at: string | null
  comments_count: number
  can_edit: boolean
  can_manage: boolean
  created_at: string
  updated_at: string
  board_name?: string
  column_name?: string
}

export interface CardCommentDto {
  id: number
  author: number
  author_name: string
  body: string
  created_at: string
}

export interface CardTimeEntryDto {
  id: number
  user: number
  user_name: string
  started_at: string
  ended_at: string | null
  minutes: number
  note: string
  is_manual: boolean
  is_running: boolean
  is_mine: boolean
}

export interface CardEventDto {
  id: number
  actor_name: string
  action: string
  note: string
  created_at: string
}

export interface CardDetailDto extends BoardCardDto {
  comments: CardCommentDto[]
  time_entries: CardTimeEntryDto[]
  events: CardEventDto[]
}

export interface BoardColumnDto {
  id: number
  name: string
  position: number
  is_done: boolean
  cards: BoardCardDto[]
}

export interface BoardSummaryDto {
  id: number
  name: string
  description: string
  cover_image: string
  visibility: BoardVisibility
  visibility_display: string
  division: number | null
  division_name: string
  team: number | null
  team_name: string
  is_active: boolean
  reminder_enabled: boolean
  reminder_hours_before: number
  remind_overdue: boolean
  created_by: number | null
  created_by_name: string
  members: BoardMemberDto[]
  card_count: number
  can_manage: boolean
  can_create_card: boolean
}

export interface BoardDetailDto extends BoardSummaryDto {
  columns: BoardColumnDto[]
}

export interface BoardMetaDto {
  users: { id: number; name: string; role: string; division: number | null; division_name: string; team_name: string; email: string }[]
  divisions: { id: number; name: string }[]
  teams: { id: number; name: string; division: number }[]
  visibilities: { value: BoardVisibility; label: string }[]
  priorities: { value: string; label: string }[]
  full_access: boolean
  managed_divisions: number[]
  managed_teams: number[]
}

export interface BoardTimeReportDto {
  total_minutes: number
  by_user: { user: number; user_name: string; minutes: number; entries: number }[]
  by_card: { card: number; title: string; board: number; board_name: string; minutes: number }[]
}

export const boardsApi = {
  meta: () => apiClient.get<{ data: BoardMetaDto }>('/office/boards/meta/'),
  list: () => apiClient.get<{ data: BoardSummaryDto[] }>('/office/boards/'),
  create: (payload: Record<string, unknown>) =>
    apiClient.post<{ data: BoardDetailDto; message?: string }>('/office/boards/', payload),
  get: (id: number) => apiClient.get<{ data: BoardDetailDto }>(`/office/boards/${id}/`),
  update: (id: number, payload: Record<string, unknown>) =>
    apiClient.patch<{ data: BoardDetailDto; message?: string }>(`/office/boards/${id}/`, payload),
  close: (id: number) => apiClient.delete(`/office/boards/${id}/`),
  uploadCover: (id: number, file: File) => {
    const form = new FormData()
    form.append('cover_image', file)
    return apiClient.patch<{ data: BoardDetailDto; message?: string }>(`/office/boards/${id}/`, form)
  },
  clearCover: (id: number) =>
    apiClient.patch<{ data: BoardDetailDto; message?: string }>(`/office/boards/${id}/`, {
      clear_cover: true,
    }),
  addMember: (id: number, payload: { user_id: number; role?: string }) =>
    apiClient.post<{ data: BoardDetailDto; message?: string }>(`/office/boards/${id}/members/`, payload),
  removeMember: (id: number, userId: number) =>
    apiClient.post<{ data: BoardDetailDto; message?: string }>(`/office/boards/${id}/members/`, {
      remove: true,
      user_id: userId,
    }),
  addColumn: (id: number, payload: { name: string; is_done?: boolean }) =>
    apiClient.post<{ data: BoardDetailDto; message?: string }>(`/office/boards/${id}/columns/`, payload),
  updateColumn: (id: number, columnId: number, payload: { name?: string; is_done?: boolean }) =>
    apiClient.patch<{ data: BoardDetailDto; message?: string }>(
      `/office/boards/${id}/columns/${columnId}/`,
      payload,
    ),
  reorderColumns: (id: number, order: number[]) =>
    apiClient.post<{ data: BoardDetailDto; message?: string }>(`/office/boards/${id}/columns/reorder/`, {
      order,
    }),
  deleteColumn: (id: number, columnId: number) =>
    apiClient.delete<{ data: BoardDetailDto; message?: string }>(`/office/boards/${id}/columns/${columnId}/`),
  createCard: (id: number, payload: Record<string, unknown>) =>
    apiClient.post<{ data: CardDetailDto; message?: string }>(`/office/boards/${id}/cards/`, payload),
  getCard: (id: number) => apiClient.get<{ data: CardDetailDto }>(`/office/cards/${id}/`),
  updateCard: (id: number, payload: Record<string, unknown>) =>
    apiClient.patch<{ data: CardDetailDto; message?: string }>(`/office/cards/${id}/`, payload),
  deleteCard: (id: number) => apiClient.delete<{ message?: string }>(`/office/cards/${id}/`),
  moveCard: (id: number, payload: { column_id: number; position: number }) =>
    apiClient.post<{ data: CardDetailDto; message?: string }>(`/office/cards/${id}/move/`, payload),
  addComment: (id: number, body: string) =>
    apiClient.post<{ data: CardDetailDto; message?: string }>(`/office/cards/${id}/comments/`, { body }),
  startTimer: (id: number) =>
    apiClient.post<{ data: CardDetailDto; message?: string }>(`/office/cards/${id}/time/start/`, {}),
  stopTimer: (id: number) =>
    apiClient.post<{ data: CardDetailDto; message?: string }>(`/office/cards/${id}/time/stop/`, {}),
  logTime: (id: number, payload: { minutes: number; note?: string; spent_on?: string }) =>
    apiClient.post<{ data: CardDetailDto; message?: string }>(`/office/cards/${id}/time/`, payload),
  deleteTime: (entryId: number) => apiClient.delete(`/office/time/${entryId}/`),
  myTasks: () => apiClient.get<{ data: BoardCardDto[] }>('/office/boards/my-tasks/'),
  report: (params?: { board?: number; from?: string; to?: string }) =>
    apiClient.get<{ data: BoardTimeReportDto }>('/office/boards/report/', { params }),
}
