import { useEffect, useRef, useState, type ReactNode } from 'react'
import { money, roles, total } from './pitlane'
import { Emblem, Icon, Photo, primary, secondary } from './pitlane-ui'
import { active,type Demo } from './pitlane-demo'

const atelierGhostButton =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-surface/90 px-4 text-sm font-bold whitespace-nowrap text-ink shadow-xs backdrop-blur-sm transition hover:border-mint/50 hover:bg-raised'
const atelierAccentButton =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#e69f48] px-5 text-sm font-extrabold text-[#131b26] shadow-[0_6px_20px_rgba(230,159,72,0.34)] transition hover:bg-[#f0b464]'

export const gateMotion = [
  ['Diagnostic handshake', 'DE-01', 'server', '#10b981', 'scan', 'Control module', 'Checking tenants', 'Opening platform controls'],
  ['Ignition sequence', 'IG-02', 'activity', '#e69f48', 'engine', 'Engine & tachometer', 'Cranking the engine', 'Opening business controls'],
  ['Intake scanner', 'IN-03', 'image', '#3b82f6', 'scan', 'Intake scanner', 'Sweeping vehicle profile', 'Opening service reception'],
  ['Bay controller', 'BY-04', 'building', '#60a5fa', 'lift', 'Bay lift', 'Raising the platform', 'Opening branch controls'],
  ['Stock carousel', 'ST-05', 'box', '#f59e0b', 'wheel', 'Wheel & hub', 'Spinning the wheel', 'Opening parts inventory'],
  ['Receipt feed', 'RC-06', 'wallet', '#10b981', 'receipt', 'Receipt printer', 'Feeding receipt paper', 'Opening the register'],
  ['Ledger alignment', 'LG-07', 'chart', '#818cf8', 'ledger', 'Ledger console', 'Balancing the ledger', 'Opening accounts and HR'],
  ['Engine bench check', 'TL-08', 'wrench', '#e69f48', 'engine', 'Engine cutaway', 'Cycling pistons and crank', 'Opening assigned jobs'],
  ['Digital key pairing', 'DK-09', 'car', '#34d399', 'speed', 'Instrument cluster', 'Sweeping the speedometer', 'Opening your garage'],
  ['Lift synchronisation', 'LF-10', 'layers', '#3b82f6', 'lift', 'Workshop lift', 'Synchronising lift arms', 'Opening workshop controls'],
] as const

function SceneBrand({ light = true }: { light?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Emblem />
      <p
        className={`font-display text-xl leading-none font-bold tracking-wide ${
          light ? 'text-[#eef3f8]' : 'text-ink'
        }`}
      >
        Automotive Garage <span className="text-mint">OS</span>
      </p>
    </div>
  )
}

