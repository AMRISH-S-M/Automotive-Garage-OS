import {Directory,call} from './api/directory'
import Sessions,{Contact,BusinessInsights,useSessionActivity} from './components/Operations'
import DamageMap from './components/DamageMap'
import PartEditor from './components/PartEditor'
import BranchRecords from './components/BranchRecords'
import {loadWorkshop,publishWorkshop} from './api/workspaceJobs'
import {useEffect,useRef,useState,type FormEvent,type ReactNode,type SetStateAction} from 'react'
import {addons,categories,dayLabel,jobTemplate,localDay,money,navGroups,navIcons,repairStages,roles,services,total,vehiclesSeed,washStages,workspaces,type Bill,type Branch,type ConditionPhase,type ConditionPhoto,type Job,type RecordRow} from './pitlane'
import {DataTable,Emblem,Empty,Field,FormGrid,Icon,input,panel,Photo,primary,secondary,Select,Status} from './pitlane-ui'
import Dashboard,{Activity,RevenueChart} from './pitlane-dashboard'
import Booking from './pitlane-booking'
import {resize,ConditionForm,ConditionReport} from './pitlane-condition'
import {gateMotion,IntroScene,RoleGate,RolePicker,RoleWorkspaceHero} from './pitlane-scenes'
import AttendanceDesk,{attendanceSummary,seedAttendance} from './pitlane-attendance'
import {active,allocate,alternateStock,clock,createDemo,journey,jobCost,margin,missing,ready,shortcuts,skill,summary,type Alert,type Assignment,type Demo} from './pitlane-demo'
import {Allocation,Copilot,Journey,OperationalPanel,Passport,Retention,Tower} from './pitlane-innovations'
import {EstimatePicker,Payment,ServiceImage} from './components/Transactions'
import GarageDigitalTwin from './components/GarageDigitalTwin'
import InteractiveCarWash from './components/InteractiveCarWash'
import QrCodeCard from './components/QrCodeCard'
import {RoleSignInModal,ROLE_AUTH_ACCOUNTS} from './pitlane-auth'
import {ScalableInvoiceBuilder,ScalableRepairModal} from './pitlane-forms'
import { getAuthToken,checkBackendHealth, fetchCurrentUser, loadPersistedState, savePersistedState, setAuthToken, type AuthUser } from './api/client'

