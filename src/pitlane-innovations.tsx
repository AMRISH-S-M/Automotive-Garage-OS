import {useState,type ReactNode} from 'react'
import {dayLabel,localDay,money,type Job} from './pitlane'
import {active,allocate,alternateStock,balance,branchLabel,clock,customersFor,delayed,journey,labelVehicle,makeCampaign,minutes,missing,queue,ready,segments,skill,summary,timeline,windowFor,type Alert,type Assignment,type Campaign,type Demo,type Part} from './pitlane-demo'
import {ask,copilotAccess,formatValue,prompts,reportingStart,type Answer,type ReportFilter} from './pitlane-copilot'
import {DataTable,Empty,Field,Icon,input,panel,primary,secondary,Select,Status} from './pitlane-ui'
import QrCodeCard from './components/QrCodeCard'

type Open=(j:Job)=>void
const pad=`${panel} min-w-0 p-4 sm:p-5`
const caption='text-sm font-extrabold tracking-wider text-pit uppercase'
function Title({tag,title,text,children}:{tag:string;title:string;text:string;children?:ReactNode}){
 return <header className={`${pad} relative flex flex-wrap items-end justify-between gap-3 overflow-hidden border-t-2 border-t-pit bg-linear-to-br from-[#203a4f] via-surface to-page`}><div><p className={caption}>{tag}</p><h1 className="mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">{title}</h1><p className="mt-2 max-w-2xl text-muted">{text}</p></div>{children}</header>
}
function Stats({items}:{items:[string,string|number][]}){
 return <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">{items.map(([k,v])=><div key={k} className={`${panel} p-3 sm:p-4`}><dt className="font-bold text-muted">{k}</dt><dd className="mt-1 break-words text-2xl font-extrabold tabular-nums">{v}</dd></div>)}</dl>
}
export function OperationalPanel({d,mode,open,onStock}:{d:Demo;mode:string;open:Open;onStock:(p:Part)=>void}){
 const age=(date:string)=>Math.max(0,Math.floor((+new Date(localDay())-+new Date(date))/86400000))
 if(mode==='Parts catalogue')return <section className={`${pad} grid gap-3`}><h2 className="text-lg font-extrabold">Stock valuation & reorder</h2><Stats items={[[`On-hand value`,money(d.parts.reduce((s,p)=>s+p.stock*p.price,0))],['Reserved value',money(d.parts.reduce((s,p)=>s+p.reserved*p.price,0))],['SKUs at reorder point',d.parts.filter(p=>p.stock-p.reserved<=p.min).length]]}/><DataTable head={['Part','Branch','Free stock','Suggested reorder','Action']} rows={d.parts.filter(p=>p.stock-p.reserved<=p.min).map(p=>[p.name,branchLabel(d,p.branch),`${p.stock-p.reserved} ${p.unit}`,`${Math.max(1,p.min*2-(p.stock-p.reserved))} ${p.unit}`,<button className={secondary} onClick={()=>onStock(p)}>Review stock</button>])}/><p className="text-muted">Suggested reorder restores free stock to twice the reorder point; no supplier order is placed.</p></section>
 if(mode==='Wash queue')return <section className={`${pad} grid gap-3`}><h2 className="text-lg font-extrabold">Waiting queue</h2><DataTable head={['Position','Branch','Waiting since','Order']} rows={d.branches.flatMap(b=>d.jobs.filter(j=>j.branch===b.id&&queue(j)).sort((a,c)=>(a.statusAt||a.date).localeCompare(c.statusAt||c.date)).map((j,i)=>[i+1,b.name,j.statusAt?new Date(j.statusAt).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}):'Not recorded',<button className={secondary} onClick={()=>open(j)}>{j.id}</button>]))}/></section>
 if(mode==='Membership')return <section className={`${pad} grid gap-3`}><h2 className="text-lg font-extrabold">Member usage & renewal</h2><DataTable head={['Plan','Member','Recorded wash visits','Expiry / renewal']} rows={(d.records.Membership||[]).filter(r=>d.customers.some(c=>c.id===r.owner)).map(r=>[r.title,d.customers.find(c=>c.id===r.owner)?.name,d.jobs.filter(j=>j.div==='wash'&&j.status==='Completed'&&d.vehicles.some(v=>v.id===j.vehicle&&v.owner===r.owner)).length,`${dayLabel(r.date)} · ${r.status}`])}/><p className="text-muted">Visit counts are linked to the member’s vehicles; no renewal reminders are delivered.</p></section>
 if(mode==='Receivables'||mode==='Payables')return <section className={`${pad} grid gap-3`}><h2 className="text-lg font-extrabold">{mode} ageing</h2><p className="text-muted">Days from the record date; age bands are based on the record date.</p><DataTable head={['Reference','Age','Band','Amount']} rows={(mode==='Receivables'?d.bills.filter(b=>balance(b)>0).map(b=>({id:b.id,date:b.date,amount:money(balance(b))})):(d.records.Payables||[]).filter(r=>r.status!=='Settled').map(r=>({id:r.id,date:r.date,amount:r.value}))).map(r=>[r.id,`${age(r.date)} days`,age(r.date)>60?'61+':age(r.date)>30?'31–60':'0–30',r.amount])}/></section>
 if(mode==='Payroll')return <section className={`${pad} grid gap-3`}><h2 className="text-lg font-extrabold">Illustrative payroll breakdown</h2><DataTable head={['Employee','Base','Recorded incentive','Illustrative gross']} rows={d.employees.map(e=>{const bonus=(d.records.Incentives||[]).filter(r=>r.status!=='Proposed'&&(r.owner===e.id||r.title===e.name)).reduce((s,r)=>s+(Number(r.value)||0),0);return [e.name,money(Number(e.salary)||0),money(bonus),money((Number(e.salary)||0)+bonus)]})}/><p className="text-muted">Base plus approved or processed incentives, before deductions. Overtime is reviewed separately. No EPF/ESI, statutory calculation or filing.</p></section>
 if(mode==='Shifts')return <section className={`${pad} grid gap-3`}><h2 className="text-lg font-extrabold">Shift conflicts & availability</h2><DataTable head={['Employee','Default shift','Approved leave today','Roster conflicts']} rows={d.employees.map(e=>{
  const shifts=(d.records.Shifts||[]).filter(r=>r.owner===e.id&&r.status==='Scheduled')
  const leave=(d.records.Leave||[]).some(r=>r.date===localDay()&&r.status==='Approved'&&(r.owner===e.id||r.title===e.name))
  const conflicts=shifts.filter(r=>shifts.some(o=>o.id!==r.id&&o.date===r.date)).length
  return [e.name,e.shift,leave?'Unavailable':'No approved leave',conflicts?`${conflicts} overlapping roster entries`: 'None recorded']
 })}/></section>
 return null
}
const options=(jobs:Job[],d:Demo)=>jobs.map(j=>({id:j.id,name:`${j.id} · ${labelVehicle(d,j.vehicle)}`}))
const actionLabels={approval:'Request approval',stock:'Check stock',promise:'Review delivery promise',allocate:'Review allocation',manager:'Notify branch manager'}
export function Tower({d,open,onAction,onAllocate,allParts,handled,canAllocate}:{d:Demo;open:Open;onAction:(a:Alert)=>void;onAllocate:()=>void;allParts:Part[];handled:string[];canAllocate:boolean}){
 const [severity,setSeverity]=useState('All severities')
 const s=summary(d)
 const utilization=s.branches.reduce((a,b)=>[a[0]+b.used,a[1]+b.cap],[0,0])
 const alerts=s.alerts.filter(a=>severity==='All severities'||a.severity===severity).sort((a,b)=>['High','Medium','Info'].indexOf(a.severity)-['High','Medium','Info'].indexOf(b.severity))
 return <div className="grid gap-4">
  <Title tag="01 / Operations" title="Workshop Control Tower" text="Spot bottlenecks across the garage and act on the same records your team uses. Risk points: +18 high, +8 medium, capped at 100.">{canAllocate&&<button className={secondary} onClick={onAllocate}><Icon name="calendar"/>Resource Allocation</button>}</Title>
  <Stats items={[[`Active jobs`,s.jobs.length],['Delayed',s.delays],['Awaiting approval',s.approvals],['Waiting for parts',s.parts],['Technicians overloaded',s.overload],['Bay utilisation',`${Math.round(100*utilization[0]/Math.max(1,utilization[1]))}%`],['Wash queue',s.queue],['Expected deliveries',s.deliveries],['Operational risk',`${s.risk}/100`]]}/>
  <section className={pad}><h2 className="mb-3 text-lg font-extrabold">Branch workload</h2><DataTable head={['Branch','Active orders','Bays in use','Wash waiting','Recorded collections']} rows={s.branches.map(b=>[b.name,b.jobs,`${b.used}/${b.cap} · ${b.percent}%`,b.queue,money(b.collections)])}/></section>
  <section className="grid gap-3"><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-extrabold">Intelligence queue</h2><p className="text-muted">Recalculated from this session’s jobs, inventory and capacity.</p></div><Field label="Severity"><Select options={['All severities','High','Medium','Info']} value={severity} onChange={setSeverity}/></Field></div>
   {alerts.length?<div className="grid gap-3 xl:grid-cols-2">{alerts.map(raw=>{
    const a=!canAllocate&&raw.action==='allocate'?{...raw,action:'manager' as const}:raw
    const customer=a.job&&d.customers.find(c=>c.id===d.vehicles.find(v=>v.id===a.job!.vehicle)?.owner)
    const source=a.job&&a.action==='stock'?alternateStock(d,a.job,allParts):undefined
    return <article key={a.id} className={`${pad} grid gap-2`}><div className="flex flex-wrap items-center justify-between gap-2"><span className={`rounded px-2 py-1 text-xs font-extrabold ${a.severity==='High'?'bg-rose-950 text-rose-200':a.severity==='Medium'?'bg-amber-950 text-amber-200':'bg-sky-950 text-sky-200'}`}>{a.severity}</span><span className="text-muted">{branchLabel(d,a.branch)}</span></div><h3 className="text-base font-extrabold">{a.reason}</h3>{a.job&&<p className="text-muted">{a.job.id} · {labelVehicle(d,a.job.vehicle)}{customer&&` · ${customer.name}`}</p>}<p>{a.impact}</p><div className="flex flex-wrap items-center gap-2"><button className={primary} onClick={()=>onAction(a)}>{source?`Review transfer from ${branchLabel(d,source.branch)}`:actionLabels[a.action]}</button>{a.job&&<button className={secondary} onClick={()=>open(a.job!)}>Job card</button>}</div>{handled.includes(a.id)&&<p className="text-pit">Action recorded in this session.</p>}</article>
   })}</div>:<Empty title="No alerts in this view" text="Try another severity or branch."/>}
  </section>
 </div>
}

