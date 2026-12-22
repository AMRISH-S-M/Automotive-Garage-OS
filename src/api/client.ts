export type WorkspaceSnapshot = Record<string, unknown>

export interface AuthUser {
  id: string
  email: string
  fullName: string
  roleKey: string
  isActive: boolean
  branchIds: string[]
  permissions: string[]
}

const API_BASE = '/api'
const TOKEN_KEY = 'garage_os_token'

export function getAuthToken(): string | null {
  try {
    return window.sessionStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (token) window.sessionStorage.setItem(TOKEN_KEY, token)
    else window.sessionStorage.removeItem(TOKEN_KEY)
  } catch {
    // ignore storage errors
  }
}

function authHeaders(): Record<string, string> {
  const token = getAuthToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export async function checkBackendHealth(): Promise<{ ok: boolean; branches?: number }> {
  try {
    const res = await fetch(`${API_BASE}/health`)
    if (!res.ok) return { ok: false }
    const data = await res.json()
    return { ok: data.status === 'ok', branches: data.branches }
  } catch {
    return { ok: false }
  }
}

export async function loginWithPassword(
  email: string,
  password: string,
  roleKey: string,
): Promise<{ user?: AuthUser; token?: string; error?: string }> {
  try {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, role_key: roleKey }),
    })
    const data = await res.json()
    if (!res.ok) return { error: data.detail || 'Sign in failed' }
    if(data.user?.roleKey!==roleKey) return {error:'This account belongs to another role.'}
    return { user: data.user as AuthUser, token:data.accessToken }
  } catch {
    return { error: 'Backend server unreachable' }
  }
}

export async function registerCustomerAccount(
  fullName: string,
  email: string,
  password: string,
  branchId = 'BR-01',
): Promise<{ user?: AuthUser; token?: string; error?: string }> {
  try {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ full_name: fullName, email, password, branch_id: branchId }),
    })
    const data = await res.json()
    if (!res.ok) return { error: data.detail || 'Registration failed' }
    return { user: data.user as AuthUser, token:data.accessToken }
  } catch {
    return { error: 'Backend server unreachable' }
  }
}

