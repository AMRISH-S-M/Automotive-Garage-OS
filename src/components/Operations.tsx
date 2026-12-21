import {useEffect,useState} from 'react'
import {startRegistration,startAuthentication} from '@simplewebauthn/browser'
import {getAuthToken,askCopilot,type AuthUser} from '../api/client'
import {sendCustomerEmail,fetchEmailLogs,type EmailLogEntry} from '../api/communications'
import {Field,input,primary,secondary,DataTable,panel} from '../pitlane-ui'
import type {Demo} from '../pitlane-demo'

async function request(path:string,body?:unknown){
 const result=await fetch('/api/operations/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+getAuthToken(),'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})
 if(!result.ok){const e=await result.json();throw Error(typeof e.detail==='string'?e.detail:'Request failed')}
 return result.json()
}
export function useSessionActivity(entered:boolean,user:AuthUser|null,page:string){
 useEffect(()=>{
  if(!entered||!user||!getAuthToken())return
  let pending=false
  const mark=(e:Event)=>{
   if(!e.isTrusted||pending||!(e.target instanceof Element)||!e.target.closest('button,input,select,textarea,a'))return
   pending=true
   void request('activity',{module:page}).then(clear).catch(()=>pending=false)
  }
  const clear=()=>document.removeEventListener('click',mark,true)
  document.addEventListener('click',mark,true)
  return clear
 },[entered,user,page])
}

type Session={login:string;first?:string;logout?:string;module?:string;employee:string;branch:string;punches?:{at:string;action:string}[]}
const when=(v?:string)=>v?new Date(v).toLocaleString('en-IN'):'—'
export default function Sessions({user}:{user:AuthUser}){
 const [rows,load]=useState<Session[]>([])
 const [message,report]=useState('')
 const [busy,wait]=useState(false)
 const refresh=()=>request('attendance').then(load).catch(()=>report('Cannot read attendance. Check your connection.'))
 useEffect(()=>{void refresh();const t=setInterval(refresh,30000);return()=>clearInterval(t)},[])
 const [prepared,prepare]=useState('')
 const [pending,queue]=useState(()=>sessionStorage.getItem('punch-'+user.id)||'')
 const [options,cache]=useState<any>(null)
 async function preload(action:string){
  wait(true)
  try{
   cache(await request('device/'+action+'/options',{}));prepare(action)
   report('Ready for an offline check for 10 minutes. Keep this window open and reconnect to finish verification.')
  }catch(e){report((e as Error).message)}finally{wait(false)}
 }
 async function upload(){
  const item=JSON.parse(pending)
  wait(true)
  try{
   await request(item.path+'/verify',item.proof)
   report('Device check verified at sync time.');await refresh()
   sessionStorage.removeItem('punch-'+user.id);queue('')
  }catch(e){report((e as Error).message)}finally{wait(false)}
 }
 async function verify(action:string){
  wait(true)
  try{
   const path='device/'+action
   const optionsJSON=prepared===action?options:await request(path+'/options',{})
   const proof=action==='enrol'?await startRegistration({optionsJSON}):await startAuthentication({optionsJSON})
   prepare('');cache(null)
   if(!navigator.onLine){
    const data=JSON.stringify({path,proof})
    sessionStorage.setItem('punch-'+user.id,data);queue(data)
    report('Pending server verification. Reconnect before the challenge expires.');return
   }
   await request(path+'/verify',proof)
   report(action==='enrol'?'Device registered.':'Verified punch recorded.')
   await refresh()
  }catch(e){report(e instanceof Error?e.message:'Verification failed')}finally{wait(false)}
 }
 return <section className="grid min-w-0 gap-3">
 <p>Verify your own account using your device’s passkey. Your device chooses face, fingerprint or PIN. Biometric images stay on your device.</p>
 {location.hostname==='127.0.0.1'?<a className={secondary} href="http://localhost:8443/">Open localhost and sign in to use passkeys</a>:<div className="flex flex-wrap gap-2">{['enrol','in','out'].map(a=><button className={secondary} key={a} disabled={busy||!!pending||!!prepared&&prepared!==a} onClick={()=>verify(a)}>{a==='enrol'?'Register my device':'Clock '+a}</button>)}</div>}
 {location.hostname!=='127.0.0.1'&&<details><summary>Prepare offline verification</summary>
 <p className="py-2">Connect first to reserve a challenge. Only verified punches appear in attendance. The recorded time is the server verification time.</p>
 {['enrol','in','out'].map(a=><button key={a} disabled={busy||!!pending} className={secondary} onClick={()=>preload(a)}>Prepare {a==='enrol'?'registration':'clock '+a}</button>)}
 </details>}
 {pending&&<div><button className={primary} disabled={busy} onClick={upload}>Verify queued check</button><button className={secondary} onClick={()=>{sessionStorage.removeItem('punch-'+user.id);queue('');report('Pending check discarded.')}}>Discard pending check</button></div>}
 <span role="status">{message}</span>
 <b>{user.permissions.includes('users:read')?'Staff sessions':'My sessions'}</b>
 <DataTable head={['Staff / branch','Login','First interaction','Logout','Verified punches']} rows={rows.map(r=>[r.employee+' · '+r.branch,when(r.login),[r.module,when(r.first)].join(' '),when(r.logout),r.punches?.map(p=>p.action+' '+when(p.at)).join(' / ')||'—'])}/>
 <small>A missing logout means no explicit sign-out was recorded. Session times are separate from verified shift punches.</small>
 </section>
}