export function Allocation({d,initial,onAccept,open}:{d:Demo;initial:string;onAccept:(j:Job,a:Assignment,date:string)=>void;open:Open}){
 const [site,setSite]=useState(d.jobs.find(j=>j.id===initial)?.branch||d.branches[0]?.id||'')
 const [date,setDate]=useState(localDay)
 const [selected,setSelected]=useState(initial)
 const [time,setTime]=useState('09:00')
 const [mode,setMode]=useState('Schedule')
 const [dismissed,setDismissed]=useState<string[]>([])
 const [techId,setTechId]=useState('')
 const [bayId,setBayId]=useState('')
 const branch=d.branches.find(b=>b.id===site)||d.branches[0]
 const jobs=d.jobs.filter(j=>j.branch===branch?.id&&j.div==='repair'&&active(j)&&!ready(j))
 const job=jobs.find(j=>j.id===selected)||jobs[0]
 const results=job?allocate(d,job,date,Number.isFinite(minutes(time))?minutes(time):540):null
 const key=(a:Assignment)=>`${job?.id}/${date}/${a.tech.id}/${a.bay}/${a.start}`
 const choices=(results?.choices||[]).filter(a=>!dismissed.includes(key(a)))
 const manual=choices.filter(a=>(!techId||a.tech.id===techId)&&(!bayId||a.bay===bayId))
 const schedule=d.jobs.filter(j=>j.branch===branch?.id&&active(j)&&windowFor(j).day===date&&j.bay).sort((a,b)=>windowFor(a).start-windowFor(b).start)
 const crew=d.employees.filter(e=>e.branch===branch?.id&&e.role==='Technician')
 return <div className="grid gap-4">
  <Title tag="02 / Deterministic scheduler" title="Bay & Workforce Allocation" text="Compare eligible technicians and bays, then save an assignment to the job card."/>
  <section className={`${pad} grid gap-3 sm:grid-cols-2 xl:grid-cols-4`}><Field label="Branch"><Select options={d.branches} value={branch?.id||''} onChange={v=>{setSite(v);setSelected('');setTechId('');setBayId('')}}/></Field><Field label="Schedule date"><input className={input} type="date" min={localDay()} value={date} onChange={e=>{if(e.target.value)setDate(e.target.value)}}/></Field><Field label="Repair job"><Select options={options(jobs,d)} value={job?.id||''} onChange={v=>{setSelected(v);setTechId('');setBayId('')}}/></Field><Field label="Earliest start"><input className={input} type="time" value={time} onChange={e=>setTime(e.target.value)}/></Field></section>
  {job?<section className={`${pad} grid gap-3`}><div className="flex flex-wrap justify-between gap-2"><div><h2 className="text-lg font-extrabold">{job.id} · {job.title}</h2><p className="text-muted">{job.duration} min · {job.priority||'Standard'} priority · {job.duration>=90?'Complex':'Standard'} job · Skill: {skill(job)} · Promise: {job.promised?.replace('T',' ').slice(0,16)||'Not set'}</p><p className="text-muted">{job.requirement?`${job.requirement.oem} · ${missing(d,job)?`${missing(d,job)} unavailable`:'Parts available or issued'}`:'No required part recorded'}{job.allocation?` · Assigned ${job.tech}, ${job.bay} at ${clock(job.allocation.start)}`:''}</p></div><button className={secondary} onClick={()=>open(job)}>Open job card</button></div>
   <p role="status" className="rounded-md border border-line bg-page p-3">{results?.reason}</p>
   {choices.length>0&&<div className="grid gap-2 sm:grid-cols-2"><Field label="Technician override"><Select value={techId} onChange={setTechId} options={[{id:'',name:'Any eligible technician'},...crew.filter(e=>choices.some(a=>a.tech.id===e.id)).map(e=>({id:e.id,name:e.name}))]}/></Field><Field label="Bay override"><Select value={bayId} onChange={setBayId} options={[{id:'',name:'Any compatible bay'},...[...new Set(choices.map(a=>a.bay))].map(b=>({id:b,name:b}))]}/></Field></div>}
   {manual.length?<div className="grid gap-2 xl:grid-cols-3">{manual.slice(0,6).map((a,i)=><article key={key(a)} className={`grid gap-2 rounded-lg border ${i===0?'border-pit':'border-line'} bg-page p-3`}><p className={caption}>{i===0?'Best match':`Alternative ${i}`} · {a.score}/100</p><strong>{a.tech.name} · {a.bay}</strong><p>{clock(a.start)}–{clock(a.end)} · {a.equipment}</p><p className="text-muted">{a.load} min booked before allocation · {a.utilisation}% projected shift utilisation. Score rewards lower load and earlier start.</p><div className="flex flex-wrap gap-2"><button className={primary} onClick={()=>onAccept(job,a,date)}>Accept</button><button className={secondary} onClick={()=>setDismissed(x=>[...x,key(a)])}>Reject</button></div></article>)}</div>:choices.length>0?<Empty title="No assignment matches both overrides" text="Choose a different technician or bay."/>:dismissed.length>0&&results?.choices.length?<button className={`${secondary} w-fit`} onClick={()=>setDismissed([])}>Restore rejected options</button>:null}
  </section>:<Empty title="No schedulable repair orders" text="Select another branch or create a repair job."/>}
  <section className={`${pad} grid gap-3`}><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-extrabold">Daily resource plan</h2><div className="flex gap-2" role="group" aria-label="Resource plan view">{['Schedule','List'].map(m=><button key={m} aria-pressed={mode===m} className={mode===m?primary:secondary} onClick={()=>setMode(m)}>{m}</button>)}</div></div>
   {mode==='List'?<DataTable head={['Job','Time','Bay','Technician']} rows={schedule.map(j=>{const w=windowFor(j);return [<button className={secondary} onClick={()=>open(j)}>{j.id}</button>,`${clock(w.start)}–${clock(w.end)}`,j.bay,j.tech||'Unassigned']})}/>:schedule.length?<div className="grid gap-2">{schedule.map(j=>{const w=windowFor(j);return <button key={j.id} className="grid min-h-11 gap-1 rounded-md border border-line bg-page p-2 text-left hover:border-pit" onClick={()=>open(j)}><span className="font-bold">{clock(w.start)}–{clock(w.end)} · {j.id} · {j.bay}</span><span aria-hidden="true" className="h-2 rounded bg-raised"><span className="block h-full rounded bg-pit" style={{marginLeft:`${Math.min(92,Math.max(0,(w.start-480)/720*100))}%`,width:`${Math.min(8,Math.max(4,(w.end-w.start)/720*100))}%`}}/></span></button>})}</div>:<Empty title="No bay assignments for this date" text="Accept an allocation to fill the plan."/>}
   <h3 className="mt-2 font-extrabold">Technician skills and shifts</h3><DataTable head={['Technician','Skills','Shift','Assigned minutes']} rows={crew.map(e=>[e.name,e.skills,e.shift,schedule.filter(j=>j.tech===e.name).reduce((n,j)=>n+j.duration,0)])}/>
  </section>
 </div>
}

