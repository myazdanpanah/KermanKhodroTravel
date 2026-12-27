/**
 * Office API client — correspondence, workbench and business links.
 */

import apiClient from './client';

export interface OfficeMetaUser {
  id: number;
  name: string;
  username: string;
  role: string;
  position_title?: string;
  hierarchy_group?: string;
  hierarchy_label?: string;
  hierarchy_rank?: number;
  is_senior_manager?: boolean;
  email: string;
  division: number | null;
  division_name: string;
  team_name: string;
}
export interface OfficeMetaUserGroup {
  key: string;
  label: string;
  users: OfficeMetaUser[];
}
export interface OfficeMetaTeam { id: number; name: string; division: string }
export interface OfficeMetaDivision { id: number; name: string }
export interface OfficeOption { value: string; label: string }

export interface OfficeTag {
  id: number;
  name: string;
  category: 'general' | 'circular';
  color: string;
  created_at?: string;
}

export interface OfficeReminder {
  id: number;
  title: string;
  description: string;
  remind_at: string;
  remind_at_jalali: string;
  status: 'pending' | 'triggered' | 'done';
  created_by: number;
  created_by_name: string;
  target_user: number | null;
  target_user_name: string;
  linked_entity_type: '' | 'correspondence' | 'invoice' | 'payment' | 'lead' | 'opportunity' | 'activity' | 'orbit_message';
  linked_entity_id: string;
  linked_label: string;
  triggered_at: string | null;
  created_at: string;
}

export interface ReminderCandidate {
  id: string;
  label: string;
}

export interface LetterTemplate {
  id: number;
  title: string;
  template_type: string;
  template_type_display?: string;
  subject_template: string;
  body_template: string;
  is_default: boolean;
  created_at?: string;
}

export interface LetterheadConfig {
  number_top_mm?: number;
  number_left_mm?: number;
  date_top_mm?: number;
  date_left_mm?: number;
  attachment_top_mm?: number;
  attachment_left_mm?: number;
  body_margin_top_mm?: number;
  body_margin_bottom_mm?: number;
  body_margin_side_mm?: number;
  font_family?: string;
  font_size_pt?: number;
  line_height?: number;
  show_header_banner?: boolean;
  show_footer_banner?: boolean;
  elements?: LetterDesignElement[];
}

export interface LetterDesignElement {
  id: string;
  type: 'bismillah' | 'header_info' | 'reg_number' | 'letter_date' | 'attachments' | 'line' | 'rect' | 'subject' | 'body' | 'signatory' | 'stamp_signature' | 'footer_info' | 'text';
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  show: boolean;
  fontSize?: number;
  bold?: boolean;
  align?: 'right' | 'center' | 'left' | 'justify';
  color?: string;
  bg?: string;
  lineHeight?: number;
  thickness?: number;
  text?: string;
}

export interface HotelReservationPassenger {
  honorific: 'آقای' | 'خانم';
  name: string;
  national_id: string;
}

export interface HotelReservationServices {
  accommodation?: boolean;
  breakfast?: boolean;
  lunch?: boolean;
  dinner?: boolean;
  vip?: boolean;
}

export interface HotelReservationRooms {
  single: number;
  double: number;
  suite: number;
}

export interface HotelReservationData {
  hotel_name: string;
  check_in_gregorian: string;
  check_in_jalali: string;
  check_out_gregorian: string;
  check_out_jalali: string;
  nights: number;
  rooms: HotelReservationRooms;
  passengers: HotelReservationPassenger[];
  services: HotelReservationServices;
  remarks: string;
  contact_phone: string;
}

export interface LetterExtraData {
  hotel_reservation?: HotelReservationData;
  [key: string]: unknown;
}

export interface LetterPrintData {
  letter: {
    id: number;
    subject: string;
    body: string;
    extra_data?: LetterExtraData;
    is_debt_letter?: boolean;
    registration_number: string;
    registration_number_persian: string;
    letter_date_jalali: string;
    letter_date_persian: string;
    correspondence_type: string;
    correspondence_type_display: string;
    confidentiality: string;
    confidentiality_display: string;
    priority: string;
    priority_display: string;
    sender_name: string;
    sender_organization: string;
    primary_recipient: string;
    cc_recipients: string[];
    attachments_count: number;
    attachments_count_persian: string;
  };
  company: {
    name: string;
    national_id: string;
    economic_code: string;
    registration_number: string;
    address: string;
    postal_code: string;
    phone: string;
    manager_name: string;
    manager_position: string;
    logo_data_uri: string;
    signature_data_uri: string;
    stamp_data_uri: string;
    reservation_stamp_data_uri?: string;
    letterhead_data_uri: string;
    letterhead_config: LetterheadConfig;
  };
  signatories?: Array<{
    key: string;
    title: string;
    name: string;
    position: string;
    user_id?: number | null;
    signature_data_uri?: string;
    is_finance_manager?: boolean;
  }>;
}

