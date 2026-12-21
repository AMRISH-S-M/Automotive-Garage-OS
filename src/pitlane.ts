export const branchesSeed = [
  {id:'BR-01',name:'Chennai Central',area:'Guindy, Chennai',hours:'09:00–18:00',bays:6,wash:4,staff:4,manager:'Meera Raman',price:749,status:'Active'},
  {id:'BR-02',name:'Coimbatore West',area:'RS Puram, Coimbatore',hours:'09:00–18:00',bays:4,wash:3,staff:2,manager:'Kavin Raj',price:699,status:'Active'},
  {id:'BR-03',name:'Madurai South',area:'Kochadai, Madurai',hours:'09:00–18:00',bays:3,wash:2,staff:1,manager:'Nila Selvan',price:649,status:'Active'},
]
export type Branch = typeof branchesSeed[number]
export const navGroups = [
 ['OPERATIONS','Workshop','Car Wash & Detailing','Customers'],
 ['MANAGEMENT','Inventory','Billing & Finance','Insurance','Employees','Branches'],
 ['INSIGHTS','Reports','Settings','Platform'],
 ['SMART WORKSPACES','3D Digital Twin','Control Tower','Resource Allocation','Vehicle Passport','Vehicle Journey','Customer Intelligence','Business Copilot'],
]
const smartAccess:Record<number,string[]> = {
 1:navGroups[3].slice(1),2:['3D Digital Twin','Control Tower','Resource Allocation','Vehicle Passport','Vehicle Journey','Customer Intelligence'],
 3:navGroups[3].slice(1),4:['Control Tower'],5:['Vehicle Passport'],6:['Business Copilot'],
 7:['Vehicle Passport','Vehicle Journey'],8:['Vehicle Passport','Vehicle Journey'],9:['3D Digital Twin','Control Tower','Resource Allocation','Vehicle Passport','Vehicle Journey','Business Copilot'],
}
export const roles = [
 {name:'Platform Super Admin',desc:'Full access to platform tools and garage operations across all branches',img:0,home:'Platform overview',scope:'Platform + all branches',nav:navGroups.flatMap(([, ...modules])=>modules)},
  {name:'Business Admin',desc:'Business performance and branch operations',img:1,home:'Business overview',scope:'All branches',nav:['Workshop','Car Wash & Detailing','Customers','Inventory','Billing & Finance','Insurance','Employees','Branches','Reports','Settings']},
  {name:'Service Advisor',desc:'Check-ins, inspection and customer approvals',img:2,home:'Service reception',scope:'Assigned branch',nav:['Workshop','Car Wash & Detailing','Customers','Insurance']},
  {name:'Branch Manager',desc:'Run your branch, staff and bay capacity',img:3,home:'Branch control',scope:'Assigned branch',nav:['Workshop','Car Wash & Detailing','Customers','Inventory','Billing & Finance','Employees','Branches','Reports']},
  {name:'Parts & Store Manager',desc:'Stock, suppliers and parts requests',img:4,home:'Parts control',scope:'Assigned branch',nav:['Inventory','Workshop','Reports']},
  {name:'Billing & Cashier',desc:'Invoices, receipts and daily close',img:5,home:'Checkout desk',scope:'Assigned branch',nav:['Billing & Finance','Customers']},
  {name:'Accounts & HR Manager',desc:'Finance, attendance and payroll preparation',img:6,home:'Finance & HR overview',scope:'Assigned branch',nav:['Billing & Finance','Employees','Reports']},
  {name:'Technician',desc:'Assigned work, checklists and labour timers',img:7,home:'Technician workstation',scope:'Assigned branch',nav:['Workshop']},
  {name:'Customer portal',desc:'Your vehicles, approvals and bookings',img:8,home:'My garage',scope:'Own records',nav:['Customers','Car Wash & Detailing','Workshop','Billing & Finance']},
  {name:'Workshop Manager',desc:'Allocate bays, manage repair flow and QC',img:3,home:'Workshop control',scope:'Assigned branch',nav:['Workshop','Inventory','Reports']},
].map((role,i)=>({...role,nav:[...role.nav,...(smartAccess[i]||[])]}))
export const navIcons: Record<string,string> = {Dashboard:'grid','3D Digital Twin':'layers',Workshop:'wrench','Car Wash & Detailing':'wash',Customers:'users',Inventory:'box','Billing & Finance':'wallet',Insurance:'shield',Employees:'badge',Branches:'building',Reports:'chart',Settings:'settings',Platform:'server'}
export const repairStages = ['Checked In','Inspection','Diagnosis','Estimate Pending','Approved','Awaiting Parts','Work in Progress','QC','Ready for Delivery','Completed']
export const washStages = ['Booked','Arrived','Pre-wash Inspection','Waiting','Washing','Drying/Finishing','Quality Check','Ready for Pickup','Completed']
export const customersSeed = [
  {id:'CU-101',name:'Arjun Narayanan',phone:'98401 22101',email:'arjun.n@example.in',channel:'WhatsApp'},
  {id:'CU-102',name:'Kavya Subramaniam',phone:'98402 33102',email:'kavya.s@example.in',channel:'Email'},
  {id:'CU-103',name:'Vikram Iyer',phone:'98403 44103',email:'vikram.i@example.in',channel:'SMS'},
  {id:'CU-104',name:'Divya Ramesh',phone:'98404 55104',email:'divya.r@example.in',channel:'Email'},
  {id:'CU-105',name:'Siddharth Menon',phone:'98405 66105',email:'siddharth.m@example.in',channel:'WhatsApp'},
  {id:'CU-106',name:'Priya Natarajan',phone:'98406 77106',email:'priya.n@example.in',channel:'WhatsApp'},
  {id:'CU-107',name:'Karthik Sundaram',phone:'98407 88107',email:'karthik.s@example.in',channel:'SMS'},
  {id:'CU-108',name:'Meenakshi Krishnan',phone:'98408 99108',email:'meenakshi.k@example.in',channel:'Email'},
  {id:'CU-109',name:'Rohan Deshmukh',phone:'98409 11109',email:'rohan.d@example.in',channel:'WhatsApp'},
  {id:'CU-110',name:'Anjali Nair',phone:'98410 22110',email:'anjali.n@example.in',channel:'WhatsApp'},
]
export const vehiclesSeed = [
  {id:'VH-101',owner:'CU-101',reg:'TN 09 CS 4821',make:'Hyundai',model:'Creta',variant:'SX (O)',year:'2022',km:'32400',vin:'MALC381ULNM000101',insurance:'Aster Motor Cover',warranty:'Standard • until 2027',category:'SUV/MUV'},
  {id:'VH-102',owner:'CU-102',reg:'TN 07 DK 2198',make:'Honda',model:'City',variant:'VX CVT',year:'2021',km:'45100',vin:'MAKGM667AM4000102',insurance:'Aster Motor Cover',warranty:'Expired',category:'Sedan'},
  {id:'VH-103',owner:'CU-103',reg:'TN 10 BN 6034',make:'Tata',model:'Nexon',variant:'XZ+ EV',year:'2023',km:'18500',vin:'MAT631094PP000103',insurance:'Cauvery General Cover',warranty:'Standard • until 2028',category:'SUV/MUV'},
  {id:'VH-104',owner:'CU-104',reg:'TN 38 DA 7512',make:'Maruti Suzuki',model:'Swift',variant:'ZXI+',year:'2020',km:'53600',vin:'MA3FHEB1S00000104',insurance:'Aster Motor Cover',warranty:'Expired',category:'Hatchback'},
  {id:'VH-105',owner:'CU-101',reg:'TN 09 DL 9091',make:'BMW',model:'3 Series',variant:'330Li M Sport',year:'2024',km:'8200',vin:'WBA5R1C07RK000105',insurance:'Cauvery General Cover',warranty:'Standard • until 2029',category:'Luxury/Premium'},
  {id:'VH-106',owner:'CU-105',reg:'TN 01 EF 3412',make:'Toyota',model:'Innova Hycross',variant:'ZX (O)',year:'2023',km:'24900',vin:'MBJAA8EM9P1000106',insurance:'Aster Motor Cover',warranty:'Standard • until 2028',category:'SUV/MUV'},
  {id:'VH-107',owner:'CU-106',reg:'TN 09 GH 7781',make:'Volkswagen',model:'Virtus',variant:'GT Plus',year:'2023',km:'16200',vin:'MEXG24604PT000107',insurance:'HDFC Ergo Motor',warranty:'Standard • until 2027',category:'Sedan'},
  {id:'VH-108',owner:'CU-107',reg:'TN 38 JK 5520',make:'Mahindra',model:'XUV700',variant:'AX7 L',year:'2022',km:'38700',vin:'MA1NE2YS7N2000108',insurance:'ICICI Lombard',warranty:'Standard • until 2027',category:'SUV/MUV'},
  {id:'VH-109',owner:'CU-108',reg:'TN 58 LM 1190',make:'Skoda',model:'Kushaq',variant:'Style 1.5 TSI',year:'2022',km:'29300',vin:'TMBCJF60XN1000109',insurance:'Cauvery General Cover',warranty:'Standard • until 2026',category:'SUV/MUV'},
  {id:'VH-110',owner:'CU-109',reg:'TN 09 NP 8804',make:'Mercedes-Benz',model:'C-Class',variant:'C 200',year:'2024',km:'6100',vin:'W1K2060422F000110',insurance:'Bajaj Allianz Zero Dep',warranty:'Standard • until 2029',category:'Luxury/Premium'},
]
export type Vehicle = typeof vehiclesSeed[number]
export const conditionViews=['Front','Rear','Left side','Right side','Cabin & odometer','Damage / detail'] as const
export type ConditionView=typeof conditionViews[number]
export type ConditionPhoto={id:string;label:ConditionView;src:string;sample:boolean}
export type ConditionPhase='intake'|'handover'
export type ConditionSnapshot={at:string;by:string;odometer:number;fuel:string;keys:number;notes:string;belongings:string;photos:ConditionPhoto[];areas:string[]}
export type Job = {washPhotos?:Record<number,string>;scope?:{name:string;amount:number}[];complaint?:string;stageHistory?:{from:string;to:string;at:string;by:string;reason:string}[];id:string;shared?:boolean;advisor?:string; div:'repair'|'wash'; vehicle:string; branch:string; title:string; status:string; bay:string; tech:string; date:string; slot:string; duration:number; notes:string; checks:string[]; amount:number; version:number; estimateTotal?:number; revisions?:{scope?:{name:string;amount:number}[];version:number;amount:number;notes:string}[]; approved:string[]; rejected:string[]; damage:string[]; seconds:number; timer:number; payment:string;conditionRequired?:boolean;intake?:ConditionSnapshot;handover?:ConditionSnapshot;handoverHistory?:ConditionSnapshot[];conditionReceipt?:{at:string;by:string;method:string}; promised?:string; finishedAt?:string; statusAt?:string; requirement?:{oem:string;qty:number}; issued?:{oem:string;qty:number;cost:number;name:string}[]; allocation?:{techId:string;day:string;start:number;end:number}; priority?:'High'|'Standard'; decisionLog?:{at:string;version:number;approved:string[];rejected:string[]}[]; rework?:number}
export const localDay = (d=new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
export const jobTemplate = (div:Job['div'], id:string, vehicle:string, branch:string, title:string, status:string, bay='',tech='',amount=0):Job => ({id,div,vehicle,branch,title,status,bay,tech,amount,date:localDay(),slot:'',duration:45,notes:'',checks:[],version:1,approved:[],rejected:[],damage:[],seconds:0,timer:0,payment:'Pay at branch'})
export const jobsSeed = [
  jobTemplate('repair','RO-1048','VH-101','BR-01','Periodic maintenance','Work in Progress','Bay 01','Siva Kumar',4800),
  jobTemplate('repair','RO-1047','VH-102','BR-01','Brake inspection','Estimate Pending','Bay 03','Farhan Ali',2650),
  jobTemplate('wash','WD-2036','VH-103','BR-01','Premium foam wash','Washing','Wash 02','Nila Selvan',749),
  jobTemplate('repair','RO-1046','VH-105','BR-01','Engine diagnostics','QC','Bay 04','Siva Kumar',3200),
  jobTemplate('wash','WD-2035','VH-101','BR-01','Ceramic coating','Ready for Pickup','Wash 01','Nila Selvan',8499),
  jobTemplate('repair','RO-1045','VH-104','BR-02','Suspension check','Inspection','Bay 02','Kavin Raj',1600),
  jobTemplate('wash','WD-2034','VH-104','BR-02','Quick exterior wash','Completed','Wash 01','Kavin Raj',499),
  jobTemplate('repair','RO-1044','VH-102','BR-01','Wheel alignment','Completed','Bay 02','Farhan Ali',2100),
]
const exampleIntake:ConditionSnapshot={at:`${localDay()}T09:20:00`,by:'Ananya Raman · Service Advisor',odometer:32400,fuel:'Half',keys:1,notes:'Light scuff on the front bumper & minor crease on left door at drop-off. Rear deck clean.',belongings:'Floor mats and spare wheel present.',areas:['Front bumper','Left side'],photos:[{id:'COND-DEMO-IN-1',label:'Front',src:'/images/intake-front-scuff.jpg',sample:true},{id:'COND-DEMO-IN-2',label:'Left side',src:'/images/intake-side-door.jpg',sample:true},{id:'COND-DEMO-IN-3',label:'Rear',src:'/images/intake-rear.jpg',sample:true}]}
jobsSeed[0]={...jobsSeed[0],intake:exampleIntake,conditionRequired:true}
jobsSeed.forEach(j=>{if(j.div==='repair'&&j.status!=='Completed')j.conditionRequired=true})
export const employeesSeed = [
  {id:'EM-01',name:'Meera Raman',role:'Branch Manager',branch:'BR-01',skills:'Operations, service planning',shift:'09:00–18:00',salary:'48500',attendance:'Present'},
  {id:'EM-02',name:'Siva Kumar',role:'Technician',branch:'BR-01',skills:'Engine diagnostics, alignment',shift:'09:00–18:00',salary:'28500',attendance:'Present'},
  {id:'EM-03',name:'Nila Selvan',role:'Technician',branch:'BR-01',skills:'Paint correction, detailing',shift:'09:00–18:00',salary:'27000',attendance:'Present'},
  {id:'EM-04',name:'Farhan Ali',role:'Technician',branch:'BR-01',skills:'Brakes, electrical',shift:'09:00–18:00',salary:'28500',attendance:'Present'},
  {id:'EM-05',name:'Kavin Raj',role:'Technician',branch:'BR-02',skills:'Suspension, foam wash',shift:'09:00–18:00',salary:'26000',attendance:'Present'},
  {id:'EM-06',name:'Ananya Raman',role:'Service Advisor',branch:'BR-01',skills:'Customer intake, estimates',shift:'09:00–18:00',salary:'34000',attendance:'Present'},
  {id:'EM-07',name:'Arun Prakash',role:'Technician',branch:'BR-01',skills:'EV high-voltage, AC systems',shift:'09:00–18:00',salary:'31000',attendance:'Present'},
  {id:'EM-08',name:'Deepak Verma',role:'Parts & Store Manager',branch:'BR-01',skills:'OEM procurement, stock audits',shift:'09:00–18:00',salary:'36500',attendance:'Present'},
  {id:'EM-09',name:'Lakshmi Narayanan',role:'Billing & Cashier',branch:'BR-01',skills:'GST invoicing, daily close',shift:'09:00–18:00',salary:'29500',attendance:'Present'},
  {id:'EM-10',name:'Karthik Raja',role:'Workshop Manager',branch:'BR-03',skills:'Bay dispatch, QC road-tests',shift:'09:00–18:00',salary:'44000',attendance:'Present'},
]
export const partsSeed = [
  {id:'PT-101',name:'Synthetic engine oil 5W-30',oem:'OEM-PLO530',branch:'BR-01',stock:24,min:6,reserved:0,unit:'L',price:620},
  {id:'PT-102',name:'Front brake pad set',oem:'OEM-BP217',branch:'BR-01',stock:4,min:5,reserved:0,unit:'set',price:1850},
  {id:'PT-103',name:'Microfibre finishing towels',oem:'OEM-MFT40',branch:'BR-01',stock:18,min:8,reserved:0,unit:'pcs',price:190},
  {id:'PT-104',name:'pH-neutral foam concentrate',oem:'OEM-FC01',branch:'BR-01',stock:5,min:6,reserved:0,unit:'L',price:480},
  {id:'PT-105',name:'Engine oil filter',oem:'OEM-OF017',branch:'BR-02',stock:12,min:5,reserved:0,unit:'pcs',price:460},
  {id:'PT-106',name:'Iridium spark plug set (4 pcs)',oem:'OEM-SP409',branch:'BR-01',stock:14,min:4,reserved:0,unit:'set',price:1420},
  {id:'PT-107',name:'Cabin HEPA AC filter',oem:'OEM-AF882',branch:'BR-01',stock:9,min:5,reserved:0,unit:'pcs',price:780},
  {id:'PT-108',name:'DOT-4 brake fluid (500ml)',oem:'OEM-BF504',branch:'BR-01',stock:16,min:6,reserved:0,unit:'pcs',price:390},
  {id:'PT-109',name:'9H Ceramic coating vial (50ml)',oem:'OEM-CC901',branch:'BR-01',stock:7,min:3,reserved:0,unit:'pcs',price:2650},
  {id:'PT-110',name:'Wiper blade pair (aero twin)',oem:'OEM-WB220',branch:'BR-03',stock:11,min:4,reserved:0,unit:'set',price:950},
]
export const services = [
 ['Quick exterior wash','Contact-safe rinse and hand dry',499,30,0,'Exterior rinse, hand wash, dry'],
 ['Premium foam wash','pH-neutral snow foam for a spotless finish',749,45,0,'Snow foam, wheels, hand dry'],
 ['Shampoo wash','Two-bucket wash with automotive shampoo',649,45,0,'Pre-rinse, shampoo, dry'],
 ['Underbody wash','Remove surface grime beneath the vehicle',599,30,0,'Underbody rinse, wheel arches'],
 ['Interior vacuum','Remove dust and debris from cabin surfaces',399,30,1,'Seats, mats, boot vacuum'],
 ['Interior deep cleaning','Thorough cabin clean for daily drivers',1799,75,1,'Vacuum, steam clean, trim wipe'],
 ['Seat shampoo','Fabric-safe extraction and drying',1199,60,1,'Fabric pretreat, extraction'],
 ['Dashboard & upholstery','Clean and refresh interior surfaces',999,45,1,'Trim, dashboard, upholstery wipe'],
 ['Engine-bay cleaning','A controlled surface clean of the engine bay',899,45,0,'Low-moisture wipe and dress'],
 ['Tyre & rim care','Clean wheels and dress tyre sidewalls',449,30,0,'Rim wash, tyre dressing'],
 ['Wax & polish','Hand-applied protection and shine',1599,60,2,'Wash, hand wax, buff'],
 ['Paint decontamination','Remove embedded surface contaminants',2399,75,2,'Iron remover, clay treatment'],
 ['Machine polishing','Single-stage gloss enhancement',3499,90,2,'Wash, paint assessment, polish'],
 ['Ceramic coating','Long-lasting gloss and hydrophobic finish',8499,150,3,'Decontamination, panel wipe, coating'],
 ['Premium detailing','Comprehensive interior and exterior care',4799,120,2,'Deep clean, polish, sealant'],
 ['Monsoon care package','Seasonal protection for wet conditions',1899,75,3,'Foam wash, glass coat, mat cleaning'],
 ['Headlight restoration','Clear oxidised lenses',1199,60,0,'Lens polish, UV sealant'],
 ['Leather conditioning','Clean and nourish leather seats',1499,60,1,'Leather cleaning and conditioner'],
 ['Air vent detailing','Remove dust from vent fins',399,30,1,'Brush and vacuum'],
 ['Convertible roof care','Fabric-safe cleaning',2299,90,2,'Roof wash and water repellent'],
] as const
export const addons = [['Mat cleaning',149],['Pet hair removal',349],['Seat shampoo',599],['Wax',399],['Tyre dressing',149],['Sanitisation',249],['Odour treatment',299],['Glass treatment',349]] as const
export const categories = ['Hatchback','Sedan','SUV','MUV','Luxury/Premium']
export const money = (n:number) => new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(n)
export const dayLabel = (date?:string) => (date ? new Date(`${date}T12:00:00`) : new Date()).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})
export type Bill = {id:string;lines?:import('./pitlane-forms').InvoiceLine[];interState?:boolean;job:string;branch:string;base:number;tax:number;paid:number;method:string;status:string;date:string;entries:{amount:number;method:string;reference?:string}[]}
export const billsSeed:Bill[] = [
 {id:'INV-3004',job:'RO-1044',branch:'BR-01',base:2100,tax:18,paid:2478,method:'UPI',status:'Paid',date:localDay(),entries:[{amount:2478,method:'UPI'}]},
 {id:'INV-3003',job:'WD-2034',branch:'BR-02',base:499,tax:18,paid:589,method:'Card',status:'Paid',date:localDay(),entries:[{amount:589,method:'Card'}]},
]
const olderTotals=[650,1420,990,2080,1650,2530]
olderTotals.forEach((amt,i)=>{
 const d=new Date();d.setDate(d.getDate()-6+i)
 const id=`RO-${1038+i}`, branch=i%3===0?'BR-02':'BR-01'
 jobsSeed.push({...jobTemplate('repair',id,branch==='BR-02'?'VH-104':'VH-102',branch,'Scheduled service','Completed','','',amt),date:localDay(d)})
 const paid=Math.round(amt*1.18)
 billsSeed.push({id:`INV-${2980+i}`,job:id,branch,base:amt,tax:18,paid,method:'UPI',status:'Paid',date:localDay(d),entries:[{amount:paid,method:'UPI'}]})
})
export const total = (bill:Bill) => Math.round(bill.base*(1+bill.tax/100))
export type RecordRow = {id:string; title:string; branch:string; owner:string; value:string; status:string; notes:string; date:string}
export const workspaces:Record<string,{about:string;item:string;owner:string;value:string;stages:string[];seed?:string[]}> = {
  Membership:{about:'Manage wash plans, loyalty points and renewals.',item:'Membership plan',owner:'Member',value:'Points / validity',stages:['Active','Renewal due','Expired'],seed:['Weekend Shine Club','Executive Detail Pass','Monsoon Guard Plan','Ceramic Care Plus','SUV Express Pass','Annual Interior Spa','Family Fleet Club','Gold Rinse Tier','Platinum Shine Pass','EV Eco Wash Plan']},
  'Stock movements':{about:'Trace reservations, parts issues, returns, adjustments and transfers against job cards.',item:'Movement',owner:'Reference',value:'Quantity',stages:['Recorded','Reversed'],seed:['Issue • Synthetic Oil 5W-30','Reserve • Brake Pad Set','Return • Cabin HEPA Filter','Transfer • Microfibre Towels','Adjust (+) • Snow Foam 5L','Issue • Spark Plug Set','Reserve • DOT-4 Brake Fluid','Issue • Ceramic Coating Vial','Transfer • Wiper Blade Pair','Issue • Oil Filter OEM']},
  Suppliers:{about:'Manage supplier contacts and account references.',item:'Supplier name',owner:'Contact',value:'Ledger balance',stages:['Active','On hold'],seed:['Cauvery Motor Components','Marudham Auto Supplies','Apex OEM Spares Chennai','Southern Lubricants Co.','Precision Brake Systems','Aura Detailing Chemicals','Bharat Tyre Distributors','VoltEV Parts India','Kovai Fasteners & Tools','Deccan Glass & Bodyworks']},
  Procurement:{about:'Take a request through approval, PO, goods receipt and matching against the supplier invoice.',item:'Purchase request',owner:'Supplier',value:'Order value (₹)',stages:['Requested','Approved','Purchase order','Goods received','Supplier invoice','Settled'],seed:['Brake pads replenishment','Foam concentrate restock','Synthetic oil drum 200L','Iridium spark plug batch','HEPA cabin filters 40 pcs','Ceramic coating vials x12','Microfibre cloth crate','DOT-4 brake fluid cartons','Wiper blade assortment','OBD-II scanner cable kit']},
  'Supplier ledger':{about:'Review supplier invoices, outstanding balances and settlements.',item:'Supplier invoice',owner:'Supplier',value:'Amount (₹)',stages:['Outstanding','Part paid','Settled'],seed:['SUP-101 • Cauvery Motor','SUP-102 • Marudham Auto','SUP-103 • Apex OEM Spares','SUP-104 • Southern Lubes','SUP-105 • Precision Brakes','SUP-106 • Aura Chemicals','SUP-107 • Bharat Tyres','SUP-108 • VoltEV Parts','SUP-109 • Kovai Fasteners','SUP-110 • Deccan Glass']},
  Receivables:{about:'Track customer invoice balances and collections.',item:'Receivable',owner:'Customer',value:'Amount (₹)',stages:['Outstanding','Part paid','Collected'],seed:['INV-3005 • Arjun Narayanan','INV-3006 • Kavya Subramaniam','INV-3007 • Vikram Iyer','INV-3008 • Divya Ramesh','INV-3009 • Siddharth Menon','INV-3010 • Priya Natarajan','INV-3011 • Karthik Sundaram','INV-3012 • Meenakshi K.','INV-3013 • Rohan Deshmukh','INV-3014 • Anjali Nair']},
  Payables:{about:'Track vendor amounts due and simulated settlements.',item:'Payable',owner:'Supplier',value:'Amount (₹)',stages:['Outstanding','Part paid','Settled'],seed:['Auto parts supply • Dec','Oil & coolant batch','Detailing chemistry order','Hydraulic lift service AMC','Workshop power utility','Air compressor overhaul','Tyre balancer calibration','CCTV storage subscription','Staff uniform batch','Showroom glass cleaning']},
  Expenses:{about:'Log workshop and wash operating costs by branch.',item:'Expense description',owner:'Category',value:'Amount (₹)',stages:['Draft','Approved','Recorded'],seed:['Bay lift maintenance','Workshop electricity bill','Compressed air filters','RO water plant servicing','Customer lounge coffee','Floor epoxy recoating','Diagnostic software license','Waste oil disposal fee','Uniform laundry service','Security & CCTV upkeep']},
  'Cash & bank book':{about:'Record demo cash and bank entries. No bank feed is connected.',item:'Transaction',owner:'Account',value:'Amount (₹)',stages:['Recorded','Reconciled'],seed:['Opening cash float','UPI settlement • Batch A','Card POS settlement','Petty cash replenishment','Vendor NEFT • Cauvery','Cash deposit • HDFC','Customer advance • RO-1047','Refund reversal • CN-2998','Payroll reserve transfer','Insurance payout credit']},
  'Daily closing':{about:'Review, verify and close the end-of-day register.',item:'Closing reference',owner:'Cashier',value:'Counted amount (₹)',stages:['Open','Verified','Closed'],seed:['Chennai counter • Shift A','Chennai counter • Shift B','Coimbatore desk • Shift A','Madurai desk • Shift A','Wash kiosk • Morning','Wash kiosk • Evening','Express bay counter','Parts counter cash box','VIP detailing checkout','Weekend summary register']},
  'Insurer directory':{about:'Keep insurer contacts and claims desk references.',item:'Insurer',owner:'Claims desk',value:'Contact reference',stages:['Active','Inactive'],seed:['Aster Motor Cover','Cauvery General Cover','HDFC Ergo Motor','ICICI Lombard General','Bajaj Allianz Zero Dep','Tata AIG Auto Secure','Reliance General Motor','New India Assurance','United India Motor Desk','Royal Sundaram Shield']},
  Claims:{about:'Register claims, record surveyors, submit estimates and track settlement.',item:'Claim number / repair job',owner:'Insurer / surveyor',value:'Claimed amount (₹)',stages:['Registered','Estimate submitted','Survey scheduled','Approved','Supplementary claim','Settled'],seed:['CLM-801 • RO-1047','CLM-802 • RO-1046','CLM-803 • RO-1045','CLM-804 • RO-1044','CLM-805 • RO-1043','CLM-806 • RO-1042','CLM-807 • RO-1041','CLM-808 • RO-1040','CLM-809 • RO-1039','CLM-810 • RO-1038']},
  Attendance:{about:'Review and verify branch attendance.',item:'Employee',owner:'Shift',value:'Hours',stages:['Present','Absent','Verified'],seed:['Meera Raman','Siva Kumar','Nila Selvan','Farhan Ali','Kavin Raj','Ananya Raman','Arun Prakash','Deepak Verma','Lakshmi Narayanan','Karthik Raja']},
  Shifts:{about:'Plan roster coverage for workshop and wash operations.',item:'Shift name',owner:'Employee / team',value:'Hours',stages:['Draft','Scheduled','Complete'],seed:['Morning • Repair Bays','Afternoon • Repair Bays','Morning • Wash Tunnel','Evening • Wash Tunnel','Detailing Studio Shift','Parts Vault Inventory','Reception Desk • Early','Reception Desk • Late','QC & Road Test Team','Weekend Express Crew']},
  Leave:{about:'Track and approve time-off requests.',item:'Employee',owner:'Leave type',value:'Days',stages:['Requested','Approved','Declined'],seed:['Farhan Ali • Casual','Siva Kumar • Medical','Nila Selvan • Annual','Kavin Raj • Casual','Ananya Raman • Comp Off','Arun Prakash • Annual','Deepak Verma • Casual','Lakshmi N. • Medical','Karthik Raja • Annual','Meera Raman • Comp Off']},
  Overtime:{about:'Review reported extra hours before payroll preparation.',item:'Employee',owner:'Shift / job',value:'Hours',stages:['Reported','Approved','Processed'],seed:['Siva Kumar • RO-1048','Farhan Ali • RO-1047','Arun Prakash • RO-1046','Nila Selvan • WD-2035','Kavin Raj • RO-1045','Karthik Raja • RO-1044','Deepak Verma • Stock','Ananya Raman • Closing','Lakshmi N. • Audit','Meera Raman • Ops']},
  Incentives:{about:'Track team and individual incentive adjustments.',item:'Incentive',owner:'Employee',value:'Amount (₹)',stages:['Proposed','Approved','Processed'],seed:['Wash quality bonus','Zero-rework bay award','Ceramic upsell bonus','Fast turnaround prize','Parts audit accuracy','Advisor approval rate','EV safety certification','Customer NPS champion','On-time delivery streak','Monthly branch target']},
  Payroll:{about:'Prepare draft payroll and demo payslips. EPF/ESI rules are not calculated or certified.',item:'Payroll cycle / payslip',owner:'Employee / branch',value:'Draft amount (₹)',stages:['Draft','Reviewed','Payslip prepared'],seed:['Meera Raman • Dec','Siva Kumar • Dec','Nila Selvan • Dec','Farhan Ali • Dec','Kavin Raj • Dec','Ananya Raman • Dec','Arun Prakash • Dec','Deepak Verma • Dec','Lakshmi N. • Dec','Karthik Raja • Dec']},
  Targets:{about:'Track branch operating goals and review progress.',item:'Target',owner:'Owner',value:'Goal',stages:['Planned','In progress','Achieved'],seed:['Workshop labour recovery','Wash bay utilisation','Ceramic attach rate','Estimate approval speed','Zero-rework QC ratio','Parts stock availability','Average ticket value','Customer retention rate','Same-day delivery %','Daily close accuracy']},
  Tenants:{about:'Manage fictional platform tenants and their status.',item:'Tenant',owner:'Business owner',value:'Plan',stages:['Trial','Active','Suspended'],seed:['Atelier Automotive Chennai','Western Motor Works','Southern Luxe Detailing','Deccan EV Service Hub','Kovai Speed Garage','Madurai Care Centre','Metro Car Studio','Apex Fleet Care','Coastal Auto Clinic','Horizon Motors Service']},
  'Support tickets':{about:'Triage technical support tickets for demo tenants.',item:'Issue',owner:'Tenant',value:'Priority',stages:['Open','Investigating','Resolved'],seed:['Counter printer setup','Branch login assistance','ANPR camera calibration','QR receipt sizing tweak','Shift export formatting','Inventory SKU import','UPI QR label update','Bay timer sync check','Invoice GST split check','Mobile intake upload']},
  Notifications:{about:'Preview booking, approval, progress, ready, receipt, reminder and feedback messages. WhatsApp, SMS, email and payments: NOT CONNECTED – PROTOTYPE.',item:'Message',owner:'Recipient / channel',value:'Record reference',stages:['Draft','Simulated','Read'],seed:['Booking confirmed • WD-2036','Estimate approval • RO-1047','Service reminder • TN09CS4821','Vehicle ready • RO-1046','Payment receipt • INV-3004','Wash completed • WD-2035','Inspection photos • RO-1048','Insurance update • CLM-801','Feedback invite • RO-1044','Parts arrival • PO-201']},
}
const seedOwners=['Arjun Narayanan','Kavya Subramaniam','Vikram Iyer','Divya Ramesh','Siddharth Menon','Priya Natarajan','Karthik Sundaram','Meenakshi K.','Rohan Deshmukh','Anjali Nair']
const seedBranches=['BR-01','BR-02','BR-03']
const seedAmounts=['2650','4800','1850','7490','3200','12400','950','6100','8900','5400']
export const recordsSeed = Object.fromEntries(Object.entries(workspaces).map(([key,v],i)=>[key,(v.seed || []).map((title,j)=>({
  id:`D${i+10}-${j+101}`,
  title,
  branch:seedBranches[(i+j)%3],
  owner:key==='Claims'?`Aster Motor Cover / V. Rajan`:key==='Notifications'?`${seedOwners[j%10]} · WhatsApp`:key==='Attendance'||key==='Overtime'||key==='Leave'||key==='Payroll'?title.split(' • ')[0]:seedOwners[(i+j)%10],
  value:key==='Attendance'||key==='Overtime'||key==='Shifts'?'8 hrs':key==='Leave'?`${(j%3)+1} day(s)`:key==='Support tickets'?['High','Medium','Low'][j%3]:key==='Tenants'?['Enterprise','Pro','Growth'][j%3]:key==='Membership'?`${(j+1)*250} pts`:seedAmounts[(i+j)%10],
  status:v.stages[j%v.stages.length],
  notes:`Sample record ${j+1} for ${key}`,
  date:localDay(new Date(Date.now()-j*86400000)),
}))])) as Record<string,RecordRow[]>
