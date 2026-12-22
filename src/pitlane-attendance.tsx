import {useEffect,useRef,useState,type FormEvent} from 'react'
import {enrollFace,verifyFace} from './api/client'
import {employeesSeed,localDay} from './pitlane'
import {DataTable,Field,Icon,input,panel,primary,secondary,Select} from './pitlane-ui'

const methods=['Manual entry','Biometric terminal · demo','Face verification · demo'] as const
const kinds=['Clock in','Clock out'] as const
type Method=typeof methods[number]
type Kind=typeof kinds[number]
type Result='Recorded'|'Needs review'|'Dismissed'
type Employee=typeof employeesSeed[number]
export type AttendanceEvent={id:string;employee:string;branch:string;day:string;time:string;kind:Kind;method:Method;result:Result;note:string}

export function seedAttendance():AttendanceEvent[] {
 const day=localDay()
 const seed:[number,string,Kind,Method,Result][]=[
  [0,'08:56','Clock in',methods[1],'Recorded'],
  [1,'09:02','Clock in',methods[2],'Recorded'],
  [2,'08:58','Clock in',methods[0],'Recorded'],
  [2,'17:46','Clock out',methods[0],'Recorded'],
  [3,'09:05','Clock in',methods[2],'Needs review'],
 ]
 return seed.map(([idx,time,kind,method,result],i)=>({id:`AT-10${i+1}`,employee:employeesSeed[idx].id,branch:employeesSeed[idx].branch,day,time,kind,method,result,note:result==='Needs review'?'Simulated face check did not match. Review or use manual entry.':''}))
}
const earliest=(events:AttendanceEvent[],kind:Kind)=>events.filter(e=>e.kind===kind&&e.result==='Recorded').sort((a,b)=>a.time.localeCompare(b.time))[0]
export function attendanceSummary(events:AttendanceEvent[],employee:Employee,day:string,branchIds?:Set<string>){
 const log=events.filter(x=>x.employee===employee.id&&x.day===day&&(!branchIds||branchIds.has(x.branch)))
 const arrival=earliest(log,'Clock in'), departure=earliest(log,'Clock out')
 const pending=log.filter(e=>e.result==='Needs review').length
 const state=departure?'Clocked out':arrival?'On shift':pending?'Needs review':'No clock-in'
 return {arrival,departure,pending,state}
}
function Signal({value}:{value:string}) {
 const style=value==='On shift'||value==='Recorded'?'bg-emerald-50 text-emerald-900':value==='Needs review'?'bg-amber-50 text-amber-900':value==='Clocked out'?'bg-sky-50 text-sky-900':'bg-page text-muted'
 return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-extrabold whitespace-nowrap ${style}`}>{value}</span>
}
const deviceOptions=[
 {method:methods[0],icon:'timer',name:'Manual entry',detail:'Record a punch without a scanner.'},
 {method:methods[1],icon:'finger',name:'Biometric terminal',detail:'Simulate a fingerprint terminal response.'},
 {method:methods[2],icon:'face',name:'Face verification',detail:'Simulate a match or failed match.'},
]
const currentTime=(day:string)=>day===localDay()?new Date().toTimeString().slice(0,5):'09:00'
const hours=(arrival?:AttendanceEvent,departure?:AttendanceEvent)=>{
 if(!arrival||!departure)return '—'
 const min=(s:string)=>Number(s.slice(0,2))*60+Number(s.slice(3))
 const delta=min(departure.time)-min(arrival.time)
 return `${Math.floor(delta/60)}h ${String(delta%60).padStart(2,'0')}m`
}

export default function AttendanceDesk({employees,events,onUpdate,branchName,scope,exportCsv}:{employees:Employee[];events:AttendanceEvent[];onUpdate:(fn:(old:AttendanceEvent[])=>AttendanceEvent[])=>void;branchName:(id:string)=>string;scope:string;exportCsv:(name:string,rows:(string|number)[][])=>void}) {
 const [date,setDate]=useState(localDay())
 const [employeeId,setEmployeeId]=useState('')
 const [method,setMethod]=useState<Method>(methods[0])
 const [kind,setKind]=useState<Kind>(()=>employees[0]&&attendanceSummary(events,employees[0],localDay()).state==='On shift'?'Clock out':'Clock in')
 const [outcome,setOutcome]=useState('Match accepted')
 const [time,setTime]=useState(()=>currentTime(localDay()))
 const [search,setSearch]=useState('')
 const [filter,setFilter]=useState('All statuses')
 const [source,setSource]=useState('All methods')
 const [notice,setNotice]=useState('')
 const [issue,setIssue]=useState('')
 const [camOn,setCamOn]=useState(false)
 const [busy,setBusy]=useState(false)
 const videoRef=useRef<HTMLVideoElement|null>(null)
 const streamRef=useRef<MediaStream|null>(null)
 const stopCam=()=>{streamRef.current?.getTracks().forEach(t=>t.stop());streamRef.current=null;setCamOn(false)}
 useEffect(()=>()=>stopCam(),[])
 const startCam=async()=>{
  setIssue('');setNotice('')
  try{
   const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:640,height:480}})
   streamRef.current=s;setCamOn(true)
   requestAnimationFrame(()=>{if(videoRef.current)videoRef.current.srcObject=s})
  }catch{setIssue('Camera access denied or unavailable.')}
 }
 const snap=()=>{
  const v=videoRef.current
  if(!v||!v.videoWidth)return ''
  const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight
  c.getContext('2d')?.drawImage(v,0,0)
  return c.toDataURL('image/jpeg',0.85)
 }
 const handleEnroll=async()=>{
  if(!staff)return
  const img=snap();if(!img){setIssue('Start camera before enrolling.');return}
  setBusy(true);setIssue('');setNotice('')
  try{
   const res=await enrollFace(staff.id,img)
   setNotice(`Face enrolled for ${staff.name} (${res.dimensions}-d ArcFace embedding).`)
  }catch(err){setIssue(err instanceof Error?err.message:'Face enrollment failed.')}finally{setBusy(false)}
 }
 const handleFaceVerify=async()=>{
  const img=snap();if(!img){setIssue('Start camera before verifying.');return}
  setBusy(true);setIssue('');setNotice('')
  try{
   const res=await verifyFace(img,staff?.branch||'',kind)
   if(!res.matched||!res.employee_id){setIssue(`Face not matched: ${res.reason}`);return}
   const person=employees.find(e=>e.id===res.employee_id)||staff
   if(!person){setIssue('Matched employee not in current branch.');return}
   const invalid=acceptError(person,kind,time)
   if(invalid){setIssue(invalid);return}
   const event:AttendanceEvent={id:`AT-${Date.now()}`,employee:person.id,branch:person.branch,day:date,time,kind,method:methods[2],result:'Recorded',note:`InsightFace ArcFace match (${Math.round(res.confidence*100)}% similarity).`}
   onUpdate(old=>[event,...old])
   if(kind==='Clock in')setKind('Clock out')
   setNotice(`${person.name} · ${kind.toLowerCase()} verified via ArcFace (${Math.round(res.confidence*100)}%).`)
  }catch(err){setIssue(err instanceof Error?err.message:'Face verification failed.')}finally{setBusy(false)}
 }
 const staff=employees.find(e=>e.id===employeeId)||employees[0]
 const employeeIds=new Set(employees.map(e=>e.id))
 const branches=new Set(employees.map(e=>e.branch))
 const dayEvents=events.filter(p=>employeeIds.has(p.employee)&&p.day===date&&branches.has(p.branch))
 const team=employees.map(e=>({employee:e,...attendanceSummary(dayEvents,e,date)}))
 const matching=new Set(team.filter(({employee,state})=>(`${employee.name} ${employee.id} ${employee.role}`.toLowerCase().includes(search.toLowerCase().trim()))&&(filter==='All statuses'||state===filter)).map(({employee})=>employee.id))
 const logs=dayEvents.filter(p=>matching.has(p.employee)&&(source==='All methods'||p.method===source)).sort((a,b)=>b.time.localeCompare(a.time)||b.id.localeCompare(a.id))
 const acceptError=(person:Employee,entryKind:Kind,entryTime:string)=>{
  const s=attendanceSummary(events,person,date)
  if(entryKind==='Clock in'&&s.arrival)return 'This employee already has a clock-in. Select Clock out to close the shift.'
  if(entryKind==='Clock out'&&!s.arrival)return 'Record a clock-in before recording a clock-out.'
  if(entryKind==='Clock out'&&s.departure)return 'This employee already has a clock-out for this shift.'
  if(entryKind==='Clock out'&&s.arrival&&entryTime<s.arrival.time)return `Clock-out cannot be earlier than ${s.arrival.time}.`
  return ''
 }
 const submit=(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();setIssue('');setNotice('')
  if(!staff||!date||!time)return
  const note=String(new FormData(e.currentTarget).get('note')||'').trim()
  const failed=method!==methods[0]&&outcome!=='Match accepted'
  const invalid=failed?'':acceptError(staff,kind,time)
  if(invalid){setIssue(invalid);return}
  if(method===methods[0]&&!note){setIssue('Add a short reason for the manual entry.');return}
  const event:AttendanceEvent={id:`AT-${Date.now()}`,employee:staff.id,branch:staff.branch,day:date,time,kind,method,result:failed?'Needs review':'Recorded',note:[failed?`${outcome} (simulated).`:method===methods[0]?'Manual entry.':'Simulated check accepted.',note].filter(Boolean).join(' ')}
  onUpdate(old=>[event,...old]);e.currentTarget.reset();if(!failed&&kind==='Clock in')setKind('Clock out');setNotice(failed?`${staff.name} · exception logged. Attendance did not change.`:`${staff.name} · ${kind.toLowerCase()} recorded for ${time}.`)
 }
 const review=(entry:AttendanceEvent,accept:boolean)=>{
  setIssue('');setNotice('')
  const person=employees.find(e=>e.id===entry.employee)
  if(!person)return
  const invalid=accept?acceptError(person,entry.kind,entry.time):''
  if(invalid){setIssue(invalid);return}
  onUpdate(old=>old.flatMap(e=>e.id!==entry.id?[e]:[
   {...e,result:'Dismissed' as const,note:`${e.note} ${accept?'Replaced by reviewed manual entry.':'Dismissed by operator.'}`},
   ...(accept?[{...e,id:`AT-${Date.now()}`,method:methods[0],result:'Recorded' as const,note:'Manual override of a simulated device exception.'}]:[]),
  ]))
  setNotice(accept?'Exception reviewed and recorded as a manual override.':'Exception dismissed. No punch was recorded.')
 }
 const dashboard=[
  {title:'On shift',value:team.filter(x=>x.state==='On shift').length,icon:'users',className:'bg-[#e3f6ef] text-[#086b5d]'},
  {title:'Clocked out',value:team.filter(x=>x.state==='Clocked out').length,icon:'logout',className:'bg-sky-50 text-sky-900'},
  {title:'No clock-in',value:team.filter(x=>!x.arrival).length,icon:'timer',className:'bg-[#eee9fd] text-[#57359b]'},
  {title:'Open exceptions',value:dayEvents.filter(e=>e.result==='Needs review').length,icon:'info',className:'bg-amber-50 text-amber-900'},
 ]
 return <div className="grid gap-4">
  <section className={`${panel} flex flex-wrap items-end justify-between gap-3 p-4 sm:p-5`}><div><p className="text-xs font-extrabold tracking-[.14em] text-pit uppercase">People operations / timekeeping</p><h2 className="mt-1 text-xl font-extrabold">Attendance monitor</h2><p className="mt-1 text-muted">{scope} · Fictional time punches. Use the branch selector to change coverage.</p></div><Field label="Attendance date"><input type="date" className={input} value={date} max={localDay()} onChange={e=>{const d=e.target.value;if(d){setDate(d);setTime(currentTime(d));setNotice('');setIssue('')}}}/></Field></section>
  <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{dashboard.map(k=><div key={k.title} className={`${panel} flex flex-wrap items-center gap-2.5 p-3 sm:p-4`}><span className={`grid size-9 shrink-0 place-items-center rounded-lg ${k.className}`}><Icon name={k.icon} size={18}/></span><div><p className="font-bold text-muted">{k.title}</p><strong className="text-2xl leading-tight">{k.value}</strong></div></div>)}</div>
  <section className={`${panel} grid gap-3 p-4 sm:p-5`}><div><h2 className="text-lg font-extrabold">Record an attendance punch</h2><p className="text-muted">For a device-verified punch, open Attendance in the top bar. Manual entries require a reason.</p></div>
   <div role="group" aria-label="Attendance method" className="grid gap-2 md:grid-cols-3">{[deviceOptions[0],deviceOptions[2]].map(option=><button aria-pressed={method===option.method} key={option.method} onClick={()=>{setMethod(option.method);setOutcome('Match accepted');setIssue('');if(option.method!==methods[2])stopCam()}} className={`flex min-h-18 gap-2 rounded-lg border p-3 text-left ${method===option.method?'border-pit bg-[#1a374c] text-ink':'border-line hover:bg-page'}`}><Icon name={option.icon} size={21} className="mt-0.5 text-pit"/><div><strong className="block">{option.name}</strong><p className="text-muted">{option.detail}</p></div></button>)}</div>
   {method===methods[2]&&<div className="grid gap-3 rounded-lg border border-line bg-page p-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><strong>Live ArcFace Camera (InsightFace)</strong><p className="text-xs text-muted">Captures a frame and verifies 512-d cosine similarity on FastAPI.</p></div><div className="flex flex-wrap gap-2">{!camOn?<button type="button" className={secondary} onClick={startCam}>Start camera</button>:<button type="button" className={secondary} onClick={stopCam}>Stop camera</button>}<button type="button" className={secondary} disabled={!camOn||busy||!staff} onClick={handleEnroll}>Enroll {staff?.name||'staff'}</button><button type="button" className={primary} disabled={!camOn||busy} onClick={handleFaceVerify}>{busy?'Verifying…':'Verify & punch'}</button></div></div>
    {camOn&&<video ref={videoRef} autoPlay playsInline muted className="max-h-64 w-full max-w-md rounded-lg border border-line bg-black object-cover"/>}
   </div>}
   <form onSubmit={submit} className="grid gap-3">
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
     <Field label="Employee"><Select options={employees} value={staff?.id||''} onChange={v=>{setEmployeeId(v);setIssue('');const person=employees.find(e=>e.id===v);setKind(person&&attendanceSummary(events,person,date).state==='On shift'?'Clock out':'Clock in')}}/></Field>
     <Field label="Punch direction"><Select options={[...kinds]} value={kind} onChange={v=>{setKind(v as Kind);setIssue('')}}/></Field>
     <Field label="Time on selected date"><input type="time" className={input} value={time} onChange={e=>setTime(e.target.value)} required/></Field>
     {method===methods[0]?<Field label="Reason for manual entry"><input name="note" className={input} placeholder="E.g. terminal offline" maxLength={100} required/></Field>:<Field label="Simulated device response"><Select options={['Match accepted','Match failed','Device unavailable']} value={outcome} onChange={setOutcome}/></Field>}
    </div>
    <button className={`${primary} w-fit`} disabled={!staff} type="submit"><Icon name={method===methods[0]?'check':deviceOptions.find(d=>d.method===method)?.icon||'shield'} size={17}/>{method===methods[0]?'Record punch':'Simulate punch'}</button>
   </form>
  </section>
  {issue&&<p role="alert" className="rounded-lg bg-rose-50 p-3 font-bold text-rose-900">{issue}</p>}{notice&&<p role="status" className="rounded-lg bg-[#e4f6ef] p-3 font-bold text-[#096b60]">{notice}</p>}
  <section className={`${panel} grid gap-4 p-4 sm:p-5`}><div><h2 className="text-lg font-extrabold">Shift register</h2><p className="text-muted">Monitor clock-ins, clock-outs and time on site. Hours shown are not payroll calculations.</p></div><div className="grid gap-3 sm:grid-cols-2"><Field label="Search employees"><input className={input} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Name, employee ID or role"/></Field><Field label="Shift status"><Select options={['All statuses','On shift','Clocked out','No clock-in','Needs review']} value={filter} onChange={setFilter}/></Field></div>
   <DataTable head={['Employee','Branch','Clock in','Clock out','Time on site','Shift status']} rows={team.filter(x=>matching.has(x.employee.id)).map(({employee,arrival,departure,state,pending})=>[<><strong>{employee.name}</strong><span className="block text-muted">{employee.id} · {employee.role}</span></>,branchName(employee.branch),arrival?.time||'—',departure?.time||'—',hours(arrival,departure),<><Signal value={state}/>{pending>0&&state!=='Needs review'&&<span className="mt-1 block text-muted">{pending} to review</span>}</>])}/>
  </section>
  <section className={`${panel} grid gap-4 p-4 sm:p-5`}><div className="flex flex-wrap items-end justify-between gap-2"><div><h2 className="text-lg font-extrabold">Punch history & exceptions</h2><p className="text-muted">Failed checks never mark an employee present. Review an exception or dismiss it.</p></div><div className="flex flex-wrap items-end gap-2"><Field label="Punch method"><Select options={['All methods',...methods]} value={source} onChange={setSource}/></Field><button className={secondary} disabled={!logs.length} onClick={()=>exportCsv('attendance',[['Employee ID','Branch','Date','Time','Direction','Method','Result','Note'],...logs.map(e=>[e.employee,branchName(e.branch),e.day,e.time,e.kind,e.method,e.result,e.note])])}><Icon name="download" size={16}/>Export CSV</button></div></div>
   <DataTable head={['Time','Employee','Direction / method','Result','Review']} rows={logs.map(e=>[e.time,employees.find(x=>x.id===e.employee)?.name||e.employee,<><strong>{e.kind}</strong><span className="block text-muted">{e.method}</span></>,<><Signal value={e.result}/><span className="mt-1 block text-muted">{e.note}</span></>,e.result==='Needs review'?<div className="flex flex-wrap justify-end gap-1 md:justify-start"><button className={secondary} onClick={()=>review(e,true)}>Record manually</button><button className={secondary} onClick={()=>review(e,false)}>Dismiss</button></div>:'—'])}/>
  </section>
 </div>
}