export function RolePicker({
  selected,
  onSelect,
  onEnter,
  onBack,
  entered,
}: {
  selected: number
  onSelect: (i: number) => void
  onEnter: () => void
  onBack: () => void
  entered: boolean
}) {
  const role = roles[selected]
  const [, code, icon, tone] = gateMotion[selected]
  return (
    <main className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-page text-ink" aria-labelledby="role-title">
      <img
        alt=""
        src="/pitlane-access.webp"
        className="absolute inset-x-0 top-0 -z-20 h-[440px] w-full object-cover object-[23%_center] opacity-25 lg:inset-0 lg:size-full lg:object-[29%_center] lg:opacity-20"
        onError={(e) => {
          if (!e.currentTarget.src.endsWith('/role-garage.webp')) e.currentTarget.src = '/role-garage.webp'
          else e.currentTarget.hidden = true
        }}
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(19,27,38,0.88)_0px,rgba(19,27,38,0.82)_260px,#131b26_465px)] lg:bg-[linear-gradient(90deg,rgba(19,27,38,0.72)_0%,rgba(19,27,38,0.92)_38%,#131b26_66%)]"
      />
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface/85 px-4 py-3 backdrop-blur-md sm:px-8 lg:px-[4vw]">
        <SceneBrand />
        <button className={atelierGhostButton} onClick={onBack}>
          {entered ? 'Back to workspace' : 'Back to intro'}
        </button>
      </header>
      <div className="grid w-full flex-1 gap-5 px-4 pt-5 pb-4 sm:px-8 lg:grid-cols-[.82fr_1.18fr] lg:items-stretch lg:gap-8 lg:px-[4vw] lg:py-7">
        <section className="flex min-h-64 flex-col justify-between gap-4 lg:min-h-0">
          <div>
            <p className="flex items-center gap-2 text-sm font-extrabold tracking-widest text-pit uppercase">
              <span className="h-px w-6 bg-pit" /> Garage access
            </p>
            <h1
              id="role-title"
              className="mt-2 font-display text-[clamp(3.5rem,7.4vw,8.2rem)] leading-[.85] font-bold text-ink uppercase lg:max-w-[6ch]"
            >
              Choose your role
            </h1>
            <p className="mt-3 max-w-72 text-base font-semibold text-muted">
              Select a bay to open your dedicated Automotive Garage OS workspace.
            </p>
          </div>
          <div className="hidden w-fit items-center gap-2 rounded-lg border border-line bg-surface px-3.5 py-2 text-sm font-bold text-ink shadow-xs lg:flex">
            <span className="size-2 rounded-full bg-pit" />
            10 dedicated workspaces · Multi-branch ready
          </div>
        </section>
        <section className="flex min-w-0 flex-col justify-center gap-3 lg:gap-4" aria-label="Workspace selection">
          <div className="grid grid-cols-2 gap-2 lg:gap-3" role="group" aria-label="Workspace roles">
            {roles.map((r, i) => {
              const [, bay, , tint] = gateMotion[i],
                active = selected === i
              return (
                <button
                  key={r.name}
                  aria-pressed={active}
                  onClick={() => onSelect(i)}
                  style={
                    active
                      ? {
                          borderColor: tint,
                          boxShadow: `0 8px 20px -4px ${tint}28, inset 0 0 0 1px ${tint}33`,
                        }
                      : undefined
                  }
                  className={`flex min-h-19 min-w-0 items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition sm:gap-3 sm:px-3 xl:min-h-21 ${
                    active
                      ? 'bg-surface shadow-sm'
                      : 'border-line bg-surface/85 hover:border-pit/45 hover:bg-surface'
                  }`}
                >
                  <Photo
                    sheet="roles"
                    position={r.img}
                    className="hidden h-11 w-[65px] shrink-0 rounded-lg border border-line min-[410px]:block sm:h-13 sm:w-20"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-mono text-xs font-bold tracking-wider" style={{ color: tint }}>
                      {bay}
                    </span>
                    <strong className="mt-0.5 block text-sm leading-tight text-ink xl:text-base">{r.name}</strong>
                  </span>
                  {active && <Icon name="check" size={16} className="text-pit" />}
                </button>
              )
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-3.5 shadow-sm sm:flex-nowrap sm:px-4">
            <div aria-live="polite" className="flex min-w-0 items-center gap-3">
              <span
                style={{ color: tone, borderColor: `${tone}33` }}
                className="hidden size-11 shrink-0 place-items-center rounded-xl border bg-page sm:grid"
              >
                <Icon name={icon} size={21} />
              </span>
              <div>
                <strong style={{ color: tone }}>
                  {code} / {role.name}
                </strong>
                <p className="text-muted">{role.desc}</p>
              </div>
            </div>
            <button onClick={onEnter} className={`${primary} w-full shrink-0 sm:w-auto`} style={{ backgroundColor: tone }}>
              Enter workspace <Icon name="arrow" size={17} />
            </button>
          </div>
        </section>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface/90 px-4 py-2.5 sm:px-8 lg:px-[4vw]">
        <p className="text-xs font-extrabold tracking-widest text-muted">AUTOMOTIVE GARAGE OS · ATELIER WORKSPACE</p>
      </footer>
    </main>
  )
}

function RoleBackdrop({ index }: { index: number }) {
  if (index === 1 || index === 7 || index === 9)
    return (
      <img
        alt=""
        src={index === 9 ? '/reference-tools.webp' : '/engine-banner.webp'}
        className="absolute inset-0 size-full object-cover object-[68%_50%] opacity-25"
        onError={(e) => (e.currentTarget.hidden = true)}
      />
    )
  return (
    <Photo
      sheet="roles"
      position={roles[index].img}
      className="absolute top-1/2 right-0 aspect-[3/2] min-h-full w-full -translate-y-1/2 opacity-20 sm:w-[76%]"
    />
  )
}

export function RoleWorkspaceHero({
  index,
  description,
  actions,
}: {
  index: number
  description: string
  actions?: ReactNode
}) {
  const [, code, icon, tone] = gateMotion[index]
  return (
    <section className="relative isolate overflow-hidden rounded-xl border border-line bg-surface shadow-[0_6px_22px_rgba(27,36,33,0.06)]">
      <div className="absolute inset-0 -z-20">
        <RoleBackdrop index={index} />
      </div>
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,#192331_0%,#192331f2_48%,#192331ba_78%,#19233166_100%)]" />
      <div
        className="flex flex-wrap items-end justify-between gap-4 border-t-[3px] p-4 sm:p-6"
        style={{ borderColor: tone }}
      >
        <div className="min-w-0 max-w-lg">
          <p className="flex items-center gap-2 text-sm font-extrabold tracking-wider" style={{ color: tone }}>
            <Icon name={icon} size={18} />
            {code} / {roles[index].name}
          </p>
          <h1 className="mt-2 font-display text-[clamp(2rem,3.2vw,2.75rem)] leading-none font-bold tracking-tight text-ink uppercase">
            {roles[index].home}
          </h1>
          <p className="mt-2 text-muted">{description}</p>
        </div>
        {actions}
      </div>
    </section>
  )
}

export function IntroScene({
  onChoose,
  onBack,
}: {
  onChoose: () => void
  onBack?: () => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const drive = useRef<ReturnType<typeof import('./pitlane-drive').mountDrive> | null>(null)
  const [sceneStatus, setSceneStatus] = useState<'starting' | 'driving' | 'arrived' | 'fallback'>('starting')
  const [carFailed, setCarFailed] = useState(false)
  useEffect(() => {
    if (!host.current) return
    const container = host.current
    let active = true
    let timedOut = false
    setSceneStatus('starting')
    const fail = () => {
      if (active) {
        setSceneStatus('fallback')
        drive.current?.dispose()
        drive.current = null
      }
    }
    const timer = window.setTimeout(() => {
      timedOut = true
      fail()
    }, 15000)
    void import('./pitlane-drive')
      .then(({ mountDrive }) => {
        if (!active || timedOut) return
        drive.current = mountDrive(
          container,
          () => {
            window.clearTimeout(timer)
            if (active) setSceneStatus('driving')
          },
          () => {
            if (active) setSceneStatus('arrived')
          },
          () => {
            window.clearTimeout(timer)
            fail()
          },
        )
      })
      .catch(() => {
        window.clearTimeout(timer)
        fail()
      })
    return () => {
      active = false
      window.clearTimeout(timer)
      drive.current?.dispose()
      drive.current = null
    }
  }, [])
  const useGarage = sceneStatus !== 'fallback'
  const revealed = !useGarage || sceneStatus === 'arrived'
  return (
    <main className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-[#040609] text-[#fcfaf5]" aria-labelledby="intro-title">
      <img
        src={carFailed ? '/pitlane-hero.png' : useGarage ? '/intro-garage.webp' : '/reference-coupe.webp'}
        alt=""
        onError={(e) => {
          if (carFailed) e.currentTarget.hidden = true
          else setCarFailed(true)
        }}
        className={`absolute w-full object-cover ${
          useGarage
            ? 'inset-0 h-full object-[68%_center] brightness-[.52] contrast-[1.16] saturate-[.88]'
            : 'inset-x-0 bottom-0 h-[55%] object-[57%_center] sm:inset-y-0 sm:right-0 sm:left-auto sm:h-full sm:w-[76%] sm:object-center'
        }`}
      />
      <div ref={host} aria-hidden="true" data-drive={sceneStatus} className="pointer-events-none absolute inset-0" />
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,#040609_0%,#040609_34%,#04060900_70%,#040609_100%)] sm:bg-[linear-gradient(90deg,#040609_0%,#040609fa_22%,#040609d1_35%,#04060918_66%),linear-gradient(0deg,#040609_0%,#04060900_32%,#04060900_78%,#040609b8_100%)]" />
      <header className="relative z-10 flex min-h-20 flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#040609]/85 px-5 py-3 backdrop-blur-md sm:px-10 lg:px-14">
        <SceneBrand light />
      </header>
      <div
        inert={!revealed}
        style={{
          opacity: revealed ? 1 : 0,
          transform: revealed ? 'translate3d(0,0,0)' : 'translate3d(-14px,6px,0)',
          transition: 'opacity 420ms cubic-bezier(.2,.7,.25,1), transform 420ms cubic-bezier(.2,.7,.25,1)',
        }}
        className={`relative z-10 mt-9 mr-auto max-w-[680px] px-5 pb-60 sm:my-auto sm:py-16 sm:pl-10 lg:pl-14 ${
          revealed ? '' : 'pointer-events-none'
        }`}
      >
        <p className="mb-4 flex items-center gap-2 text-sm font-extrabold tracking-[.18em] text-[#e6a972] uppercase">
          <span className="h-px w-7 bg-[#e6a972]" /> Workshop control
        </p>
        <h1
          id="intro-title"
          className="font-display text-[clamp(2.75rem,6.5vw,7rem)] leading-[.88] font-bold tracking-[-.015em] uppercase italic"
        >
          Automotive{' '}
          <span className="block">
            Garage <span className="text-[#e6a972]">OS</span>
          </span>
        </h1>
        <p className="mt-4 text-base font-extrabold tracking-[.16em] text-[#fcfaf5] uppercase">
          Drive <span className="text-[#e6a972]">·</span> Service <span className="text-[#e6a972]">·</span> Perform
        </p>
        <p className="mt-5 max-w-[360px] text-base text-[#dce5ec]">
          Manage workshop jobs, car care, inventory, billing, and your team in one unified operating system.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <button className={atelierAccentButton} onClick={onChoose}>
            Choose your role
            <Icon name="arrow" size={18} />
          </button>
          {onBack && (
            <button
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 text-sm font-extrabold text-[#fcfaf5] hover:bg-white/20"
              onClick={onBack}
            >
              Return to workspace
            </button>
          )}
        </div>
      </div>
      <footer className="relative z-10 mt-auto flex min-h-[62px] flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-white/15 bg-[#142636]/90 px-5 py-2 sm:px-10 lg:px-14">
        <span className="flex items-center gap-2 text-xs font-extrabold tracking-[.12em] text-[#dce5ec]">
          <span className="size-1.5 rounded-full bg-[#e6a972]" />
          AUTOMOTIVE GARAGE OS
        </span>
        {useGarage && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              className="inline-flex min-h-11 items-center gap-2 rounded-md px-2 font-bold text-[#fcfaf5] hover:bg-white/10"
              onClick={onChoose}
            >
              Skip to role selection
              <Icon name="arrow" size={15} />
            </button>
            {sceneStatus !== 'starting' && (
              <button
                aria-disabled={!revealed}
                className="inline-flex min-h-11 items-center gap-2 rounded-md px-2 font-bold text-[#fcfaf5] hover:bg-white/10 aria-disabled:text-white/40"
                onClick={() => {
                  if (!revealed || !drive.current) return
                  setSceneStatus('driving')
                  drive.current.replay()
                }}
              >
                <Icon name="play" size={15} />
                Replay entrance
              </button>
            )}
          </div>
        )}
      </footer>
    </main>
  )
}

const previewPhotos = [
  '/images/zone-showroom.jpg','/intro-rosso.webp','/images/zone-reception.jpg','/images/zone-inspection.jpg',
  '/images/zone-parts-store.jpg','/images/zone-reception.jpg','/images/zone-lounge.jpg','/engine-banner.webp',
  '/reference-coupe.webp','/reference-tools.webp',
]

export function RoleGate({ index, onFinish, user, data }: {
  index:number; onFinish:()=>void; user:string; data:Demo
}) {
  const [, code, icon, tone] = gateMotion[index]
  const role=roles[index]
  const finish=useRef(onFinish)
  useEffect(()=>{finish.current=onFinish},[onFinish])
  useEffect(()=>{
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const id=window.setTimeout(()=>finish.current(),reduced?0:3200)
    return ()=>window.clearTimeout(id)
  },[])
  const jobs=data.jobs.filter(active)
  const repairs=jobs.filter(j=>j.div==='repair')
  const issued=data.bills.filter(b=>b.status!=='Refunded')
  const collected=money(issued.reduce((sum,b)=>sum+b.paid,0))
  const outstanding=money(issued.reduce((sum,b)=>sum+Math.max(0,total(b)-b.paid),0))
  const lifts=data.branches.reduce((sum,b)=>sum+b.bays,0)
  const stats=[
    [['Branches',data.branches.length],['Tenants',data.records.Tenants?.length||0],['Open tickets',data.records['Support tickets']?.filter(t=>t.status!=='Resolved').length||0]],
    [['Collected',collected],['Open orders',jobs.length],['Workshop bays',lifts]],
    [['Open repairs',repairs.length],['Appointments',repairs.filter(j=>j.status==='Scheduled').length],['Estimates',repairs.filter(j=>j.status==='Estimate Pending').length]],
    [['Workshop bays',lifts],['On the team',data.employees.length],['Wash orders',jobs.length-repairs.length]],
    [['Parts',data.parts.length],['Low stock',data.parts.filter(p=>p.stock-p.reserved<=p.min).length],['Purchase requests',data.records.Procurement?.filter(r=>r.status==='Requested').length||0]],
    [['Invoices',issued.length],['Collected',collected],['Outstanding',outstanding]],
    [['Employees',data.employees.length],['Receivables',outstanding],['Expenses',data.records.Expenses?.length||0]],
    [['Assigned',repairs.length],['In progress',repairs.filter(j=>j.status==='Work in Progress').length],['In QC',repairs.filter(j=>j.status==='QC').length]],
    [['My vehicles',data.vehicles.length],['Open orders',jobs.length],['Balance',outstanding]],
    [['Repairs',repairs.length],['Unassigned',repairs.filter(j=>!j.tech).length],['Quality control',repairs.filter(j=>j.status==='QC').length]],
  ][index]
  return <main className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-page text-ink">
    <img src={previewPhotos[index]} alt="" className="absolute inset-0 -z-20 size-full object-cover object-center"/>
    <div className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,#080f19ef,rgba(8,15,25,.68)_42%,transparent),linear-gradient(0deg,#080f19,transparent_65%)]"/>
    <header className="flex flex-wrap items-center justify-between gap-3 px-[6vw] py-7">
      <SceneBrand/>
      <span className="rounded-md bg-black/55 px-3 py-2 font-mono text-xs text-white">{code} · Signed in</span>
    </header>
    <section className="my-auto grid max-w-5xl gap-5 px-[6vw] py-12">
      <span className="flex items-center gap-2 text-sm font-bold tracking-widest uppercase" style={{color:tone}}><Icon name={icon}/> {role.name}</span>
      <h1 className="max-w-[16ch] font-display text-[clamp(2.6rem,6vw,6rem)] leading-[1.01] font-bold tracking-tight">{role.home}</h1>
      <p className="text-lg font-medium text-white/85">{user} · {data.branches.length===1?data.branches[0].name:role.scope}</p>
      <div className="mt-5 grid grid-cols-3 divide-x divide-white/15 rounded-xl border border-white/15 bg-[#0b1422]/80 backdrop-blur-md">
        {stats.map(([name,value],i)=><div key={name} className="min-w-0 px-2 py-5 sm:px-6 motion-safe:animate-[job-reveal_.48s_ease-out_both]" style={{animationDelay:i*160+'ms'}}>
          <p className="text-[11px] text-slate-300 sm:text-sm">{name}</p>
          <strong className="mt-1 block text-sm font-bold wrap-anywhere tabular-nums sm:text-2xl">{value}</strong>
        </div>)}
      </div>
    </section>
    <footer className="flex items-center justify-between gap-4 px-[6vw] py-7">
      <span className="font-mono text-xs text-slate-300">Opening workspace…</span>
      <button className={secondary} onClick={onFinish}>Enter workspace now <Icon name="arrow" size={16}/></button>
    </footer>
    <div className="absolute inset-x-0 bottom-0 h-1 origin-left motion-safe:animate-[workspace-enter_3.2s_linear_both]" style={{backgroundColor:tone}}/>
  </main>
}
