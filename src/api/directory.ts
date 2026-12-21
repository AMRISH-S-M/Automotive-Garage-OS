import type {Demo} from '../pitlane-demo'
import type {AuthUser} from './client'

type Table='customers'|'vehicles'|'parts'|'employees'
type RecordData={id:string;branch?:string;revision?:number}
const rights={customers:'customers',vehicles:'customers',parts:'inventory',employees:'users'}
const keys=Object.keys(rights) as Table[]
export async function call(path:string,token:string,body?:unknown){
 const r=await fetch('/api/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined})
 if(!r.ok){const error=await r.json().catch(()=>({}));throw Error(typeof error.detail==='string'?error.detail:'Could not save. Check the record and try again.')}
 return r.json()
}

export class Directory{
 saved=new Map<string,RecordData>()
 constructor(private user:AuthUser, private token:string){}
 async load(d:Demo){
  const remote=await call('directory',this.token)
  for(const k of keys){
   if(!remote[k])continue
   const rows:RecordData[]=remote[k]
   const ids=new Set(rows.map(v=>v.id))
   const local=(d[k] as RecordData[]).filter(v=>!ids.has(v.id)&&!v.revision)
   Object.assign(d,{[k]:[...rows,...local]})
  }
  if(remote.bills){
   const ids=new Set(remote.bills.map((b:RecordData)=>b.id))
   d.bills=[...remote.bills,...d.bills.filter(b=>!ids.has(b.id))]
  }
  for(const k of keys)for(const row of d[k])this.saved.set(k+row.id,row)
 }
 snapshot(d:Demo):Demo{
  const copy={...d}
  for(const table of keys){
   const rows=(d[table] as RecordData[]).map(row=>{
    const revision=this.versions.get(table+row.id)
    return revision?{...row,revision}:row
   })
   Object.assign(copy,{[table]:rows})
  }
  return copy
 }
 async save(d:Demo,site:string){
  const pending:{table:Table;row:RecordData;revision:number;delete:boolean;original:RecordData}[]=[]
  for(const table of keys){
   if(!(table==='employees'&&this.user.roleKey==='accounts_finance')&&!this.user.permissions.includes(rights[table]+':write'))continue
   const rows:RecordData[]=d[table]
   for(const original of rows){
    const prev=this.saved.get(table+original.id)
    if(original===prev||JSON.stringify(original)===JSON.stringify(prev))continue
    const branch=original.branch||prev?.branch||this.sites.get(table+original.id)||site
    const row={...original,branch}
    pending.push({table,row,original,revision:this.versions.get(table+original.id)??prev?.revision??0,delete:false})
   }
   if(table==='parts')for(const [key,row] of this.saved){
    if(key.startsWith(table)&&(row.revision||this.versions.has(key))&&!rows.some(r=>r.id===row.id))
     pending.push({table,row:{...row,branch:row.branch||this.sites.get(key)},original:row,revision:this.versions.get(key)??row.revision??0,delete:true})
   }
  }
  if(!pending.length)return
  await call('directory',this.token,pending.map(({original,...c})=>c))
  for(const c of pending){
   const key=c.table+c.row.id
   if(c.delete)this.saved.delete(key)
   else{
    this.saved.set(key,c.original)
    this.versions.set(key,c.revision+1)
    this.sites.set(key,c.row.branch!)
   }
  }
 }
 private versions=new Map<string,number>()
 private sites=new Map<string,string>()
}