const templates:Record<string,string>={
 'Annual reminder':'Your annual vehicle service is due. Please contact us to schedule a visit.',
 '30-day reminder':'Your next service is due in 30 days. Let us know a convenient date.',
 'Appointment reminder':'A reminder about your upcoming appointment. Please reply to confirm.',
 'Estimate ready':'Your estimate is ready to review. Please sign in to approve or request changes.',
 'Ready for collection':'Your vehicle is ready for collection. Please contact the service desk.',
 'Custom message':''
}
export function Contact({customers,branch}:{customers:Demo['customers'];branch:string}){
 const [id,select]=useState('')
 const [template,pick]=useState('Annual reminder')
 const [message,write]=useState(templates[template])
 const [status,report]=useState('')
 const [busy,wait]=useState(false)
 const c=customers.find(v=>v.id===id)
 const modes=['WhatsApp','SMS','Email','Phone call']
 const [mode,set]=useState('WhatsApp')
 const [emailTo,setEmailTo]=useState('')
 const [showLogs,setShowLogs]=useState(false)
 const [logs,setLogs]=useState<EmailLogEntry[]>([])
 const [logsBusy,setLogsBusy]=useState(false)
 async function loadLogs(){
  setLogsBusy(true)
  try{setLogs(await fetchEmailLogs(25))}
  catch(e){report(e instanceof Error?e.message:'Failed to load mail logs')}
  finally{setLogsBusy(false)}
 }
 return <section className={panel+' mb-4 grid gap-3 p-4'}>
 <div className="flex flex-wrap items-center justify-between gap-2">
  <h2 className="text-lg font-bold">Contact a customer</h2>
  <button type="button" className={secondary} onClick={()=>{const next=!showLogs;setShowLogs(next);if(next)void loadLogs()}}>{showLogs?'Hide Sent & Received Mails':'Sent & Received Mails'}</button>
 </div>
 <div className="grid gap-3 sm:grid-cols-3">
 <Field label="Customer"><select className={input} value={id} onChange={e=>{const val=e.target.value;if(val==='__manual__'){select('__manual__');report('');set('Email');setEmailTo('');return}const next=customers.find(v=>v.id===val);select(val);report('');set(next?.channel||'Email');setEmailTo((next as {email?:string}|undefined)?.email||'')}}><option value="">Choose customer</option><option value="__manual__">Enter manually (any email)</option>{customers.map(c=><option key={c.id} value={c.id}>{c.name} · {c.phone}</option>)}</select></Field>
 <Field label="Channel"><select className={input} value={mode} onChange={e=>set(e.target.value)}>{modes.map(m=><option key={m}>{m}</option>)}</select></Field>
 <Field label="Template"><select className={input} value={template} onChange={e=>{pick(e.target.value);write(templates[e.target.value]);report('')}}>{Object.keys(templates).map(t=><option key={t}>{t}</option>)}</select></Field></div>
 {mode==='Email'&&<Field label="Recipient Email"><input type="email" className={input} placeholder="customer@example.com" value={emailTo} onChange={e=>setEmailTo(e.target.value)}/></Field>}
 {c&&(!c.consent||c.channel!==mode)&&mode!=='Email'?<p>Update the contact preference and record permission in Customers before sending.</p>:c&&mode==='Phone call'?<a className={primary} href={'tel:'+c.phone.replace(/[^+0-9]/g,'')}>Call {c.phone}</a>:<>
 <textarea aria-label="Message" maxLength={1500} className={input+' min-h-24'} value={message} onChange={e=>write(e.target.value)}/>
 <button className={primary} disabled={busy||!message.trim()||(mode==='Email'?!emailTo.trim():!c)} onClick={async()=>{
  const targetLabel=mode==='Email'?emailTo.trim():c?.name||''
  if(!confirm('Send this message to '+targetLabel+' via '+mode+'?'))return
  wait(true)
  try{
   if(mode==='Email'){
    const category=template.toLowerCase().includes('reminder')?'reminder':template.toLowerCase().includes('bill')?'bill':template.toLowerCase().includes('feedback')?'feedback':'custom'
    const res=await sendCustomerEmail({to:emailTo.trim(),subject:template,body:message,category,customer_id:c?.id,branch_id:branch})
    report(`Message sent! Email delivered (ID: ${res.id}) by ${res.sent_by}.`)
    if(showLogs)void loadLogs()
   }else{
    await request('send',{branch,customer:c!.id,channel:mode,message});report('Message sent! Provider accepted the message.')
   }
  }
  catch(e){report(e instanceof Error?e.message:'Sending failed')}finally{wait(false)}
 }}>Send via {mode}</button></>}
 {status&&<p role="status" className={'rounded-lg px-3 py-2 text-sm font-medium '+(status.startsWith('Message sent')?'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300':'bg-rose-500/15 text-rose-700 dark:text-rose-300')}>{status}</p>}
 {showLogs&&<div className="mt-2 grid gap-2 border-t border-black/10 pt-3 dark:border-white/10">
  <div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Sent & Received Mails</h3><button type="button" className={secondary} disabled={logsBusy} onClick={()=>void loadLogs()}>{logsBusy?'Refreshing...':'Refresh'}</button></div>
  {logs.length===0?<p className="text-sm opacity-70">{logsBusy?'Loading mail history...':'No sent or received mails logged yet.'}</p>:<div className="grid gap-2">{logs.map(l=><div key={l.id+(l.created_at||'')} className="rounded-lg border border-black/10 p-2.5 text-sm dark:border-white/10"><div className="flex flex-wrap items-center justify-between gap-2 font-medium"><span>{l.metadata?.subject||'(No subject)'}</span><span className="text-xs opacity-70">{l.created_at?new Date(l.created_at).toLocaleString():''}</span></div><div className="text-xs opacity-80">To: {l.metadata?.to||'—'} · Category: {l.metadata?.category||'custom'} · Role: {l.metadata?.role_key||'—'}</div></div>)}</div>}
 </div>}
 </section>
}