export interface OfficeCustomerOption {
  id: string;
  code: string;
  name: string;
  source: 'payer' | 'customer';
}

export interface OfficeUserSignature {
  user_id: number;
  name: string;
  username: string;
  role: string;
  department: string;
  is_finance_manager: boolean;
  has_signature: boolean;
  signature_data_uri: string;
}

export interface OfficeMeta {
  secretariats: { id: number; name: string; code: string; is_active: boolean }[];
  users: OfficeMetaUser[];
  user_groups?: OfficeMetaUserGroup[];
  counterparty_organizations?: string[];
  /** Suppliers plus the custom names the secretariat allows. */
  organizations?: string[];
  customers?: OfficeCustomerOption[];
  teams: OfficeMetaTeam[];
  divisions: OfficeMetaDivision[];
  types: OfficeOption[];
  statuses: OfficeOption[];
  priorities: OfficeOption[];
  confidentialities: OfficeOption[];
  tags?: OfficeTag[];
  capabilities: {
    privileged: boolean;
    is_board_or_shareholder?: boolean;
    is_sales?: boolean;
    can_use_hotel_reservation_form?: boolean;
    view_financials: boolean;
    can_manage_circulars?: boolean;
    can_view_operational_docs?: boolean;
    can_manage_operational_docs?: boolean;
    register_secretariat_ids: number[];
  };
}

export interface BusinessRecordDto {
  entity_type: string;
  source_record_id: string;
  display: Record<string, string | number | null>;
  links: Record<string, string>;
  meta: { read_at: string; is_cached: boolean };
}

export interface BusinessLink {
  id: number;
  entity_type: string;
  source_record_id: string;
  relationship_type: string;
  label: string;
  state: 'ok' | 'unavailable';
  error?: string;
  record?: BusinessRecordDto;
}

export interface Attachment {
  id: number;
  original_name: string;
  content_type: string;
  size_bytes: number;
  uploaded_by: number | null;
  uploaded_by_name: string;
  created_at: string;
}

export interface Letter {
  id: number;
  registration_number: string | null;
  registration_status: string;
  correspondence_type: string;
  tags?: OfficeTag[];
  subject: string;
  priority: string;
  confidentiality: string;
  current_status: string;
  due_at: string | null;
  created_at: string;
  updated_at: string;
  secretariat: number | null;
  secretariat_name: string;
  owner: number | null;
  owner_name: string;
  sender_display: string;
  archived_at: string | null;
  letter_date_jalali: string;
  body?: string;
  extra_data?: LetterExtraData;
  sender_type?: string;
  sender_user?: number | null;
  sender_name?: string;
  sender_organization?: string;
  sender_email?: string;
  letter_date?: string | null;
  received_at?: string | null;
  registered_at?: string | null;
  registered_by?: number | null;
  registered_by_name?: string;
  parent_correspondence?: number | null;
  parent_subject?: string;
  replies?: { id: number; subject: string; body: string; sender_display: string; created_at: string; correspondence_type: string }[];
  recipients?: {
    id: number; recipient_type: string; recipient_user: number | null; user_name: string;
    recipient_team: number | null; team_name: string; recipient_division: number | null;
    division_name: string; external_name: string; delivery_type: string; delivery_status: string;
  }[];
  routes?: {
    id: number; from_user_name: string; to_user_name: string; to_user?: number | null; route_type: string;
    instruction: string; assigned_at: string; due_at: string | null; route_status: string;
    accepted_at?: string | null; completed_at?: string | null;
  }[];
  comments?: { id: number; author_name: string; body: string; created_at: string }[];
  actions?: { id: number; actor_name: string; action: string; note: string; created_at: string }[];
  business_links?: BusinessLink[];
  attachments?: Attachment[];
  can_edit?: boolean;
  can_delete?: boolean;
}

