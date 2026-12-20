/** API client for the Office calendar and meetings. */
import apiClient from './client'

export type CalendarEventType = 'meeting' | 'reminder' | 'event'
export type CalendarRecurrence = 'none' | 'daily' | 'weekly' | 'monthly'
export type CalendarResponse = 'pending' | 'accepted' | 'declined' | 'tentative'

export interface CalendarAttendee {
  id: number
  user_id: number | null
  name: string
  email: string
  is_guest: boolean
  is_organizer: boolean
  response: CalendarResponse
  response_display: string
  responded_at: string | null
}

export interface CalendarEventItem {
  id: number
  event_id: number
  occurrence_date: string
  starts_at: string
  ends_at: string
  all_day: boolean
  title: string
  description: string
  event_type: CalendarEventType
  event_type_display: string
  location: string
  status: 'active' | 'cancelled'
  recurrence: CalendarRecurrence
  recurrence_display: string
  recurrence_until: string | null
  organizer: string
  created_by: number | null
  my_response: CalendarResponse | null
  my_attendee_id: number | null
  can_manage: boolean
  attendees: CalendarAttendee[]
  has_minutes: boolean
  is_recurring: boolean
  email_delivery?: EmailDeliveryResult[]
}

export interface EmailDeliveryResult {
  email: string
  kind: string
  event_id: number | null
  status: 'sent' | 'skipped' | 'failed'
  error: string
}

export interface CalendarGuestInput {
  name: string
  email: string
}

export interface CalendarEventPayload {
  title: string
  description?: string
  event_type: CalendarEventType
  starts_at: string
  ends_at: string
  all_day?: boolean
  location?: string
  recurrence?: CalendarRecurrence
  recurrence_until?: string | null
  attendee_ids?: number[]
  guests?: CalendarGuestInput[]
  force?: boolean
}

export interface CalendarMetaUser {
  id: number
  name: string
  role: string
  division: number | null
  division_name: string
  team_name: string
  email: string
}

export interface CalendarBoardOption {
  id: number
  name: string
  columns: { id: number; name: string }[]
}

export interface CalendarMeta {
  users: CalendarMetaUser[]
  event_types: { value: string; label: string }[]
  recurrences: { value: string; label: string }[]
  responses: { value: string; label: string }[]
  boards: CalendarBoardOption[]
}

export interface MeetingDecisionDto {
  id: number
  title: string
  description: string
  assignee_id: number | null
  assignee_name: string
  due_date: string | null
  due_date_jalali: string
  board_card: {
    id: number
    title: string
    board_id: number
    board_name: string
    column_id: number
    column_name: string
  } | null
  created_at: string
}

export interface MeetingMinutesDto {
  event_id: number
  agenda: string
  minutes: string
  updated_at: string
  can_edit: boolean
  decisions: MeetingDecisionDto[]
}

export interface MeetingDecisionPayload {
  title?: string
  description?: string
  assignee_id?: number | null
  due_date?: string | null
  due_date_jalali?: string
}

export interface CalendarConflict {
  event_id: number
  title: string
  starts_at: string
  ends_at: string
  user_ids: number[]
}

const base = '/office/calendar'

export const calendarApi = {
  meta: () => apiClient.get<{ data: CalendarMeta }>(`${base}/meta/`),
  events: (from: string, to: string, type?: string) =>
    apiClient.get<{ data: CalendarEventItem[] }>(`${base}/events/`, {
      params: { from, to, ...(type ? { type } : {}) },
    }),
  event: (id: number) => apiClient.get<{ data: CalendarEventItem }>(`${base}/events/${id}/`),
  createEvent: (payload: CalendarEventPayload) =>
    apiClient.post<{ data: CalendarEventItem; message?: string }>(`${base}/events/`, payload),
  updateEvent: (id: number, payload: Partial<CalendarEventPayload>) =>
    apiClient.patch<{ data: CalendarEventItem; message?: string }>(`${base}/events/${id}/`, payload),
  deleteEvent: (id: number) =>
    apiClient.delete<{ data: { email_delivery?: EmailDeliveryResult[] }; message?: string }>(
      `${base}/events/${id}/`,
    ),
  respond: (id: number, response: CalendarResponse) =>
    apiClient.post<{ data: CalendarAttendee; message?: string }>(`${base}/events/${id}/respond/`, { response }),
  cancelOccurrence: (id: number, occurrenceDate: string) =>
    apiClient.post(`${base}/events/${id}/cancel-occurrence/`, { occurrence_date: occurrenceDate }),
  minutes: (eventId: number) =>
    apiClient.get<{ data: MeetingMinutesDto }>(`${base}/events/${eventId}/minutes/`),
  saveMinutes: (eventId: number, payload: { agenda?: string; minutes?: string }) =>
    apiClient.put<{ data: MeetingMinutesDto; message?: string }>(
      `${base}/events/${eventId}/minutes/`,
      payload,
    ),
  createDecision: (eventId: number, payload: MeetingDecisionPayload) =>
    apiClient.post<{ data: MeetingDecisionDto; message?: string }>(
      `${base}/events/${eventId}/decisions/`,
      payload,
    ),
  updateDecision: (id: number, payload: MeetingDecisionPayload) =>
    apiClient.patch<{ data: MeetingDecisionDto; message?: string }>(`${base}/decisions/${id}/`, payload),
  deleteDecision: (id: number) => apiClient.delete(`${base}/decisions/${id}/`),
  decisionToTask: (id: number, payload: { board_id: number; column_id?: number }) =>
    apiClient.post<{ data: MeetingDecisionDto; message?: string }>(
      `${base}/decisions/${id}/to-task/`,
      payload,
    ),
}
