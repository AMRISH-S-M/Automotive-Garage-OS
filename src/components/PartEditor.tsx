import {useState} from 'react'
import {Field,input,primary} from '../pitlane-ui'
import type {Part} from '../pitlane-demo'
import type {Branch} from '../pitlane'
const catalogue=['Air filter','Oil filter','Cabin filter','Fuel filter','Spark plug','Ignition coil','Brake pad set','Brake disc','ABS sensor','Drive belt','Timing belt kit','Coolant','Engine oil','Gear oil','Shock absorber','Wheel bearing','Battery','Wiper blade','Fuse kit','Socket set','Torque wrench','Multimeter','OBD scanner','Hydraulic jack','Jack stand','Impact wrench','Polishing machine','Foam cannon','Steam cleaner','Trim removal kit']
export default function PartEditor({part,site,branches,save}:{part?:Part;site:string;branches:Branch[];save:(p:Part)=>void}){
 const [photo,set]=useState(part?.image||'')
 const [busy,wait]=useState(false)
 const [error,warn]=useState('')
 return <form className="grid gap-3 sm:grid-cols-2" onSubmit={e=>{
  e.preventDefault()
  const d=new FormData(e.currentTarget)
  const value=(k:string)=>String(d.get(k)||'').trim()
  save({id:part?.id||'PT-'+crypto.randomUUID().slice(0,10),name:value('name'),oem:value('oem'),branch:part?.branch||value('branch'),price:+value('price'),stock:part?.stock??+value('stock'),min:+value('min'),unit:value('unit'),reserved:part?.reserved||0,image:photo})
 }}>
 <Field label="Part or tool"><input required list="parts" className={input} name="name" defaultValue={part?.name}/><datalist id="parts">{catalogue.map(n=><option key={n}>{n}</option>)}</datalist></Field>
 <Field label="OEM / SKU"><input required className={input} name="oem" defaultValue={part?.oem}/></Field>
 <Field label="Branch"><select disabled={!!part} className={input} name="branch" defaultValue={part?.branch||site}>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>
 <Field label="Unit"><select className={input} name="unit" defaultValue={part?.unit}>{['pcs','set','L','kg','box','kit'].map(u=><option key={u}>{u}</option>)}</select></Field>
 {!part&&<Field label="Opening stock"><input className={input} required name="stock" type="number" min="0" defaultValue="0"/></Field>}
 <Field label="Reorder at"><input className={input} required name="min" type="number" min="0" defaultValue={part?.min??5}/></Field>
 <Field label="Unit price (INR)"><input className={input} required name="price" type="number" min="0" defaultValue={part?.price}/></Field>
 <Field label="Product photo"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={async e=>{
  const f=e.target.files?.[0];if(!f)return
  wait(true);warn('')
  try{if(f.size>8000000)throw Error()
   const img=await createImageBitmap(f),c=document.createElement('canvas'),scale=Math.min(1,720/Math.max(img.width,img.height))
   c.width=img.width*scale;c.height=img.height*scale;c.getContext('2d')!.drawImage(img,0,0,c.width,c.height);img.close();set(c.toDataURL('image/webp',.84))
  }catch{warn('Select a valid photo under 8 MB.')}finally{wait(false)}
 }}/></Field>
 {photo&&<button type="button" onClick={()=>set('')}><img className="h-24" src={photo} alt="Part"/>Remove image</button>}
 {error}<button disabled={busy} className={primary}>Save part</button></form>
}
