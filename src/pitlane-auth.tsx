import { useRef, useEffect, useState, type FormEvent } from 'react'
import { fetchCurrentUser, loginWithPassword, registerCustomerAccount, type AuthUser } from './api/client'
import { roles } from './pitlane'
import { gateMotion } from './pitlane-scenes'
import { Field, Icon, input, primary, secondary } from './pitlane-ui'

export interface RoleAccountSpec {
  roleKey: string
  email: string
  persona: string
  photo: string
  branchHint: string
}



export const ROLE_AUTH_ACCOUNTS: Record<number, RoleAccountSpec> = {
  0: {
    roleKey: 'super_admin',
    email: 'superadmin@garageos.in',
    persona: 'Platform Super Admin',
    photo: '/images/zone-showroom.jpg',
    branchHint: 'All branches · Full platform',
  },
  1: {
    roleKey: 'business_admin',
    email: 'owner@garageos.in',
    persona: 'Vikramaditya Menon',
    photo: '/intro-rosso.webp',
    branchHint: 'All branches · Business overview',
  },
  2: {
    roleKey: 'service_advisor',
    email: 'advisor.chennai@garageos.in',
    persona: 'Ananya Raman',
    photo: '/images/zone-reception.jpg',
    branchHint: 'BR-01 · Chennai Central',
  },
  3: {
    roleKey: 'branch_admin',
    email: 'admin.chennai@garageos.in',
    persona: 'Meera Raman',
    photo: '/images/zone-showroom.jpg',
    branchHint: 'BR-01 · Chennai Central',
  },
  4: {
    roleKey: 'parts_store',
    email: 'parts.chennai@garageos.in',
    persona: 'Parts & Store Lead',
    photo: '/images/zone-parts-store.jpg',
    branchHint: 'BR-01 · Parts vault',
  },
  5: {
    roleKey: 'billing',
    email: 'billing.chennai@garageos.in',
    persona: 'Billing Cashier',
    photo: '/images/zone-reception.jpg',
    branchHint: 'BR-01 · Checkout desk',
  },
  6: {
    roleKey: 'accounts_finance',
    email: 'finance.chennai@garageos.in',
    persona: 'Accounts & HR Lead',
    photo: '/images/zone-warehouse.jpg',
    branchHint: 'BR-01 · Finance & HR',
  },
  7: {
    roleKey: 'technician',
    email: 'tech.chennai@garageos.in',
    persona: 'Siva Kumar',
    photo: '/images/zone-inspection.jpg',
    branchHint: 'BR-01 · Service Bay 01',
  },
  8: {
    roleKey: 'customer',
    email: 'rahul.menon@example.in',
    persona: 'Rahul Menon',
    photo: '/images/zone-lounge.jpg',
    branchHint: 'Customer portal · Own vehicles',
  },
  9: {
    roleKey: 'workshop_manager',
    email: 'manager.chennai@garageos.in',
    persona: 'Workshop Manager',
    photo: '/images/intake-rear.jpg',
    branchHint: 'BR-01 · Lift & QC floor',
  },
}