export interface SecretariatInfo {
  id: number;
  name: string;
  code: string;
  is_active: boolean;
  number_pattern?: string;
  sequence_padding?: number;
  persian_digits?: boolean;
  type_letters?: Partial<Record<'incoming' | 'outgoing' | 'internal' | 'contract' | 'circular' | 'operational_doc', string>>;
  members: { id: number; user: number; user_name: string; can_register: boolean; is_manager?: boolean }[];
}

export interface ContractRecord {
  id: number;
  title: string;
  contract_number: string;
  counterparty: string;
  amount: string | null;
  currency: 'IRR' | 'IRT' | 'USD' | 'EUR';
  start_date_jalali: string;
  end_date_jalali: string;
  description: string;
  secretariat: number | null;
  secretariat_name: string;
  letter_id: number | null;
  letter_number: string;
  registration_status: string;
  created_at: string;
}

export interface WorkbenchSummary {
  buckets: Record<string, number>;
  types: Record<'incoming' | 'outgoing' | 'internal', number>;
  unread: number;
  total: number;
  generated_at: string;
}

export interface TimelineEvent {
  kind: string;
  action: string;
  actor: string;
  note: string;
  operation?: string;
  route_type?: string;
  from_user?: string;
  to_user?: string;
  metadata: Record<string, unknown>;
  at: string;
}


// ── مرخصی و ماموریت (با گردش تأیید چندمرحله‌ای) ────────────────────────────
export type StaffRequestType = 'leave' | 'mission';
export type StaffRequestMode = 'daily' | 'hourly';
export type StaffRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface OfficeStaffApproval {
  id: number;
  step: number;
  role: 'team_lead' | 'division_manager' | 'office_manager';
  role_display: string;
  approver: number | null;
  approver_name: string;
  status: 'pending' | 'approved' | 'rejected';
  status_display: string;
  note: string;
  acted_at: string | null;
}

export interface OfficeStaffRequest {
  id: number;
  request_type: StaffRequestType;
  request_type_display: string;
  mode: StaffRequestMode;
  mode_display: string;
  requester: number;
  requester_name: string;
  requester_division: string;
  requester_team: string;
  start_date: string;
  end_date: string;
  start_time: string | null;
  end_time: string | null;
  days: number;
  hours: number;
  reason: string;
  mission_description: string;
  mission_location: string;
  transport: string;
  transport_display: string;
  status: StaffRequestStatus;
  status_display: string;
  current_step_display: string;
  current_approver_name: string;
  is_current_approver: boolean;
  can_cancel: boolean;
  approvals: OfficeStaffApproval[];
  registered_at: string | null;
  registered_by_name: string;
  created_at: string;
}

export interface StaffRequestMeta {
  request_types: OfficeOption[];
  modes: OfficeOption[];
  transports: OfficeOption[];
  team_manager: string;
  division_manager: string;
  office_managers: string[];
  is_office_manager: boolean;
  can_view_all: boolean;
}

export interface StaffRequestPayload {
  request_type: StaffRequestType;
  mode: StaffRequestMode;
  start_date: string;
  end_date: string;
  start_time?: string | null;
  end_time?: string | null;
  reason?: string;
  mission_description?: string;
  mission_location?: string;
  transport?: string;
}

