import {branchesSeed, type Job, type Vehicle} from '../pitlane'
import type { Demo } from '../pitlane-demo'
import { type AuthUser } from './client'

type Handoff = {
  id:string
  tech:string
  branch:string
  bay:string
  status:string
  customer:string
  service:string
  reg:string
  workspaceJob?:Job
  workspaceVehicle?:Vehicle
}

// Only newly created work orders at API-backed sites are shared. Private
// snapshots still hold the other prototype modules and local branch designs.
export async function loadWorkshop(data:Demo,user:AuthUser,token:string) {
  if (['customer','portal_user'].includes(user.roleKey))return
  const response=await fetch('/api/jobs',{headers:{Authorization:'Bearer '+token}})
  if(!response.ok)throw new Error('Cannot load work orders')
  const rows:Handoff[]=await response.json()
  const shared:Job[]=[]
  for (const row of rows){
    const job=row.workspaceJob
    const vehicle=row.workspaceVehicle
    const site=branchesSeed.find(b=>b.name===row.branch)
    if(!job||!vehicle||!site||job.id!==row.id||job.branch!==site.id||job.vehicle!==vehicle.id)continue
    if(user.roleKey==='technician' && row.tech!==user.fullName)continue
    if(!data.vehicles.some(v=>v.id===vehicle.id))data.vehicles=[vehicle,...data.vehicles]
    if(!data.customers.some(c=>c.id===vehicle.owner)){
      data.customers=[{id:vehicle.owner,name:row.customer,phone:'',email:'',channel:'No messages'},...data.customers]
    }
    shared.push({...job,tech:row.tech,bay:row.bay,status:row.status,title:row.service})
  }
  const ids=new Set(shared.map(j=>j.id))
  data.jobs=[...shared,...data.jobs.filter(j=>!ids.has(j.id) && !j.shared)]
}

export async function publishWorkshop(data:Demo,changed:Job[],token:string,user:AuthUser) {
  for(const job of changed){
    const branch=branchesSeed.find(b=>b.id===job.branch)
    const vehicle=data.vehicles.find(v=>v.id===job.vehicle)
    if(!branch||!vehicle)continue
    const customer=data.customers.find(c=>c.id===vehicle.owner)
    const response=await fetch('/api/jobs',{
      method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({
        id:job.id,branch_name:branch.name,division:job.div,service:job.title,
        customer:customer?.name||'',vehicle:vehicle.make+' '+vehicle.model,reg:vehicle.reg,
        advisor:job.advisor||user.fullName,tech:job.tech,bay:job.bay,status:job.status,
        job_date:job.date,amount:job.amount,payload:{workspaceJob:job,workspaceVehicle:vehicle}
      })
    })
    if(!response.ok)throw new Error('Work order could not sync')
  }
}