export function RoleSignInModal({
  roleIndex,
  apiConnected,
  currentUser,
  initialMode = 'login',
  onAuthenticated,
  onCancel,
}: {
  roleIndex: number
  apiConnected: boolean
  currentUser: AuthUser | null
  initialMode?: 'login' | 'register'
  onAuthenticated: (user: AuthUser, token?:string) => Promise<void>
  onCancel: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const el=dialog.current!
    el.showModal()
    return ()=>el.close()
  },[])
  const role = roles[roleIndex]
  const account = ROLE_AUTH_ACCOUNTS[roleIndex] || ROLE_AUTH_ACCOUNTS[0]
  const [, code, icon, tone] = gateMotion[roleIndex]
  const alreadyMatches = Boolean(currentUser && currentUser.roleKey === account.roleKey)

  const [mode, setMode] = useState<'login' | 'register'>(initialMode)
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState(initialMode === 'register' ? '' : account.email)
  const [password, setPassword] = useState('')
  const [branchId, setBranchId] = useState('BR-01')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (mode === 'register') {
        if (!fullName.trim()) {
          setError('Please enter your full name.')
          return
        }
        const res = await registerCustomerAccount(fullName.trim(), email.trim(), password, branchId)
        if (res.error || !res.user) {
          setError(res.error || 'Could not register account.')
          return
        }
        await onAuthenticated(res.user,res.token)
        return
      }
      const res = await loginWithPassword(email.trim(), password, account.roleKey)
      if (res.error || !res.user) {
        setError(res.error || 'Invalid email or password.')
        return
      }
      await onAuthenticated(res.user,res.token)
    } catch {
      setError('Unable to load this workspace. Please retry.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="role-auth-title" onCancel={e=>{e.preventDefault();if(!busy)onCancel()}}
      className="m-auto max-h-[92dvh] w-[min(540px,94vw)] overflow-y-auto rounded-2xl border border-line bg-surface text-ink shadow-2xl backdrop:bg-[#091019]/80 backdrop:backdrop-blur-sm">
      <fieldset disabled={busy} className="min-w-0">
        <div className="relative h-36 overflow-hidden border-b border-line bg-[#111924]">
          <img src={account.photo} alt={role.name} className="size-full object-cover opacity-70" />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(19,27,38,0.28)_0%,rgba(19,27,38,0.92)_100%)]" />
          <button
            type="button"
            aria-label="Close sign-in dialog"
            onClick={onCancel}
            className="absolute top-3 right-3 grid size-9 place-items-center rounded-lg border border-white/20 bg-[#131b26]/80 text-white hover:bg-[#131b26]"
          >
            <Icon name="close" size={16} />
          </button>
          <div className="absolute inset-x-5 bottom-4 flex items-end justify-between gap-3">
            <div>
              <p className="flex items-center gap-1.5 font-mono text-xs font-bold uppercase" style={{ color: tone }}>
                <Icon name={icon} size={14} /> {code} · {account.branchHint}
              </p>
              <h2 id="role-auth-title" className="mt-0.5 font-display text-2xl font-bold text-white">
                {mode==='register'?'Create account':'Sign in'} · {role.name}
              </h2>
            </div>
            <span className="rounded-md border border-white/20 bg-[#131b26]/85 px-2 py-1 font-mono text-[10px] font-bold text-mint uppercase">
              {apiConnected ? 'Account access' : 'Reconnecting'}
            </span>
          </div>
        </div>

        <div className="grid gap-4 p-5">
          {alreadyMatches && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#10b981]/35 bg-[#10b981]/12 px-3.5 py-2.5 text-sm">
              <span className="font-bold text-[#6ee7b7]">
                Active session: {currentUser?.fullName} ({currentUser?.email})
              </span>
              <button
                type="button"
                className={`${primary} !min-h-9 !px-3 text-xs`}
                onClick={async()=>{
                  setBusy(true)
                  try {
                    const me=await fetchCurrentUser()
                    if(me?.roleKey===account.roleKey && me.id===currentUser?.id)await onAuthenticated(me)
                    else setError('Session expired. Please sign in again.')
                  }catch{setError('Unable to load your workspace.')}finally{setBusy(false)}
                }}
              >
                Continue as {currentUser?.fullName.split(' ')[0]}
              </button>
            </div>
          )}

          {currentUser && !alreadyMatches && (
            <div className="rounded-xl border border-[#e69f48]/40 bg-[#e69f48]/12 px-3.5 py-2 text-xs font-semibold text-[#fbbf73]">
              Currently signed in as <strong>{currentUser.email}</strong> ({currentUser.roleKey}). Authenticate below to enter <strong>{role.name}</strong>.
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-page p-1">
            <button
              type="button"
              onClick={() => { setMode('login'); setEmail(account.email); setError(''); setPassword('') }}
              className={`min-h-9 rounded-lg text-xs font-bold transition ${
                mode === 'login' ? 'bg-surface text-ink shadow-xs' : 'text-muted hover:text-ink'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setEmail(''); setPassword(''); setError('') }}
              className={`min-h-9 rounded-lg text-xs font-bold transition ${
                mode === 'register' ? 'bg-surface text-ink shadow-xs' : 'text-muted hover:text-ink'
              }`}
            >
              Sign up
            </button>
          </div>

          {!apiConnected && (
            <div className="rounded-xl border border-[#e69f48]/45 bg-[#e69f48]/12 p-3 text-xs text-[#fbbf73]">
              The sign-in service is unavailable. Try signing in again when it reconnects.
            </div>
          )}

          <form onSubmit={handleSubmit} className="grid gap-3.5">
            {mode === 'register' && (
              <>
                <Field label="Full name">
                  <input
                    className={input}
                    required
                    placeholder="e.g. Karthik Sundaram"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </Field>
                <Field label="Preferred branch">
                  <select className={input} value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                    <option value="BR-01">BR-01 · Chennai Central</option>
                    <option value="BR-02">BR-02 · Coimbatore West</option>
                    <option value="BR-03">BR-03 · Madurai South</option>
                  </select>
                </Field>
              </>
            )}

            <Field label="Work / portal email">
              <input
                className={input}
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>

            <Field label="Password">
              <input
                className={input}
                type="password"
                required
                minLength={6}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                placeholder={mode === 'register' ? 'Minimum 6 characters' : 'Enter role password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>

            {error && (
              <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/15 p-2.5 text-xs font-bold text-rose-200">
                {error}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
              <button type="button" className={secondary} onClick={onCancel}>
                Back
              </button>
              <button type="submit" disabled={busy} className={primary} style={{ backgroundColor: tone }}>
                {busy ? 'Authenticating…' : mode === 'register' ? 'Register & enter portal' : 'Verify & enter workspace'}
                <Icon name="arrow" size={16} />
              </button>
            </div>
          </form>
        </div>
      </fieldset>
    </dialog>
  )
}
