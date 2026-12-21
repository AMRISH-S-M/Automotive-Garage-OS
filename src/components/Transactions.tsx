import {useState} from 'react'
import {money,services,type Job,type Bill} from '../pitlane'
import {primary,secondary,input,Field} from '../pitlane-ui'
import {SERVICE_PRESETS} from '../pitlane-forms'

type Line={name:string;amount:number}
export function EstimatePicker({job,extra,save}:{job:Job;extra:boolean;save:(items:Line[],notes:string)=>void}){
 const [lines,set]=useState<Line[]>(extra?[]:job.scope??(job.amount?[{name:job.title,amount:job.amount}]:[]))
 const [notes,note]=useState(job.notes)
 const [name,pick]=useState('')
 const [rate,price]=useState('')
 const options=[...SERVICE_PRESETS.map((name,i)=>({name,amount:[4200,950,1200,1850,900,3500,4800,2100,1100,3200][i]??1000})),...services.map(([name,,amount])=>({name,amount}))]
 const base=extra?(job.scope?.filter(l=>!job.rejected.includes(l.name))??[{name:job.title,amount:job.amount}]):[]
 const all=[...base,...lines]
 return <div className="grid gap-3">
 <Field label="Choose a service"><select className={input} value={options.some(o=>o.name===name)?name:''} onChange={e=>{const row=options.find(o=>o.name===e.target.value);pick(row?.name||'');price(row?String(row.amount):'')}}><option value="">Custom service</option>{options.map(o=><option key={o.name}>{o.name}</option>)}</select></Field>
 <div className="flex flex-wrap gap-2"><input aria-label="Service name" className={input+' flex-1'} placeholder="Service name" value={name} onChange={e=>pick(e.target.value)}/><input aria-label="Quoted rate" className={input+' max-w-32'} type="number" min={1} placeholder="INR" value={rate} onChange={e=>price(e.target.value)}/><button className={secondary} disabled={!name.trim()||!Number.isSafeInteger(+rate)||+rate<=0||all.some(l=>l.name===name.trim())} onClick={()=>{set([...lines,{name:name.trim(),amount:+rate}]);pick('');price('')}}>Add service</button></div>
 {all.map(l=><div key={l.name} className="flex items-center justify-between gap-2 border-b border-line py-2"><span>{l.name}</span><b>{money(l.amount)}</b>{lines.includes(l)&&<button className={secondary} onClick={()=>set(lines.filter(x=>x!==l))}>Remove</button>}</div>)}
 <Field label="Diagnosis and scope"><textarea className={input} value={notes} onChange={e=>note(e.target.value)}/></Field>
 <button className={primary} disabled={!lines.length||!!rate||!!name} onClick={()=>save(all,notes)}>Save {extra?'supplement':'estimate'} · {money(all.reduce((s,l)=>s+l.amount,0))}</button></div>
}

export function Payment({balance,save}:{balance:number;save:(rows:Bill['entries'])=>void}){
 const [saving,setSaving]=useState(false)
 const [modes,set]=useState(['Cash'])
 const [amounts,edit]=useState<Record<string,string>>({})
 const [refs,ref]=useState<Record<string,string>>({})
 const [partial,pay]=useState(String(balance))
 const remainder=+partial-modes.slice(0,-1).reduce((n,k)=>n+Number(amounts[k]||0),0)
 const rows=modes.map((method,i)=>({method,amount:i===modes.length-1?remainder:Number(amounts[method]||0),reference:refs[method]?.trim()||''}))
 const valid=+partial<=balance&&rows.every(e=>Number.isSafeInteger(e.amount)&&e.amount>0&&(e.method==='Cash'||e.reference))
 return <div className="grid gap-4"><b>Outstanding {money(balance)}</b>
 <Field label="Collect now (INR)"><input type="number" min={1} max={balance} value={partial} onChange={e=>pay(e.target.value)} className={input}/></Field>
 <p>Select one method or combine several. The last method receives the balance.</p>
 <div className="flex flex-wrap gap-2">{['Cash','UPI','Debit card','Credit card','Bank transfer'].map(m=><button key={m} aria-pressed={modes.includes(m)} className={modes.includes(m)?primary:secondary} onClick={()=>{if(modes.length===1&&modes.includes(m))return;set(modes.includes(m)?modes.filter(k=>k!==m):[...modes,m])}}>{m}</button>)}</div>
 {rows.map(({method:m},i)=><div className="grid gap-2 sm:grid-cols-2" key={m}><Field label={m}><input className={input} type="number" min={1} value={i===modes.length-1?remainder:amounts[m]??''} readOnly={i===modes.length-1} onChange={e=>edit({...amounts,[m]:e.target.value})}/></Field>
 {m!=='Cash'&&<Field label="Transaction reference"><input className={input} placeholder="UTR or terminal receipt ID" value={refs[m]||''} onChange={e=>ref({...refs,[m]:e.target.value})}/></Field>}</div>)}
 <p>{remainder<0?'Allocated amounts exceed the payment.':'Remaining on invoice '+money(balance-Number(partial))}</p>
 <button disabled={!valid||saving} className={primary} onClick={async()=>{
   setSaving(true)
   try{await save(rows)}finally{setSaving(false)}
 }}>{saving?'Recording…':'Record received payment'}</button><small>Records an existing payment. No funds are transferred.</small></div>
}

export function ServiceImage({index}:{index:number}){
 return <div role="img" aria-label={services[index][0]} className="w-full" style={{aspectRatio:'1.875',backgroundImage:'url(/images/services.png)',backgroundSize:'400% 500%',backgroundPosition:(index%4)*100/3+'% '+Math.floor(index/4)*25+'%'}}/>
}
