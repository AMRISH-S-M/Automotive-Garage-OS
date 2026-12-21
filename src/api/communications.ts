import { getAuthToken } from './client'

export type EmailCategory = 'feedback' | 'reminder' | 'bill' | 'custom'

export interface SendCustomerEmailPayload {
  to: string
  subject: string
  body: string
  category: EmailCategory
  customer_id?: string
  work_order_id?: string
  branch_id?: string
}

export interface SendCustomerEmailResponse {
  id: string
  status: string
  to: string
  subject: string
  category: EmailCategory
  sent_by: string
  role_key: string
}

export interface EmailLogEntry {
  id: string
  created_at: string | null
  actor_user_id: string | null
  branch_id: string | null
  metadata: {
    to?: string
    subject?: string
    category?: string
    customer_id?: string | null
    work_order_id?: string | null
    resend_id?: string
    role_key?: string
  }
}

function authJsonHeaders(): Record<string, string> {
  const token = getAuthToken()
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }
}

export async function sendCustomerEmail(
  payload: SendCustomerEmailPayload,
): Promise<SendCustomerEmailResponse> {
  const res = await fetch('/api/communications/email', {
    method: 'POST',
    headers: authJsonHeaders(),
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.detail || `Failed to send email (${res.status})`)
  }
  return res.json()
}

export async function fetchEmailLogs(limit = 25): Promise<EmailLogEntry[]> {
  const res = await fetch(`/api/communications/email/logs?limit=${limit}`, {
    headers: authJsonHeaders(),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.detail || `Failed to load email logs (${res.status})`)
  }
  return res.json()
}