export async function createWorkshopJobApi(payload: {
  branch_id: string
  division?: string
  service: string
  customer: string
  vehicle: string
  reg: string
  complaint?: string
  advisor?: string
}): Promise<{ id?: string; error?: string }> {
  try {
    const res = await fetch(`${API_BASE}/workshop/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ division: 'repair', complaint: '', advisor: '', ...payload }),
    })
    const data = await res.json()
    if (!res.ok) return { error: data.detail || 'Could not sync job card' }
    return { id: String(data.id) }
  } catch {
    return { error: 'Backend unreachable' }
  }
}

export async function fetchCurrentUser(): Promise<AuthUser | null> {
  const token = getAuthToken()
  if (!token) return null
  try {
    const res = await fetch(`${API_BASE}/auth/me`, { headers: authHeaders() })
    if (!res.ok) {
      setAuthToken(null)
      return null
    }
    return (await res.json()) as AuthUser
  } catch {
    return null
  }
}

export async function loadPersistedState(token=getAuthToken()): Promise<WorkspaceSnapshot | null> {
  try {
    const res = await fetch(`${API_BASE}/state`, { headers: {Authorization:'Bearer '+token} })
    if (!res.ok) throw new Error('Unable to load workspace')
    const data = await res.json()
    return (data?.payload as WorkspaceSnapshot | null) ?? null
  } catch {
    throw new Error('Unable to load workspace')
  }
}

export async function savePersistedState(payload: WorkspaceSnapshot,token=getAuthToken()): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ payload }),
    })
    return res.ok
  } catch {
    return false
  }
}

export async function searchVehicles(query: string): Promise<Record<string, unknown>[]> {
  try {
    const res = await fetch(`${API_BASE}/vehicles/search?q=${encodeURIComponent(query)}`, {
      headers: authHeaders(),
    })
    if (!res.ok) return []
    return (await res.json()) as Record<string, unknown>[]
  } catch {
    return []
  }
}

export async function fetchVehiclePassport(vehicleId: string): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(`${API_BASE}/vehicles/${encodeURIComponent(vehicleId)}/passport`, {
      headers: authHeaders(),
    })
    if (!res.ok) return null
    return (await res.json()) as Record<string, unknown>
  } catch {
    return null
  }
}

export async function fetchServiceBays(): Promise<Record<string, unknown>[]> {
  try {
    const res = await fetch(`${API_BASE}/workshop/bays`, { headers: authHeaders() })
    if (!res.ok) return []
    return (await res.json()) as Record<string, unknown>[]
  } catch {
    return []
  }
}

export async function fetchInventoryParts(lowStockOnly = false): Promise<Record<string, unknown>[]> {
  try {
    const res = await fetch(`${API_BASE}/inventory/parts?low_stock_only=${lowStockOnly}`, {
      headers: authHeaders(),
    })
    if (!res.ok) return []
    return (await res.json()) as Record<string, unknown>[]
  } catch {
    return []
  }
}

export async function fetchFinancePnl(branchId?: string): Promise<Record<string, number> | null> {
  try {
    const q = branchId && branchId !== 'all' ? `?branch_id=${encodeURIComponent(branchId)}` : ''
    const res = await fetch(`${API_BASE}/finance/pnl${q}`, { headers: authHeaders() })
    if (!res.ok) return null
    return (await res.json()) as Record<string, number>
  } catch {
    return null
  }
}

export async function fetchWashQueue(branchId?: string): Promise<Record<string, unknown>[]> {
  try {
    const q = branchId && branchId !== 'all' ? `?branch_id=${encodeURIComponent(branchId)}` : ''
    const res = await fetch(`${API_BASE}/wash/queue${q}`, { headers: authHeaders() })
    if (!res.ok) return []
    return (await res.json()) as Record<string, unknown>[]
  } catch {
    return []
  }
}

export async function fetchWorkforceProductivity(branchId?: string): Promise<Record<string, unknown>[]> {
  try {
    const q = branchId && branchId !== 'all' ? `?branch_id=${encodeURIComponent(branchId)}` : ''
    const res = await fetch(`${API_BASE}/workforce/productivity${q}`, { headers: authHeaders() })
    if (!res.ok) return []
    return (await res.json()) as Record<string, unknown>[]
  } catch {
    return []
  }
}

export async function fetchInsuranceClaims(branchId?: string): Promise<Record<string, unknown>[]> {
  try {
    const q = branchId && branchId !== 'all' ? `?branch_id=${encodeURIComponent(branchId)}` : ''
    const res = await fetch(`${API_BASE}/insurance/claims${q}`, { headers: authHeaders() })
    if (!res.ok) return []
    return (await res.json()) as Record<string, unknown>[]
  } catch {
    return []
  }
}

export async function fetchSupplierPerformance(): Promise<Record<string, unknown>[]> {
  try {
    const res = await fetch(`${API_BASE}/suppliers/performance`, { headers: authHeaders() })
    if (!res.ok) return []
    return (await res.json()) as Record<string, unknown>[]
  } catch {
    return []
  }
}

export async function fetchRetentionSegments(): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(`${API_BASE}/retention/segments`, { headers: authHeaders() })
    if (!res.ok) return null
    return (await res.json()) as Record<string, unknown>
  } catch {
    return null
  }
}

export async function fetchControlTower(branchId?: string): Promise<Record<string, unknown> | null> {
  try {
    const q = branchId && branchId !== 'all' ? `?branch_id=${encodeURIComponent(branchId)}` : ''
    const res = await fetch(`${API_BASE}/intelligence/control-tower${q}`, { headers: authHeaders() })
    if (!res.ok) return null
    return (await res.json()) as Record<string, unknown>
  } catch {
    return null
  }
}

export async function fetchCameras(branchId?: string): Promise<Record<string, unknown>[]> {
  try {
    const q = branchId && branchId !== 'all' ? `?branch_id=${encodeURIComponent(branchId)}` : ''
    const res = await fetch(`${API_BASE}/cctv/cameras${q}`, { headers: authHeaders() })
    if (!res.ok) return []
    return (await res.json()) as Record<string, unknown>[]
  } catch {
    return []
  }
}

export async function fetchDigitalTwinFleet(): Promise<Record<string, unknown>[]> {
  try {
    const res = await fetch(`${API_BASE}/digital-twin`, {
      headers: authHeaders(),
    })
    if (!res.ok) return []
    return (await res.json()) as Record<string, unknown>[]
  } catch {
    return []
  }
}

export async function fetchDigitalTwin(branchId: string): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(`${API_BASE}/digital-twin/${encodeURIComponent(branchId)}`, {
      headers: authHeaders(),
    })
    if (!res.ok) return null
    return (await res.json()) as Record<string, unknown>
  } catch {
    return null
  }
}

export async function triggerAnprEvent(
  cameraId: string,
  detectedPlate: string,
  confidence = 0.96,
): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(`${API_BASE}/cctv/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        camera_id: cameraId,
        event_type: 'ANPR_DETECTED',
        detected_plate: detectedPlate,
        confidence,
      }),
    })
    if (!res.ok) return null
    return (await res.json()) as Record<string, unknown>
  } catch {
    return null
  }
}

