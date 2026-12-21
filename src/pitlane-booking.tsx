import {useState} from 'react'
import {addons, categories, dayLabel, localDay, money, services, type Branch,type Job,type Vehicle} from './pitlane'
import {Field,FormGrid,Icon,input,Photo,primary,secondary,Select} from './pitlane-ui'
import InteractiveCarWash from './components/InteractiveCarWash'
import QrCodeCard from './components/QrCodeCard'

export default function Booking({initialCategory,serviceIndex,vehicles,branches,jobs,branchId,vehicleId,preferredBay,walkIn=false,onSave}:{initialCategory?:string;serviceIndex:number;vehicles:Vehicle[];branches:Branch[];jobs:Job[];branchId:string;vehicleId?:string;preferredBay?:string;walkIn?:boolean;onSave:(v:{vehicle:string;branch:string;date:string;slot:string;bay:string;amount:number;payment:string;notes:string;duration:number;title:string})=>void}) {
 const [index,setIndex]=useState(serviceIndex)
 const [step,setStep]=useState(0)
 const [vehicle,setVehicle]=useState(vehicleId || vehicles[0]?.id || '')
 const [branch,setBranch]=useState(branches.some(b=>b.id===branchId)?branchId:branches[0]?.id || '')
 const [date,setDate]=useState(localDay())
 const [extras,setExtras]=useState<string[]>([])
 const [slot,setSlot]=useState('')
 const [payment,setPayment]=useState('Pay at branch')
 const service=services[index]
 const site=branches.find(b=>b.id===branch)
 const [category,setCategory]=useState(initialCategory||vehicles.find(v=>v.id===vehicle)?.category||categories[0])
 const packagePrice=(base:number)=>Math.round((base+(site?.price || 749)-749)*(1+Math.max(0,categories.indexOf(category))*0.18))
 const price=packagePrice(service[2])+addons.filter(([n])=>extras.includes(n)).reduce((sum,[,p])=>sum+p,0)
 const duration=service[3]+extras.length*10
 const toMin=(s:string)=>{const [h,m]=s.split(':').map(Number);return h*60+m}
 const time=(n:number)=>`${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`
 const [start,end]=(site?.hours || '09:00–18:00').split('–').map(toMin)
 const bays=Math.min(site?.wash || 0,site?.staff || 0)
 const bookings=jobs.filter(j=>j.div==='wash' && j.date===date && j.branch===branch && !['Cancelled','No-show','Completed'].includes(j.status))
 const slots:{label:string;bay:string;free:number}[]=[]
 for(let t=start;Number.isFinite(t) && t+duration+15<=end && slots.length<48;t+=30){
  const overlapping=bookings.filter(j=>j.slot ? toMin(j.slot)<t+duration+15 && toMin(j.slot)+j.duration+15>t : t<start+120)
  const used=new Set(overlapping.map(j=>j.bay))
  const available=Array.from({length:bays},(_,i)=>`Wash ${String(i+1).padStart(2,'0')}`).filter(b=>!used.has(b))
  const cap=bays-(walkIn || bays===1?0:1)-overlapping.length
  const sameDay=date===localDay(), now=new Date()
  const notPast=!sameDay || t>=now.getHours()*60+now.getMinutes() || walkIn
  slots.push({label:time(t),bay:preferredBay&&available.includes(preferredBay)?preferredBay:available[0] || '',free:notPast?Math.max(0,Math.min(available.length,cap)):0})
 }
 const picked=slots.find(s=>s.label===slot)
 const advance=step===0?Boolean(vehicle):step===1?Boolean(branch && date && date>=localDay() && picked?.free):true
 return <div className="grid gap-5">
  <ol aria-label="Booking steps" className="grid grid-cols-3 gap-2">{['Package & vehicle','Branch & time','Review booking'].map((s,i)=><li key={s} aria-current={i===step?'step':undefined} className={`flex flex-col items-start gap-1.5 border-t-2 pt-2 text-sm font-extrabold sm:flex-row sm:items-center ${i<=step?'border-pit text-pit':'border-line text-muted'}`}><span className={`grid size-6 shrink-0 place-items-center rounded-full ${i===step?'bg-pit text-[#071723]':'bg-raised'}`}>{i+1}</span>{s}</li>)}</ol>
  {step===0 && <><div className="grid gap-3 sm:grid-cols-[.9fr_1.1fr]">
   <div className="relative isolate overflow-hidden rounded-lg border border-line bg-page"><Photo sheet="detailing" position={service[4]} className="h-48 sm:absolute sm:inset-0 sm:h-full"/><div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-[#070d15] via-[#070d15]/90 to-transparent px-3 pt-8 pb-3"><p className="text-xs font-extrabold tracking-widest text-mint uppercase">Selected package</p><p className="mt-0.5 text-lg font-extrabold text-white">{service[0]}</p></div></div>
   <div className="grid content-start gap-2"><p className="font-extrabold">Popular packages</p><div className="grid grid-cols-3 gap-1.5">{[1,5,10].map(i=>{const s=services[i];return <button key={s[0]} aria-pressed={index===i} onClick={()=>{setIndex(i);setSlot('')}} className={`min-w-0 overflow-hidden rounded-md border text-left ${index===i?'border-pit bg-[#203849] shadow-[0_0_9px_#3b82f648]':'border-line bg-page hover:bg-raised'}`}><Photo sheet="detailing" position={s[4]} className="h-14"/><span className="grid gap-1 px-1.5 py-2 sm:px-2"><strong className="text-sm leading-tight">{s[0]}</strong><span className="text-sm font-bold text-mint">{money(packagePrice(s[2]))}</span></span></button>})}</div>
   <Field label="All packages"><Select value={String(index)} onChange={v=>{setIndex(Number(v));setSlot('')}} options={services.map((s,i)=>({id:String(i),name:s[0]}))}/></Field></div>
  </div><InteractiveCarWash compact selectedServiceIndex={index} onSelectService={i=>{setIndex(i);setSlot('')}} vehicleReg={vehicles.find(v=>v.id===vehicle)?.reg||'TN 09 CS 4821'}/><FormGrid>
   <Field label="Vehicle class"><Select options={categories} value={category} onChange={setCategory}/></Field><Field label="Vehicle"><Select value={vehicle} onChange={setVehicle} options={vehicles.map(v=>({id:v.id,name:`${v.reg} · ${v.make} ${v.model}`}))}/></Field>
   <div className="self-end rounded-md border border-line bg-page px-3 py-2.5 text-muted">{duration} min · {service[5]}</div>
  </FormGrid><p className="text-muted">{service[1]}. Paint repair and mechanical work are not included.</p>{index===8 && <p className="rounded-lg bg-amber-50 p-3 font-bold text-amber-900">Engine bay safety: perform only after cool-down and a technician's approval. No pressure washing near electrical components.</p>}
  <div><p className="mb-2 font-extrabold">Optional add-ons</p><div className="grid gap-2 sm:grid-cols-2">{addons.map(([n,p])=><label key={n} className="flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 font-bold"><input type="checkbox" className="accent-pit" checked={extras.includes(n)} onChange={()=>{setExtras(extras.includes(n)?extras.filter(a=>a!==n):[...extras,n]);setSlot('')}}/>{n}<span className="ml-auto text-muted">{money(p)}</span></label>)}</div></div></>}
  {step===1 && <><FormGrid><Field label="Branch"><Select options={branches} value={branch} onChange={v=>{setBranch(v);setSlot('')}}/></Field><Field label="Date"><input type="date" min={localDay()} className={input} value={date} onChange={e=>{setDate(e.target.value);setSlot('')}}/></Field></FormGrid>
  <div className="rounded-lg bg-page p-3 text-muted">{site?.hours} · {bays} staffed wash bays · {duration} min service + 15 min reset. {walkIn?'Walk-in capacity enabled.':bays>1?'One bay held for walk-ins.':'Single-bay booking capacity.'}</div>
  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{slots.map(s=><button key={s.label} disabled={!s.free} onClick={()=>setSlot(s.label)} aria-pressed={slot===s.label} className={`${s.label===slot?primary:secondary} flex-col py-1.5`}><span>{s.label}</span><span className="text-xs">{s.free?`${s.free} available`:'Unavailable'}</span></button>)}</div>
  {!slots.some(s=>s.free) && <p className="rounded-lg bg-amber-50 p-3 text-amber-900">No availability on this date. Select another date or branch.</p>}</>}
  {step===2 && <><div className="grid gap-2 rounded-lg bg-page p-4"><strong>{service[0]} · {vehicles.find(v=>v.id===vehicle)?.reg}</strong><p>{site?.name} · {dayLabel(date)} at {slot} · {picked?.bay}</p><p>{extras.length?`Add-ons: ${extras.join(', ')}`:'No add-ons'} · {duration} min</p></div><QrCodeCard value={`GARAGEOS:WASH:${branch}:${vehicles.find(v=>v.id===vehicle)?.reg||'DEMO'}:${date}:${slot}:${price}`} title="Walk-In / Slot Wash Token QR" subtitle="Present this real scannable QR pass at arrival" size={112}/><Field label="Payment choice"><Select options={['Pay at branch','UPI at branch','Card at branch']} value={payment} onChange={setPayment}/></Field><p className="text-muted">Payment is due at the branch.</p></>}
  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4"><div><p className="text-muted">Est. subtotal · {category}</p><strong className="text-xl">{money(price)}</strong></div><div className="flex gap-2">{step>0&&<button className={secondary} onClick={()=>setStep(step-1)}>Back</button>}<button className={primary} disabled={!advance} onClick={()=>step<2?setStep(step+1):onSave({vehicle,branch,date,slot,bay:picked?.bay || '',amount:price,payment,notes:extras.join(', '),duration,title:service[0]})}>{step<2?'Continue':walkIn?'Create walk-in token':'Confirm booking'}<Icon name={step<2?'arrow':'check'} size={16}/></button></div></div>
 </div>
}
