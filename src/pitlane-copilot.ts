import {active,balance,customersFor,dayOffset,margin,missing,summary,type Demo} from './pitlane-demo'
import {money} from './pitlane'
export const prompts=[
 ['workload','Which branch has the highest pending workload?',/workload|pending work|branch comparison/i],
 ['repair','Which branch generates the highest repair revenue?',/repair revenue|workshop revenue/i],
 ['division','Compare workshop revenue with wash revenue.',/wash revenue|compare.*(wash|division)|revenue by division/i],
 ['tech','Which technicians have the highest utilisation?',/technician|utilisation/i],
 ['risk','Which jobs are at risk of delay?',/delay|at risk.*job|delivery risk/i],
 ['stock','Which parts are frequently unavailable?',/parts|stock|inventory/i],
 ['retention','Which customers are at risk of becoming inactive?',/inactive|retain|retention|customer.*risk/i],
 ['receivables','Which branch has the highest outstanding payments?',/outstanding|receivab|unpaid/i],
 ['margin','Which services generate the highest contribution margin?',/margin|profit/i],
 ['staff','Where should additional staff be allocated?',/staff|headcount|capacity/i],
] as const
type Intent=typeof prompts[number][0]
export type ReportFilter={branch:string;from:string;to:string;division:string}
export type Answer={title:string;unit:'money'|'count'|'percent';rows:{label:string;value:number;detail?:string}[];calculation:string;action:string}
export const formatValue=(n:number,u:Answer['unit'])=>u==='money'?money(n):u==='percent'?`${n}%`:String(n)
export function ask(d:Demo,question:string,f:ReportFilter,access:readonly Intent[]):Answer|null{
 const q=question.trim()
 const match=prompts.find(p=>p[1]===q)||[...prompts].sort((a,b)=>a[0]==='division'?-1:b[0]==='division'?1:0).find(p=>p[2].test(q))
 if(!match||!access.includes(match[0])||!f.from||!f.to||f.to<f.from)return null
 const within=(date:string)=>date>=f.from&&date<=f.to
 const sites=d.branches.filter(b=>f.branch==='all'||b.id===f.branch)
 const inSite=(b:string)=>sites.some(s=>s.id===b)
 const byDiv=(j:Demo['jobs'][number])=>f.division==='all'||j.div===f.division
 const jobs=d.jobs.filter(j=>inSite(j.branch)&&byDiv(j)&&within(j.date))
 const history=d.jobs.filter(j=>inSite(j.branch)&&byDiv(j)&&j.date<=f.to)
 const invoices=d.bills.filter(b=>inSite(b.branch)&&within(b.date)&&b.status!=='Refunded'&&d.jobs.some(j=>j.id===b.job&&byDiv(j)))
 const ops={...d,jobs,branches:sites,employees:d.employees.filter(e=>inSite(e.branch))}
 const row=(label:string,value:number,detail?:string)=>({label,value,detail})
 const result=(title:string,rows:Answer['rows'],calculation:string,action:string,unit:Answer['unit']='count')=>({title,rows:rows.sort((a,b)=>b.value-a.value||a.label.localeCompare(b.label)),calculation,action,unit})
 switch(match[0]){
 case 'workload':return result('Pending workload',summary(ops).branches.map(b=>row(b.name,b.jobs)), 'Counts currently open repair and wash orders with a service date in the reporting period.','Review the highest-load branch in Control Tower.')
 case 'repair':return result('Repair collections',sites.map(s=>row(s.name,invoices.filter(b=>b.branch===s.id&&d.jobs.some(j=>j.id===b.job&&j.div==='repair')).reduce((n,b)=>n+b.paid,0))), 'Adds amounts collected on non-refunded repair invoices dated in the period, including GST.','Compare repair collections with bay capacity.','money')
 case 'division':return result('Collections by division',['repair','wash'].filter(x=>f.division==='all'||f.division===x).map(x=>row(x==='repair'?'Workshop':'Wash & detailing',invoices.filter(b=>d.jobs.some(j=>j.id===b.job&&j.div===x)).reduce((s,b)=>s+b.paid,0))), 'Sums recorded payments by linked job division, including GST; excludes refunded invoices.','Compare collections with labour and consumable costs.','money')
 case 'tech':return result('Logged technician utilisation',ops.employees.filter(e=>e.role==='Technician').map(e=>{
  const span=(+new Date(f.to)-+new Date(f.from))/86400000+1
  const [from,to]=e.shift.split('–').map(x=>{const [hh,mm]=x.split(':').map(Number);return hh*60+mm})
  const logged=jobs.filter(j=>j.tech===e.name).reduce((s,j)=>s+j.seconds/60,0)
  const capacity=Math.max(0,(to-from)*span)||0
  return row(e.name,capacity?Math.round(100*logged/capacity):0,`${Math.round(logged)} logged min / ${Math.round(capacity)} nominal shift min`)
 }), 'Logged labour minutes divided by nominal shift minutes across calendar days. No punches are treated as productive time.','Review scheduling and check that labour timers are being recorded.','percent')
 case 'risk':return result('Delivery risk',summary(ops).alerts.filter(a=>a.id.startsWith('delivery/')).map(a=>row(a.job!.id,a.severity==='High'?2:1,a.reason)), 'Compares the currently promised finish to the projected completion for each open order: 2 = overdue; 1 = projected miss.','Review promises and unblock the affected jobs.')
 case 'stock':return result('Current shortage pressure',Object.entries(jobs.filter(j=>active(j)&&missing(d,j)).reduce<Record<string,number>>((a,j)=>{const sku=j.requirement!.oem;a[sku]=(a[sku]||0)+1;return a},{})).map(([sku,n])=>row(sku,n,d.parts.find(p=>p.oem===sku)?.name)), 'Counts open jobs per SKU whose required quantity exceeds available stock plus issued units. Historical stockouts are not recorded.','Check cross-branch stock before raising a purchase request.')
 case 'retention':return result('Retention risk',customersFor({...d,jobs:history},f.to).filter(x=>x.visits.length&&x.days>=90).map(x=>row(x.c.name,x.days,`Score ${x.score}/100`)), 'Looks back from the end date at completed visits in the chosen scope. 90+ days is at risk; 180+ is inactive.','Review consent and create a relevant follow-up campaign.')
 case 'receivables':return result('Outstanding collections',sites.map(s=>row(s.name,invoices.filter(b=>b.branch===s.id).reduce((n,b)=>n+balance(b),0))), 'Invoice totals including GST less payments recorded on in-period invoices; refunds excluded.','Review ageing before contacting customers.','money')
 case 'margin':{
  const grouped=new Map<string,number>()
  for(const bill of invoices){const j=d.jobs.find(x=>x.id===bill.job);if(j)grouped.set(j.id,(grouped.get(j.id)||0)+bill.base)}
  const services=new Map<string,number>()
  for(const [id,value] of grouped){const j=d.jobs.find(x=>x.id===id)!;services.set(j.title,(services.get(j.title)||0)+margin(j,value))}
  return result('Illustrative contribution by service',[...services].map(([name,n])=>row(name,n)), 'Invoiced subtotal excluding GST less issued parts and estimated labour at ₹7/min repair or ₹4/min wash. Excludes overhead.','Validate actual labour and material costing before changing pricing.','money')
 }
 case 'staff':return result('Open work per technician',sites.map(s=>{
  const staff=ops.employees.filter(e=>e.branch===s.id&&e.role==='Technician').length
  const load=jobs.filter(j=>j.branch===s.id&&active(j)).length
  return row(s.name,staff?Math.round(load/staff*10)/10:load,`${load} open jobs · ${staff} assigned technicians`)
 }), 'Open jobs divided by assigned technician headcount; if unstaffed, displays the open job count.','Review skills and shifts in Resource Allocation before moving staff.')
 }
}
export function copilotAccess(role:number):Intent[]{
 if([0,1,3].includes(role))return prompts.map(p=>p[0])
 return role===6?['repair','division','receivables','margin']:['workload','tech','risk','stock','staff']
}
export const reportingStart=()=>dayOffset(-6)