export function BusinessInsights({branch}:{branch:string}){
 const [q,type]=useState(''),[busy,wait]=useState(false),[result,show]=useState<Record<string,unknown>|null>(null)
 async function run(question:string){type(question);wait(true);show(await askCopilot(question,branch)||{answer:'Branch data unavailable. Please retry.'});wait(false)}
 return <section className={panel+' grid gap-4 p-5'}><h1 className="text-2xl font-bold">Business Copilot</h1>
 <div className="flex flex-wrap gap-2">{['Revenue','Wash revenue','Reorder parts','Bay delays','Technician workload','Customer retention'].map(prompt=><button disabled={busy} key={prompt} className={secondary} onClick={()=>run(prompt)}>{prompt}</button>)}</div>
 <form className="flex gap-2" onSubmit={e=>{e.preventDefault();void run(q)}}><input required className={input} placeholder="Ask about your garage" value={q} onChange={e=>type(e.target.value)}/><button className={primary} disabled={busy}>Ask</button></form>
 <div role="status">{busy?'Reading authorized branch records…':String(result?.answer||'')}</div>
 {result&&<div className="flex flex-wrap gap-2">{(result.sources as {type:string;id:string}[]||[]).map((s,i)=><span className="rounded border border-line px-2 py-1" key={i}>{s.type} · {s.id}</span>)}</div>}</section>
}
