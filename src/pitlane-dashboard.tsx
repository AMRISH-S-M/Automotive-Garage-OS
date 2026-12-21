import {useId} from 'react'
import {dayLabel, localDay, money, total, type Bill,type Branch,type Job,type Vehicle} from './pitlane'
import {Icon,Metric,panel,primary,secondary,Status} from './pitlane-ui'

export function RevenueChart({bills,start='',end=localDay()}:{bills:Bill[];start?:string;end?:string}) {
 const uid=useId()
 const dates=Array.from({length:7},(_,i)=>{const d=new Date(`${end}T12:00:00`);d.setDate(d.getDate()+i-6);return d})
 const days=dates.map(d=>localDay(d))
 const vals=days.map(d=>d<start?0:bills.filter(b=>b.date===d&&b.status!=='Refunded').reduce((s,b)=>s+b.paid,0))
 const max=Math.max(1000,Math.ceil(Math.max(...vals)/1000)*1000)
 const points=vals.map((v,i)=>[i*82,119-v/max*111])
 const curve=points.map(([x,y],i)=>i===0?`M${x} ${y}`:`C${x-41} ${points[i-1][1]} ${x-41} ${y} ${x} ${y}`).join(' ')
 return <div role="img" aria-label={`Collected revenue: ${dates.map((d,i)=>`${d.toLocaleDateString('en-IN',{weekday:'short'})} ${money(vals[i])}`).join(', ')}`} className="mt-3 flex gap-2.5">
  <div className="flex h-[120px] shrink-0 flex-col justify-between text-xs font-bold text-muted">{[max,max*.75,max*.5,max*.25,0].map(v=><span key={v}>{v?`₹${+(v/1000).toFixed(2)}k`:'₹0'}</span>)}</div>
  <div className="relative min-w-0 flex-1">
   <div className="absolute inset-x-0 top-[7px] flex h-[110px] flex-col justify-between">{[0,1,2,3,4].map(i=><span key={i} className="border-t border-dashed border-line"/>)}</div>
   <svg aria-hidden="true" className="relative block h-[120px] w-full overflow-visible" viewBox="0 0 492 120" preserveAspectRatio="none"><defs><linearGradient id={uid} x2="0%" y2="100%"><stop offset="0%" stopColor="#3b82f6" stopOpacity=".35"/><stop offset="100%" stopColor="#3b82f6" stopOpacity=".02"/></linearGradient></defs><path d={`${curve} L492 120 H0 Z`} fill={`url(#${uid})`}/><path d={curve} fill="none" stroke="#3b82f6" strokeWidth="2.5" vectorEffect="non-scaling-stroke"/>{points.map(([x,y],i)=><circle key={i} cx={x} cy={y} r="4" fill="#192331" stroke="#e69f48" strokeWidth="2" vectorEffect="non-scaling-stroke"/>)}</svg>
   <div className="mt-2 flex justify-between text-xs font-bold text-muted">{dates.map(d=><span key={localDay(d)}>{d.toLocaleDateString('en-IN',{weekday:'short'})}</span>)}</div>
  </div>
 </div>
}
export function Activity({jobs,vehicles,onOpen}:{jobs:Job[];vehicles:Vehicle[];onOpen:(j:Job)=>void}) {
 return <div className="grid divide-y divide-line">{jobs.length?jobs.map(j=>{const v=vehicles.find(v=>v.id===j.vehicle);return <button key={j.id} onClick={()=>onOpen(j)} className="flex min-h-14 min-w-0 flex-wrap items-center gap-2.5 px-1 py-2 text-left hover:bg-raised sm:flex-nowrap"><span className={`grid size-9 shrink-0 place-items-center rounded-md ${j.div==='repair'?'bg-[#193447] text-pit':'bg-[#26334e] text-[#b7d5ff]'}`}><Icon name={j.div==='repair'?'wrench':'wash'} size={17}/></span><span className="min-w-0 flex-1"><span className="block font-extrabold">{v ? `${v.make} ${v.model}` : j.title}</span><span className="block text-sm text-muted">{j.id} · {j.title}</span></span><Status value={j.status}/><Icon name="right" size={15} className="text-muted"/></button>}):<p className="py-6 text-muted">No branch activity in this view.</p>}</div>
}
function BranchLoad({sites,active}:{sites:Branch[];active:Job[]}) {
 const counts=sites.map(site=>({site,repair:active.filter(j=>j.branch===site.id&&j.div==='repair').length,wash:active.filter(j=>j.branch===site.id&&j.div==='wash').length}))
 const max=Math.max(1,...counts.flatMap(c=>[c.repair,c.wash]))
 return <div className="mt-4 grid gap-3">
  <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted"><span className="flex items-center gap-2"><span className="size-2 rounded-sm bg-pit"/>Repair</span><span className="flex items-center gap-2"><span className="size-2 rounded-sm bg-[#ffb879]"/>Wash</span></div>
  {counts.map(({site,repair,wash})=><div className="grid gap-1.5" key={site.id}><div className="flex flex-wrap justify-between gap-x-2"><strong>{site.name}</strong><span className="text-sm text-muted">{repair} repair · {wash} wash</span></div>{[repair,wash].map((value,i)=><div key={i} aria-hidden="true" className="h-1.5 rounded-sm bg-page"><div className={`h-full rounded-sm ${i?'bg-[#ffb879]':'bg-pit'}`} style={{width:`${value/max*100}%`}}/></div>)}</div>)}
 </div>
}
export default function Dashboard({jobs,bills,vehicles,branch,branches,partsCount,newRepair,bookWash,open,go,showRoles}:{jobs:Job[];bills:Bill[];vehicles:Vehicle[];branch:string;branches:Branch[];partsCount:number;newRepair:()=>void;bookWash:()=>void;open:(j:Job)=>void;go:(p:string)=>void;showRoles:()=>void}) {
 const active=jobs.filter(j=>!['Completed','Cancelled','No-show'].includes(j.status))
 const repair=active.filter(j=>j.div==='repair')
 const wash=active.filter(j=>j.div==='wash')
 const sites=branches.filter(b=>branch==='all'||b.id===branch)
 const occupancy=sites.reduce((s,b)=>s+b.bays+b.wash,0)
 const assigned=new Set(active.filter(j=>j.bay && !['Booked','Ready for Pickup','Ready for Delivery'].includes(j.status)).map(j=>`${j.branch}/${j.bay}`)).size
 const paid=bills.filter(b=>b.date===localDay()&&b.status!=='Refunded').reduce((s,b)=>s+b.paid,0)
 return <div className="grid gap-4">
  <section className="relative isolate overflow-hidden rounded-xl border border-line bg-[#16202e] text-white shadow-[0_10px_30px_rgba(5,10,18,0.35)]">
   <img alt="" src="/images/zone-showroom.jpg" onError={e=>{if(!e.currentTarget.src.endsWith('/engine-banner.webp'))e.currentTarget.src='/engine-banner.webp';else e.currentTarget.hidden=true}} className="absolute inset-y-0 right-0 h-full w-full object-cover object-center opacity-85 sm:w-[76%]"/>
   <div className="absolute inset-0 bg-[linear-gradient(90deg,#16202e_0%,#16202ef5_34%,#16202eb0_62%,#16202e35_100%)]"/>
   <div className="relative max-w-xl px-4 py-5 sm:px-7 sm:py-6">
    <button onClick={showRoles} className="inline-flex min-h-11 items-center gap-2 text-xs font-bold tracking-[.16em] text-mint uppercase"><span className="h-px w-6 bg-mint"/> Business operations <Icon name="right" size={15}/><span className="sr-only"> — switch role</span></button>
    <h1 className="font-display text-[clamp(1.9rem,3.2vw,2.65rem)] leading-tight font-bold tracking-tight">Business Admin Dashboard</h1>
    <p className="mt-1 font-medium text-[#cbd5e1]">Live workshop bays, detailing studio, CCTV telemetry, and revenue across every branch.</p>
    <div className="mt-4 flex flex-wrap gap-2"><button className={primary} onClick={newRepair}><Icon name="plus" size={17}/>New repair order</button><button className={secondary} onClick={bookWash}><Icon name="wash" size={17}/>Book a wash</button><button className={secondary} onClick={()=>go('3D Digital Twin')}><Icon name="layers" size={17}/>3D Garage Twin</button></div>
   </div>
   <div className="absolute top-4 right-4 hidden items-center gap-2 rounded-lg border border-white/15 bg-[#131b26]/80 px-3 py-2 text-sm font-bold text-ink backdrop-blur-md xl:flex"><Icon name="calendar" size={16} className="text-mint"/>{dayLabel()}</div>
  </section>
  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
   <Metric label="Active repair jobs" value={String(repair.length).padStart(2,'0')} foot={`${repair.filter(j=>j.status==='Work in Progress').length} in progress`} icon="wrench" onClick={()=>go('Workshop')}/>
   <Metric label="Wash & detailing" value={String(wash.length).padStart(2,'0')} foot={`${wash.filter(j=>j.status==='Ready for Pickup').length} ready for pickup`} icon="wash" tone="blue" onClick={()=>go('Car Wash & Detailing')}/>
   <Metric label="Revenue today" value={money(paid)} foot={`${bills.filter(b=>b.date===localDay()&&b.status==='Paid').length} paid invoices`} icon="rupee" tone="violet" onClick={()=>go('Billing & Finance')}/>
   <Metric label="Bay utilisation" value={`${occupancy?Math.round(assigned/occupancy*100):0}%`} foot={`${assigned} of ${occupancy} bays in use`} icon="car" tone="orange" onClick={()=>go('Reports')}/>
  </div>
  <div className="grid gap-4 xl:grid-cols-[1.05fr_1fr]">
   <section className={`${panel} min-w-0 p-4`}><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-lg font-extrabold tracking-tight">Branch workload</h2><p className="text-muted">Active orders by location</p></div><button className={secondary} onClick={()=>go('Reports')}>Reports <Icon name="arrow" size={15}/></button></div><BranchLoad sites={sites} active={active}/></section>
   <section className={`${panel} min-w-0 p-4`}><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-lg font-extrabold tracking-tight">Live repair jobs</h2><p className="text-muted">Active workshop orders</p></div><button className={secondary} onClick={()=>go('Workshop')}>View jobs <Icon name="arrow" size={15}/></button></div><div className="mt-2"><Activity jobs={repair.slice(0,3)} vehicles={vehicles} onOpen={open}/></div></section>
  </div>
  <div className="grid gap-4 xl:grid-cols-[1.05fr_1fr]"><section className={`${panel} min-w-0 p-4 sm:p-5`}><div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="text-lg font-extrabold tracking-tight">Revenue overview</h2><p className="mt-0.5 text-muted">Collected across workshop and wash</p></div><button className={`${secondary} !px-3`} onClick={()=>go('Reports')}><Icon name="calendar" size={15}/>Last 7 days<Icon name="right" size={14}/></button></div><RevenueChart bills={bills}/></section>
  <section className={`${panel} p-4 sm:p-5`}><h2 className="text-lg font-extrabold tracking-tight">Garage watchlist</h2><p className="text-muted">Items that need an operator’s attention</p><div className="mt-3 grid gap-2"><button className={`${secondary} justify-between`} onClick={()=>go('Inventory')}><span>{partsCount} low-stock items</span><Icon name="arrow" size={16}/></button><button className={`${secondary} justify-between`} onClick={()=>go('Workshop')}><span>{repair.filter(j=>j.status==='Estimate Pending').length} estimates awaiting approval</span><Icon name="arrow" size={16}/></button><button className={`${secondary} justify-between`} onClick={()=>go('Billing & Finance')}><span>{money(bills.filter(b=>b.status!=='Refunded').reduce((s,b)=>s+Math.max(0,total(b)-b.paid),0))} pending collection</span><Icon name="arrow" size={16}/></button></div></section></div>
 </div>
}