type Values=Record<string,string>
type Spec={key:string;label:string;options?:(string|{id:string;name:string})[];value?:string;type?:string;min?:number;optional?:boolean}
const rowButton='inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm font-extrabold text-pit hover:bg-raised aria-pressed:bg-raised'
function cleanWorkspace(saved?:Demo):Demo{
 const defaults=createDemo()
 const d=saved??defaults
 const without=<T extends {id:string}>(rows:T[],seed:{id:string}[])=>rows.filter(r=>!seed.some(x=>x.id===r.id))
 const jobs=d.jobs.filter(j=>j.shared||!defaults.jobs.some(x=>x.id===j.id))
 const vehicles=d.vehicles.filter(v=>jobs.some(j=>j.vehicle===v.id)||!defaults.vehicles.some(x=>x.id===v.id))
 return {...d,jobs,vehicles,customers:d.customers.filter(c=>vehicles.some(v=>v.owner===c.id)||!defaults.customers.some(x=>x.id===c.id)),
  bills:without(d.bills,defaults.bills),employees:without(d.employees,defaults.employees),parts:without(d.parts,defaults.parts),
  records:Object.fromEntries(Object.entries(d.records).map(([k,v])=>[k,without(v,defaults.records[k]||[])])),
  branches:d.branches.map(b=>defaults.branches.some(x=>x.id===b.id&&x.manager===b.manager)?{...b,manager:'',staff:0}:b)}
}
const outstanding=(b:Bill)=>b.status==='Refunded'?0:Math.max(0,total(b)-b.paid)
const reports=['Revenue & margin','Branch comparison','Repair performance','Wash performance','Technician productivity','Advisor conversion','Wash bay utilisation','Inventory & suppliers','Insurance outstanding','Employee performance','Expense report','Profit & loss','Customer retention','Targets']
const mainTabs:Record<string,string[]>={
 Workshop:['Live board','Appointments','Job history'],
 'Car Wash & Detailing':['Wash queue','Service catalogue','Wash bay board','Wash history','Membership'],
 Inventory:['Parts catalogue','Stock movements','Procurement','Suppliers','Supplier ledger'],
 'Billing & Finance':['Invoices','Receivables','Payables','Expenses','Cash & bank book','Daily closing','Profit & loss'],
 Insurance:['Claims','Insurer directory'],
 Employees:['Employee directory','Attendance','Shifts','Leave','Overtime','Incentives','Payroll'],
 Reports:['Performance','Targets'],
 Settings:['Permissions','Integrations','Workflow guide'],
 Platform:['Tenants','Support tickets'],
}
function readForm(e:FormEvent<HTMLFormElement>):Values { e.preventDefault();return Object.fromEntries([...new FormData(e.currentTarget)].map(([k,v])=>[k,String(v)])) }
function BasicForm({spec,action,onSave}:{spec:Spec[];action:string;onSave:(v:Values)=>void}) {
 return <form onSubmit={e=>onSave(readForm(e))} className="grid gap-5"><FormGrid>{spec.map(s=><Field key={s.key} label={s.label}>{s.options?<select className={input} name={s.key} defaultValue={s.value} required={!s.optional}>{s.optional&&<option value="">Not assigned</option>}{s.options.map(o=>typeof o==='string'?<option key={o}>{o}</option>:<option key={o.id} value={o.id}>{o.name}</option>)}</select>:<input className={input} name={s.key} defaultValue={s.value} type={s.type || 'text'} min={s.min} required={!s.optional}/>}</Field>)}</FormGrid><div className="flex justify-end border-t border-line pt-4"><button className={primary} type="submit"><Icon name="check" size={17}/>{action}</button></div></form>
}
function PageTitle({title,eyebrow,description,actions}:{title:string;eyebrow:string;description:string;actions?:ReactNode}) {
 return <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="mb-1.5 text-xs font-extrabold tracking-[.15em] text-pit uppercase">{eyebrow}</p><h1 className="text-[30px] leading-tight font-extrabold tracking-[-.04em] sm:text-[32px]">{title}</h1><p className="mt-1 text-muted">{description}</p></div>{actions&&<div className="flex flex-wrap gap-2">{actions}</div>}</div>
}
function Tabs({items,selected,onChange}:{items:string[];selected:string;onChange:(s:string)=>void}) {
 return <div role="group" aria-label="Available views" className="flex flex-wrap gap-1.5 rounded-xl border border-line bg-surface p-1.5">{items.map(s=><button key={s} onClick={()=>onChange(s)} aria-pressed={selected===s} className={`min-h-10 rounded-lg px-3.5 text-sm font-bold transition ${selected===s?'bg-[#2563eb] text-white shadow-xs':'text-muted hover:bg-raised hover:text-ink'}`}>{s}</button>)}</div>
}
function FilterBar({suggestions=[],query,setQuery,filter,setFilter,options,sort,setSort}:{suggestions?:string[];query:string;setQuery:(v:string)=>void;filter:string;setFilter:(v:string)=>void;options:string[];sort:string;setSort:(v:string)=>void}) {
 const [focused,setFocused]=useState(false)
 const matches=[...new Set(suggestions.filter(m=>m&&m.toLowerCase().includes(query.trim().toLowerCase())))].slice(0,7)
 return <div className="mb-4 flex flex-wrap gap-2"><label className="relative min-w-40 flex-1"><span className="sr-only">Filter records</span><Icon name="search" size={17} className="absolute inset-y-0 left-3 my-auto text-muted"/><input autoComplete="off" onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)} className={`${input} pl-9`} placeholder="Search records…" value={query} onChange={e=>setQuery(e.target.value)}/>{focused&&query.trim()&&<div className="absolute left-0 top-full z-40 grid w-full rounded-lg border border-line bg-surface p-2 shadow-xl">{matches.length?matches.map(m=><button type="button" className="truncate rounded p-2 text-left hover:bg-raised" key={m} onMouseDown={e=>e.preventDefault()} onClick={()=>{setQuery(m);setFocused(false)}}>{m}</button>):<span role="status">No data matched</span>}</div>}</label><label className="min-w-32"><span className="sr-only">Status filter</span><Select options={options} value={filter} onChange={setFilter}/></label><label className="min-w-28"><span className="sr-only">Sort by</span><Select options={['Latest first','Oldest first','Name A–Z']} value={sort} onChange={setSort}/></label></div>
}
function BranchWizard({managers,onSave,existing}:{managers:{id:string;name:string}[];onSave:(branch:Omit<Branch,'id'>)=>void;existing?:Branch}) {
 const [step,setStep]=useState(0)
 const [vals,setVals]=useState<Values>({name:existing?.name||'',area:existing?.area||'',open:existing?.hours.split('–')[0]||'09:00',close:existing?.hours.split('–')[1]||'18:00',bays:String(existing?.bays||4),wash:String(existing?.wash||2),staff:String(existing?.staff||2),price:String(existing?.price||749),manager:existing?.manager||managers[0]?.name||''})
 const [check,setCheck]=useState<string[]>([])
 const [error,setError]=useState('')
 const checks=['Operating hours verified','Workshop and wash bays configured','Branch manager assigned','Service pricing reviewed']
 const field=(key:string,label:string,type='text',min?:number)=><Field label={label}><input required className={input} type={type} min={min} value={vals[key]} onChange={e=>setVals({...vals,[key]:e.target.value})}/></Field>
 return <form className="grid gap-5" onSubmit={e=>{e.preventDefault();if(step===1 && vals.open>=vals.close){setError('Closing time must be after opening time.');return}setError('');if(step<2){setStep(step+1);return}onSave({name:vals.name,area:vals.area,hours:`${vals.open}–${vals.close}`,bays:+vals.bays,wash:+vals.wash,staff:+vals.staff,manager:vals.manager,price:+vals.price,status:'Active'})}}>
 <div className="grid grid-cols-3 gap-2">{['Branch identity','Capacity & pricing','Activation checklist'].map((s,i)=><div key={s} className={`border-t-4 pt-2 font-extrabold ${i<=step?'border-pit text-pit':'border-line text-muted'}`}>{i+1}. {s}</div>)}</div>
 {step===0&&<FormGrid>{field('name','Branch name')}{field('area','Area / city')}<Field label="Branch manager"><Select options={managers.map(m=>m.name)} value={vals.manager} onChange={v=>setVals({...vals,manager:v})}/></Field></FormGrid>}
 {step===1&&<FormGrid>{field('open','Opening time','time')}{field('close','Closing time','time')}{field('bays','Workshop bays','number',1)}{field('wash','Wash bays','number',1)}{field('staff','Available wash staff','number',1)}{field('price','Base foam wash price (₹)','number',1)}</FormGrid>}
 {step===2&&<div className="grid gap-2"><p className="font-extrabold">{vals.name} · {vals.area}</p>{checks.map(c=><label className="flex min-h-11 items-center gap-3 rounded-lg border border-line px-3" key={c}><input className="accent-pit" type="checkbox" checked={check.includes(c)} onChange={()=>setCheck(check.includes(c)?check.filter(v=>v!==c):[...check,c])}/>{c}</label>)}</div>}
 {error&&<p role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-900">{error}</p>}
 <div className="flex justify-end gap-2 border-t border-line pt-4">{step>0&&<button type="button" className={secondary} onClick={()=>setStep(step-1)}>Back</button>}<button className={primary} disabled={step===2&&(check.length!==checks.length||!vals.manager)}>{step===2?(existing?'Save configuration':'Activate branch'):'Continue'}<Icon name={step===2?'check':'arrow'} size={16}/></button></div>
 </form>
}

export default function App() {
 const [demo,setDemo]=useState(()=>cleanWorkspace())
 const [apiConnected,setApiConnected]=useState(false)
 const [authUser,setAuthUser]=useState<AuthUser|null>(null)
 const [authModalMode,setAuthModalMode]=useState<'login'|'register'|null>(null)
 const [showTwin,setShowTwin]=useState(false)
 const hydrated=useRef(false)
 const {jobs,branches,customers,vehicles,employees,parts,bills,records}=demo
 const bind=<K extends keyof Demo>(key:K)=>(value:SetStateAction<Demo[K]>)=>setDemo(old=>({...old,[key]:typeof value==='function'?(value as (prev:Demo[K])=>Demo[K])(old[key]):value}))
 const setJobs=bind('jobs'),setBranches=bind('branches'),setCustomers=bind('customers'),setVehicles=bind('vehicles'),setEmployees=bind('employees'),setParts=bind('parts'),setBills=bind('bills'),setRecords=bind('records')
 const [attendance,setAttendance]=useState<ReturnType<typeof seedAttendance>>([])
 const [focusId,setFocusId]=useState(''),[handled,setHandled]=useState<string[]>([])
 const [roleIndex,setRoleIndex]=useState(1),[scene,setScene]=useState<'app'|'roles'|'intro'|'transition'>('intro'),[pendingRole,setPendingRole]=useState(1),[entered,setEntered]=useState(false)
 const [page,setPage]=useState('Dashboard'),[tab,setTab]=useState(''),[branch,setBranch]=useState('all'),[mobile,setMobile]=useState(false),[sidebarOpen,setSidebarOpen]=useState(true),[userMenu,setUserMenu]=useState(false)
 useSessionActivity(entered,authUser,page)
 const [jobId,setJobId]=useState(''),[customerId,setCustomerId]=useState(''),[branchDetail,setBranchDetail]=useState('')
 const [query,setQuery]=useState(''),[filter,setFilter]=useState('All statuses'),[sort,setSort]=useState('Latest first'),[toast,setToast]=useState(''),[error,setError]=useState('')
 const [report,setReport]=useState(reports[0]),[end,setEnd]=useState(localDay()),[start,setStart]=useState(()=>{const d=new Date();d.setDate(d.getDate()-6);return localDay(d)})
 const [tick,setTick]=useState(Date.now())
 const [washClass,setWashClass]=useState('SUV')
 const [modal,setModal]=useState<{title:string;desc?:string;body:ReactNode}|null>(null)
 const dialog=useRef<HTMLDialogElement>(null)
 const role=roles[roleIndex], superAdmin=roleIndex===0, owner=roleIndex===1, portal=roleIndex===8, tech=roleIndex===7
 const broad=owner||superAdmin
 const activeBranch=branch==='all'?authUser?.branchIds[0]||'BR-01':branch
 const allowedBranches=broad||portal?branches:branches.filter(b=>authUser?.branchIds.includes(b.id))
 const client=authUser?.id||''
 const scoped=(id:string)=> branch==='all' ? broad||portal||Boolean(authUser?.branchIds.includes(id)) : id===branch
 const shownVehicles=vehicles.filter(v=>!portal||v.owner===client)
 const visibleJobs=jobs.filter(j=>scoped(j.branch)&&(!portal||shownVehicles.some(v=>v.id===j.vehicle))&&(!tech||j.tech===authUser?.fullName))
 const visibleBills=bills.filter(b=>scoped(b.branch)&&(!portal||visibleJobs.some(j=>j.id===b.job)))
 const operational:Demo={...demo,branches:branches.filter(b=>scoped(b.id)),jobs:visibleJobs,bills:visibleBills,parts:parts.filter(p=>scoped(p.branch)),employees:employees.filter(e=>scoped(e.branch)),records:Object.fromEntries(Object.entries(records).map(([k,v])=>[k,v.filter(r=>scoped(r.branch)&&(!portal||visibleJobs.some(j=>j.id===r.value)||r.owner===client))]))}
 const customerScope=customers.filter(c=>portal?c.id===client:!c.branch||scoped(c.branch))
 const intelligence={...operational,customers:customerScope,vehicles:shownVehicles.filter(v=>customerScope.some(c=>c.id===v.owner))}
 const go=(p:string,t?:string)=>{setPage(p);setTab(t||(portal&&p==='Billing & Finance'?'Invoices':mainTabs[p]?.[0])||'');setFocusId('');setJobId('');setCustomerId('');setBranchDetail('');setQuery('');setFilter('All statuses');setSort('Latest first');setMobile(false);setUserMenu(false)}
 const focus=(p:string,id:string)=>{go(p);setFocusId(id)}
 const pickTab=(s:string)=>{setTab(s);setQuery('');setFilter('All statuses');setSort('Latest first');setJobId('')}
 const open=(j:Job)=>{go(j.div==='repair'?'Workshop':'Car Wash & Detailing');setJobId(j.id)}
 const close=()=>{setModal(null);setError('')}
 const show=(title:string,body:ReactNode,desc?:string)=>{setError('');setModal({title,body,desc})}
 const done=(message:string)=>{close();setToast(message)}
 const form=(title:string,spec:Spec[],action:string,onSave:(v:Values)=>void,desc?:string)=>show(title,<BasicForm spec={spec} action={action} onSave={onSave}/>,desc)
 const denied=(message='This role does not have permission to complete this action.')=>show('Permission denied',<div className="grid gap-4"><p className="rounded-lg bg-amber-50 p-4 font-bold text-amber-900">{message}</p><button className={secondary} onClick={close}>Back to workspace</button></div>,`Current role: ${role.name} · ${role.scope}`)
 const confirm=(title:string,description:string,action:string,fn:()=>void)=>show(title,<div className="flex justify-end gap-2"><button className={secondary} onClick={close}>Cancel</button><button className={primary} onClick={fn}>{action}</button></div>,description)
 const updateJob=(id:string,data:Partial<Job>,message?:string)=>{setJobs(old=>old.map(j=>j.id===id?{...j,...data}:j));if(message)setToast(message)}
 const vehicleName=(id:string)=>{const v=vehicles.find(x=>x.id===id);return v?`${v.make} ${v.model}`:id}
 const branchName=(id:string)=>branches.find(b=>b.id===id)?.name||id
 const repairWritable=broad||[2,3,7,9].includes(roleIndex)
 const washWritable=broad||[2,3].includes(roleIndex)
 const stockWritable=!!authUser?.permissions.includes('inventory:write')
 const billWritable=!!authUser?.permissions.includes('billing:write')
 const empWritable=roleIndex===6||!!authUser?.permissions.includes('users:write')
 const canApprovePurchases=broad||roleIndex===3
 const updateRecord=(key:string,row:RecordRow)=>setRecords(r=>({...r,[key]:(r[key]||[]).some(x=>x.id===row.id)?r[key].map(x=>x.id===row.id?row:x):[row,...(r[key]||[])]}))
 const notify=(title:string,ref:string,site:string,notes='')=>updateRecord('Notifications',{id:`NT-${crypto.randomUUID()}`,title,branch:site,owner:'Service desk',value:ref,status:'Recorded',notes,date:localDay()})
 const uniqueId=(prefix:string)=>prefix+'-'+crypto.randomUUID().slice(0,8).toUpperCase()
 const idFor=(prefix:string,list:{id:string}[],base:number)=>`${prefix}-${list.reduce((max,x)=>x.id.startsWith(prefix+'-')?Math.max(max,Number(x.id.split('-')[1])||0):max,base)+1}`
 useEffect(()=>{if(modal&&!dialog.current?.open)dialog.current?.showModal();else if(!modal&&dialog.current?.open)dialog.current?.close()},[modal])
 useEffect(()=>{if(!toast)return;const t=window.setTimeout(()=>setToast(''),3800);return ()=>window.clearTimeout(t)},[toast])
 const running=jobs.some(j=>j.timer)
 useEffect(()=>{if(!running)return;const t=window.setInterval(()=>setTick(Date.now()),1000);return ()=>window.clearInterval(t)},[running])
 const directory=useRef<Directory|null>(null)
 const saveQueue=useRef(Promise.resolve(true))
 const lastSaved=useRef<{demo:Demo;attendance:typeof attendance}|null>(null)
 const [sync,setSync]=useState('Saved')
 const [loginOpen,setLoginOpen]=useState(false)
 const pendingJobs=useRef(new Map<string,Job>())
 useEffect(()=>{
  const token=getAuthToken()
  if(!entered || !authUser || !token || ['customer','portal_user'].includes(authUser.roleKey))return
  let disposed=false, socket:WebSocket|undefined, timer=0, generation=0
  const refresh=async()=>{
   const sequence=++generation
   if(!await saveQueue.current || disposed)return
   const baseline=lastSaved.current
   if(!baseline || pendingJobs.current.size)return
   const next={...baseline.demo}
   try{
    await loadWorkshop(next,authUser,token)
    if(disposed || sequence!==generation || token!==getAuthToken() || !hydrated.current)return
    if(lastSaved.current!==baseline){void refresh();return}
    if(JSON.stringify(next.jobs)===JSON.stringify(baseline.demo.jobs))return
    lastSaved.current={...baseline,demo:next}
    setDemo(next)
   }catch{ /* Reconcile on the next heartbeat. */ }
  }
  const connect=()=>{
   socket=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/api/workshop/ws')
   socket.onopen=()=>socket?.send(token)
   socket.onmessage=()=>void refresh()
   socket.onclose=evt=>{if(!disposed && evt.code!==1008)timer=window.setTimeout(connect,4000)}
  }
  connect()
  return ()=>{disposed=true;window.clearTimeout(timer);socket?.close()}
 },[entered,authUser])
 const signOut=()=>{
  const token=getAuthToken()
  if(token)void saveQueue.current.then(()=>fetch('/api/auth/logout',{method:'POST',headers:{Authorization:'Bearer '+token},keepalive:true})).catch(()=>{})
  setAuthToken(null)
  setAuthUser(null)
  hydrated.current=false
  setEntered(false)
  setLoginOpen(false)
  setShowTwin(false)
  setDemo(cleanWorkspace())
  setAttendance([])
  setHandled([])
  setUserMenu(false)
  setMobile(false)
  setToast('')
  close()
  setScene('roles')
 }
 const authenticated=async(user:AuthUser,token=getAuthToken())=>{
  if(user.roleKey!==ROLE_AUTH_ACCOUNTS[pendingRole].roleKey || !user.isActive)throw new Error('Role mismatch')
  if(!token)throw new Error('Session required')
  await saveQueue.current
  const saved=await loadPersistedState(token)
  const fresh=cleanWorkspace()
  const state=saved?.demo as Demo|undefined
  const next=state?cleanWorkspace(state):fresh
  if(user.roleKey!=='customer'){
    const seeded=createDemo()
    const mergeById=<T extends {id:string}>(cur:T[],seed:T[])=>[...cur,...seed.filter(x=>!cur.some(c=>c.id===x.id))]
    next.customers=mergeById(next.customers,seeded.customers)
    next.vehicles=mergeById(next.vehicles,seeded.vehicles)
    next.employees=mergeById(next.employees,seeded.employees)
    next.parts=mergeById(next.parts,seeded.parts)
    next.jobs=mergeById(next.jobs,seeded.jobs)
    next.bills=mergeById(next.bills,seeded.bills)
    next.records=Object.fromEntries(Object.keys({...seeded.records,...next.records}).map(k=>[k,mergeById(next.records[k]||[],seeded.records[k]||[])]))
  }
  if(!state && user.roleKey==='customer'){
    const id=user.id
    next.customers=[{id,name:user.fullName,email:user.email,phone:'',channel:'Email'}]
    next.vehicles=next.vehicles.filter(v=>v.owner===id)
    next.jobs=next.jobs.filter(j=>next.vehicles.some(v=>v.id===j.vehicle))
    next.bills=next.bills.filter(b=>next.jobs.some(j=>j.id===b.job))
    next.employees=[]
    next.parts=[]
    next.records={Membership:next.records.Membership.filter(r=>r.owner===id),Notifications:[]}
  }
  const recordsApi=new Directory(user,token)
  await recordsApi.load(next)
  await loadWorkshop(next,user,token)
  directory.current=recordsApi
  pendingJobs.current=new Map()
  setAuthToken(token)
  const clockRows=(saved?.attendance as typeof attendance|undefined)?.filter(a=>!/^AT-10[1-5]$/.test(a.id))||[]
  lastSaved.current={demo:next,attendance:clockRows}
  setDemo(next)
  setAttendance(clockRows)
  setHandled([])
  setSync('Saved')
  setAuthUser(user)
  setApiConnected(true)
  setShowTwin(false)
  setLoginOpen(false)
  setRoleIndex(pendingRole)
  setBranch([0,1,8].includes(pendingRole)?'all':user.branchIds[0]||'')
  setScene('transition')
  hydrated.current=true
 }
 useEffect(()=>{
  let mounted=true
  void checkBackendHealth().then(async h=>{
   if(!mounted)return
   setApiConnected(h.ok)
   if(h.ok){
    const me=await fetchCurrentUser()
    if(mounted&&me&&!hydrated.current)setAuthUser(me)
   }
  })
  return ()=>{mounted=false}
 },[])
 useEffect(()=>{
  if(!hydrated.current||!authUser||lastSaved.current?.demo===demo&&lastSaved.current.attendance===attendance)return
  const current={demo,attendance}
  const previous=lastSaved.current?.demo.jobs
  const queue=pendingJobs.current
  if(authUser.permissions.includes('jobs:write') && previous!==demo.jobs){
    const before=new Map(previous?.map(j=>[j.id,j]))
    for(const j of demo.jobs) if(j.shared && before.get(j.id)!==j)queue.set(j.id,j)
  }
  lastSaved.current=current
  setSync('Saving…')
  const token=getAuthToken()
  const api=directory.current
  const pending=saveQueue.current.then(async()=>{
    if(!token)return false
    const changed=[...queue.values()].filter(j=>demo.jobs.includes(j))
    await api?.save(demo,activeBranch)
    await publishWorkshop(demo,changed,token,authUser)
    for(const j of changed)if(queue.get(j.id)===j)queue.delete(j.id)
    return savePersistedState({...current,demo:api?.snapshot(demo)??demo},token)
  }).catch(e=>{setToast(e.message);return false})
  saveQueue.current=pending
  void pending.then(ok=>{
   if(lastSaved.current===current)setSync(ok?'Saved':'Save failed')
  })
 },[demo,attendance,authUser])
 useEffect(()=>{
  if(!authUser || !entered)return
  const check=async()=>{
    if(document.visibilityState==='hidden')return
    const me=await fetchCurrentUser()
    if(!cancelled && ((!me && !getAuthToken()) || me && (me.id!==authUser.id||me.roleKey!==authUser.roleKey))){
      signOut()
    }
  }
  let cancelled=false
  const id=window.setInterval(check,60000)
  window.addEventListener('focus',check)
  return ()=>{cancelled=true;window.clearInterval(id);window.removeEventListener('focus',check)}
 },[authUser,entered])
 useEffect(()=>{
  window.scrollTo(0,0)
  const heading=document.querySelector('h1')
  if(!heading)return
  heading.tabIndex=-1
  heading.focus({preventScroll:true})
 },[scene])
 const finishEntry=()=>{
  setRoleIndex(pendingRole)
  setBranch([0,1,8].includes(pendingRole)?'all':authUser?.branchIds[0]||'')
  go('Dashboard')
  setEntered(true)
  setScene('app')
 }
 const enterWorkspace=()=>setLoginOpen(true)
 const getJob=(id:string)=>jobs.find(j=>j.id===id)
 const work=(j:Job)=> j.div==='repair'?repairWritable&&(!tech||j.tech===authUser?.fullName):washWritable
 const generic=(key:string,create=false)=> {
  const cfg=workspaces[key]; if(!cfg)return null
  const editable=superAdmin||(key==='Notifications'&&!portal)||(!['Tenants','Support tickets'].includes(key)&&(mainTabs.Inventory.includes(key)?stockWritable:key==='Targets'?role.nav.includes('Reports'):mainTabs.Employees.includes(key)?empWritable:mainTabs['Billing & Finance'].includes(key)?billWritable:owner||[2,3,9].includes(roleIndex)))
  const items=key==='Receivables'?visibleBills.filter(b=>outstanding(b)>0).map(b=>({id:b.id,title:`${b.id} · ${b.job}`,branch:b.branch,owner:vehicleName(getJob(b.job)?.vehicle||''),status:b.paid?'Part paid':'Outstanding',value:money(outstanding(b)),notes:'',date:b.date})): (records[key]||[]).filter(r=>scoped(r.branch)&&(!portal||(key==='Membership'&&r.owner===client)||(key==='Notifications'&&visibleJobs.some(j=>r.value===j.id))))
  const edit=(r?:RecordRow)=>{
   if(!editable&&r)return show(r.title,<div className="grid gap-2"><p>{r.owner} · {r.value}</p><p>{r.notes}</p><Status value={r.status}/></div>)
   if(!editable)return denied()
   const claimNotes=(r?.notes||'').split(' | ')
   const claimFields:Spec[]=key==='Claims'?[{key:'doc',label:'Document reference',value:claimNotes[0],optional:true},{key:'approved',label:'Approved amount (₹)',value:claimNotes[1],type:'number',min:0,optional:true},{key:'nonPayable',label:'Non-payable amount (₹)',value:claimNotes[2],type:'number',min:0,optional:true},{key:'customerPayable',label:'Customer-payable amount (₹)',value:claimNotes[3],type:'number',min:0,optional:true}]:[]
   form(r?`Edit ${r.id}`:`New · ${key}`,[{key:'title',label:cfg.item,value:r?.title},{key:'owner',label:cfg.owner,value:r?.owner},{key:'value',label:cfg.value,value:r?.value,type:/₹|Days|Hours/.test(cfg.value)&&key!=='Shifts'?'number':'text',min:0},{key:'branch',label:'Branch',options:allowedBranches,value:r?.branch||activeBranch},{key:'status',label:'Status',options:key==='Procurement'&&!canApprovePurchases?cfg.stages.slice(Math.max(0,cfg.stages.indexOf(r?.status||'Requested')),r&&r.status!=='Requested'?undefined:1):cfg.stages,value:r?.status},{key:'date',label:'Record date',type:'date',value:r?.date||localDay()},...claimFields,{key:'notes',label:'Notes',value:key==='Claims'?claimNotes[4]:r?.notes,optional:true}],'Save record',v=>{
    const notes=key==='Claims'?[v.doc,v.approved,v.nonPayable,v.customerPayable,v.notes].join(' | '):v.notes
    updateRecord(key,{id:r?.id||uniqueId('D'),title:v.title,branch:v.branch,owner:v.owner,value:v.value,status:v.status,notes,date:v.date});if(page==='Dashboard'&&key!=='Tenants'&&key!=='Procurement'){const destination=Object.keys(mainTabs).find(k=>mainTabs[k].includes(key));if(destination)go(destination,key)}done('Record saved.')
   },cfg.about)
  }
  if(create){edit();return null}
  return <section className={`${panel} p-4 sm:p-5`}><div className="mb-4 flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-extrabold">{key}</h2><p className="mt-1 text-muted">{cfg.about}</p></div>{editable&&!['Receivables','Stock movements'].includes(key)&&<button className={primary} onClick={()=>edit()}><Icon name="plus" size={17}/>New {cfg.item.toLowerCase()}</button>}</div><FilterBar suggestions={items.flatMap(r=>[r.title,r.owner,r.id])} {...{query,setQuery,filter,setFilter,sort,setSort}} options={['All statuses',...cfg.stages]}/>
   <DataTable head={['Record',cfg.owner,cfg.value,'Branch','Status','Action']} rows={sortFilter(items,r=>`${r.id} ${r.title} ${r.owner}`,r=>r.status).map(r=>[<><strong>{r.title}</strong><span className="block text-muted">{r.id}{key==='Claims'?` · ${Math.max(0,Math.floor((Date.now()-new Date(`${r.date}T00:00:00`).getTime())/86400000))} days` : ''}</span></>,r.owner,r.value,branchName(r.branch),<Status value={r.status}/>,<span className="flex flex-wrap justify-end gap-1 md:justify-start"><button className={rowButton} onClick={()=>key==='Receivables'?invoiceView(bills.find(b=>b.id===r.id)!):key==='Stock movements'?show(r.id,<p>{r.title} · {r.owner} · {r.value} {r.notes}</p>):edit(r)}>{key==='Receivables'?'Invoice':key==='Stock movements'?'Details':'Open'}<Icon name="right" size={14}/></button>{editable&&cfg.stages.indexOf(r.status)<cfg.stages.length-1&&!['Receivables','Stock movements'].includes(key)&&<button className={rowButton} onClick={()=>{const next=cfg.stages[cfg.stages.indexOf(r.status)+1];if(!editable)return denied();if(key==='Procurement' && next==='Approved'&&!canApprovePurchases)return denied('Purchase approvals require a platform, business or branch administrator.');confirm(next,`Move ${r.title} to ${next}?`,next,()=>{updateRecord(key,{...r,status:next});done(`${r.id} updated to ${next}.`)})}}>{cfg.stages[cfg.stages.indexOf(r.status)+1]}</button>}</span>])}/>
   {key==='Payroll'&&<div className="mt-4 flex flex-wrap gap-2"><button className={secondary} onClick={()=>exportCsv('draft-payslips',[['Reference','Employee','Draft amount'],...items.map(x=>[x.id,x.owner,x.value])])}><Icon name="download" size={16}/>Draft payslips</button><button className={secondary} onClick={()=>show('EPF / ESI export placeholder',<p>Statutory rules and export schemas are intentionally not implemented. No compliance filing is generated.</p>)}>EPF / ESI preparation</button></div>}
  </section>
 }
 function sortFilter<T>(items:T[],text:(r:T)=>string,status?:(r:T)=>string) {
  const list=items.filter(r=>(!query||text(r).toLowerCase().includes(query.toLowerCase().trim()))&&(!status||filter==='All statuses'||status(r)===filter))
  return sort==='Name A–Z'?[...list].sort((a,b)=>text(a).localeCompare(text(b))):sort==='Oldest first'?[...list].reverse():list
 }
 function exportCsv(name:string,rows:(string|number)[][]) {
  const csv=rows.map(row=>row.map(v=>`"${String(v).replaceAll('"','""')}"`).join(',')).join('\n')
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=url;a.download=`${name}.csv`;a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);setToast('Demo CSV exported.')
 }
 function repairForm(appointment=false,vehicleId?:string,site=activeBranch,initialBay='') {
  if(!repairWritable||tech)return denied()
  show(appointment?'Schedule repair appointment':'New job card',<ScalableRepairModal appointment={appointment} initialBay={initialBay}
   initialVehicleId={vehicleId} vehicles={vehicles} branches={allowedBranches} employees={employees} jobs={jobs} activeBranch={site}
   onCancel={close} onSave={v=>{
    let vehicle=vehicles.find(x=>x.id===v.vehicleId)
    if(v.newCustomer&&v.newVehicle){
      const customer={...v.newCustomer,branch:v.branch,id:uniqueId('CU')}
      vehicle={...v.newVehicle,branch:v.branch,id:uniqueId('VH'),owner:customer.id,insurance:'',warranty:''}
      const created=vehicle
      setCustomers(old=>[customer,...old])
      setVehicles(old=>[created,...old])
    }
    if(!vehicle)return
    const j:Job={...jobTemplate('repair',uniqueId('RO'),vehicle.id,v.branch,v.title,appointment?'Scheduled':'Checked In',v.bay,v.tech,v.estimatedCost),
     shared:true,complaint:v.notes,scope:[{name:v.title,amount:v.estimatedCost}],advisor:authUser?.fullName,date:v.date,slot:v.slot,notes:v.notes,promised:v.promised,priority:v.priority,damage:v.damage,duration:v.duration,conditionRequired:true}
    setJobs(old=>[j,...old])
    if(branch!=='all'&&branch!==j.branch)setBranch(j.branch)
    open(j)
    notify(appointment?'Repair appointment booked':'Job card created',j.id,j.branch)
    if(!appointment&&v.captureNow)captureCondition(j,'intake',vehicle)
    else done(j.id+(appointment?' scheduled.':' created.'))
   }}/>, 'Link the customer and vehicle, plan the work and record the initial estimate.')
 }
 function captureCondition(j:Job,phase:ConditionPhase,vehicle=vehicles.find(v=>v.id===j.vehicle)) {
  if(portal||!work(j))return denied()
  if(j[phase])return
  const reviewer=(authUser?.fullName||'')+' · '+role.name
  const handover=phase==='handover'
  show(handover?'Capture handover condition':'Capture intake condition',<ConditionForm key={`${j.id}-${phase}`} phase={phase} previous={handover?j.intake:undefined} odometer={Number(vehicle?.km)||0} reviewer={reviewer} areas={j.damage} onSave={record=>{
   updateJob(j.id,{[phase]:record,...(!handover?{damage:record.areas,status:j.status==='Scheduled'?'Checked In':j.status==='Checked In'?'Inspection':j.status}:{})})
   done(handover?'Handover condition saved. Review it with the customer before release.':'Intake condition saved to the job card.')
  }}/>,`${j.id} · ${vehicle?.reg||j.vehicle} · ${vehicleName(j.vehicle)} · ${branchName(j.branch)}`)
 }
 function photoPreview(p:ConditionPhoto) {
  show(`${p.label} · ${p.sample?'Demo condition photo':'Condition photo'}`,<div className="relative grid min-h-28 place-items-center overflow-hidden rounded-lg bg-page"><span className="absolute text-muted">Photo not available</span><img src={p.src} alt={`${p.label} vehicle condition`} className="relative max-h-[62dvh] w-full object-contain" onError={e=>e.currentTarget.hidden=true}/></div>)
 }
 function bookWash(serviceIndex=1,walkIn=false,vehicleId?:string,site=activeBranch,preferredBay='') {
  if(!washWritable&&!portal)return denied()
  if(!shownVehicles.length){go('Customers');setToast('Add a vehicle to book a wash.');return}
  show(walkIn?'New walk-in token':'Book a wash',<Booking initialCategory={tab==='Service catalogue'?washClass:undefined} serviceIndex={serviceIndex} vehicles={shownVehicles} branches={allowedBranches} jobs={jobs} branchId={site} preferredBay={preferredBay} vehicleId={vehicleId} walkIn={walkIn} onSave={v=>{
   const j={...jobTemplate('wash',uniqueId('WD'),v.vehicle,v.branch,v.title,walkIn?'Arrived':'Booked'),...v,shared:!portal,advisor:authUser?.fullName}
   setJobs(old=>[j,...old]);notify(walkIn?'Walk-in token created':'Booking confirmed',j.id,j.branch);if(branch!=='all'&&branch!==j.branch)setBranch(j.branch);open(j);done(`${walkIn?'Walk-in token':'Booking confirmed'} · ${j.id}`)
  }}/>, 'Booking saved in the workspace. No messages or payments are sent.')
 }
 function editBranch(b?:Branch) {
  if(!broad)return denied('Only platform and business admins can activate or configure branches.')
  show(b?'Configure branch':'Create a branch',<BranchWizard managers={employees.filter(e=>e.role==='Branch Manager'||e.role==='Workshop Manager')} existing={b} onSave={v=>{
   const next={...v,id:b?.id||`BR-${String(branches.length+1).padStart(2,'0')}`}
   setBranches(old=>b?old.map(x=>x.id===b.id?next:x):[...old,next]);setEmployees(old=>old.map(e=>e.name===v.manager?{...e,branch:next.id}:e));go('Branches');setBranch('all');setBranchDetail(next.id);done(`${next.name} ${b?'updated':'activated'}.`)
  }}/>, 'Set operating hours, workshop and wash capacity, pricing and manager assignment.')
 }
 function invoiceView(b:Bill) {
  if(!b)return
  const j=getJob(b.job)
  show(`${b.id} · ${j?.div==='wash'?'Wash':'Repair'} invoice`,<div className="grid gap-4">
   <div className="flex flex-wrap justify-between gap-2"><span className="font-extrabold">{b.job} · {j?vehicleName(j.vehicle):''}</span><Status value={b.status}/></div>
   {b.lines&&<DataTable head={['Item','Qty','Rate','Discount','Amount']} rows={b.lines.map(l=>[l.description,l.qty,money(l.rate),money(l.discount),money(l.qty*l.rate-l.discount)])}/>}
   <div className="grid gap-2 rounded-lg bg-page p-4">{[['Subtotal',b.base],[`${b.interState?'IGST':'CGST + SGST'} (${b.tax}%)`,total(b)-b.base],['Invoice total',total(b)],['Paid',b.paid],['Balance',outstanding(b)],...(!portal&&j&&b.status!=='Refunded'?[['Illustrative direct cost',jobCost(j)],['Contribution before overhead',margin(j,b.base)]]:[])].map(([label,amount])=><div key={label} className="flex justify-between gap-2"><span>{label}</span><strong>{money(Number(amount))}</strong></div>)}</div>

   {b.entries.length>0&&<DataTable head={['Receipt','Payment method','Reference','Amount']} rows={b.entries.map((e,i)=>[`${b.id}-R${i+1}`,e.method,e.reference||'—',money(e.amount)])}/>}

   <div className="flex flex-wrap gap-2">{outstanding(b)>0&&!portal&&billWritable&&<button className={primary} onClick={()=>payment(b)}>Record / split payment</button>}{b.entries.length>0&&<button className={secondary} onClick={()=>exportCsv(b.id,[['Receipt','Method','Reference','Amount'],...b.entries.map((e,i)=>[`${b.id}-R${i+1}`,e.method,e.reference||'',e.amount])])}>Download receipt</button>}{b.paid>0&&b.status!=='Refunded'&&!portal&&<button className={secondary} onClick={()=>{if(!billWritable)return denied();confirm('Refund and credit note',`Record a full refund of ${money(b.paid)} and issue credit note CN-${b.id.split('-')[1]}?`,'Issue credit note',async()=>{try{await call('finance/invoices/'+b.id+'/credit-notes',getAuthToken()!,{amount:b.paid,reason:'Refund confirmed by cashier'})}catch(e){setError((e as Error).message);return}setBills(old=>old.map(x=>x.id===b.id?{...x,paid:0,status:'Refunded'}:x));done(`Credit note CN-${b.id.split('-')[1]} issued.`)})}}>Refund / credit note</button>}</div>
  </div>,`${branchName(b.branch)} · ${dayLabel(b.date)}`)
 }
 function payment(b:Bill) {
  if(!billWritable||portal)return denied()
  show('Payment · '+b.id,<Payment balance={outstanding(b)} save={async rows=>{
   if(!authUser?.permissions.includes('billing:write'))return denied()
   try{
    await call('finance/invoices/'+b.id+'/payments',getAuthToken()!,{payments:rows.map(r=>({mode:r.method,amount:r.amount,reference_no:r.reference||''}))})
   }catch(e){setError((e as Error).message);return}
   const paid=rows.reduce((sum,r)=>sum+r.amount,0)
   const updated={...b,paid:b.paid+paid,method:rows.length>1?'Split':rows[0].method,entries:[...b.entries,...rows],status:paid===outstanding(b)?'Paid':'Part paid'}
   setBills(old=>old.map(x=>x.id===b.id?updated:x));invoiceView(updated)
  }}/>)







 }
 function createInvoice(j:Job) {
  const found=bills.find(b=>b.job===j.id)
  if(found)return invoiceView(found)
  if(!authUser?.permissions.includes('billing:write'))return denied('A cashier or branch administrator must issue this invoice.')
  if(!['Ready for Delivery','Ready for Pickup','Completed'].includes(j.status)){setToast('Complete QC before generating the invoice.');return}
  show('Create itemised invoice',<ScalableInvoiceBuilder scope={j.scope?.filter(x=>!j.rejected.includes(x.name))} jobTitle={j.title} wash={j.div==='wash'} initialAmount={j.amount} onCancel={close} onSave={async v=>{
    if(!await saveQueue.current)return setError('Save the job first.')
    let invoice
    try{
      invoice=await call('finance/invoices',getAuthToken()!,{workspace:true,job_id:j.id,branch_id:j.branch,customer:customers.find(c=>c.id===vehicles.find(v=>v.id===j.vehicle)?.owner)?.name||j.vehicle,items:v.lines,gst_rate:v.tax/100,interstate:v.interState,discount_amount:v.lines.reduce((sum,r)=>sum+r.discount,0)})
    }catch(e){setError((e as Error).message);return}
    const paid=v.immediatePay
    const b:Bill={id:invoice.id,job:j.id,branch:j.branch,base:v.base,tax:v.tax,lines:v.lines,interState:v.interState,paid,method:paid?v.method:'—',status:paid?'Part paid':'Unpaid',entries:paid?[{amount:paid,method:v.method}]:[],date:localDay()}
    if(paid===total(b))b.status='Paid'
    setBills(old=>[b,...old]);if(role.nav.includes('Billing & Finance'))go('Billing & Finance','Invoices');invoiceView(b);setToast(b.id+' generated.')
  }}/>,j.id+' · '+vehicleName(j.vehicle))
 }
 function stockMovement(part:typeof parts[number], linked?:Job) {
  if(!stockWritable)return denied()
  const jobOptions=jobs.filter(j=>j.div==='repair'&&j.branch===part.branch&&!['Cancelled','Completed'].includes(j.status)).map(j=>({id:j.id,name:`${j.id} · ${vehicleName(j.vehicle)}`}))
  form(`Move stock · ${part.id}`,[{key:'mode',label:'Movement',options:['Issue','Reserve','Return','Adjustment (+)','Adjustment (−)','Transfer'],value:'Issue'},{key:'qty',label:`Quantity (${part.unit})`,type:'number',min:1,value:'1'},{key:'job',label:'Repair job card',options:jobOptions,value:linked?.id,optional:!linked},{key:'target',label:'Transfer destination',options:branches.filter(b=>b.id!==part.branch),optional:true},{key:'notes',label:'Reason / reference',optional:true}],'Record movement',v=>{
   const q=+v.qty, unreserved=part.stock-part.reserved, subtract=['Issue','Adjustment (−)','Transfer'].includes(v.mode)
   if((v.mode==='Issue'&&q>part.stock)|| (['Reserve','Transfer','Adjustment (−)'].includes(v.mode)&&q>unreserved)){setError('Insufficient available stock for this movement.');return}
   if(['Issue','Reserve','Return'].includes(v.mode)&&!v.job){setError('Choose a job card for issues, reservations or returns.');return}
   if(v.mode==='Transfer'&&!v.target){setError('Choose a destination for the transfer.');return}
   setParts(old=>{
    const dest=old.find(p=>p.oem===part.oem&&p.branch===v.target)
    const next=old.map(p=>p.id===part.id?{...p,stock:p.stock+(subtract?-q:['Return','Adjustment (+)'].includes(v.mode)?q:0),reserved:Math.max(0,p.reserved+(v.mode==='Reserve'?q:v.mode==='Issue'?-q:0))}:v.mode==='Transfer'&&dest?.id===p.id?{...p,stock:p.stock+q}:p)
    return v.mode==='Transfer'&&!dest?[...next,{...part,id:uniqueId('PT'),branch:v.target,stock:q,reserved:0}]:next
   })
   updateRecord('Stock movements',{id:`MOV-${Date.now().toString().slice(-7)}`,title:`${v.mode} · ${part.name}`,branch:part.branch,owner:v.job||branchName(v.target)||'Adjustment',value:`${q} ${part.unit}`,status:'Recorded',notes:v.notes,date:localDay()})
   if(v.mode==='Issue'&&v.job){const j=getJob(v.job);if(j)updateJob(j.id,{issued:[...(j.issued||[]),{oem:part.oem,qty:q,cost:q*part.price,name:part.name}]})}
   done(`${v.mode} recorded · ${q} ${part.unit}.`)
  },`${part.name} · ${part.stock} on hand · ${part.reserved} reserved`)
 }
 function changeStatus(j:Job,status:string) {
  if(!work(j))return denied()
  const stamp=new Date().toISOString()
  const changes:Partial<Job>={status,statusAt:stamp,...(status==='Completed'?{finishedAt:stamp}:{})}
  if(j.timer && status!=='Work in Progress'){changes.seconds=j.seconds+Math.floor((Date.now()-j.timer)/1000);changes.timer=0}
  updateJob(j.id,changes,`${j.id} moved to ${status}.`)
  if(['Estimate Pending','Ready for Delivery','Ready for Pickup','Completed','Work in Progress'].includes(status))notify(status==='Estimate Pending'?'Estimate approval requested':status==='Ready for Delivery'?'Vehicle ready':status==='Ready for Pickup'?'Wash completed':status==='Completed'?'Feedback requested':'Repair progress',j.id,j.branch)
 }
 function acceptAllocation(j:Job,a:Assignment,date:string) {
  if(!repairWritable||tech||!visibleJobs.some(x=>x.id===j.id)||date<localDay())return denied()
  const allowed=allocate(demo,j,date,a.start).choices.some(x=>x.tech.id===a.tech.id&&x.bay===a.bay&&x.start===a.start)
  if(!allowed){setToast('That assignment is no longer available. Choose another option.');return}
  updateJob(j.id,{tech:a.tech.name,bay:a.bay,allocation:{techId:a.tech.id,day:date,start:a.start,end:a.end}},`${j.id} assigned to ${a.tech.name} · ${a.bay} at ${clock(a.start)}.`)
  notify('Workshop assignment updated',j.id,j.branch)
 }
 function actOnAlert(a:Alert){
  const mark=()=>setHandled(old=>[...new Set([...old,a.id])])
  const j=a.job
  if(a.action==='allocate'){focus('Resource Allocation',j?.id||'');return}
  if(a.action==='promise'&&j){
   if(!work(j)||tech)return denied()
   form('Review promised delivery',[{key:'promise',label:'New promised date and time',type:'datetime-local',value:j.promised?.slice(0,16)||`${localDay()}T17:30`}],'Save promise',v=>{if(+new Date(v.promise)<=Date.now()){setError('Choose a future delivery time.');return}updateJob(j.id,{promised:v.promise});notify('Promised pickup time updated',j.id,j.branch);mark();done('Pickup promise updated in the shared order.')});return
  }
  if(a.action==='stock'&&j){
   const source=alternateStock(demo,j,parts)
   const qty=missing(demo,j)
   if(source&&qty>0&&stockWritable){
    confirm('Review cross-branch transfer',`Move ${qty} ${source.unit} of ${source.name} from ${branchName(source.branch)} to ${branchName(j.branch)} for ${j.id}.`,'Transfer available stock',()=>{
     setParts(old=>{
      const target=old.find(p=>p.branch===j.branch&&p.oem===source.oem)
      const list=old.map(p=>p.id===source.id?{...p,stock:p.stock-qty}:p.id===target?.id?{...p,stock:p.stock+qty}:p)
      return target?list:[...list,{...source,id:idFor('PT',old,106),branch:j.branch,stock:qty,reserved:0}]
     })
     updateRecord('Stock movements',{id:`MOV-${crypto.randomUUID()}`,title:`Transfer · ${source.name}`,branch:j.branch,owner:j.id,value:`${qty} ${source.unit}`,status:'Recorded',notes:`From ${source.branch} to ${j.branch}`,date:localDay()})
     notify('Required stock transferred',j.id,j.branch);mark();done('Stock transferred. Availability and alerts updated.')
    });return
   }
   show('Part availability',<div className="grid gap-3"><p>{source?`${source.name} is available at ${branchName(source.branch)}. Ask an authorised stock operator to transfer it.`:`No branch can currently cover ${qty||'the requested'} unit(s).`}</p>{role.nav.includes('Inventory')&&<button className={secondary} onClick={()=>{close();go('Inventory','Procurement')}}>Open procurement</button>}</div>);return
  }
  if(a.action==='approval'&&j){
   if(!work(j))return denied()
   const c=customers.find(c=>c.id===vehicles.find(v=>v.id===j.vehicle)?.owner)
   if(c?.channel==='No messages'){setToast('Customer opted out. Review the estimate in person.');return}
   notify('Reminder · Estimate approval requested',j.id,j.branch)
   mark();setToast('Approval reminder added to the inbox. Nothing was sent.');return
  }
  notify(`Manager review · ${a.reason}`,j?.id||a.branch,a.branch)
  mark();setToast('Manager review recorded in the inbox.')
 }
 function advanceJourney(j:Job,back=false){
  if(portal||tech||!work(j))return denied()
  const state=journey(j,records.Notifications)
  const next=state.stages[state.current+(back?-1:1)]
  if(!next)return
  if(back&&bills.some(b=>b.job===j.id&&b.paid>0))return denied('Resolve the payment before reopening this order.')
  if(!back&&next[1]==='Inspection'&&!j.intake)return captureCondition(j,'intake')
  if(!back&&next[1]==='Approved'&&!j.approved.length){open(j);setToast('Review the estimate before approval.');return}
  if(!back&&next[1]==='Work in Progress'&&missing(demo,j))return denied('Required parts are unavailable.')
  if(!back&&next[1]==='Completed'&&j.div==='repair'&&!j.handover)return captureCondition(j,'handover')
  form((back?'Revoke milestone · ':'Update milestone · ')+next[0],[{key:'reason',label:'Reason for change'}],'Confirm change',v=>{
   const at=new Date().toISOString()
   updateJob(j.id,{status:next[1],statusAt:at,finishedAt:next[1]==='Completed'?at:undefined,timer:0,
    ...(back&&next[1]==='Estimate Pending'?{approved:[],rejected:[]}:{}),
    stageHistory:[...(j.stageHistory||[]),{from:j.status,to:next[1],reason:v.reason,by:authUser?.fullName||'',at}]})
   notify('Journey · '+next[0],j.id,j.branch,'v'+j.version)
   done('Milestone updated')
  })
 }
























 function jobDetail(j:Job) {
  const v=vehicles.find(v=>v.id===j.vehicle),c=customers.find(c=>c.id===v?.owner), wash=j.div==='wash', stages=wash?washStages:repairStages, idx=stages.indexOf(j.status)
  const excluded=['Cancelled','No-show','On Hold'].includes(j.status)
  const next=j.status==='Scheduled'?'Checked In':idx>=0?stages[idx+1]:''
  const labels:Record<string,string>={'Checked In':'Check in vehicle','Inspection':'Start inspection','Diagnosis':'Record diagnosis','Estimate Pending':'Send estimate for approval','Awaiting Parts':'Request parts','Work in Progress':'Start work','QC':'Send to quality control','Ready for Delivery':'Mark ready for delivery','Completed':wash?'Complete pickup':'Complete delivery','Arrived':'Check in at wash reception','Pre-wash Inspection':'Start pre-wash inspection','Waiting':'Join wash queue','Washing':'Start wash','Drying/Finishing':'Move to drying / finishing','Quality Check':'Start quality check','Ready for Pickup':'Mark ready for pickup'}
  const checks=wash?['Protect cabin belongings','Wash and rinse complete','Dry and finish surfaces','Inspect wheels and glass']:['Verify customer concern','Complete assigned service','Torque and fluid checks','Road test / final verification']
  const estimateTotal=j.estimateTotal??j.amount
  const estimateItems=j.scope??[{name:j.title,amount:estimateTotal}]
  const selectedBill=bills.find(b=>b.job===j.id)
  const allowEstimate=portal||broad||[2,3,9].includes(roleIndex)
  const isInspection=['Inspection','Pre-wash Inspection'].includes(j.status)
  const needsIntake=!wash&&j.conditionRequired&&!j.intake
  const needsHandover=!wash&&j.conditionRequired&&!j.handover
  const inHandoverStage=['QC','Ready for Delivery'].includes(j.status)
  const saveEstimate=(supplement=false)=> {
   if(!work(j)||tech)return denied()
   if(needsIntake)return captureCondition(j,'intake')
   show(supplement?'Supplementary estimate':'Revise estimate',<EstimatePicker job={j} extra={supplement} save={(scope,notes)=>{
    const amount=scope.reduce((sum,line)=>sum+line.amount,0)
    const revisions=[...(j.revisions||[]),{version:j.version,amount:estimateTotal,notes:j.notes,scope:estimateItems}]
    updateJob(j.id,{scope,amount,estimateTotal:amount,revisions,notes,version:j.version+1,approved:[],rejected:[],status:'Estimate Pending'})
    done('Estimate saved for approval.')
   }}/>)




  }
  const advance=()=>{
   if(!work(j))return denied()
   if(needsIntake)return captureCondition(j,'intake')
   if(needsHandover&&['Ready for Delivery','Completed'].includes(next))return captureCondition(j,'handover')
   if(next==='Diagnosis')return form('Record diagnosis',[{key:'notes',label:'Findings / fault codes',value:j.notes,optional:true}],'Save diagnosis',v=>{updateJob(j.id,{notes:v.notes,status:'Diagnosis'});done('Diagnosis saved.')})
   if(next==='Estimate Pending')return saveEstimate()
   if(next==='Awaiting Parts')return form('Request parts',[{key:'part',label:'Part / consumable',options:parts.filter(p=>p.branch===j.branch).map(p=>({id:p.id,name:p.name}))},{key:'qty',label:'Quantity',type:'number',min:1,value:'1'}],'Send parts request',v=>{const part=parts.find(p=>p.id===v.part);if(!part)return;updateJob(j.id,{status:'Awaiting Parts',requirement:{oem:part.oem,qty:+v.qty}});updateRecord('Procurement',{id:`PR-${Date.now().toString().slice(-7)}`,title:part.name,owner:`Job card ${j.id}`,value:v.qty,branch:j.branch,status:'Requested',date:localDay(),notes:'Parts request'});done('Parts request added to procurement.')})
   if(next==='Work in Progress'&&missing(demo,j)){setToast('Required stock is unavailable. Restore or transfer stock first.');return}
   if(next==='Completed'&&!selectedBill)return createInvoice(j)
   if(next==='Ready for Delivery'||next==='Ready for Pickup')return confirm('Confirm quality check',`Confirm the ${wash?'wash finish':'repair and safety checks'} passed for ${j.id}?`,labels[next],()=>{changeStatus(j,next);close()})
   if(next)changeStatus(j,next)
  }
  const primaryLabel=needsIntake?'Capture intake condition':needsHandover&&['Ready for Delivery','Completed'].includes(next)?'Capture handover condition':next==='Completed'&&!selectedBill?'Generate invoice':labels[next]||next
  const acknowledge=()=>{
   if(!portal&&!work(j))return denied()
   const record=(by:string,method:string)=>{updateJob(j.id,{conditionReceipt:{at:new Date().toISOString(),by,method}});done('Handover acknowledgement recorded.')}
   if(portal)return confirm('Acknowledge condition record','Confirm that you reviewed the intake and handover photos and notes. This is a demo acknowledgement, not a waiver or signature.','Acknowledge review',()=>record(c?.name||'Demo customer','Acknowledged in customer portal'))
   form('Record handover acknowledgement',[{key:'name',label:'Reviewed with',value:c?.name},{key:'method',label:'Review outcome',options:['Customer reviewed in person','Customer declined to acknowledge','Representative reviewed in person']}],'Save review outcome',v=>record(v.name,v.method),'Record what happened at handover. This is not a customer signature.')
  }
  const estimateChoice=(item:string,yes:boolean)=>{
   if(!allowEstimate)return denied()
   updateJob(j.id,{approved:yes?[...new Set([...j.approved,item])]:j.approved.filter(x=>x!==item),rejected:!yes?[...new Set([...j.rejected,item])]:j.rejected.filter(x=>x!==item)})
  }
  const submitEstimate=()=>{
   if(!allowEstimate||j.status!=='Estimate Pending'||j.approved.length+j.rejected.length<estimateItems.length)return
   const approved=estimateItems.reduce((sum,i)=>sum+(j.approved.includes(i.name)?i.amount:0),0)
   updateJob(j.id,{status:approved?'Approved':'On Hold',amount:approved||j.amount,estimateTotal,decisionLog:[...(j.decisionLog||[]),{at:new Date().toISOString(),version:j.version,approved:j.approved,rejected:j.rejected}]},approved?'Approved scope saved.':'Estimate rejected and job put on hold.')
   notify(approved?'Estimate approved':'Estimate put on hold',j.id,j.branch)
  }
  const clock=j.seconds+(j.timer?Math.max(0,Math.floor((tick-j.timer)/1000)):0)
  const timer=`${String(Math.floor(clock/3600)).padStart(2,'0')}:${String(Math.floor(clock/60)%60).padStart(2,'0')}:${String(clock%60).padStart(2,'0')}`
  return <div className="grid gap-4">
   <button className={`${rowButton} w-fit`} onClick={()=>go(wash?'Car Wash & Detailing':'Workshop')}><Icon name="right" className="rotate-180" size={16}/>Back to {wash?'wash queue':'workshop'}</button>
   <PageTitle title={`${j.id} · ${vehicleName(j.vehicle)}`} eyebrow={wash?'Wash order':'Repair job card'} description={`${j.title} · ${v?.reg||j.vehicle} · ${branchName(j.branch)}`} actions={<><Status value={j.status}/>{selectedBill&&<button className={secondary} onClick={()=>invoiceView(selectedBill)}><Icon name="wallet" size={17}/>View invoice</button>}</>}/>
   <section className={`${panel} flex flex-wrap items-center gap-2 p-3`} aria-label="Linked workspaces">
    {role.nav.includes('Vehicle Passport')&&<button className={secondary} onClick={()=>focus('Vehicle Passport',j.vehicle)}>Vehicle Passport</button>}
    {role.nav.includes('Vehicle Journey')&&<button className={secondary} onClick={()=>focus('Vehicle Journey',j.id)}>Track journey</button>}
    {!wash&&role.nav.includes('Resource Allocation')&&<button className={secondary} onClick={()=>focus('Resource Allocation',j.id)}>Plan allocation</button>}
    {!wash&&j.requirement&&<p className="text-muted">Required: {j.requirement.qty} × {j.requirement.oem} · {missing(demo,j)?`${missing(demo,j)} unavailable`:'Available or issued'}</p>}
    {!wash&&j.requirement&&stockWritable&&parts.some(p=>p.branch===j.branch&&p.oem===j.requirement?.oem)&&<button className={secondary} onClick={()=>stockMovement(parts.find(p=>p.branch===j.branch&&p.oem===j.requirement!.oem)!,j)}>Manage required stock</button>}
   </section>
   <section className={panel+' p-4'}><h2 className="font-bold">Reason for visit</h2><p>{j.complaint||j.notes||j.title}</p><h3 className="mt-3 font-bold">Requested services</h3>{estimateItems.map(item=><p key={item.name}>{item.name} · {money(item.amount)}</p>)}</section>
   <div className={`${panel} grid gap-3 p-4 sm:p-5`}><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-lg font-extrabold">{wash?'Wash progression':'Repair progression'}</h2><p className="text-muted">{dayLabel(j.date)} {j.slot&&`· ${j.slot}`} · {j.bay||'Unassigned bay'} · {j.tech||'Unassigned technician'}</p></div>{work(j)&&!tech&&<button className={secondary} onClick={()=>{if(!work(j)||tech)return denied();const b=branches.find(b=>b.id===j.branch);form('Allocate bay & technician',[{key:'bay',label:'Bay',options:Array.from({length:(wash?b?.wash:b?.bays)||1},(_,i)=>`${wash?'Wash':'Bay'} ${String(i+1).padStart(2,'0')}`),value:j.bay,optional:true},{key:'tech',label:'Technician',options:employees.filter(e=>e.branch===j.branch&&/technician|mechanic/i.test(e.role)).map(e=>e.name),value:j.tech,optional:true}],'Update allocation',v=>{const conflict=jobs.some(other=>other.id!==j.id&&other.branch===j.branch&&other.bay===v.bay&&v.bay&&!['Completed','Cancelled','Ready for Pickup','Ready for Delivery','Booked','No-show'].includes(other.status));if(conflict){setError('This bay is occupied. Select another bay.');return}updateJob(j.id,v);done('Bay and technician updated.')})}}>Allocate bay</button>}</div>
    <div className="flex flex-wrap gap-2">{stages.map((s,i)=><span key={s} className={`rounded-md border px-2.5 py-1 text-xs font-extrabold ${i===idx?'border-pit bg-[#2563eb]/20 text-[#93c5fd]':i<idx?'border-line bg-page text-muted':'border-line text-muted'}`}>{String(i+1).padStart(2,'0')} · {s}</span>)}</div>
    <div className="flex flex-wrap gap-2 border-t border-line pt-3">
    {work(j)&&next&&next!=='Approved'&&(!tech||next!=='Completed')&&<button className={primary} onClick={advance}>{primaryLabel}<Icon name="arrow" size={16}/></button>}
    {work(j)&&j.status==='Approved'&&<button className={secondary} disabled={missing(demo,j)>0} onClick={()=>changeStatus(j,'Work in Progress')}>{j.requirement?'Start work':'Start work without parts'}</button>}
    {stockWritable&&j.status==='Awaiting Parts'&&<button className={secondary} onClick={()=>show('Issue parts against job card',<div className="grid gap-2">{parts.filter(p=>p.branch===j.branch).map(p=><button key={p.id} className={`${secondary} justify-between`} onClick={()=>stockMovement(p,j)}>{p.name}<span>{p.stock} {p.unit}</span></button>)}</div>)}>Issue from stock</button>}
    {work(j)&&['QC','Quality Check'].includes(j.status)&&<button className={secondary} onClick={()=>{if(!work(j))return denied();updateJob(j.id,{rework:(j.rework||0)+1,...(j.handover?{handover:undefined,conditionReceipt:undefined,handoverHistory:[...(j.handoverHistory||[]),j.handover]}:{})});changeStatus(j,wash?'Washing':'Work in Progress')}}>Rework required</button>}
    {work(j)&&!tech&&!excluded&&j.status!=='Completed'&&<button className={secondary} onClick={()=>{if(!work(j)||tech)return denied();form('Manage order status',[{key:'status',label:'Exception status',options:wash?['Cancelled','No-show']:['On Hold','Cancelled']}],'Confirm status change',o=>{changeStatus(j,o.status);close()})}}>Exception status</button>}
    {work(j)&&j.status==='On Hold'&&<button className={primary} onClick={()=>changeStatus(j,'Inspection')}>Resume inspection</button>}
    {wash&&['Completed','Ready for Pickup'].includes(j.status)&&<button className={secondary} onClick={()=>bookWash(Math.max(0,services.findIndex(s=>s[0]===j.title)),false,j.vehicle)}>Rebook service</button>}
    {portal&&j.status==='Completed'&&<button className={secondary} onClick={()=>form('Service feedback',[{key:'rating',label:'Rating',options:['5 · Excellent','4 · Good','3 · Fair','2 · Poor','1 · Very poor']},{key:'notes',label:'Feedback',optional:true}],'Save feedback',o=>{notify(`${o.rating} · ${o.notes||'Feedback received'}`,j.id,j.branch);done('Demo feedback saved.')})}>Leave feedback</button>}
    </div>
   </div>
   {!wash&&<ConditionReport intake={j.intake} handover={j.handover} prior={j.handoverHistory} receipt={j.conditionReceipt} registration={v?.reg||j.vehicle} vin={v?.vin} onPreview={photoPreview} onIntake={!portal&&work(j)&&j.status!=='Completed'&&j.status!=='Cancelled'&&!j.intake?()=>captureCondition(j,'intake'):undefined} onHandover={!portal&&work(j)&&inHandoverStage&&j.intake&&!j.handover?()=>captureCondition(j,'handover'):undefined} onAcknowledge={(portal||work(j))&&['Ready for Delivery','Completed'].includes(j.status)?acknowledge:undefined}/>}
   <QrCodeCard value={`GARAGEOS:${wash?'WASH':'JOB'}:${j.id}:${v?.reg||j.vehicle}:${j.branch}`} title={`${wash?'Wash Token':'Job Card Check-In'} QR · ${j.id}`} subtitle="Scan at reception kiosk or bay tablet to open live status" size={104}/>
   <div className="grid gap-4 xl:grid-cols-2">
    <section className={`${panel} grid content-start gap-3 p-4 sm:p-5`}><h2 className="text-lg font-extrabold">{wash?'Reception & wash checklist':'Job card & labour'}</h2>
     <div className="grid gap-2 rounded-lg bg-page p-3"><p><strong>{c?.name}</strong> · {v?.reg}</p><p className="text-muted">{j.notes||(wash?'No reception notes or add-ons recorded.':'No diagnostic notes recorded.')}</p>{wash&&<p className="text-muted">{j.duration} min · {j.payment} · {money(j.amount)}</p>}</div>
     {!portal&&<><p className="text-muted">{wash?'Wash quality checks':'Required skill: '+skill(j)} · Rework count: {j.rework||0}</p>{[...checks,...(ready(j)?['Confirm pickup identity','Review keys and belongings','Explain the completed service']:[])].map(k=><label key={k} className="flex min-h-11 items-center gap-3 rounded-lg border border-line px-3"><input type="checkbox" disabled={!work(j)} checked={j.checks.includes(k)} className="accent-pit" onChange={()=>updateJob(j.id,{checks:j.checks.includes(k)?j.checks.filter(i=>i!==k):[...j.checks,k]})}/>{k}</label>)}</>}
     {!wash&&!portal&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-3"><span className="flex items-center gap-2 font-mono text-lg"><Icon name="timer"/>{timer}</span><button className={secondary} disabled={!work(j)||j.status==='Completed'} onClick={()=>{const now=Date.now();setTick(now);updateJob(j.id,j.timer?{seconds:j.seconds+Math.floor((now-j.timer)/1000),timer:0}:{timer:now})}}>{j.timer?'Stop labour timer':'Start labour timer'}</button></div>}
    </section>
    <section className={`${panel} grid content-start gap-3 p-4 sm:p-5`}><div className="flex items-center justify-between gap-2"><h2 className="text-lg font-extrabold">{wash?'Before / after photographs':'Inspection & damage map'}</h2><span className="text-xs font-extrabold text-pit">{wash?'CONDITION':j.intake?'INTAKE RECORD':'INSPECTION DRAFT'}</span></div>
    {!wash&&<><DamageMap areas={j.intake?.areas||j.damage} change={damage=>{if(work(j)&&!portal&&!j.intake)updateJob(j.id,{damage})}}/>{!portal&&!j.intake?<div className="flex flex-wrap gap-2">{['Front bumper','Left side','Right side','Rear bumper'].map(d=><button key={d} disabled={!work(j)} className={j.damage.includes(d)?primary:secondary} aria-pressed={j.damage.includes(d)} onClick={()=>updateJob(j.id,{damage:j.damage.includes(d)?j.damage.filter(x=>x!==d):[...j.damage,d]})}>{d}</button>)}</div>:<p className="text-muted">{(j.intake?.areas||j.damage).join(', ')||'No damage areas marked.'}{j.intake&&' · Saved at intake'}</p>}</>}
    {wash&&(['Before','After'] as const).map((label,i)=><div key={label}><strong>{label}</strong>{j.washPhotos?.[i]&&<img className="h-44 w-full rounded object-contain" src={j.washPhotos[i]} alt={label}/>}{work(j)&&!portal&&<input type="file" accept="image/*" aria-label={label+' wash photo'} onChange={async e=>{
      const file=e.target.files?.[0];if(!file)return
      try{const photo=await resize(file);setJobs(old=>old.map(x=>x.id===j.id?{...x,washPhotos:{...x.washPhotos,[i]:photo}}:x))}catch{setToast('Unable to read this image')}
    }}/>}</div>)}
    </section>
   </div>
   {!wash&&<section className={`${panel} grid gap-3 p-4 sm:p-5`}><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-lg font-extrabold">Estimate · version {j.version}</h2><p className="text-muted">Review individual line items before approving work.</p></div>{!portal&&!tech&&<div className="flex gap-2"><button className={secondary} onClick={()=>saveEstimate()}>Revise estimate</button>{j.amount>0&&<button className={secondary} onClick={()=>saveEstimate(true)}>Supplement</button>}</div>}</div>
    {j.amount>0?<><DataTable head={['Estimate item','Amount','Decision','Action']} rows={estimateItems.map(i=>[i.name,money(i.amount),<Status value={j.approved.includes(i.name)?'Approved':j.rejected.includes(i.name)?'Rejected':'Pending'}/>,j.status==='Estimate Pending'&&allowEstimate?<span className="flex gap-1"><button className={rowButton} aria-pressed={j.approved.includes(i.name)} onClick={()=>estimateChoice(i.name,true)}>Approve</button><button className={rowButton} aria-pressed={j.rejected.includes(i.name)} onClick={()=>estimateChoice(i.name,false)}>Reject</button></span>:'—'])}/>{j.status==='Estimate Pending'&&allowEstimate&&<div className="flex flex-wrap items-center gap-3"><button className={primary} disabled={j.approved.length+j.rejected.length<estimateItems.length} onClick={submitEstimate}>Submit decisions</button><p className="text-muted">Choose approve or reject for each item.</p></div>}<div className="flex flex-wrap gap-2">{Boolean(j.revisions?.length)&&<button className={secondary} onClick={()=>show('Estimate version history',<DataTable head={['Version','Subtotal','Scope']} rows={(j.revisions||[]).map(r=>[`v${r.version}`,money(r.amount),r.scope?.map(l=>l.name+" · "+money(l.amount)).join(", ")||r.notes||'—'])}/>)}>Version history</button>}{Boolean(j.decisionLog?.length)&&<button className={secondary} onClick={()=>show('Approval history',<DataTable head={['Version','Date','Approved','Rejected']} rows={(j.decisionLog||[]).map(r=>[`v${r.version}`,new Date(r.at).toLocaleString('en-IN'),r.approved.join(', ')||'—',r.rejected.join(', ')||'—'])}/>)}>Approval history</button>}</div></>:<Empty title="Estimate not created" text="Complete the diagnosis or create the first estimate."/>}
   </section>}
  </div>
 }
 function divisionScreen(wash:boolean) {
  const j=visibleJobs.find(j=>j.id===jobId)
  if(j)return jobDetail(j)
  const scope=visibleJobs.filter(j=>j.div===(wash?'wash':'repair'))
  const stages=wash?[...washStages,'No-show','Cancelled']:['Scheduled',...repairStages,'On Hold','Cancelled']
  const history=tab==='Job history'||tab==='Wash history'
  const relevant=scope.filter(j=>history?['Completed','Cancelled','No-show'].includes(j.status):tab==='Appointments'?j.status==='Scheduled':!['Completed','Cancelled','No-show','Scheduled'].includes(j.status))
  const filtered=sortFilter(relevant,j=>`${j.id} ${j.title} ${vehicleName(j.vehicle)} ${vehicles.find(v=>v.id===j.vehicle)?.reg} ${j.tech}`,j=>j.status)
  const bayBoard=tab==='Wash bay board'||(tab==='Live board'&&!portal&&!tech)
  return <div className="grid gap-4"><PageTitle title={wash?'Car Wash & Detailing':'Repair workshop'} eyebrow={wash?'Car care division':'Workshop division'} description={wash?'Bookings, vehicle care and staffed wash capacity.':'Reception, estimates, bay allocation and repair delivery.'} actions={wash?<>{!portal&&<button className={secondary} onClick={()=>bookWash(1,true)}><Icon name="plus" size={17}/>Walk-in token</button>}<button className={primary} onClick={()=>bookWash()}><Icon name="wash" size={17}/>Book a wash</button></>:repairWritable&&!tech?<><button className={secondary} onClick={()=>repairForm(true)}><Icon name="calendar" size={17}/>Schedule</button><button className={primary} onClick={()=>repairForm()}><Icon name="plus" size={17}/>New job card</button></>:null}/>
  <Tabs items={mainTabs[page]} selected={tab} onChange={pickTab}/>
  {wash&&tab==='Service catalogue'&&<Field label="Vehicle class"><Select value={washClass} options={categories} onChange={setWashClass}/></Field>}
  {wash&&tab==='Service catalogue'&&<InteractiveCarWash selectedServiceIndex={1} onBook={i=>bookWash(i)} vehicleReg={shownVehicles[0]?.reg||''} classIndex={categories.indexOf(washClass)} branchPrice={branches.find(b=>b.id===activeBranch)?.price||749}/>}
  {tab==='Service catalogue'?<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{services.map(([name,desc,price,duration,photo,inc],i)=><article key={name} className={`${panel} overflow-hidden`}><ServiceImage index={i}/><div className="grid gap-2 p-4"><div className="flex justify-between gap-2"><h2 className="text-lg font-extrabold">{name}</h2><span className="shrink-0 text-xs font-extrabold text-pit">{duration} MIN</span></div><p className="text-muted">{desc}.</p><p><strong>Includes:</strong> {inc}. <strong>Excludes:</strong> repairs and add-ons.</p>{i===8&&<p className="rounded bg-amber-50 p-2 text-amber-900">Cool engine only; no pressure spray on electrical components.</p>}<div className="grid grid-cols-2 gap-1 rounded bg-page p-2">{categories.map((c,k)=>c===washClass&&<span key={c}><span className="text-muted">{c}</span> <strong>{money(Math.round((price+(branches.find(b=>b.id===activeBranch)?.price||749)-749)*(1+k*.18)))}</strong></span>)}</div><p className="text-muted">Optional: {addons.slice(0,3).map(a=>a[0]).join(', ')} and more.</p><button className={`${primary} justify-between`} onClick={()=>bookWash(i)}>Book now<Icon name="arrow" size={16}/></button></div></article>)}</div>:tab==='Membership'?generic('Membership'):<section className={`${panel} p-4 sm:p-5`}>
  <div className="mb-4"><h2 className="text-xl font-extrabold">{tab}</h2><p className="text-muted">{relevant.length} {wash?'wash orders':'repair orders'} in scope · {branch==='all'?'All branches':branchName(branch)}</p></div>
  <FilterBar suggestions={relevant.flatMap(j=>[j.id,j.title,j.tech,vehicleName(j.vehicle),vehicles.find(v=>v.id===j.vehicle)?.reg||""])} {...{query,setQuery,filter,setFilter,sort,setSort}} options={['All statuses',...stages]}/>
  {bayBoard&&<div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-4">{branches.filter(b=>scoped(b.id)).flatMap(b=>Array.from({length:wash?b.wash:b.bays},(_,i)=>{const id=`${wash?'Wash':'Bay'} ${String(i+1).padStart(2,'0')}`, job=relevant.find(j=>j.branch===b.id&&j.bay===id&&!ready(j));return <button key={`${b.id}/${id}`} className={`${secondary} min-h-16 flex-col items-start gap-0.5 text-left`} onClick={()=>job?open(job):!wash&&repairWritable?repairForm(false,undefined,b.id,id):wash&&washWritable?bookWash(1,true,undefined,b.id,id):show(id,<p>{b.name} · Bay is available for allocation.</p>)}><span className="flex items-center gap-2"><Icon name="car" size={16}/>{id}</span><span className="text-muted">{job?`${job.id} · ${vehicleName(job.vehicle)}`:branch==='all'?`${b.name} · Free`:'Available'}</span></button>}))}</div>}
  <DataTable head={['Order / service','Vehicle','Branch / bay','Status','Action']} rows={filtered.map(j=>[<><strong>{j.id}</strong><span className="block text-muted">{j.title}</span></>,<><strong>{vehicleName(j.vehicle)}</strong><span className="block text-muted">{vehicles.find(v=>v.id===j.vehicle)?.reg}</span></>,<>{branchName(j.branch)}<span className="block text-muted">{j.bay||dayLabel(j.date)}</span></>,<Status value={j.status}/>,<button className={rowButton} onClick={()=>open(j)}>View order<Icon name="right" size={15}/></button>])}/>
  </section>}</div>
 }
 function customerScreen() {
  const c=customers.find(c=>c.id===(portal?client:customerId))
  const customerEdit=(existing?:typeof customers[number])=>{
   if(!broad&&![2,3].includes(roleIndex)&&!(portal&&existing?.id===client))return denied()
   form(existing?'Edit communication profile':'Register customer',[{key:'name',label:'Full name',value:existing?.name},{key:'phone',label:'Phone number',value:existing?.phone},{key:'email',label:'Email',type:'email',value:existing?.email},{key:'address',label:'Street address',value:existing?.address},{key:'city',label:'City',value:existing?.city},{key:'postal',label:'Postal code',value:existing?.postal},{key:'gst',label:'GSTIN',optional:true,value:existing?.gst},...(!existing?[{key:'reg',label:'Vehicle registration'},{key:'make',label:'Manufacturer'},{key:'model',label:'Model'},{key:'variant',label:'Variant',optional:true},{key:'year',label:'Year',type:'number',min:1900},{key:'km',label:'Odometer (km)',type:'number',min:0},{key:'vin',label:'VIN',optional:true},{key:'category',label:'Vehicle class',options:categories}]:[]),{key:'consent',label:'Permission to send service messages',options:['No','Yes'],value:existing?.consent?'Yes':'No'},{key:'channel',label:'Communication preference',options:['WhatsApp','SMS','Email','Phone call','No messages'],value:existing?.channel||'No messages'}],'Save customer',v=>{
    if(!/^\+?[0-9]{7,15}$/.test(v.phone.replace(/[ ()-]/g,'')))return setError('Enter a valid phone number.')
    if(!existing&&vehicles.some(x=>x.reg.replace(/\s/g,'').toUpperCase()===v.reg.replace(/\s/g,'').toUpperCase()||v.vin&&v.vin.toUpperCase()===x.vin.toUpperCase()))return setError('Registration or VIN already exists.')
    const next={id:existing?.id||uniqueId('CU'),branch:existing?.branch||activeBranch,name:v.name,phone:v.phone,email:v.email,channel:v.channel,consent:v.consent==='Yes',address:v.address,city:v.city,postal:v.postal,gst:v.gst}
    if(!existing)setVehicles(old=>[{id:uniqueId('VH'),branch:activeBranch,owner:next.id,reg:v.reg.toUpperCase(),make:v.make,model:v.model,variant:v.variant,year:v.year,km:v.km,vin:v.vin,category:v.category,insurance:'',warranty:''},...old])
    setCustomers(old=>existing?old.map(x=>x.id===next.id?next:x):[next,...old]);setCustomerId(next.id);done('Customer profile saved.')
   })
  }
  const vehicleEdit=(ownerId:string,v?:typeof vehicles[number])=>{
   if(!broad&&![2,3].includes(roleIndex)&&!(portal&&ownerId===client))return denied()
   const labels:Record<string,string>={reg:'Registration',vin:'VIN',make:'Make',model:'Model',variant:'Variant',year:'Model year',km:'Odometer (km)',insurance:'Insurance provider',warranty:'Warranty'}
   form(v?'Edit vehicle':'Register vehicle',[...Object.entries(labels).map(([key,label])=>({key,label,value:v?.[key as keyof typeof v],type:['year','km'].includes(key)?'number':'text',optional:['insurance','warranty','variant'].includes(key)})),{key:'category',label:'Vehicle category',options:categories,value:v?.category}],'Save vehicle',o=>{
    if(vehicles.some(z=>z.id!==v?.id&&z.reg.replaceAll(' ','').toUpperCase()===o.reg.replaceAll(' ','').toUpperCase())){setError('This vehicle registration already exists.');return}
    const next={id:v?.id||uniqueId('VH'),branch:v?.branch||customers.find(c=>c.id===ownerId)?.branch||activeBranch,owner:ownerId,reg:o.reg.toUpperCase(),vin:o.vin,make:o.make,model:o.model,variant:o.variant,year:o.year,km:o.km,insurance:o.insurance,warranty:o.warranty,category:o.category}
    setVehicles(old=>v?old.map(x=>x.id===v.id?next:x):[next,...old]);done('Vehicle saved.')
   })
  }
  return <div className="grid gap-4"><PageTitle title={c?c.name:'Customers & vehicles'} eyebrow={portal?'Customer portal':'Customer records'} description={c?`${c.id} · ${c.phone} · ${c.email}`:'Shared customer records, vehicle profiles and service history.'} actions={(broad||portal||[2,3].includes(roleIndex))&&(c?<><button className={secondary} onClick={()=>customerEdit(c)}>Edit profile</button>{(broad||portal||[2,3].includes(roleIndex))&&<button className={primary} onClick={()=>vehicleEdit(c.id)}><Icon name="plus" size={17}/>Add vehicle</button>}</>:<button className={primary} onClick={()=>customerEdit()}><Icon name="plus" size={17}/>Register customer</button>)}/>
   {c?<>{!portal&&<button className={`${rowButton} w-fit`} onClick={()=>setCustomerId('')}>‹ Back to customers</button>}<div className={`${panel} p-4`}><h2 className="text-lg font-extrabold">Communication preferences</h2><p className="text-muted">{c.channel}</p></div><div className="grid gap-4 xl:grid-cols-2">{vehicles.filter(v=>v.owner===c.id).map(v=><section key={v.id} className={`${panel} grid gap-3 p-4 sm:p-5`}><div className="flex flex-wrap justify-between gap-2"><div><h2 className="text-lg font-extrabold">{v.make} {v.model} {v.variant}</h2><p className="font-bold text-muted">{v.reg} · {v.year} · {v.category}</p></div><span className="grid size-11 place-items-center rounded-lg bg-[#e4f6f0] text-pit"><Icon name="car" size={22}/></span></div><dl className="grid gap-2 rounded-lg bg-page p-3"><div><dt className="inline font-bold">VIN: </dt><dd className="inline">{v.vin}</dd></div><div><dt className="inline font-bold">Odometer: </dt><dd className="inline">{Number(v.km).toLocaleString('en-IN')} km</dd></div><div><dt className="inline font-bold">Insurance: </dt><dd className="inline">{v.insurance||'Not recorded'}</dd></div><div><dt className="inline font-bold">Warranty: </dt><dd className="inline">{v.warranty||'Not recorded'}</dd></div></dl>
   <div className="flex flex-wrap gap-2">{role.nav.includes('Vehicle Passport')?<button className={secondary} onClick={()=>focus('Vehicle Passport',v.id)}>Vehicle Passport</button>:<button className={secondary} onClick={()=>show('Vehicle documents & photographs',<p>{v.reg} · {v.insurance||'No insurance reference'} · {v.warranty||'No warranty reference'}</p>)}>Documents & photos</button>}{(broad||[2,3].includes(roleIndex))&&<button className={secondary} onClick={()=>vehicleEdit(c.id,v)}>Edit vehicle</button>}{portal&&<button className={primary} onClick={()=>bookWash(1,false,v.id)}>Book a wash</button>}</div>
   {(['repair','wash'] as const).map(div=><div key={div}><h3 className="font-extrabold">{div==='repair'?'Repair history':'Wash history'}</h3><Activity jobs={visibleJobs.filter(j=>j.vehicle===v.id&&j.div===div)} vehicles={vehicles} onOpen={open}/></div>)}</section>)}</div></>:<section className={`${panel} p-4`}><FilterBar suggestions={customers.flatMap(c=>[c.name,c.phone,c.id,...vehicles.filter(v=>v.owner===c.id).map(v=>v.reg)])} {...{query,setQuery,filter,setFilter,sort,setSort}} options={['All statuses','WhatsApp','SMS','Email','No messages']}/><DataTable head={['Customer','Contact','Vehicles','Preference','Action']} rows={sortFilter(customers,c=>`${c.name} ${c.id} ${c.phone} ${vehicles.filter(v=>v.owner===c.id).map(v=>v.reg).join(' ')}`,c=>c.channel).map(c=>[<><strong>{c.name}</strong><span className="block text-muted">{c.id}</span></>,c.phone,vehicles.filter(v=>v.owner===c.id).length,c.channel,<button className={rowButton} onClick={()=>setCustomerId(c.id)}>View profile<Icon name="right" size={15}/></button>])}/></section>}

  </div>
 }
 function branchScreen() {
  const b=branches.find(b=>b.id===branchDetail&&scoped(b.id))
  return <div className="grid gap-4"><PageTitle title={b?.name||'Branch management'} eyebrow="Garage network" description={b?`${b.id} · ${b.area} · ${b.hours}`:'Configure branches, operating hours, service capacity and assignments.'} actions={broad&&<button className={primary} onClick={()=>editBranch(b)}><Icon name={b?'settings':'plus'} size={17}/>{b?'Edit configuration':'Create branch'}</button>}/>
   {b?<><button className={`${rowButton} w-fit`} onClick={()=>setBranchDetail('')}>‹ Back to branches</button><div className="grid gap-3 sm:grid-cols-3">{[['Repair workshop',`${b.bays} bays`],['Wash & detailing',`${b.wash} bays · ${b.staff} staffed`],['Foam wash pricing',`From ${money(b.price)}`]].map(([k,value])=><div key={k} className={`${panel} p-4`}><span className="text-muted">{k}</span><p className="text-lg font-extrabold">{value}</p></div>)}</div><section className={`${panel} grid gap-3 p-4`}><h2 className="text-lg font-extrabold">Activation & team</h2><p><strong>Manager:</strong> {b.manager} · <Status value={b.status}/></p><p className="text-muted">Hours, bays, pricing and assignment verified in the activation wizard.</p><DataTable head={['Employee','Role','Shift']} rows={employees.filter(e=>e.branch===b.id).map(e=>[e.name,e.role,e.shift])}/><button className={`${secondary} w-fit`} onClick={()=>employeeEdit(undefined,b.id)}>Assign / onboard employee</button></section></>:<div className="grid gap-4 lg:grid-cols-3">{branches.filter(b=>scoped(b.id)).map(b=><section key={b.id} className={`${panel} grid gap-3 p-4`}><div className="flex items-start justify-between gap-2"><span className="grid size-10 place-items-center rounded-lg bg-[#dff5ef] text-pit"><Icon name="building"/></span><Status value={b.status}/></div><div><h2 className="text-lg font-extrabold">{b.name}</h2><p className="text-muted">{b.area}</p></div><p>{b.bays} workshop bays · {b.wash} wash bays</p><p className="text-muted">{b.manager} · {b.hours}</p><button className={`${secondary} justify-between`} onClick={()=>setBranchDetail(b.id)}>View branch<Icon name="arrow" size={16}/></button></section>)}</div>}
  </div>
 }
 function employeeEdit(e?:typeof employees[number],site?:string) {
  if(!empWritable)return denied()
  const canProvision=authUser?.permissions.includes('users:write')
  const account:Spec[]=canProvision?[{key:'password',label:'New workspace password (optional, 12+ characters)',type:'password',optional:true}]:[]
  form(e?'Employee profile':'Onboard employee',[...account,{key:'name',label:'Employee name',value:e?.name},{key:'phone',label:'Mobile',type:'tel',value:e?.phone},{key:'email',label:'Work email',type:'email',value:e?.email},{key:'start',label:'Joining date',type:'date',value:e?.start||localDay()},{key:'emergency',label:'Emergency contact number',type:'tel',value:e?.emergency},{key:'role',label:'Assigned role',options:roles.filter(r=>!['Platform Super Admin','Customer portal'].includes(r.name)).map(r=>r.name),value:e?.role},{key:'branch',label:'Assigned branch',options:allowedBranches,value:e?.branch||site||activeBranch},{key:'skills',label:'Skills & certifications',value:e?.skills,optional:true},{key:'shift',label:'Shift',value:e?.shift||'09:00–18:00'},{key:'salary',label:'Monthly salary (₹)',type:'number',min:0,value:e?.salary}],'Save employee',async v=>{
   if(![v.phone,v.emergency].every(n=>/^\+?[0-9]{7,15}$/.test(n.replace(/[ ()-]/g,''))))return setError('Enter valid contact numbers.')
   if(employees.some(x=>x.id!==e?.id&&x.email?.toLowerCase()===v.email.toLowerCase()))return setError('Employee email is already in use.')
   const next={id:e?.id||uniqueId('EM'),phone:v.phone,email:v.email,start:v.start,emergency:v.emergency,name:v.name,role:v.role,branch:v.branch,skills:v.skills,shift:v.shift,salary:v.salary,attendance:e?.attendance||'Absent'}
   if(v.password&&canProvision){
    if(v.password.length<12)return setError('Choose at least 12 characters for the new account.')
    const role=roles.findIndex(r=>r.name===v.role)
    try{
     await call('users',getAuthToken()!,{full_name:v.name,email:v.email,password:v.password,role_key:ROLE_AUTH_ACCOUNTS[role].roleKey,branch_ids:[v.branch]})
    }catch(e){setError((e as Error).message);return}
   }
   if(page==='Dashboard')go('Employees','Employee directory');setEmployees(old=>e?old.map(x=>x.id===e.id?next:x):[next,...old]);if(next.role==='Branch Manager')setBranches(old=>old.map(b=>b.id===next.branch?{...b,manager:next.name}:b));done(v.password?'Account created. Sign in as the employee and open Attendance to register their device.':'Employee profile saved.')
  },'Leave the password blank for a profile only. For device enrolment, the employee signs into their own account and opens Attendance. Existing login permissions are managed separately.')
 }
 function employeeScreen() {
  const scopedEmployees=employees.filter(e=>scoped(e.branch))
  const today=(e:typeof employees[number])=>attendanceSummary(attendance,e,localDay()).state
  return <div className="grid gap-4"><PageTitle title="Employees & payroll" eyebrow="People operations" description="Team profiles, attendance, role assignments, shifts and draft payroll." actions={<button className={primary} onClick={()=>employeeEdit()}><Icon name="plus" size={17}/>Onboard employee</button>}/><Tabs items={mainTabs.Employees} selected={tab} onChange={pickTab}/>{tab==='Employee directory'?<section className={`${panel} p-4`}><FilterBar suggestions={scopedEmployees.flatMap(e=>[e.name,e.role,e.id])} {...{query,setQuery,filter,setFilter,sort,setSort}} options={['All statuses','On shift','Clocked out','No clock-in','Needs review']}/><DataTable head={['Employee','Role & skills','Branch','Shift','Attendance today','Action']} rows={sortFilter(scopedEmployees,e=>`${e.name} ${e.role} ${e.skills}`,today).map(e=>[<><strong>{e.name}</strong><span className="block text-muted">{e.id}</span></>,<>{e.role}<span className="block text-muted">{e.skills}</span></>,branchName(e.branch),e.shift,<Status value={today(e)}/>,<button className={rowButton} onClick={()=>employeeEdit(e)}>Profile<Icon name="right" size={15}/></button>])}/></section>:tab==='Attendance'?<AttendanceDesk employees={scopedEmployees} events={attendance} onUpdate={setAttendance} branchName={branchName} scope={branch==='all'?'All branches':branchName(branch)} exportCsv={exportCsv}/>:generic(tab)}</div>
 }
  function inventoryScreen() {
  const result=parts.filter(p=>scoped(p.branch))
  const low=result.filter(p=>p.stock-p.reserved<=p.min).length
  const partPhoto=(name:string)=> /oil|lubric/i.test(name)?'/images/part-oil.jpg':/brake|pad|rotor/i.test(name)?'/images/part-brakes.jpg':/filter/i.test(name)?'/images/part-filter.jpg':'/images/zone-parts-store.jpg'
  const editPart=(part?:typeof parts[number])=>{
   if(!stockWritable)return denied()
   show(part?'Edit part and price':'Add part or tool',<PartEditor part={part} branches={allowedBranches} site={activeBranch} save={p=>{
    if(!p.oem||!p.name||parts.some(x=>x.id!==p.id&&x.branch===p.branch&&x.oem.toLowerCase()===p.oem.toLowerCase()))return setError('Enter a name and unique branch SKU.')
    setParts(old=>part?old.map(x=>x.id===p.id?p:x):[p,...old]);setBranch(p.branch);go('Inventory','Parts catalogue');done('Stock catalogue saved.')
   }}/>)
  }
  return <div className="grid gap-4"><PageTitle title="Inventory & procurement" eyebrow="Parts and consumables" description="Stock positions, job-card issues, transfers and purchase approvals." actions={<button className={primary} onClick={()=>editPart()}><Icon name="plus" size={17}/>Add part</button>}/><Tabs items={mainTabs.Inventory} selected={tab} onChange={pickTab}/>{tab==='Parts catalogue'?<><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{result.slice(0,4).map(p=><div key={p.id} className={`${panel} overflow-hidden`}><img src={p.image||partPhoto(p.name)} alt={p.name} className="h-32 w-full object-cover" onError={e=>e.currentTarget.hidden=true}/><div className="grid gap-1 p-3"><strong className="truncate text-sm">{p.name}</strong><span className="font-mono text-xs text-muted">{p.oem} · {p.stock} {p.unit}</span></div></div>)}</div><section className={`${panel} p-4`}><div className="mb-4 flex justify-between gap-2"><h2 className="text-lg font-extrabold">Branch stock</h2><Status value={`${low} low-stock alerts`}/></div><FilterBar suggestions={result.flatMap(p=>[p.name,p.id,p.oem])} {...{query,setQuery,filter,setFilter,sort,setSort}} options={['All statuses','Low stock','Available']}/><DataTable head={['Part / catalogue ID','OEM / SKU','Branch','On hand','Reserved','Status','Action']} rows={sortFilter(result,p=>`${p.name} ${p.id} ${p.oem}`,p=>p.stock-p.reserved<=p.min?'Low stock':'Available').map(p=>[<span className="flex items-center gap-2.5"><img src={p.image||partPhoto(p.name)} alt="" className="size-10 shrink-0 rounded-lg border border-line object-cover"/><span><strong>{p.name}</strong><span className="block text-muted">{p.id}</span></span></span>,p.oem,branchName(p.branch),`${p.stock} ${p.unit}`,p.reserved,<Status value={p.stock-p.reserved<=p.min?'Low stock':'Available'}/>,<div className="flex flex-wrap items-center gap-1"><b>{money(p.price)}</b>{stockWritable&&<><button className={rowButton} onClick={()=>editPart(p)}>Edit price / photo</button><button className={rowButton} onClick={()=>p.stock||p.reserved||jobs.some(j=>j.issued?.some(x=>x.oem===p.oem))?denied('Adjust remaining stock to zero and release reservations first. Issued parts must be retained.'):confirm('Delete '+p.name,'Remove this SKU from this branch?','Delete',()=>{setParts(old=>old.filter(x=>x.id!==p.id));done('Part removed')})}>Delete</button><button className={rowButton} onClick={()=>stockMovement(p)}>Move stock<Icon name="right" size={15}/></button></>}</div>])}/></section></>:generic(tab)}</div>
 }
 function chooseInvoice(){
  const eligible=visibleJobs.filter(j=>['Completed','Ready for Delivery','Ready for Pickup'].includes(j.status)&&!bills.some(b=>b.job===j.id))
  show('Select a completed or ready order',eligible.length?<div className="grid gap-2">{eligible.map(j=><button key={j.id} className={secondary} onClick={()=>createInvoice(j)}>{j.id} · {vehicleName(j.vehicle)} · {j.title}<Icon name="right" size={16}/></button>)}</div>:<p>All eligible orders have invoices. New orders appear here after quality control.</p>)
 }
 function billingScreen() {
  const chooser=chooseInvoice
  const list=portal?['Invoices']:mainTabs['Billing & Finance']
  return <div className="grid gap-4"><PageTitle title={portal?'My invoices':'Billing & finance'} eyebrow="Payments desk" description="Repair and wash invoices, receipts and branch closing." actions={billWritable&&<button className={primary} onClick={()=>billWritable?chooser():denied()}><Icon name="plus" size={17}/>Generate invoice</button>}/><Tabs items={list} selected={tab} onChange={pickTab}/>{tab==='Invoices'?<section className={`${panel} p-4`}>
   <FilterBar suggestions={visibleBills.flatMap(b=>[b.id,b.job,vehicleName(getJob(b.job)?.vehicle||"")])} {...{query,setQuery,filter,setFilter,sort,setSort}} options={['All statuses','Paid','Unpaid','Part paid','Refunded']}/><DataTable head={['Invoice','Order / division','Total','Balance','Status','Action']} rows={sortFilter(visibleBills,b=>`${b.id} ${b.job} ${vehicleName(getJob(b.job)?.vehicle||'')}`,b=>b.status).map(b=>[<><strong>{b.id}</strong><span className="block text-muted">{dayLabel(b.date)}</span></>,`${b.job} · ${getJob(b.job)?.div==='wash'?'Wash':'Repair'}`,money(total(b)),money(outstanding(b)),<Status value={b.status}/>,<button className={rowButton} onClick={()=>invoiceView(b)}>View invoice<Icon name="right" size={15}/></button>])}/></section>:tab==='Profit & loss'?reportBody('Profit & loss'):generic(tab)}</div>
 }
 function reportBody(kind:string) {
  const within=(d:string)=>d>=start&&d<=end
  const data=visibleBills.filter(b=>within(b.date)&&b.status!=='Refunded')
  const work=visibleJobs.filter(j=>within(j.date))
  const expenses=(records.Expenses||[]).filter(e=>within(e.date)&&scoped(e.branch)&&e.status==='Recorded')
  const amount=(list:Bill[])=>list.reduce((s,b)=>s+b.paid,0)
  const billed=(list:Bill[])=>list.reduce((s,b)=>s+total(b),0)
  const cost=(list:RecordRow[])=>list.reduce((s,v)=>s+(Number(v.value)||0),0)
  const siteRows=branches.filter(b=>scoped(b.id)).map(b=>{
   const invo=data.filter(i=>i.branch===b.id), w=work.filter(j=>j.branch===b.id), occupied=new Set(w.filter(j=>j.div==='wash'&&j.bay&&!['Cancelled','No-show','Completed','Booked','Ready for Pickup'].includes(j.status)).map(j=>j.bay)).size
   if(kind==='Wash bay utilisation')return [b.name,b.wash,occupied,`${b.wash?Math.round(occupied/b.wash*100):0}%`]
   if(kind==='Profit & loss'||kind==='Expense report')return [b.name,money(amount(invo)),money(cost(expenses.filter(e=>e.branch===b.id))),money(amount(invo)-cost(expenses.filter(e=>e.branch===b.id)))]
   if(kind==='Repair performance'||kind==='Wash performance'){const div=kind.startsWith('Repair')?'repair':'wash';return [b.name,w.filter(j=>j.div===div).length,w.filter(j=>j.div===div&&j.status==='Completed').length,money(amount(invo.filter(x=>getJob(x.job)?.div===div)))]}
   return [b.name,w.length,money(billed(invo)),money(amount(invo))]
  })
  let head=kind==='Wash bay utilisation'?['Branch','Wash bays','Occupied','Utilisation']:['Profit & loss','Expense report'].includes(kind)?['Branch','Cash received','Recorded expenses','Cash less expenses']:['Repair performance','Wash performance'].includes(kind)?['Branch','Total orders','Completed','Collected']:['Branch','Orders','Billed','Collected']
  let rows:(string|number)[][]=siteRows
  if(kind==='Technician productivity'||kind==='Employee performance'){head=['Employee','Assigned orders','Completed','Labour minutes'];rows=employees.filter(e=>scoped(e.branch)&& (kind==='Employee performance'||e.role==='Technician')).map(e=>{const x=work.filter(j=>j.tech===e.name);return [e.name,x.length,x.filter(j=>j.status==='Completed').length,Math.round(x.reduce((s,j)=>s+j.seconds,0)/60)]})}
  if(kind==='Advisor conversion'){head=['Branch','Estimates in review','Decisions submitted','Approved conversion'];rows=branches.filter(b=>scoped(b.id)).map(b=>{const x=work.filter(j=>j.branch===b.id&&j.div==='repair'), submitted=x.filter(j=>j.approved.length||j.rejected.length);return [b.name,x.filter(j=>j.status==='Estimate Pending').length,submitted.length,`${submitted.length?Math.round(submitted.filter(j=>j.approved.length).length/submitted.length*100):0}%`]})}
  if(kind==='Inventory & suppliers'){head=['Part','Branch','Available','Value on hand'];rows=parts.filter(p=>scoped(p.branch)).map(p=>[p.name,branchName(p.branch),`${p.stock-p.reserved} ${p.unit}`,money(p.stock*p.price)])}
  if(kind==='Insurance outstanding'){head=['Claim','Branch','Status','Claimed amount'];rows=(records.Claims||[]).filter(x=>scoped(x.branch)&&within(x.date)&&x.status!=='Settled').map(x=>[x.title,branchName(x.branch),x.status,money(Number(x.value)||0)])}
  if(kind==='Customer retention'){head=['Customer','Vehicles','Completed services','Returning'];rows=customers.map(c=>{const v=vehicles.filter(v=>v.owner===c.id),n=work.filter(j=>j.status==='Completed'&&v.some(x=>x.id===j.vehicle)).length;return [c.name,v.length,n,n>1?'Yes':'No']})}
  return <section className={`${panel} grid gap-4 p-4 sm:p-5`}><div className="flex flex-wrap items-end gap-3"><Field label="From"><input className={input} type="date" value={start} onChange={e=>setStart(e.target.value)}/></Field><Field label="Through"><input className={input} type="date" value={end} onChange={e=>setEnd(e.target.value)}/></Field><button className={secondary} disabled={!start||!end||start>end} onClick={()=>exportCsv('garage-report',[head,...rows])}><Icon name="download" size={17}/>Export CSV</button></div>{!start||!end||start>end?<p role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-900">Choose a valid date range.</p>:<><div className="grid gap-2 sm:grid-cols-3">{[['Invoiced',money(billed(data))],['Collected',money(amount(data))],['Open balances',money(data.reduce((s,b)=>s+outstanding(b),0))]].map(([l,v])=><div key={l} className="rounded-lg bg-page p-3"><p className="text-muted">{l}</p><strong className="text-xl">{v}</strong></div>)}</div>{['Revenue & margin','Profit & loss'].includes(kind)&&<><RevenueChart bills={data} start={start} end={end}/><p className="text-muted">Chart shows the seven days ending {dayLabel(end)}. Cash less expenses is an operating proxy, not a statutory P&L.</p></>}<DataTable head={head} rows={rows}/></>}</section>
 }
 function settingsScreen() {
  const can=(r:typeof roles[number],m:string,a:string)=>r.name==='Platform Super Admin'?true:r.name==='Business Admin'?(m!=='Platform'):!r.nav.includes(m)?false:a==='View'?true:r.name==='Customer portal'?a==='Approve'&&m==='Workshop':r.name==='Technician'?a==='Edit'&&m==='Workshop':!['Manage','Export'].includes(a)||r.name==='Accounts & HR Manager'
  const [division]=[filter==='All statuses'?'Workshop':filter]
  return <div className="grid gap-4"><PageTitle title="Settings" eyebrow="Automotive Garage OS" description="Explore access rules, integrations and implementation notes."/><Tabs items={mainTabs.Settings} selected={tab} onChange={pickTab}/>
   {tab==='Permissions'?<section className={`${panel} grid gap-4 p-4`}><h2 className="text-lg font-extrabold">Role permission matrix</h2><p className="text-muted">Branch roles are limited to assigned locations. Customer access is restricted to their own vehicles and orders.</p><Field label="Module"><Select options={Object.keys(navIcons).filter(m=>!['Dashboard','Settings'].includes(m))} value={division} onChange={setFilter}/></Field><DataTable head={['Role','Scope','View','Create','Edit','Approve','Export','Manage']} rows={roles.map(r=>[r.name,r.scope,...['View','Create','Edit','Approve','Export','Manage'].map(a=>can(r,division,a)?<span className="font-bold text-pit">Allowed</span>:<span className="text-muted">Restricted</span>)])}/><button className={`${secondary} w-fit`} onClick={()=>denied('This preview demonstrates an access guard. No server-side authorization is connected.')}>Preview permission denied</button></section>:tab==='Integrations'?<div className="grid gap-4 sm:grid-cols-2">{['WhatsApp','SMS','Email','Payments'].map(n=><section key={n} className={`${panel} p-4`}><h2 className="text-lg font-extrabold">{n}</h2><p className="mt-2 font-bold text-muted">{n==='Payments'?'Record receipts in Billing':'Requires provider configuration'}</p></section>)}</div>:<section className={`${panel} grid gap-4 p-4 sm:p-5`}><h2 className="text-lg font-extrabold">Workflow guide</h2><DataTable head={['Flow','Sequence','Data dependency']} rows={[
    ['Repair','Job card → intake photos and condition → diagnosis / estimate → repair → QC → handover photos → invoice and release','Vehicle ID, branch, technician, stock, invoice and in-session condition snapshots'],
    ['Wash','Catalogue → vehicle/add-ons → branch/slot → confirmation → queue → finish → pickup','Service, duration, staffed bays, slot, job ID'],
    ['Branch','Identity → hours and capacity → activation → employee assignment','Branch ID, manager and staff'],
    ['Billing','Ready order → GST lines → split or partial payment → receipt → optional credit note','Repair/wash job ID, invoice, transactions'],
    ['Attendance','Device verification or manual entry','Login, first interaction and logout'],
   ]}/><div className="flex flex-wrap gap-2"><button className={secondary} onClick={()=>{setScene('intro');setPendingRole(roleIndex)}}><Icon name="play" size={16}/>Play cinematic intro</button></div></section>}</div>
 }
 function roleHome() {
  const dashboards:Record<number,{desc:string;tiles:{label:string;value:string;path:string;tab?:string;icon:string}[]}> = {
   0:{desc:'Manage platform records and run garage operations across every branch.',tiles:[{label:'Tenants',value:String((records.Tenants||[]).filter(r=>scoped(r.branch)).length),path:'Platform',icon:'server'},{label:'Open support tickets',value:String((records['Support tickets']||[]).filter(r=>scoped(r.branch)&&r.status!=='Resolved').length),path:'Platform',tab:'Support tickets',icon:'activity'},{label:'Branches in scope',value:String(branches.filter(b=>scoped(b.id)).length),path:'Branches',icon:'building'}]},
   2:{desc:'Book appointments, receive vehicles and move estimates into approval.',tiles:[{label:'Repair orders',value:String(visibleJobs.filter(j=>j.div==='repair').length),path:'Workshop',icon:'car'},{label:'Approval requests',value:String(visibleJobs.filter(j=>j.status==='Estimate Pending').length),path:'Workshop',icon:'activity'}]},
   3:{desc:'Manage local workshop and wash capacity, staffing and orders.',tiles:[{label:'Workshop bays',value:String(branches.find(b=>b.id===activeBranch)?.bays||0),path:'Workshop',icon:'car'},{label:'Branch team',value:String(employees.filter(e=>scoped(e.branch)).length),path:'Employees',icon:'users'},{label:'Wash bays',value:String(branches.find(b=>b.id===activeBranch)?.wash||0),path:'Car Wash & Detailing',tab:'Wash bay board',icon:'wash'}]},
   4:{desc:'Issue parts against job cards and watch branch stock thresholds.',tiles:[{label:'Low-stock alerts',value:String(parts.filter(p=>scoped(p.branch)&&p.stock-p.reserved<=p.min).length),path:'Inventory',icon:'box'},{label:'Open purchase requests',value:String((records.Procurement||[]).filter(r=>scoped(r.branch)&&r.status==='Requested').length),path:'Inventory',tab:'Procurement',icon:'activity'}]},
   5:{desc:'Review invoices, record payments and close the register.',tiles:[{label:'Open balances',value:money(visibleBills.reduce((s,b)=>s+outstanding(b),0)),path:'Billing & Finance',tab:'Receivables',icon:'wallet'},{label:'Register activity',value:String(visibleBills.length),path:'Billing & Finance',icon:'rupee'}]},
   6:{desc:'Review branch cash flow and prepare attendance and draft payslips.',tiles:[{label:'Recorded collections',value:money(visibleBills.reduce((s,b)=>s+b.paid,0)),path:'Billing & Finance',icon:'wallet'},{label:'Staff in scope',value:String(employees.filter(e=>scoped(e.branch)).length),path:'Employees',tab:'Payroll',icon:'badge'},{label:'On shift today',value:String(employees.filter(e=>scoped(e.branch)&&attendanceSummary(attendance,e,localDay()).state==='On shift').length),path:'Employees',tab:'Attendance',icon:'timer'}]},
   7:{desc:'Open a job to run its timer or complete the checklist.',tiles:[{label:'Assigned jobs',value:String(visibleJobs.filter(j=>!['Completed','Cancelled'].includes(j.status)).length),path:'Workshop',icon:'wrench'},{label:'Pending QC',value:String(visibleJobs.filter(j=>j.status==='QC').length),path:'Workshop',icon:'check'}]},
   8:{desc:'See your vehicles, upcoming appointments, approvals and invoices.',tiles:[{label:'My vehicles',value:String(shownVehicles.length),path:'Customers',icon:'car'},{label:'My bookings',value:String(visibleJobs.filter(j=>j.div==='wash').length),path:'Car Wash & Detailing',tab:'Service catalogue',icon:'wash'},{label:'My invoices',value:String(visibleBills.length),path:'Billing & Finance',icon:'wallet'}]},
   9:{desc:'Allocate bays, progress orders and sign off quality checks.',tiles:[{label:'Open repair jobs',value:String(visibleJobs.filter(j=>j.div==='repair'&&!['Completed','Cancelled'].includes(j.status)).length),path:'Workshop',icon:'wrench'},{label:'Jobs in QC',value:String(visibleJobs.filter(j=>j.status==='QC').length),path:'Workshop',icon:'check'}]},
  }
  const d=dashboards[roleIndex]
  return <div className="grid gap-4"><RoleWorkspaceHero index={roleIndex} description={d.desc} actions={portal?<button className={primary} onClick={()=>bookWash()}><Icon name="wash" size={17}/>Book a wash</button>:superAdmin?<div className="flex flex-wrap gap-2"><button className={primary} onClick={()=>go('3D Digital Twin')}><Icon name="layers" size={17}/>Open Full 3D Garage</button><button className={secondary} onClick={()=>repairForm()}><Icon name="plus" size={17}/>New job card</button></div>:roleIndex===3?<div className="flex flex-wrap gap-2"><button className={primary} onClick={()=>go('3D Digital Twin')}><Icon name="layers" size={17}/>Branch 3D Twin</button><button className={secondary} onClick={()=>repairForm()}><Icon name="plus" size={17}/>New job card</button></div>:[2,9].includes(roleIndex)?<button className={primary} onClick={()=>repairForm()}><Icon name="plus" size={17}/>Create job card</button>:roleIndex===4?<button className={primary} onClick={()=>generic('Procurement',true)}>New purchase request</button>:roleIndex===5?<button className={primary} onClick={chooseInvoice}>Generate invoice</button>:roleIndex===6?<button className={primary} onClick={()=>employeeEdit()}>Onboard employee</button>:tech?<button className={primary} onClick={()=>go('Workshop')}>Open assigned jobs</button>:undefined}/>
   {(superAdmin||roleIndex===3)&&<GarageDigitalTwin routes={role.nav} onNewJob={repairWritable&&!tech?(site,bay)=>repairForm(false,undefined,site,bay):undefined} branchId={branch} onBranchChange={b=>setBranch(b)} branches={branches} jobs={jobs} vehicles={vehicles} parts={parts} isAdmin={broad||roleIndex===3} authenticated={Boolean(authUser)} onSelectJob={id=>{const j=getJob(id);if(j)open(j)}} onNavigate={(p,t)=>go(p,t)}/>}
   <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{d.tiles.map(t=><button key={t.label} className={`${panel} flex items-center gap-3 p-4 text-left hover:border-pit`} onClick={()=>go(t.path,t.tab)}><span className="grid size-11 shrink-0 place-items-center rounded-lg bg-[#1a374c] text-pit"><Icon name={t.icon}/></span><span className="flex-1"><span className="block text-muted">{t.label}</span><strong className="text-2xl">{t.value}</strong></span><Icon name="right" size={16}/></button>)}</div>
   {superAdmin&&<section className={`${panel} grid gap-3 p-4`}><h2 className="text-lg font-extrabold">All modules</h2><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{role.nav.map(module=><button key={module} className={`${secondary} justify-between text-left`} onClick={()=>go(module)}><Icon name={navIcons[module]} size={17}/><span className="flex-1">{module}</span><Icon name="right" size={15}/></button>)}</div></section>}
   {roleIndex===0?<>{generic('Tenants')}</>:roleIndex===4?<>{generic('Procurement')}</>:roleIndex===5||roleIndex===6?<section className={`${panel} p-4`}><h2 className="mb-2 text-lg font-extrabold">Recent invoices</h2><DataTable head={['Invoice','Order','Amount','Status','Open']} rows={visibleBills.slice(0,5).map(b=>[b.id,b.job,money(total(b)),<Status value={b.status}/>,<button className={rowButton} onClick={()=>invoiceView(b)}>View invoice</button>])}/></section>:<section className={`${panel} p-4 sm:p-5`}><h2 className="mb-2 text-lg font-extrabold">{tech?'My assigned job cards':portal?'My service activity':'Current branch activity'}</h2><Activity jobs={visibleJobs.filter(j=>role.nav.includes(j.div==='wash'?'Car Wash & Detailing':'Workshop')).slice(0,6)} vehicles={shownVehicles} onOpen={open}/></section>}
  </div>
 }
 function smartDashboard(){
  const links=shortcuts.filter(name=>role.nav.includes(name))
  if(!links.length)return null
  const ops=summary(operational)
  const notes:Record<string,string>={'3D Digital Twin':'Full-facility 3D simulation, lifts, wash booth & CCTV','Control Tower':`${ops.alerts.filter(a=>a.severity!=='Info').length} action alerts · ${ops.delays} delayed`,'Resource Allocation':'Skills, availability and bay compatibility','Vehicle Passport':`${intelligence.vehicles.length} vehicle profiles`,'Vehicle Journey':`${visibleJobs.filter(active).length} open orders`,'Customer Intelligence':'Retention, consent and campaigns','Business Copilot':'Ask questions about the branch records'}
  return <section className={`${panel} grid gap-3 p-4`}><h2 className="text-lg font-extrabold">{portal?'Explore your garage':'Smart workspaces'}</h2><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{links.map(name=><button key={name} onClick={()=>go(name)} className={`${secondary} min-w-0 justify-between py-2 text-left`}><span><strong className="block">{name}</strong><span className="block font-normal text-muted">{notes[name]}</span></span><Icon name="right" size={17}/></button>)}</div></section>
 }
 function search() {
  show('Search garage records',<SearchPanel jobs={visibleJobs.filter(j=>role.nav.includes(j.div==='wash'?'Car Wash & Detailing':'Workshop'))} vehicles={shownVehicles} routes={['Dashboard',...role.nav]} open={j=>{close();open(j)}} go={p=>{close();go(p)}}/>, 'Search visible orders, registration numbers and modules.')
 }
 function content() {
  if(!['Dashboard','Notifications',...role.nav].includes(page))return <Empty title="Permission denied" text="Choose a module from your current role’s navigation."/>
  if(page==='Dashboard')return <div className="grid gap-4">{owner?<Dashboard {...{jobs:visibleJobs,bills:visibleBills,vehicles,branch,branches,open,go}} partsCount={parts.filter(p=>scoped(p.branch)&&p.stock-p.reserved<=p.min).length} newRepair={()=>repairForm()} bookWash={()=>bookWash()} showRoles={()=>{setPendingRole(roleIndex);setScene('roles')}}/>:roleHome()}{owner&&<GarageDigitalTwin routes={role.nav} onNewJob={repairWritable&&!tech?(site,bay)=>repairForm(false,undefined,site,bay):undefined} branchId={branch} onBranchChange={b=>setBranch(b)} branches={branches} jobs={jobs} vehicles={vehicles} parts={parts} isAdmin={true} authenticated={Boolean(authUser)} onSelectJob={id=>{const j=getJob(id);if(j)open(j)}} onNavigate={(p,t)=>go(p,t)}/>}{smartDashboard()}</div>
  if(page==='3D Digital Twin')return <GarageDigitalTwin routes={role.nav} onNewJob={repairWritable&&!tech?(site,bay)=>repairForm(false,undefined,site,bay):undefined} branchId={branch} onBranchChange={b=>setBranch(b)} branches={branches} jobs={jobs} vehicles={vehicles} parts={parts} isAdmin={broad||roleIndex===3} authenticated={Boolean(authUser)} onSelectJob={id=>{const j=getJob(id);if(j)open(j)}} onNavigate={(p,t)=>go(p,t)}/>
  if(page==='Control Tower')return <Tower d={operational} open={open} onAction={actOnAlert} onAllocate={()=>go('Resource Allocation')} allParts={parts} handled={handled} canAllocate={role.nav.includes('Resource Allocation')}/>
  if(page==='Resource Allocation')return <Allocation key={focusId} d={operational} initial={focusId} onAccept={acceptAllocation} open={open}/>
  if(page==='Vehicle Journey')return <Journey key={focusId} d={intelligence} initial={focusId} open={open} onPhoto={photoPreview} onAdvance={!portal&&!tech?advanceJourney:undefined}/>
  if(page==='Vehicle Passport')return <Passport key={focusId} d={intelligence} initial={focusId} open={open} onPhoto={photoPreview} onInvoice={id=>{const b=visibleBills.find(b=>b.id===id);if(b)invoiceView(b)}} onExport={exportCsv} onBook={washWritable||portal?id=>bookWash(1,false,id):undefined} onRepair={repairWritable&&!tech?id=>repairForm(true,id):undefined} portal={portal}/>
  if(page==='Customer Intelligence')return <>{authUser?.permissions.includes('customers:write')&&<Contact customers={intelligence.customers} branch={activeBranch}/>}<Retention d={intelligence} onCustomer={id=>{go('Customers');setCustomerId(id)}} onSave={c=>{bind('campaigns')(old=>[c,...old]);setToast('Campaign draft saved.')}}/></>
  if(page==='Business Copilot')return <BusinessInsights key={branch} branch={branch}/>
  if(page==='Workshop'||page==='Car Wash & Detailing')return divisionScreen(page!=='Workshop')
  if(page==='Customers')return customerScreen()
  if(page==='Branches')return branchScreen()
  if(page==='Employees')return employeeScreen()
  if(page==='Inventory')return inventoryScreen()
  if(page==='Billing & Finance')return billingScreen()
  if(page==='Settings')return settingsScreen()
  if(page==='Reports')return <div className="grid gap-4"><PageTitle title="Reports & targets" eyebrow="Business intelligence" description="Compare branches, track performance and export figures."/><Tabs items={mainTabs.Reports} selected={tab} onChange={pickTab}/>{tab==='Targets'?generic(tab):<><div className={`${panel} p-4`}><Field label="Report type"><Select options={reports.filter(r=>r!=='Targets')} value={report} onChange={setReport}/></Field></div>{reportBody(report)}</>}</div>
  if(page==='Notifications')return <div className="grid gap-4">{authUser?.permissions.includes('customers:write')&&<Contact customers={intelligence.customers} branch={activeBranch}/>}<PageTitle title="Notification centre" eyebrow="Inbox" description="Workspace activity and reminders."/>{generic('Notifications')}</div>
  return <div className="grid gap-4"><PageTitle title={page==='Insurance'?'Insurance & claims':'Platform administration'} eyebrow={page==='Insurance'?'Claims desk':'Platform control'} description={page==='Insurance'?'Track submissions, approvals and insurer settlements.':'Tenants and technical support requests.'}/><Tabs items={mainTabs[page]||[]} selected={tab} onChange={pickTab}/>{generic(tab)}</div>
 }
 const supporting=scene==='app'&&['Parts catalogue','Wash queue','Membership','Receivables','Payables','Payroll','Shifts'].includes(tab)&&!jobId&&role.nav.includes(page)&&!portal
 if(scene==='intro')return <IntroScene onChoose={()=>setScene('roles')} onBack={entered?()=>setScene('app'):undefined}/>
 if(scene==='transition')return <RoleGate user={authUser?.fullName||role.name} data={portal?intelligence:operational} index={pendingRole} onFinish={finishEntry}/>
 if(scene==='roles')return <><RolePicker selected={pendingRole} onSelect={setPendingRole} onEnter={enterWorkspace} onBack={()=>setScene(entered?'app':'intro')} entered={entered}/>{loginOpen&&<RoleSignInModal key={pendingRole} roleIndex={pendingRole} apiConnected={apiConnected} currentUser={authUser} onAuthenticated={authenticated} onCancel={()=>setLoginOpen(false)}/>}</>
 const initials=(authUser?.fullName||role.name).split(' ').map(s=>s[0]).slice(0,2).join('')
 const notifications=(records.Notifications||[]).filter(r=>scoped(r.branch)&&(!portal||visibleJobs.some(j=>r.value===j.id)))
 return <div className="min-h-dvh">
  {mobile&&<button aria-label="Close navigation" className="fixed inset-0 z-30 bg-[#070d16]/70 lg:hidden" onClick={()=>setMobile(false)}/>}
  <aside aria-label="Main navigation" className={`fixed inset-y-0 left-0 z-40 w-[240px] flex-col border-r border-line bg-[#161f2b]/95 text-ink shadow-[6px_0_28px_rgba(4,9,18,0.38)] backdrop-blur-md transition-transform duration-300 ease-out ${mobile?'flex translate-x-0':sidebarOpen?'hidden lg:flex lg:translate-x-0':'hidden lg:flex lg:-translate-x-full'}`}>
   <div className="flex min-h-[76px] items-center justify-between gap-2 border-b border-line px-4"><button onClick={()=>go('Dashboard')} className="flex min-w-0 items-center gap-2.5 text-left"><Emblem/><span className="min-w-0 font-display text-base leading-tight font-bold tracking-wide text-ink">Automotive Garage <span className="text-mint">OS</span></span></button><button title="Collapse menu" aria-label="Collapse sidebar menu" onClick={()=>{setSidebarOpen(false);setMobile(false)}} className="grid size-8 shrink-0 place-items-center rounded-lg border border-line/80 bg-surface text-muted transition hover:border-mint/50 hover:text-ink"><Icon name="close" size={15}/></button></div>
   <nav className="flex-1 overflow-y-auto px-3 pt-4 pb-2"><div className="px-2 pb-2 text-[11px] font-bold tracking-widest uppercase" style={{color:gateMotion[roleIndex][3]}}>{role.name}</div>
    <NavButton label="Dashboard" active={page==='Dashboard'} tone={gateMotion[roleIndex][3]} onClick={()=>go('Dashboard')}/>
    {[navGroups[3],...navGroups.slice(0,3)].map(([group,...entries])=>{const items=entries.filter(p=>role.nav.includes(p));return items.length>0&&<div key={group} className="mt-4"><p className="px-2 pb-1 text-[10px] font-bold tracking-[.15em] text-muted uppercase">{group}</p>{items.map(p=><NavButton key={p} label={p} active={page===p} tone={gateMotion[roleIndex][3]} onClick={()=>go(p)}/>)}</div>})}
   </nav>
   <div className="border-t border-line p-3"><button onClick={()=>{setPendingRole(roleIndex);setScene('roles');setMobile(false)}} className="flex w-full items-center gap-2.5 rounded-xl border border-line bg-surface p-2.5 text-left transition hover:border-mint/50 hover:bg-raised"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#e69f48]/15 text-mint"><Icon name="layers" size={17}/></span><span className="min-w-0 flex-1"><strong className="block text-sm text-ink">Switch role</strong><span className="block text-xs font-medium text-muted">10 role workspaces</span></span><Icon name="right" size={15} className="text-muted"/></button></div>
  </aside>
  <div className={`min-w-0 transition-[padding] duration-300 ease-out ${sidebarOpen?'lg:pl-[240px]':'lg:pl-0'}`}>
   <header className="relative z-20 flex min-h-[72px] flex-wrap items-center justify-between gap-2 border-b border-line bg-[#161f2b]/90 px-3 py-2.5 backdrop-blur-md sm:px-6 lg:px-7">
    <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3"><button className="grid size-10 shrink-0 place-items-center rounded-lg border border-line bg-surface text-ink transition hover:border-mint/50 lg:hidden" onClick={()=>setMobile(!mobile)} aria-label="Open navigation" aria-expanded={mobile}><Icon name="menu" size={18}/></button><button className="hidden size-10 shrink-0 place-items-center rounded-lg border border-line bg-surface text-muted transition hover:border-mint/50 hover:text-ink lg:grid" onClick={()=>setSidebarOpen(v=>!v)} aria-label={sidebarOpen?'Hide sidebar menu':'Show sidebar menu'} aria-pressed={sidebarOpen} title={sidebarOpen?'Slide menu away':'Show menu'}><Icon name="sidebar" size={18}/></button><div className="hidden items-center gap-2 whitespace-nowrap text-sm font-semibold text-muted xl:flex"><span>Workspace</span><Icon name="right" size={14}/><strong className="text-ink">{page}</strong></div><label className="relative min-w-0 max-w-56"><span className="sr-only">Branch scope</span><Icon name="building" size={16} className="pointer-events-none absolute inset-y-0 left-2.5 my-auto text-mint"/><select className="min-h-10 w-full appearance-none rounded-lg border border-line bg-surface pr-7 pl-8 text-sm font-bold text-ink" value={branch} onChange={e=>{setBranch(e.target.value);setJobId('');setBranchDetail('')}}>{(broad||portal)&&<option value="all">All branches</option>}{allowedBranches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select><Icon name="down" size={13} className="pointer-events-none absolute inset-y-0 right-2 my-auto text-muted"/></label></div>
    <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5"><button type="button" onClick={()=>setAuthModalMode('login')} className={`${secondary} !min-h-9 !px-3 text-xs`}>Sign in</button><button type="button" onClick={()=>setAuthModalMode('register')} className={`${primary} !min-h-9 !px-3 text-xs`}>Sign up</button><button title="Search garage records" aria-label="Search garage records" onClick={search} className="grid size-11 place-items-center rounded-lg border border-line bg-page text-muted hover:bg-raised hover:text-ink"><Icon name="search" size={19}/></button><button title="Notifications" aria-label={`Notifications (${notifications.length})`} onClick={()=>go('Notifications')} className="relative grid size-11 place-items-center rounded-lg border border-line bg-page text-muted hover:bg-raised hover:text-ink"><Icon name="bell" size={19}/>{notifications.length>0&&<span className="absolute top-2 right-2 size-2 rounded-full border border-surface bg-mint"/>}</button>
    <div className="relative"><button className="flex min-h-11 items-center gap-2 rounded-lg px-1 text-left hover:bg-page sm:px-1.5" aria-expanded={userMenu} aria-label={`${role.name} profile menu`} onClick={()=>setUserMenu(!userMenu)}><span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#e5f3ee] text-sm font-extrabold text-pit">{initials}</span><span className="hidden lg:block"><span className="block max-w-36 truncate text-sm font-extrabold text-ink">{authUser?.fullName||role.name}</span><span className="block text-xs font-bold text-muted">{owner?'Business Admin':role.scope}</span></span><Icon name="down" size={14} className="hidden text-muted sm:block"/></button>
    {userMenu&&<div className={`${panel} absolute top-full right-0 mt-2 grid w-56 gap-1 p-2 shadow-lg`}><span className="px-2 py-1 text-sm font-extrabold">{role.name}</span><button className={`${rowButton} justify-start`} onClick={()=>{setUserMenu(false);setPendingRole(roleIndex);setScene('roles')}}><Icon name="layers" size={17}/>Switch role</button><button className={`${rowButton} justify-start`} onClick={()=>{setUserMenu(false);setScene('intro')}}><Icon name="play" size={17}/>Play intro</button></div>}</div></div>
   </header>
   <main className="mx-auto max-w-[1600px] px-3 pt-4 pb-8 sm:px-6 lg:px-7">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><div className={`flex w-fit items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-bold tracking-[.06em] ${apiConnected&&authUser?'border-[#10b981]/35 bg-[#10b981]/15 text-[#6ee7b7]':'border-[#e69f48]/35 bg-[#e69f48]/12 text-[#fbbf73]'}`}><span className={`size-2 rounded-full ${apiConnected&&authUser?'bg-[#10b981]':'bg-[#e69f48]'}`}/>{apiConnected?(authUser?`AUTHENTICATED · ${authUser.fullName.toUpperCase()} (${authUser.roleKey.toUpperCase()})`:'BACKEND READY · SIGN IN FOR DB SYNC'):'LOCAL WORKSPACE MODE · START FASTAPI FOR DB SYNC'}</div><div className="flex flex-wrap items-center gap-2">{page!=='3D Digital Twin'&&page!=='Dashboard'&&role.nav.includes('3D Digital Twin')&&<button className={secondary} onClick={()=>setShowTwin(!showTwin)}><Icon name="layers" size={16}/>{showTwin?'Hide 3D Twin':'3D Digital Twin'}</button>}<span role="status" className="text-xs text-muted">{sync}</span>{sync==='Save failed'&&<button className={secondary} onClick={()=>setDemo(d=>({...d}))}>Retry save</button>}{authUser&&<button className={secondary} onClick={()=>show('Branch records',<BranchRecords user={authUser} branch={branch}/>,'Shared records from the connected garage database')}>Branch records</button>}{authUser&&!portal&&<button className={secondary} onClick={()=>show('Attendance',<Sessions user={authUser}/>)}>Attendance</button>}<button className={secondary} onClick={signOut}>Sign out</button></div></div>
    {showTwin&&page!=='Dashboard'&&page!=='3D Digital Twin'&&role.nav.includes('3D Digital Twin')&&<div className="mb-4"><GarageDigitalTwin routes={role.nav} onNewJob={repairWritable&&!tech?(site,bay)=>repairForm(false,undefined,site,bay):undefined} branchId={branch} onBranchChange={b=>setBranch(b)} branches={branches} jobs={jobs} vehicles={vehicles} parts={parts} isAdmin={broad||roleIndex===3} authenticated={Boolean(authUser)} onSelectJob={id=>{const j=getJob(id);if(j)open(j)}} onNavigate={(p,t)=>go(p,t)} onClose={()=>setShowTwin(false)}/></div>}
    <div key={`${page}/${jobId}`} className="grid gap-4 animate-[job-reveal_.22s_ease-out_both]">{content()}{supporting&&<OperationalPanel d={operational} mode={tab} open={open} onStock={stockMovement}/>}</div>

   </main>
  </div>
 <dialog ref={dialog} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===e.currentTarget)close()}} aria-labelledby="dialog-title" className="m-auto max-h-[90dvh] w-[calc(100%-24px)] max-w-[780px] overflow-auto rounded-xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-[#1b2421]/45 backdrop:backdrop-blur-xs">
   {modal&&<div onClick={e=>e.stopPropagation()}><div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-surface p-4 sm:px-6"><div><h2 id="dialog-title" className="text-xl font-extrabold">{modal.title}</h2>{modal.desc&&<p className="mt-1 text-muted">{modal.desc}</p>}</div><button autoFocus aria-label="Close dialog" className="grid size-11 shrink-0 place-items-center rounded-lg border border-line hover:bg-page" onClick={close}><Icon name="close"/></button></div><div className="p-4 sm:p-6">{error&&<p role="alert" className="mb-3 rounded-lg bg-rose-50 p-3 font-bold text-rose-900">{error}</p>}{modal.body}</div></div>}
  </dialog>
  {authModalMode&&<RoleSignInModal roleIndex={roleIndex} initialMode={authModalMode} apiConnected={apiConnected} currentUser={authUser} onAuthenticated={async(u,t)=>{await authenticated(u,t);setAuthModalMode(null)}} onCancel={()=>setAuthModalMode(null)}/>}
  {toast&&<div role="status" className="fixed right-3 bottom-3 z-50 flex max-w-[calc(100%-24px)] items-center gap-2 rounded-xl border border-[#145c4b]/30 bg-[#145c4b] p-2 pl-3.5 font-extrabold text-[#fcfaf5] shadow-lg sm:right-6 sm:bottom-6"><Icon name="info" className="text-[#e6a972]"/><span>{toast}</span><button className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-white/15" aria-label="Dismiss notification" onClick={()=>setToast('')}><Icon name="close" size={16}/></button></div>}
 </div>
}

function NavButton({label,active,tone,onClick}:{label:string;active:boolean;tone:string;onClick:()=>void}) {
 return <button aria-current={active?'page':undefined} onClick={onClick} style={active?{color:tone,borderColor:tone,backgroundColor:`${tone}14`}:undefined} className={`relative flex min-h-11 w-full items-center gap-3 rounded-lg border-l-2 border-transparent px-2.5 text-left font-bold transition ${active?'':'text-muted hover:bg-page hover:text-ink'}`}><Icon name={navIcons[label]} size={18}/><span className="flex-1">{label}</span></button>
}
function SearchPanel({jobs,vehicles,routes,open,go}:{jobs:Job[];vehicles:typeof vehiclesSeed;routes:string[];open:(j:Job)=>void;go:(p:string)=>void}) {
 const [q,setQ]=useState('')
 const term=q.toLowerCase().trim()
 const matching=jobs.filter(j=>`${j.id} ${j.title} ${vehicles.find(v=>v.id===j.vehicle)?.reg}`.toLowerCase().includes(term)).slice(0,8)
 const modules=routes.filter(p=>p.toLowerCase().includes(term)).slice(0,5)
 return <div className="grid gap-3"><Field label="Search term"><input className={input} placeholder="Try RO-1048 or TN 09…" value={q} onChange={e=>setQ(e.target.value)}/></Field>{modules.map(p=><button key={p} className={`${secondary} justify-between`} onClick={()=>go(p)}>{p}<Icon name="right" size={16}/></button>)}{matching.map(j=><button key={j.id} className={`${secondary} justify-between text-left`} onClick={()=>open(j)}>{j.id} · {j.title}<Icon name="right" size={16}/></button>)}{!matching.length&&!modules.length&&<Empty title="No data matched"/>}</div>
}