export function Passport({d,initial,open,onInvoice,onPhoto,onExport,onBook,onRepair,portal}:{d:Demo;initial:string;open:Open;onInvoice:(id:string)=>void;onPhoto:(p:NonNullable<Job['intake']>['photos'][number])=>void;onExport:(name:string,rows:(string|number)[][])=>void;onBook?:(id:string)=>void;onRepair?:(id:string)=>void;portal:boolean}){
 const [id,setId]=useState(initial)
 const [filter,setFilter]=useState('All activity')
 const [preview,setPreview]=useState(false)
 const [consent,setConsent]=useState(false)
 const v=d.vehicles.find(v=>v.id===id)||d.vehicles[0]
 if(!v)return <Empty title="No vehicles in scope" text="Open a customer or branch with a linked vehicle."/>
 const person=d.customers.find(c=>c.id===v.owner)
 const events=timeline(d,v.id), filtered=events.filter(e=>filter==='All activity'||e.kind===filter)
 const records=d.jobs.filter(j=>j.vehicle===v.id)
 const snaps=records.flatMap(j=>[...([j.intake,j.handover].filter(x=>x!==undefined).map(s=>({j,s})))])
 const latest=[...snaps].sort((a,b)=>b.s.at.localeCompare(a.s.at))[0]?.s
 const maintenance=events.find(e=>e.kind==='Maintenance')
 const print=()=>{
  const doc=window.open('','_blank')
  if(!doc)return
  doc.opener=null
  const lines=[`Automotive Garage OS · Vehicle Passport`,`${v.reg} · ${v.make} ${v.model} · ${v.id}`,`Warranty: ${v.warranty}`,...events.filter(e=>!['Inspection','Documents'].includes(e.kind)).map(e=>`${e.date.slice(0,10)} · ${e.title}`)]
  doc.document.title=`Passport ${v.id}`
  lines.forEach((text,i)=>{const el=doc.document.createElement(i===0?'h1':'p');el.textContent=text;doc.document.body.append(el)})
  doc.print()
 }
 return <div className="grid gap-4">
  <Title tag="06 / Unified service record" title="Digital Vehicle Passport" text="One vehicle ID across repair, wash, inspections, parts and invoices. "/>
  <div className="grid gap-4 xl:grid-cols-[.8fr_1.2fr]">
   <section className={`${pad} grid content-start gap-3`}><Field label="Vehicle"><Select options={d.vehicles.map(x=>({id:x.id,name:labelVehicle(d,x.id)}))} value={v.id} onChange={x=>{setId(x);setConsent(false);setPreview(false)}}/></Field>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className={caption}>{v.id}</p><h2 className="mt-1 text-2xl font-extrabold">{v.reg}</h2><p>{v.make} {v.model} · {v.variant}</p></div><QrCodeCard compact value={`GARAGEOS:PASSPORT:${v.id}:${v.reg.replace(/\s+/g,'')}:${v.vin||'DEMO'}`} title={`${v.reg}`} size={108}/></div>
    <dl className="grid grid-cols-2 gap-2">{[['Model year',v.year],['Fuel',({ 'VH-101':'Diesel','VH-102':'Petrol','VH-103':'Petrol','VH-104':'Petrol','VH-105':'Petrol'} as Record<string,string>)[v.id]||'Not recorded'],['Odometer',`${latest?.odometer??v.km} km`],['Current owner',person?.name||'Not recorded'],['VIN',v.vin||'Not recorded'],['Warranty',v.warranty||'Not recorded']].map(([n,value])=><div key={n} className="min-w-0 rounded bg-page p-2"><dt className="text-muted">{n}</dt><dd className="break-words font-bold">{value}</dd></div>)}</dl>
    <p><strong>Condition:</strong> {latest?.notes||'No condition report recorded.'}</p><p><strong>Ownership history:</strong> {person?.name||'Current owner not recorded'}. No earlier ownership records.</p><p><strong>Maintenance:</strong> {maintenance?`Last recorded ${maintenance.date.slice(0,10)}. `:''}Review the manufacturer schedule before recommending work.</p>
    <div className="flex flex-wrap gap-2">{onRepair&&<button className={secondary} onClick={()=>onRepair(v.id)}>Add repair appointment</button>}{onBook&&<button className={secondary} onClick={()=>onBook(v.id)}>Book a wash</button>}<button className={primary} aria-expanded={preview} onClick={()=>setPreview(!preview)}>Sharing preview</button></div>
    {preview&&<div className="grid gap-2 rounded border border-line bg-page p-3"><strong>Redacted preview · {v.reg}</strong><p className="text-muted">{events.filter(e=>!['Inspection','Documents'].includes(e.kind)).length} service entries. No contact details, VIN, invoices or photos are shared. Nothing is uploaded.</p><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>{portal?'I authorise this copy':'Confirm owner authorisation'}</label><div className="flex flex-wrap gap-2"><button className={secondary} disabled={!consent} onClick={print}>Print preview</button><button className={secondary} disabled={!consent} onClick={()=>onExport(`passport-${v.id}`,[['Vehicle','Date','Service'],...events.filter(e=>!['Inspection','Documents'].includes(e.kind)).map(e=>[v.id,e.date.slice(0,10),e.title])])}>Download summary</button></div></div>}
   </section>
   <section className={`${pad} grid content-start gap-3`}><div className="flex flex-wrap items-end justify-between gap-2"><h2 className="text-lg font-extrabold">Vehicle timeline</h2><Field label="Activity type"><Select options={['All activity','Repair','Maintenance','Wash','Detailing','Inspection','Documents']} value={filter} onChange={setFilter}/></Field></div>
    {filtered.length?<ol className="divide-y divide-line">{filtered.map(e=><li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div><p className="text-sm font-bold text-pit">{e.kind} · {e.date.slice(0,10)}</p><p className="font-extrabold">{e.title}</p><p className="text-muted">{e.detail}</p></div>{e.bill?<button className={secondary} onClick={()=>onInvoice(e.bill!.id)}>View invoice</button>:e.job&&<button className={secondary} onClick={()=>open(e.job!)}>View order</button>}</li>)}</ol>:<Empty title="No timeline entries" text="Complete a vehicle service or choose another activity filter."/>}
   </section>
  </div>
  <section className={pad}><h2 className="mb-3 text-lg font-extrabold">Before & after evidence</h2>{snaps.length?<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{snaps.flatMap(({j,s})=>s.photos.map(p=><button key={`${j.id}/${s.at}/${p.id}`} className="relative grid min-h-36 overflow-hidden rounded border border-line bg-page text-left hover:border-pit" onClick={()=>onPhoto(p)}><span className="absolute inset-0 grid place-items-center text-muted">Photo unavailable</span><img alt={`${p.label} condition`} src={p.src} className="relative h-32 w-full object-cover" onError={e=>e.currentTarget.hidden=true}/><span className="relative bg-page p-2">{s===j.intake?'Before':'After'} · {j.id} · {p.label}</span></button>))}</div>:<Empty title="No condition evidence yet" text="Capture intake or handover photos on a linked work order."/>}</section>
 </div>
}