export async function fetchCameraEvents(branchId?: string): Promise<Record<string, unknown>[]> {
  try {
    const q = branchId && branchId !== 'all' ? `?branch_id=${encodeURIComponent(branchId)}` : ''
    const res = await fetch(`${API_BASE}/cctv/events${q}`, { headers: authHeaders() })
    if (!res.ok) return []
    return (await res.json()) as Record<string, unknown>[]
  } catch {
    return []
  }
}

export async function reviewAnprEvent(
  eventId: string,
  decision: 'Confirmed' | 'Dismissed',
  linkedJobId = '',
): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(`${API_BASE}/cctv/events/${encodeURIComponent(eventId)}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ decision, linked_job_id: linkedJobId }),
    })
    if (!res.ok) return null
    return (await res.json()) as Record<string, unknown>
  } catch {
    return null
  }
}

export async function askCopilot(question: string, branchId?: string): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(`${API_BASE}/copilot/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ question, branch_id: branchId }),
    })
    if (!res.ok) return null
    return (await res.json()) as Record<string, unknown>
  } catch {
    return null
  }
}

export async function fetchPredictiveInventory(branchId?: string): Promise<Record<string, unknown> | null> {
  try {
    const q = branchId && branchId !== 'all' ? `?branch_id=${encodeURIComponent(branchId)}` : ''
    const res = await fetch(`${API_BASE}/copilot/predictive-inventory${q}`, { headers: authHeaders() })
    if (!res.ok) return null
    return (await res.json()) as Record<string, unknown>
  } catch {
    return null
  }
}

export async function enrollFace(employeeId: string, imageBase64: string): Promise<{ enrolled: boolean; employee_id: string; dimensions: number }> {
  const res = await fetch(`${API_BASE}/workforce/attendance/face-enroll`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ employee_id: employeeId, image_base64: imageBase64 }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as { detail?: string }).detail || 'Face enrollment failed')
  }
  return (await res.json()) as { enrolled: boolean; employee_id: string; dimensions: number }
}

export async function verifyFace(imageBase64: string, branchId: string, kind: string): Promise<{ matched: boolean; employee_id: string | null; confidence: number; reason: string }> {
  const res = await fetch(`${API_BASE}/workforce/attendance/face-verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ image_base64: imageBase64, branch_id: branchId, kind }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as { detail?: string }).detail || 'Face verification failed')
  }
  return (await res.json()) as { matched: boolean; employee_id: string | null; confidence: number; reason: string }
}