export const officeApi = {
  getMeta: () => apiClient.get<{ data: OfficeMeta }>('/office/meta/'),
  getWorkbench: () => apiClient.get<{ data: WorkbenchSummary }>('/office/workbench/'),
  getContracts: (q?: string) =>
    apiClient.get<{ data: ContractRecord[] }>('/office/contracts/', { params: q ? { q } : undefined }),
  createContract: (payload: Record<string, unknown>) =>
    apiClient.post<{ data: ContractRecord; message?: string }>('/office/contracts/', payload),
  getContract: (id: number) => apiClient.get<{ data: ContractRecord }>(`/office/contracts/${id}/`),
  getWorkbenchList: (bucket: string, organization?: string) =>
    apiClient.get<{ data: Letter[] }>('/office/workbench/list/', {
      params: organization ? { bucket, organization } : { bucket },
    }),
  getLetters: (params?: Record<string, string>) =>
    apiClient.get<{ data: Letter[] }>('/office/correspondence/', { params }),
  createLetter: (payload: Record<string, unknown>) =>
    apiClient.post<{ data: Letter }>('/office/correspondence/', payload),
  getLetter: (id: number) => apiClient.get<{ data: Letter }>(`/office/correspondence/${id}/`),
  updateLetter: (id: number, payload: Record<string, unknown>) =>
    apiClient.patch<{ data: Letter }>(`/office/correspondence/${id}/`, payload),
  setLetterTags: (id: number, payload: { tag_ids?: number[]; tag_names?: string[] }) =>
    apiClient.put<{ data: OfficeTag[] }>(`/office/correspondence/${id}/tags/`, payload),
  listTags: (category?: 'general' | 'circular') =>
    apiClient.get<{ data: OfficeTag[] }>('/office/tags/', { params: category ? { category } : undefined }),
  createTag: (payload: { name: string; category?: 'general' | 'circular'; color?: string }) =>
    apiClient.post<{ data: OfficeTag }>('/office/tags/', payload),
  deleteTag: (id: number) => apiClient.delete(`/office/tags/${id}/`),
  listReminders: (status?: string) =>
    apiClient.get<{ data: OfficeReminder[] }>('/office/reminders/', { params: status ? { status } : undefined }),
  createReminder: (payload: Record<string, unknown>) =>
    apiClient.post<{ data: OfficeReminder; message?: string }>('/office/reminders/', payload),
  updateReminder: (id: number, payload: Record<string, unknown>) =>
    apiClient.patch<{ data: OfficeReminder }>(`/office/reminders/${id}/`, payload),
  deleteReminder: (id: number) => apiClient.delete(`/office/reminders/${id}/`),
  getReminderCandidates: (type: string, q?: string) =>
    apiClient.get<{ data: ReminderCandidate[] }>('/office/reminders/candidates/', { params: { type, q } }),
  registerLetter: (id: number) =>
    apiClient.post<{ data: Letter }>(`/office/correspondence/${id}/register/`, {}),
  deleteLetter: (id: number) =>
    apiClient.delete<{ data: { registration_number: string }; message?: string }>(
      `/office/correspondence/${id}/delete/`,
    ),
  referLetter: (id: number, payload: Record<string, unknown>) =>
    apiClient.post<{ data: Letter }>(`/office/correspondence/${id}/refer/`, payload),
  replyLetter: (id: number, payload: { body: string; subject?: string }) =>
    apiClient.post<{ data: Letter }>(`/office/correspondence/${id}/reply/`, payload),
  respondRoute: (id: number, routeId: number, action: 'accept' | 'complete') =>
    apiClient.post<{ data: Letter }>(`/office/correspondence/${id}/routes/${routeId}/respond/`, { action }),
  archiveLetter: (id: number) =>
    apiClient.post<{ data: Letter }>(`/office/correspondence/${id}/archive/`, {}),
  uploadAttachment: (id: number, form: FormData, onProgress?: (percent: number) => void) =>
    apiClient.post<{ data: Attachment }>(`/office/correspondence/${id}/attachments/`, form, {
      onUploadProgress: (event) => {
        if (!onProgress) return
        const total = event.total || 0
        onProgress(total > 0 ? Math.min(99, Math.round((event.loaded * 100) / total)) : 0)
      },
    }),
  deleteAttachment: (id: number, attachmentId: number) =>
    apiClient.delete(`/office/correspondence/${id}/attachments/${attachmentId}/`),
  downloadAttachment: (id: number, attachmentId: number) =>
    apiClient.get<Blob>(`/office/correspondence/${id}/attachments/${attachmentId}/download/`, {
      responseType: 'blob',
    }),
  addComment: (id: number, body: string) =>
    apiClient.post(`/office/correspondence/${id}/comments/`, { body }),
  getTimeline: (id: number) =>
    apiClient.get<{ data: TimelineEvent[] }>(`/office/correspondence/${id}/timeline/`),
  addBusinessLink: (id: number, payload: Record<string, unknown>) =>
    apiClient.post<{ data: BusinessLink[] }>(`/office/correspondence/${id}/business-links/`, payload),
  deleteBusinessLink: (id: number, linkId: number) =>
    apiClient.delete(`/office/correspondence/${id}/business-links/${linkId}/`),
  searchBusiness: (entityType: string, q: string) =>
    apiClient.get<{ data: { id: string; label: string; sublabel: string }[] }>(
      '/office/integrations/business/search/',
      { params: { entity_type: entityType, q } },
    ),
  getTemplates: (type?: string) =>
    apiClient.get<{ data: LetterTemplate[] }>('/office/templates/', { params: type ? { type } : undefined }),
  createTemplate: (payload: { title: string; template_type?: string; subject_template?: string; body_template?: string }) =>
    apiClient.post<{ data: LetterTemplate }>('/office/templates/', payload),
  updateTemplate: (id: number, payload: Partial<LetterTemplate>) =>
    apiClient.put<{ data: LetterTemplate }>(`/office/templates/${id}/`, payload),
  deleteTemplate: (id: number) => apiClient.delete(`/office/templates/${id}/`),
  getPrintData: (id: number) =>
    apiClient.get<{ data: LetterPrintData }>(`/office/correspondence/${id}/print-data/`),
  exportPdf: (id: number, payload: Record<string, unknown>) =>
    apiClient.post<Blob>(`/office/correspondence/${id}/pdf/`, payload, {
      responseType: 'blob',
    }),
  exportDocx: (id: number, payload: Record<string, unknown>) =>
    apiClient.post<Blob>(`/office/correspondence/${id}/docx/`, payload, {
      responseType: 'blob',
    }),
  saveLetterheadDesign: (payload: LetterheadConfig) =>
    apiClient.put<{ data: LetterheadConfig }>('/office/letterhead-design/', payload),
  resetLetterheadDesign: () =>
    apiClient.post<{ data: LetterheadConfig }>('/office/letterhead-design/reset/', {}),
  getIntegrationHealth: () => apiClient.get('/office/integrations/business/health/'),
  getSecretariats: () => apiClient.get<{ data: SecretariatInfo[] }>('/office/secretariats/'),
  createSecretariat: (payload: { name: string; code: string }) =>
    apiClient.post<{ data: SecretariatInfo }>('/office/secretariats/', payload),
  updateSecretariat: (id: number, payload: {
    number_pattern: string;
    sequence_padding: number;
    persian_digits: boolean;
    type_letters: Record<string, string>;
  }) => apiClient.patch<{ data: SecretariatInfo }>(`/office/secretariats/${id}/`, payload),
  addSecretariatMember: (id: number, payload: { user_id: number; can_register: boolean; is_manager?: boolean }) =>
    apiClient.post(`/office/secretariats/${id}/members/`, payload),
  updateSecretariatMember: (id: number, payload: { member_id: number; can_register?: boolean; is_manager?: boolean }) =>
    apiClient.patch(`/office/secretariats/${id}/members/`, payload),
  removeSecretariatMember: (id: number, memberId: number) =>
    apiClient.delete(`/office/secretariats/${id}/members/`, { data: { member_id: memberId } }),
  getUserSignatures: (letterId?: number) =>
    apiClient.get<{ data: OfficeUserSignature[] }>('/office/signatures/', {
      params: letterId ? { letter_id: letterId } : undefined,
    }),
  uploadUserSignature: (userId: number, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return apiClient.post<{ data: { user_id: number; has_signature: boolean; signature_data_uri: string }; message?: string }>(
      `/office/users/${userId}/signature/`,
      form,
    );
  },
  deleteUserSignature: (userId: number) =>
    apiClient.delete(`/office/users/${userId}/signature/`),
  // مرخصی و ماموریت
  getStaffRequestMeta: () => apiClient.get<{ data: StaffRequestMeta }>('/office/staff-requests/meta/'),
  listStaffRequests: (params?: { type?: StaffRequestType; status?: string; scope?: string }) =>
    apiClient.get<{ data: OfficeStaffRequest[] }>('/office/staff-requests/', { params }),
  createStaffRequest: (payload: StaffRequestPayload) =>
    apiClient.post<{ data: OfficeStaffRequest; message?: string }>('/office/staff-requests/', payload),
  approveStaffRequest: (id: number, note = '') =>
    apiClient.post<{ data: OfficeStaffRequest; message?: string }>(`/office/staff-requests/${id}/approve/`, { note }),
  rejectStaffRequest: (id: number, note: string) =>
    apiClient.post<{ data: OfficeStaffRequest; message?: string }>(`/office/staff-requests/${id}/reject/`, { note }),
  cancelStaffRequest: (id: number) =>
    apiClient.post<{ data: OfficeStaffRequest; message?: string }>(`/office/staff-requests/${id}/cancel/`, {}),
};