export function Journey({d,initial,open,onAdvance,onPhoto}:{d:Demo;initial:string;open:Open;onAdvance?:(j:Job,back?:boolean)=>void;onPhoto:(p:NonNullable<Job['intake']>['photos'][number])=>void}){
 const [id,setId]=useState(initial)
 const j=d.jobs.find(x=>x.id===id)||d.jobs[0]
 const notices=d.records.Notifications||[]
 const state=j?journey(j,notices):null
 const info=j?notices.filter(n=>n.value===j.id).slice(0,6):[]
 return <div className="grid gap-4">
  <Title tag="07 / Customer service experience" title="Live Vehicle Journey" text="Follow each repair or wash as it moves through the shared job card. Completion times are estimates."/>
  {!j||!state?<Empty title="No orders to track" text="Create a booking or switch to a vehicle with an order."/>:<><section className={`${pad} flex flex-wrap items-end justify-between gap-3`}><div className="min-w-0 max-w-full"><Field label="Track an order"><Select options={options(d.jobs,d)} value={j.id} onChange={setId}/></Field></div><button className={secondary} onClick={()=>open(j)}>{j.status==='Estimate Pending'?'Review estimate':'Open order'}</button></section>
   <Stats items={[[`Current stage`,active(j)&&!['Awaiting Parts','On Hold'].includes(j.status)?state.stages[state.current]?.[0]||j.status:j.status],['Assigned branch',branchLabel(d,j.branch)],['Estimated completion',state.eta?state.eta.toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'}):ready(j)?'Ready for pickup':'—'],['Service advisor',d.employees.find(e=>e.role==='Service Advisor'&&e.branch===j.branch)?.name||'Branch service desk']]}/>
   {(missing(d,j)>0||delayed(j)||j.status==='Awaiting Parts')&&active(j)&&<p className="rounded border border-amber-700 bg-amber-950 p-3 text-amber-100">Delay update: {missing(d,j)||j.status==='Awaiting Parts'?'waiting for parts':'the original promised time has passed'}. The service desk can review the estimate.</p>}
   <div className="grid gap-4 xl:grid-cols-[1.1fr_.9fr]"><section className={`${pad} grid gap-3`}><h2 className="text-lg font-extrabold">{j.div==='wash'?'Wash and detailing':'Repair'} milestones</h2><ol className="grid gap-1 sm:grid-cols-2">{state.stages.map(([label],i)=><li key={label} aria-current={i===state.current?'step':undefined} className={`flex min-h-11 items-center gap-2 rounded border p-2 ${i===state.current?'border-pit bg-raised':'border-line'}`}><span className={`grid size-7 shrink-0 place-items-center rounded-full font-bold ${i<=state.current?'bg-pit text-[#071723]':'bg-page text-muted'}`}>{i<state.current?<Icon name="check" size={15}/>:i+1}</span><span>{label}</span></li>)}</ol>{onAdvance&&state.current>0&&<button className={secondary} onClick={()=>onAdvance(j,true)}>Revoke · return to {state.stages[state.current-1][0]}</button>}{j.stageHistory?.slice().reverse().map(h=><p key={h.at}>{h.from} → {h.to} · {h.reason} · {h.by} · {new Date(h.at).toLocaleString()}</p>)}{onAdvance&&state.upcoming&&<button className={`${primary} w-fit`} onClick={()=>onAdvance(j)}>Update · {state.upcoming[0]}<Icon name="arrow" size={16}/></button>}</section>
    <section className={`${pad} grid content-start gap-3`}><h2 className="text-lg font-extrabold">Notification preview</h2><p className="text-muted">Send service updates from Customer Intelligence.</p>{info.length?info.map(n=><div key={n.id} className="rounded bg-page p-2"><strong>{n.title}</strong><p className="text-muted">{dayLabel(n.date)} · {n.status}</p></div>):<p className="text-muted">No notifications for this order yet.</p>}<h3 className="font-extrabold">Inspection photos</h3>{[...(j.intake?.photos||[]),...(j.handover?.photos||[])].map((p,i)=><button key={`${p.id}/${i}`} className={`${secondary} justify-start`} onClick={()=>onPhoto(p)}><Icon name="image" size={16}/>{p.label} · {i<(j.intake?.photos.length||0)?'Intake':'Handover'}</button>)}{!j.intake?.photos.length&&!j.handover?.photos.length&&<p className="text-muted">No inspection images recorded.</p>}</section></div>
  </>}
 </div>
}

export function Retention({d,onSave,onCustomer}:{d:Demo;onSave:(c:Campaign)=>void;onCustomer:(id:string)=>void}){
 const [segment,setSegment]=useState('All customers')
 const [person,setPerson]=useState('')
 const [offer,setOffer]=useState('Service schedule review')
 const [channel,setChannel]=useState('Any opted-in channel')
 const [name,setName]=useState('Service follow-up')
 const [show,setShow]=useState(false)
 const data=customersFor(d)
 const subset=data.filter(x=>segment==='All customers'||x.tags.includes(segment))
 const audience=subset.filter(x=>x.consent&&(channel==='Any opted-in channel'||x.c.channel===channel))
 const profile=subset.find(x=>x.c.id===person)||subset[0]
 return <div className="grid gap-4">
  <Title tag="09 / Customer intelligence" title="Customer Retention" text="Understand time since last visit, service patterns, consent, and the next useful customer conversation."/>
  <Stats items={[[`Customer profiles`,data.length],['At risk or inactive',data.filter(x=>x.days>=90).length],['Renewals due',data.filter(x=>x.tags.includes(segments[4])).length],['Opted out',data.filter(x=>!x.consent).length]]}/>
  <div className="grid gap-4 xl:grid-cols-2"><section className={`${pad} grid content-start gap-3`}><h2 className="text-lg font-extrabold">Customer segments</h2><Field label="Segment"><Select options={['All customers',...segments]} value={segment} onChange={v=>{setSegment(v);setShow(false)}}/></Field><DataTable head={['Customer','Last visit','Score','Consent']} rows={subset.map(x=>[<button className={secondary} onClick={()=>setPerson(x.c.id)} aria-pressed={profile?.c.id===x.c.id}>{x.c.name}</button>,x.last?dayLabel(x.last):'No visits',`${x.score}/100`,x.consent?x.c.channel:'Opted out'])}/>
   {profile&&<div className="grid gap-2 rounded border border-line bg-page p-3"><h3 className="text-base font-extrabold">{profile.c.name} · {profile.score}/100</h3><div className="flex flex-wrap gap-1">{profile.tags.map(t=><Status key={t} value={t}/>)}</div><p>{profile.reason}</p><p className="text-muted">{profile.repair} completed repairs · {profile.wash} wash visits · Oldest vehicle {profile.age} years · {profile.membership?.status||'No membership'}</p><p className="text-muted">Feedback: {profile.feedback||'Not recorded'}</p><p><strong>Next useful action:</strong> {profile.next}</p><button className={`${secondary} w-fit`} onClick={()=>onCustomer(profile.c.id)}>Open customer profile</button></div>}
  </section><section className={`${pad} grid content-start gap-3`}><h2 className="text-lg font-extrabold">Draft a campaign</h2><p className="text-muted">Targets the selected segment. Opted-out customers are always excluded.</p><form className="grid gap-3" onSubmit={e=>{e.preventDefault();setShow(true)}}><Field label="Campaign name"><input className={input} required value={name} onChange={e=>{setName(e.target.value);setShow(false)}}/></Field><Field label="Offer"><Select options={['Service schedule review','Wash membership renewal','Optional detailing consultation','Thank-you and feedback']} value={offer} onChange={v=>{setOffer(v);setShow(false)}}/></Field><Field label="Audience channel"><Select options={['Any opted-in channel','WhatsApp','SMS','Email']} value={channel} onChange={v=>{setChannel(v);setShow(false)}}/></Field><button className={`${secondary} w-fit`} type="submit">Preview campaign</button></form>
   {show&&<div className="grid gap-2 rounded border border-line bg-page p-3"><strong>{name} · {offer}</strong><p>Expected reach: {audience.length}. Excluded from this segment by consent or channel: {subset.length-audience.length}.</p><p className="text-muted">{audience.length?audience.map(a=>a.c.name).join(', '):'No eligible recipients.'}</p><button className={`${primary} w-fit`} disabled={!audience.length||!name.trim()} onClick={()=>{onSave(makeCampaign(name.trim(),offer,audience));setShow(false)}}>Save campaign draft</button></div>}
  </section></div>
  <section className={pad}><h2 className="mb-1 text-lg font-extrabold">Campaign drafts</h2><DataTable head={['Campaign','Offer','Recipients']} rows={d.campaigns.map(c=>[c.name,c.offer,c.audience.length])}/></section>
 </div>
}

export function Copilot({d,role,onExport}:{d:Demo;role:number;onExport:(name:string,rows:(string|number)[][])=>void}){
 const access=copilotAccess(role)
 const suggested=prompts.filter(p=>access.includes(p[0]))
 const [filters,setFilters]=useState<ReportFilter>(()=>({branch:'all',from:reportingStart(),to:localDay(),division:'all'}))
 const [text,setText]=useState('')
 const [history,setHistory]=useState<{q:string;scope:string;a:Answer|null}[]>([])
 const set=(k:keyof ReportFilter,v:string)=>setFilters(f=>({...f,[k]:v}))
 const invalid=!filters.from||!filters.to||filters.from>filters.to
 const branch=d.branches.some(b=>b.id===filters.branch)?filters.branch:'all'
 const run=(q:string)=>{
  if(!q.trim()||invalid)return
  const scope=`${branch==='all'?'All permitted branches':branchLabel(d,branch)} · ${filters.division==='all'?'All divisions':filters.division} · ${filters.from} to ${filters.to}`
  setHistory(h=>[{q:q.trim(),scope,a:ask(d,q,{...filters,branch},access)},...h].slice(0,12))
  setText('')
 }
 return <div className="grid gap-4">
  <Title tag="11 / Rule-based analytics" title="Business Decision Copilot" text="Ask a supported business question. Answers are calculated from the current demo data, not generated by a deployed AI model."/>
  <section className={`${pad} grid gap-3 sm:grid-cols-2 xl:grid-cols-4`}><Field label="Branch scope"><Select options={[{id:'all',name:'All permitted branches'},...d.branches]} value={branch} onChange={v=>set('branch',v)}/></Field><Field label="From"><input type="date" className={input} value={filters.from} onChange={e=>set('from',e.target.value)}/></Field><Field label="Through"><input type="date" className={input} value={filters.to} onChange={e=>set('to',e.target.value)}/></Field><Field label="Division"><Select options={[{id:'all',name:'All divisions'},{id:'repair',name:'Workshop'},{id:'wash',name:'Wash & detailing'}]} value={filters.division} onChange={v=>set('division',v)}/></Field></section>
  {invalid&&<p role="alert" className="rounded border border-amber-700 bg-amber-950 p-3 text-amber-100">Choose a valid reporting period.</p>}
  <div className="grid items-start gap-4 xl:grid-cols-[1fr_320px]"><section className={`${pad} grid gap-4`}>
   <form onSubmit={e=>{e.preventDefault();run(text)}} className="flex flex-wrap items-end gap-2"><div className="min-w-48 flex-1"><Field label="Ask a business question"><input className={input} value={text} onChange={e=>setText(e.target.value)} placeholder="Try a branch workload or revenue question" maxLength={220}/></Field></div><button className={primary} disabled={invalid||!text.trim()}>Analyse</button></form>
   {!history.length?<Empty title="Your analysis will appear here" text="Start with a suggested question, then change the filters and run it again."/>:history.map(({q,scope,a},i)=><article key={`${history.length-i}/${q}/${scope}`} className="grid gap-3 rounded-lg border border-line bg-page p-3 sm:p-4"><p className="text-muted">{q}</p><p className={caption}>{scope}</p>{a?<><h2 className="text-xl font-extrabold">{a.title}{a.rows.length?`: ${a.rows[0].label} · ${formatValue(a.rows[0].value,a.unit)}`:''}</h2>
    {a.rows.length?<><div className="grid gap-2">{a.rows.slice(0,6).map(r=><div key={r.label} className="grid gap-1"><p className="flex flex-wrap justify-between gap-2 text-sm"><strong>{r.label}</strong><span>{formatValue(r.value,a.unit)}</span></p><div aria-hidden="true" className="h-1.5 rounded bg-raised"><div className={`h-full rounded ${r.value<0?'bg-rose-400':'bg-pit'}`} style={{width:`${Math.abs(r.value)*100/Math.max(1,...a.rows.map(x=>Math.abs(x.value)))}%`}}/></div></div>)}</div><DataTable head={['Entity','Value','Detail']} rows={a.rows.map(r=>[r.label,formatValue(r.value,a.unit),r.detail||'—'])}/></>:<p className="text-muted">No matching records in this scope.</p>}
    <p><strong>Calculation:</strong> {a.calculation}</p><p><strong>Suggested action:</strong> {a.action}</p><button className={`${secondary} w-fit`} onClick={()=>onExport('copilot-report',[['Question','Scope','Calculation','Recommendation'],[q,scope,a.calculation,a.action],['Entity','Value','Detail'],...a.rows.map(r=>[r.label,formatValue(r.value,a.unit),r.detail||''])])}><Icon name="download" size={16}/>Export answer</button></>:<p>This demo does not support that question for your role. Try one of the suggested questions.</p>}{i===0&&<button className={`${secondary} w-fit`} disabled={invalid} onClick={()=>run(q)}>Run again with current filters</button>}</article>)}
  </section><aside className={`${pad} grid gap-2`}><h2 className="text-lg font-extrabold">{history.length?'Suggested follow-ups':'Suggested questions'}</h2>{suggested.map(([id,q])=><button className={`${secondary} justify-between text-left`} key={id} disabled={invalid} onClick={()=>run(q)}>{q}<Icon name="right" size={15}/></button>)}</aside></div>
 </div>
}
