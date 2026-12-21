import {billsSeed,branchesSeed,customersSeed,employeesSeed,jobsSeed,jobTemplate,localDay,partsSeed,recordsSeed,total,vehiclesSeed,type Job,type RecordRow} from './pitlane'
export type Campaign={id:string;name:string;offer:string;audience:string[];engaged:number;converted:number}
export type Demo = ReturnType<typeof createDemo>
export type Part=Demo['parts'][number]
export type Employee=Demo['employees'][number]
export const dayOffset=(n:number,base=new Date())=>{const d=new Date(base);d.setDate(d.getDate()+n);return localDay(d)}
export const clock=(v:number)=>`${String(Math.floor(v/60)).padStart(2,'0')}:${String(v%60).padStart(2,'0')}`
export const minutes=(s:string)=>{const [h,m]=s.split(':').map(Number);return h*60+m}
export const active=(j:Job)=>!['Completed','Cancelled','No-show'].includes(j.status)
export const ready=(j:Job)=>['Ready for Delivery','Ready for Pickup'].includes(j.status)
export const queue=(j:Job)=>j.div==='wash'&&['Arrived','Pre-wash Inspection','Waiting'].includes(j.status)
export function createDemo(){
 const then=dayOffset(-142)
 const now=Date.now()
 return {
  jobs:jobsSeed.map(j=>j.id==='RO-1048'?{...j,requirement:{oem:'OEM-PLO530',qty:4},duration:90,promised:`${localDay()}T17:30`,priority:'High' as const}:j.id==='RO-1047'?{...j,requirement:{oem:'OEM-BP217',qty:1},duration:75,promised:new Date(now-45*60000).toISOString()}:j.id==='RO-1046'?{...j,duration:120,promised:`${localDay()}T17:45`}:j).concat([
   {...jobTemplate('repair','RO-1021','VH-103','BR-01','Routine maintenance','Completed','','',3200),date:then},
   {...jobTemplate('wash','WD-2031','VH-105','BR-01','Express wash','Waiting','','',650),statusAt:new Date(now-38*60000).toISOString(),promised:new Date(now+35*60000).toISOString()},
  ]),
  branches:branchesSeed,customers:customersSeed.map(c=>c.id==='CU-104'?{...c,channel:'No messages'}:c) as (typeof customersSeed[number]&{branch?:string;consent?:boolean;address?:string;city?:string;postal?:string;gst?:string})[],vehicles:vehiclesSeed as (typeof vehiclesSeed[number]&{branch?:string})[],
  employees:employeesSeed.map(e=>e.id==='EM-02'?{...e,skills:`${e.skills}, maintenance`}:e.id==='EM-04'?{...e,skills:`${e.skills}, maintenance`}:e) as (typeof employeesSeed[number]&{phone?:string;email?:string;start?:string;emergency?:string})[],
  parts:[...partsSeed,{...partsSeed[0],id:'PT-106',branch:'BR-02',stock:27}] as (typeof partsSeed[number]&{image?:string})[],
  bills:[...billsSeed,{id:'INV-3005',job:'RO-1021',branch:'BR-01',base:3200,tax:18,paid:0,method:'—',status:'Unpaid',entries:[],date:then}],
  records:{...recordsSeed,Membership:[{id:'MEM-01',title:'Weekend Shine Club',owner:'CU-101',branch:'BR-01',value:'4 visits per cycle',status:'Renewal due',notes:'Demo wash membership',date:dayOffset(9)},...recordsSeed.Membership]} as Record<string,RecordRow[]>,
  campaigns:[] as Campaign[],
 }
}
export const shortcuts=['Control Tower','Resource Allocation','Vehicle Passport','Vehicle Journey','Customer Intelligence','Business Copilot']
export const labelVehicle=(d:Demo,id:string)=>{const v=d.vehicles.find(v=>v.id===id);return v?`${v.reg} · ${v.make} ${v.model}`:id}
export const branchLabel=(d:Demo,id:string)=>d.branches.find(b=>b.id===id)?.name||id
export function missing(d:Demo,j:Job){
 if(!j.requirement)return 0
 const {oem,qty}=j.requirement
 const count=d.parts.filter(p=>p.oem===oem&&p.branch===j.branch).reduce((s,p)=>s+Math.max(0,p.stock-p.reserved),0)
 return Math.max(0,qty-count-(j.issued||[]).filter(p=>p.oem===oem).reduce((s,p)=>s+p.qty,0))
}
export function alternateStock(d:Demo,j:Job,all:Part[]){
 const need=missing(d,j)
 return need>0?all.find(p=>p.branch!==j.branch&&p.oem===j.requirement?.oem&&p.stock-p.reserved>=need):undefined
}
export function occupied(j:Job){return active(j)&&!ready(j)&&!['Scheduled','Booked'].includes(j.status)&&Boolean(j.bay)}
const forecast=(j:Job,now:number)=>Math.max(now,new Date(j.allocation?`${j.allocation.day}T${clock(j.allocation.start)}`:`${j.date}T${j.slot||'09:00'}`).getTime()||now)+j.duration*60000
export function delayed(j:Job,now=Date.now()){return active(j)&&!ready(j)&&Boolean(j.promised&&new Date(j.promised).getTime()<now)}
export function summary(d:Demo,now=Date.now()){
 const jobs=d.jobs.filter(active)
 const branches=d.branches.map(b=>{
  const list=jobs.filter(j=>j.branch===b.id), used=new Set(list.filter(occupied).map(j=>j.bay)).size, cap=b.bays+b.wash
  return {id:b.id,name:b.name,jobs:list.length,used,cap,percent:Math.round(100*used/Math.max(cap,1)),queue:list.filter(queue).length,collections:d.bills.filter(i=>i.branch===b.id&&i.status!=='Refunded').reduce((s,i)=>s+i.paid,0)}
 })
 const alerts:Alert[]=[]
 const push=(code:string,branch:string,severity:Alert['severity'],reason:string,impact:string,action:Alert['action'],job?:Job)=>alerts.push({id:`${code}/${job?.id||branch}`,branch,severity,reason,impact,action,job})
 jobs.forEach(j=>{
  if(missing(d,j)||j.status==='Awaiting Parts')push('stock',j.branch,'High',`${missing(d,j)||''} ${j.requirement?.oem||'requested part'} pending`.trim(),'Repair may be blocked until stock is available.','stock',j)
  if(j.status==='Estimate Pending')push('approval',j.branch,'Medium','Customer estimate approval pending','Work cannot proceed without a decision.','approval',j)
  if(delayed(j,now)||(!ready(j)&&j.promised&&forecast(j,now)>+new Date(j.promised)))push('delivery',j.branch,delayed(j,now)?'High':'Medium',delayed(j,now)?'Promised delivery has passed':'Estimated completion exceeds promise','Pickup may need to be rescheduled.','promise',j)
  if(queue(j)&&j.statusAt&&now-+new Date(j.statusAt)>30*60000)push('queue',j.branch,'Medium','Wash waiting more than 30 minutes','Queue may miss the service target.','manager',j)
 })
 d.employees.filter(e=>e.role==='Technician').forEach(e=>{
  const list=jobs.filter(j=>!ready(j)&&j.tech===e.name&&j.branch===e.branch)
  if(list.reduce((s,j)=>s+j.duration,0)>180)push('workload',e.branch,'Medium',`${e.name} exceeds the 180-minute active-load threshold`,'Jobs compete for technician time.','allocate',list.find(j=>j.div==='repair'))
 })
 branches.forEach(b=>{
  if(b.percent>=80)push('bay',b.id,'High',`${b.percent}% bay utilisation`,'Limited buffer for urgent work.','allocate')
  else if(b.cap-b.used>=2)push('capacity',b.id,'Info',`${b.cap-b.used} bays not occupied`,'Consider routing new compatible bookings here.','manager')
 })
 return {jobs,branches,alerts,delays:jobs.filter(j=>delayed(j,now)).length,approvals:jobs.filter(j=>j.status==='Estimate Pending').length,parts:jobs.filter(j=>missing(d,j)||j.status==='Awaiting Parts').length,overload:alerts.filter(a=>a.id.startsWith('workload/')).length,queue:jobs.filter(queue).length,deliveries:jobs.filter(j=>ready(j)||j.promised?.startsWith(localDay())).length,risk:Math.min(100,alerts.reduce((s,a)=>s+(a.severity==='High'?18:a.severity==='Medium'?8:0),0))}
}
export type Alert={id:string;branch:string;severity:'High'|'Medium'|'Info';reason:string;impact:string;action:'stock'|'approval'|'promise'|'allocate'|'manager';job?:Job}
export function skill(j:Job){return /brak/i.test(j.title)?'brakes':/engine|diagnos/i.test(j.title)?'engine diagnostics':/suspension/i.test(j.title)?'suspension':/alignment/i.test(j.title)?'alignment':/electri/i.test(j.title)?'electrical':'maintenance'}
export const bays=(count:number)=>Array.from({length:count},(_,i)=>({id:`Bay ${String(i+1).padStart(2,'0')}`,equipment:i%3===0?'Diagnostics + lift':i%3===1?'Alignment + lift':'General lift'}))
export function windowFor(j:Job){
 if(j.allocation)return {day:j.allocation.day,start:j.allocation.start,end:j.allocation.end}
 const start=j.slot?minutes(j.slot):540
 return {day:j.date,start,end:start+j.duration}
}
export type Assignment={tech:Employee;bay:string;equipment:string;start:number;end:number;score:number;load:number;utilisation:number}
export function allocate(d:Demo,j:Job,day:string,earliest=540){
 const branch=d.branches.find(b=>b.id===j.branch)
 const blocked=missing(d,j)
 if(!branch)return {choices:[] as Assignment[],reason:'Branch unavailable'}
 if(blocked)return {choices:[] as Assignment[],reason:`Blocked by ${blocked} unavailable unit(s) of ${j.requirement?.oem}. Restore or transfer stock first.`}
 const [open,close]=branch.hours.split('–').map(minutes)
 const required=skill(j)
 const staff=d.employees.filter(e=>e.branch===j.branch&&e.role==='Technician'&&e.skills.toLowerCase().split(',').some(s=>s.trim()===required)&&!(d.records.Leave||[]).some(r=>r.status==='Approved'&&r.branch===j.branch&&r.date===day&&(r.owner===e.id||r.title===e.name)))
 const compatible=bays(branch.bays).filter(b=>required==='engine diagnostics'||required==='electrical'?b.equipment.includes('Diagnostics'):required==='alignment'?b.equipment.includes('Alignment'):true)
 const scheduled=d.jobs.filter(k=>k.id!==j.id&&k.branch===j.branch&&active(k)&&!ready(k)&&windowFor(k).day===day)
 const choices:Assignment[]=[]
 staff.forEach(tech=>compatible.forEach(b=>{
  const shiftOverride=(d.records.Shifts||[]).find(r=>r.owner===tech.id&&r.branch===j.branch&&r.date===day&&r.status==='Scheduled'&&/^\d\d:\d\d–\d\d:\d\d$/.test(r.value))
  const [from,to]=(shiftOverride?.value||tech.shift).split('–').map(minutes)
  const load=scheduled.filter(k=>k.allocation?.techId===tech.id||k.tech===tech.name).reduce((s,k)=>s+k.duration,0)
  const deadline=j.promised?+new Date(j.promised):Infinity
  for(let start=Math.ceil(Math.max(open,from,earliest)/15)*15;start+j.duration<=Math.min(close,to);start+=15){
   const end=start+j.duration
   if(+new Date(`${day}T${clock(end)}`)>deadline)break
   if(scheduled.some(k=>{const w=windowFor(k);return start<w.end&&end>w.start&&(k.bay===b.id||k.allocation?.techId===tech.id||k.tech===tech.name)}))continue
   const score=Math.max(1,Math.round(100-load/12-(start-Math.max(open,earliest))/(j.priority==='High'?8:15)))
   choices.push({tech,bay:b.id,equipment:b.equipment,start,end,score,load,utilisation:Math.round((load+j.duration)*100/(to-from))});break
  }
 }))
 return {choices:choices.sort((a,b)=>b.score-a.score||a.start-b.start||a.tech.id.localeCompare(b.tech.id)||a.bay.localeCompare(b.bay)),reason:choices.length?'Skills, shift, equipment, conflicts, parts and promised time passed.':!staff.length?`No on-shift candidate with the ${required} skill.`:!compatible.length?'No compatible bay equipment at this branch.':'No free slot within the shift, operating hours and promised finish.'}
}
const repairJourney=[['Booking','Scheduled'],['Vehicle Received','Checked In'],['Inspection','Inspection'],['Diagnosis','Diagnosis'],['Estimate Sent','Estimate Pending'],['Approval Pending','Estimate Pending'],['Approved','Approved'],['Repair in Progress','Work in Progress'],['Quality Check','QC'],['Ready for Pickup','Ready for Delivery'],['Delivered','Completed']]
const washJourney=[['Booking','Booked'],['Checked In','Arrived'],['Waiting in Queue','Waiting'],['Washing','Washing'],['Detailing','Drying/Finishing'],['Quality Check','Quality Check'],['Ready for Pickup','Ready for Pickup'],['Collected','Completed']]
export function journey(j:Job,events:Demo['records'][string]=[],now=Date.now()){
 const stages=j.div==='wash'?washJourney:repairJourney
 const estimateStage=events.find(e=>e.value===j.id&&e.notes===`v${j.version}`&&['Journey · Estimate Sent','Journey · Approval Pending'].includes(e.title))
 const current=j.status==='Estimate Pending'?(estimateStage?.title==='Journey · Estimate Sent'?4:5):j.status==='Pre-wash Inspection'?1:j.status==='Awaiting Parts'?6:j.status==='On Hold'?5:stages.findIndex(([,s])=>s===j.status)
 const upcoming=current>=0&&active(j)&&j.status!=='On Hold'?stages[current+1]:undefined
 const portion=current<0?1:Math.max(.15,(stages.length-1-current)/(stages.length-1))
 return {stages,current,upcoming,eta:ready(j)||!active(j)?null:new Date(forecast({...j,duration:j.duration*portion},now)+(j.status==='Awaiting Parts'?60*60000:0))}
}
export type TimelineEntry={id:string;kind:string;date:string;title:string;detail:string;job?:Job;bill?:Demo['bills'][number]}
export function timeline(d:Demo,id:string){
 const events:TimelineEntry[]=[]
 d.jobs.filter(j=>j.vehicle===id).forEach(j=>{
  const add=(suffix:string,kind:string,date:string,title:string,detail:string)=>events.push({id:`${j.id}/${suffix}`,kind,date,title,detail,job:j})
  if(j.status==='Completed')add('service',j.div==='wash'?/detail|coating|polish|interior/i.test(j.title)?'Detailing':'Wash':/maintenance|scheduled service/i.test(j.title)?'Maintenance':'Repair',j.finishedAt||j.date,j.title,`${j.id} · ${branchLabel(d,j.branch)}`)
  if(j.estimateTotal||j.div==='repair'&&j.amount)add('estimate','Documents',j.date,`Estimate v${j.version} · ${j.title}`,`₹${j.estimateTotal??j.amount}`)
  for(const phase of ['intake','handover'] as const){const s=j[phase];if(s)add(phase,'Inspection',s.at,`${phase==='intake'?'Intake':'Handover'} condition`,`${s.odometer} km · ${s.notes}`)}
  if(!j.intake&&j.damage.length)add('damage','Inspection',j.date,'Damage noted',j.damage.join(', '))
  j.issued?.forEach((p,i)=>add(`part${i}`,'Repair',j.finishedAt||j.date,j.status==='Completed'?`Part replaced · ${p.name}`:`Part issued · ${p.name}`,`${p.qty} × ${p.oem}`))
  d.bills.filter(b=>b.job===j.id).forEach(b=>events.push({id:b.id,kind:'Documents',date:b.date,title:`Invoice ${b.id}`,detail:b.status,job:j,bill:b}))
 })
 return events.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id))
}
export const segments=['Highly engaged','Regular customers','At-risk customers','Inactive customers','Membership renewal due','Detailing opportunity','Maintenance follow-up']
export function customersFor(d:Demo,asOf=localDay()){
 return d.customers.map(c=>{
  const vehicles=d.vehicles.filter(v=>v.owner===c.id)
  const visits=d.jobs.filter(j=>j.status==='Completed'&&vehicles.some(v=>v.id===j.vehicle)&&(j.finishedAt?.slice(0,10)||j.date)<=asOf).sort((a,b)=>(b.finishedAt||b.date).localeCompare(a.finishedAt||a.date))
  const last=visits[0]&&(visits[0].finishedAt?.slice(0,10)||visits[0].date)
  const days=last?Math.max(0,Math.round((+new Date(asOf)-+new Date(last))/86400000)):365
  const repair=visits.filter(j=>j.div==='repair').length,wash=visits.length-repair
  const membership=(d.records.Membership||[]).find(r=>r.owner===c.id)
  const age=Math.max(0,...vehicles.map(v=>Number(asOf.slice(0,4))-Number(v.year)||0))
  const maintenance=age>=3&&(days>=90||!repair&&wash>0)
  const ids=new Set(d.jobs.filter(j=>vehicles.some(v=>v.id===j.vehicle)).map(j=>j.id))
  const feedback=(d.records.Notifications||[]).find(r=>ids.has(r.value)&&/^[1-5] ·/.test(r.title))?.title
  const rating=feedback?Number(feedback[0]):null
  const repeat=Math.min(24,visits.length*6), recency=days<30?36:days<90?23:days<180?10:0
  const score=Math.max(0,Math.min(100,25+repeat+recency+(membership?.status==='Active'?10:0)+(rating===null?0:rating>=4?5:rating<=2?-8:0)))
  const tags=[days>=180?segments[3]:days>=90?segments[2]:score>=78?segments[0]:segments[1]]
  if(membership?.status==='Renewal due')tags.push(segments[4])
  if(repair>0&&!wash&&days<90)tags.push(segments[5])
  if(maintenance)tags.push(segments[6])
  const next=maintenance?'Review manufacturer service schedule; book an inspection only if due.':tags.includes(segments[5])?'Offer optional exterior detailing after the recent workshop visit.':tags.includes(segments[4])?'Offer a wash membership renewal review.':'Follow up on the most recent service; no repair recommendation.'
  return {c,vehicles,visits,last,days,repair,wash,membership,age,feedback,score,tags,next,consent:!!c.consent&&c.channel!=='No messages',reason:`Base 25 + ${repeat} repeat visits + ${recency} recency + ${membership?.status==='Active'?10:0} active membership${rating===null?' · no feedback adjustment':rating>=4?' + 5 positive feedback':rating<=2?' − 8 low feedback':' · neutral feedback'}`}
 })
}
export function makeCampaign(name:string,offer:string,selected:ReturnType<typeof customersFor>){
 const list=selected.filter(x=>x.consent)
 const engaged=list.filter(x=>x.score>=45)
 return {id:`CAM-${Date.now()}`,name,offer,audience:list.map(x=>x.c.id),engaged:engaged.length,converted:engaged.filter(x=>x.score>=70).length}
}
export const balance=(b:Demo['bills'][number])=>b.status==='Refunded'?0:Math.max(0,total(b)-b.paid)
export const jobCost=(j:Job)=>Math.round((j.seconds?j.seconds/60:j.duration)*(j.div==='repair'?7:4))+(j.issued||[]).reduce((s,p)=>s+p.cost,0)
export const margin=(j:Job,revenue:number)=>revenue-jobCost(j)
