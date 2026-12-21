import {useState} from 'react'
import {getAuthToken, type AuthUser} from '../api/client'
import {primary,secondary,input} from '../pitlane-ui'

type Vehicle = {id:string;regNo:string;customerName:string;make:string;model:string;branchId:string}
type Passport = {
  timeline:{jobId:string;date:string;service:string;status:string;complaint?:string}[]
  estimates:{jobId:string;version:number;total:number;status:string}[]
  partsAllocated:{jobId:string;partId:string;quantity:number}[]
  documents:{title:string;id:string;fileUrl:string;docType:string}[]
}
type Pay = {id:string;employeeId:string;payMonth:string;netPay:number;branchId:string}
type Journey = {vehicle:string;currentStatus:string;stages:{stage:string;completed:boolean}[]}
type Answer = {answer:string;sources:{type:string;id:string}[]}
const api = async(path:string, init:RequestInit={})=>{
 const response=await fetch('/api/'+path,{...init,headers:{...init.headers,Authorization:'Bearer '+getAuthToken()}})
 if(!response.ok){
  const error=await response.json().catch(()=>({}))
  throw new Error(typeof error.detail==='string'?error.detail:'Unable to retrieve this record.')
 }
 return response
}
async function download(path:string,filename:string){
 const result=await api(path)
 const url=URL.createObjectURL(await result.blob())
 const link=document.createElement('a')
 link.href=url
 link.download=filename
 link.click()
 setTimeout(()=>URL.revokeObjectURL(url),30000)
}
export default function BranchRecords({user,branch}:{user:AuthUser;branch:string}){
 const can=(action:string)=>user.permissions.includes(action)
 const payroll=['accounts_finance','super_admin','business_admin','branch_admin'].includes(user.roleKey)
 const options=[...(can('customers:read')?['Vehicles']:[]),'Job journey',...(payroll?['Payslips']:[]),...(can('jobs:read')?['Branch insights']:[])]
 const [tab,setTab]=useState(options[0])
 const [busy,setBusy]=useState(false)
 const [message,setMessage]=useState('')
 const [cars,setCars]=useState<Vehicle[]>([])
 const [car,setCar]=useState<Vehicle>()
 const [passport,setPassport]=useState<Passport>()
 const [pay,setPay]=useState<Pay[]>([])
 const [answer,setAnswer]=useState<Answer>()
 const [journey,setJourney]=useState<Journey>()
 const run=async(fn:()=>Promise<void>)=>{
  setBusy(true);setMessage('')
  try{await fn()}catch(e){setMessage(e instanceof Error?e.message:'Connection failed')}
  finally{setBusy(false)}
 }
 const reset=()=>{setCars([]);setCar(undefined);setPassport(undefined);setPay([]);setAnswer(undefined);setJourney(undefined);setMessage('')}
 const openCar=async(v:Vehicle)=>{
  const data=await (await api('vehicles/'+encodeURIComponent(v.id)+'/passport')).json()
  setCar(v);setPassport(data)
 }
 const load=async(query:string)=>{
  reset()
  if(tab==='Vehicles'){
   const list:Vehicle[]=await (await api('vehicles/search?q='+encodeURIComponent(query))).json()
   const visible=list.filter(v=>branch==='all'||v.branchId===branch)
   setCars(visible)
   if(!visible.length)setMessage('No matching vehicle in this branch.')
  }else if(tab==='Payslips'){
   const list:Pay[]=await (await api('workforce/payroll')).json()
   const visible=list.filter(p=>branch==='all'||p.branchId===branch)
   setPay(visible)
   if(!visible.length)setMessage('No payroll runs found.')
  }else if(tab==='Job journey'){
   setJourney(await (await api('portal/journey/'+encodeURIComponent(query))).json())
  }else{
   setAnswer(await (await api('copilot/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:query,branch_id:branch})})).json())
  }
 }
 return <fieldset disabled={busy} className="grid gap-4 text-sm">
  <div className="flex flex-wrap gap-2">{options.map(t=><button key={t} className={tab===t?primary:secondary} onClick={()=>{reset();setTab(t)}}>{t}</button>)}</div>
  <form key={tab} className="flex flex-wrap gap-2" onSubmit={event=>{
   event.preventDefault()
   const query=String(new FormData(event.currentTarget).get('query')||'').trim()
   if(query||tab==='Payslips')void run(()=>load(query))
  }}>
   {tab!=='Payslips'&&<input name="query" required className={input+' flex-1'} aria-label={tab} placeholder={tab==='Vehicles'?'Registration, VIN or customer':tab==='Job journey'?'Job card number':'Ask about revenue, parts or workload'}/>}
   <button className={primary}>{tab==='Payslips'?'Load payslips':tab==='Branch insights'?'Ask':'Search'}</button>
  </form>
  <p role="status" className="text-muted">{busy?'Loading?':message}</p>
  {cars.map(v=><button key={v.id} className={secondary} onClick={()=>void run(()=>openCar(v))}>{v.regNo} ? {v.make} {v.model} ? {v.customerName}</button>)}
  {passport&&car&&<section className="grid gap-3 border-t border-line pt-4">
   <h3 className="font-bold">{car.regNo} ? Vehicle passport</h3>
   {passport.timeline.map(j=><p key={j.jobId}>{j.date} ? {j.jobId} ? {j.service} ? {j.status} {j.complaint}</p>)}
   {passport.estimates.map(e=><p key={e.jobId+e.version}>{e.jobId} estimate v{e.version} ? ?{e.total} ? {e.status}</p>)}
   {passport.partsAllocated.map((p,i)=><p key={i}>{p.jobId} ? {p.partId} ? {p.quantity}</p>)}
   {passport.documents.map(d=>d.fileUrl==='/api/evidence/'+d.id?<button key={d.id} className={secondary} onClick={()=>void run(()=>download('evidence/'+d.id,d.id+'.'+d.docType.split('/')[1]))}>Download {d.title}</button>:<span key={d.id}>{d.title}</span>)}
   {can('customers:write')&&<label>Attach JPEG, PNG or PDF up to 5 MiB
    <input className={input} type="file" accept="image/jpeg,image/png,application/pdf" onChange={event=>{
      const file=event.target.files?.[0];event.target.value=''
      if(file)void run(async()=>{
       await api('vehicles/'+encodeURIComponent(car.id)+'/evidence?title='+encodeURIComponent(file.name),{method:'POST',body:file,headers:{'Content-Type':file.type}})
       await openCar(car)
      })
    }}/>
   </label>}
  </section>}
  {pay.map(p=><button key={p.id} className={secondary} onClick={()=>void run(()=>download('workforce/payroll/'+p.id+'/payslip',p.id+'.txt'))}>Download {p.payMonth} ? {p.employeeId} ? ?{p.netPay}</button>)}
  {journey&&<div><strong>{journey.vehicle} ? {journey.currentStatus}</strong>{journey.stages.map(s=><p key={s.stage}>{s.completed?'?':'?'} {s.stage}</p>)}</div>}
  {answer&&<div><p>{answer.answer}</p><p className="mt-2 text-muted">{answer.sources.map(s=>s.type+' '+s.id).join(' ? ')}</p></div>}
 </fieldset>
}
