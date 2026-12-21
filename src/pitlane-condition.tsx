import DamageMap from './components/DamageMap'
import {useEffect,useRef,useState,type FormEvent} from 'react'
import {conditionViews,type ConditionPhase,type ConditionPhoto,type ConditionSnapshot,type ConditionView} from './pitlane'
import {Field,FormGrid,Icon,input,panel,primary,secondary,Select} from './pitlane-ui'

export const damageAreas=['Front bumper','Rear bumper','Left side','Right side','Wheels','Glass','Cabin']
const fuelLevels=['Empty / reserve','Quarter','Half','Three quarters','Full','Not checked']
const dateTime=(at:string)=>new Date(at).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})

export async function resize(file:File):Promise<string> {
 if(file.size>10*1024*1024)throw new Error('Images must be 10 MB or smaller.')
 if(!/^image\/(jpeg|png|webp|avif|heic|heif|gif|bmp)$/i.test(file.type)&&!(file.type===''&&/\.(jpe?g|png|webp|avif|heic|heif|gif|bmp)$/i.test(file.name)))throw new Error('Choose a supported photo, such as JPG, PNG or WebP.')
 const url=URL.createObjectURL(file)
 try {
  const img=new Image()
  img.src=url
  await img.decode().catch(()=>{throw new Error('This browser could not read that image. Try JPG or PNG.')})
  const ratio=Math.min(1,1440/Math.max(img.naturalWidth,img.naturalHeight))
  const canvas=document.createElement('canvas')
  canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio))
  canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio))
  const ctx=canvas.getContext('2d')
  if(!ctx)throw new Error('The photo preview could not be prepared.')
  ctx.drawImage(img,0,0,canvas.width,canvas.height)
  return canvas.toDataURL('image/webp',.84)
 } finally {URL.revokeObjectURL(url)}
}

function VehicleCamera({view,onPhoto,onClose,onNative}:{view:ConditionView;onPhoto:(src:string)=>void;onClose:()=>void;onNative:()=>void}) {
 const video=useRef<HTMLVideoElement>(null)
 const [status,setStatus]=useState<'opening'|'ready'|'unavailable'>('opening')
 const shutter=useRef<HTMLButtonElement>(null)
 const closeButton=useRef<HTMLButtonElement>(null)
 useEffect(()=>{
  let mounted=true
  let stream:MediaStream|undefined
  if(!navigator.mediaDevices?.getUserMedia){setStatus('unavailable');return}
  void navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:960}},audio:false}).then(result=>{
   if(!mounted){result.getTracks().forEach(track=>track.stop());return}
   stream=result
   if(video.current){video.current.srcObject=result;void video.current.play().catch(()=>{result.getTracks().forEach(track=>track.stop());if(mounted)setStatus('unavailable')})}
  }).catch(()=>{if(mounted)setStatus('unavailable')})
  return ()=>{mounted=false;stream?.getTracks().forEach(track=>track.stop())}
 },[])
 useEffect(()=>{if(status==='ready')shutter.current?.focus();else closeButton.current?.focus()},[status])
 const capture=()=>{
  const frame=video.current
  if(!frame?.videoWidth||!frame.videoHeight)return
  const scale=Math.min(1,1440/Math.max(frame.videoWidth,frame.videoHeight))
  const canvas=document.createElement('canvas')
  canvas.width=Math.round(frame.videoWidth*scale)
  canvas.height=Math.round(frame.videoHeight*scale)
  const ctx=canvas.getContext('2d')
  if(!ctx){setStatus('unavailable');return}
  ctx.drawImage(frame,0,0,canvas.width,canvas.height)
  onPhoto(canvas.toDataURL('image/webp',.84))
 }
 return <section aria-label="Vehicle camera" className="grid gap-2 rounded-lg border border-line bg-surface p-3">
  <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-extrabold">Camera · {view}</h4><button type="button" ref={closeButton} className={secondary} onClick={onClose}>Close camera</button></div>
  {status==='opening'&&<p role="status" className="text-muted">Allow camera access to see the vehicle preview.</p>}
  <video ref={video} muted playsInline onLoadedData={()=>setStatus('ready')} aria-label="Live vehicle camera preview" className={`max-h-64 w-full rounded-lg bg-[#101b24] object-contain ${status==='ready'?'block':'hidden'}`}/>
  {status==='unavailable'?<div className="grid gap-2 rounded-lg bg-amber-50 p-3 text-amber-900"><p role="status">The browser camera isn’t available here. Try the device’s camera picker, or upload an existing photo.</p><button type="button" className={`${secondary} w-fit`} onClick={onNative}>Open device camera picker</button></div>:<button type="button" ref={shutter} className={`${primary} w-fit`} disabled={status!=='ready'} onClick={capture}><Icon name="camera" size={18}/>Capture photo</button>}
 </section>
}

export function ConditionForm({phase,previous,odometer,reviewer,areas,onSave}:{phase:ConditionPhase;previous?:ConditionSnapshot;odometer:number;reviewer:string;areas:string[];onSave:(v:ConditionSnapshot)=>void}) {
 const [photos,setPhotos]=useState<ConditionPhoto[]>([])
 const [view,setView]=useState<ConditionView>('Front')
 const [tagged,setTagged]=useState(previous?.areas||areas)
 const [busy,setBusy]=useState(false)
 const [issue,setIssue]=useState('')
 const [verified,setVerified]=useState(false)
 const [notes,setNotes]=useState('')
 const [items,setItems]=useState(previous?.belongings||'')
 const [fuel,setFuel]=useState(previous?.fuel||'')
 const [camera,setCamera]=useState(false)
 const [photoNote,setPhotoNote]=useState('')
 const upload=useRef<HTMLInputElement>(null)
 const nativeCamera=useRef<HTMLInputElement>(null)
 const openCamera=useRef<HTMLButtonElement>(null)
 const stopCamera=()=>{setCamera(false);openCamera.current?.focus()}
 const handover=phase==='handover'
 const minimum=previous?.odometer||0
 const addPhotos=async (files:File[])=>{
  if(!files.length)return
  if(photos.length+files.length>8){setIssue('Add up to eight photos per condition record.');return}
  setIssue('');setBusy(true)
  const results=await Promise.allSettled(files.map(async (file,i)=>({id:`photo-${Date.now()}-${i}`,label:i===0?view:'Damage / detail' as ConditionView,src:await resize(file),sample:false})))
  const accepted=results.flatMap(r=>r.status==='fulfilled'?[r.value]:[])
  setPhotos(p=>[...p,...accepted]);setBusy(false)
  if(accepted.length)setPhotoNote(`${accepted.length} photo${accepted.length===1?'':'s'} added to this draft.`)
  const invalid=results.find(r=>r.status==='rejected')
  if(invalid)setIssue(String(invalid.reason instanceof Error?invalid.reason.message:'A photo could not be added.'))
 }

 const submit=(event:FormEvent<HTMLFormElement>)=>{
  event.preventDefault()
  if(busy)return
  const data=new FormData(event.currentTarget)
  const km=Number(data.get('odometer'))
  if(!photos.length){setIssue('Add at least one condition photo before saving.');return}
  if(!notes.trim()){setIssue('Describe the observed condition, even if no new damage was found.');return}
  if(km<minimum){setIssue(`Handover odometer cannot be lower than intake (${minimum.toLocaleString('en-IN')} km).`);return}
  onSave({at:new Date().toISOString(),by:reviewer,odometer:km,fuel:String(data.get('fuel')),keys:Number(data.get('keys')),notes:notes.trim(),belongings:items.trim(),photos,areas:tagged})
 }
 return <form className="grid gap-5" onSubmit={submit}>
  {handover&&previous&&<div className="rounded-lg border border-line bg-raised p-3"><p className="font-extrabold text-pit">Compare with intake · {previous.odometer.toLocaleString('en-IN')} km · {previous.keys} key(s)</p><p className="mt-1 wrap-break-word text-ink">{previous.notes}</p></div>}
  <FormGrid>
   <Field label="Odometer reading (km)"><input type="number" name="odometer" className={input} min={minimum} defaultValue={Math.max(odometer,minimum)} required/></Field>
   <Field label="Fuel level"><select className={input} name="fuel" value={fuel} onChange={e=>setFuel(e.target.value)} required><option value="" disabled>Select fuel level</option>{fuelLevels.map(f=><option key={f}>{f}</option>)}</select></Field>
   <Field label={handover?'Keys returned':'Keys received'}><input type="number" name="keys" className={input} min={0} max={10} defaultValue={previous?.keys??1} required/></Field>
   <Field label={handover?'Belongings returned / exceptions':'Belongings & accessories'}><input className={input} value={items} onChange={e=>setItems(e.target.value)} placeholder="E.g. spare wheel, mats, no loose items" maxLength={200}/></Field>
  </FormGrid>
  <Field label={handover?'Condition at handover and any differences':'Condition at intake and existing damage'}><textarea required className={`${input} min-h-24 py-2`} value={notes} onChange={e=>setNotes(e.target.value)} maxLength={800} placeholder={handover?'E.g. same front bumper scuff, documented at intake; no new visible marks.':'E.g. front bumper scuff, left side dent; photograph both areas.'}/></Field>
  <DamageMap areas={tagged} change={setTagged}/><fieldset className="grid gap-2"><legend className="mb-2 font-extrabold">{handover?'Areas with visible marks at handover':'Areas with pre-existing marks'}</legend><div className="flex flex-wrap gap-2">{damageAreas.map(a=><button key={a} type="button" aria-pressed={tagged.includes(a)} className={tagged.includes(a)?primary:secondary} onClick={()=>setTagged(t=>t.includes(a)?t.filter(x=>x!==a):[...t,a])}>{a}</button>)}</div></fieldset>
  <section className="grid gap-3 rounded-xl border border-line bg-page p-3 sm:p-4"><div><h3 className="text-base font-extrabold">Condition photographs</h3><p className="text-muted">At least one photo is required. For fuller coverage, take all four sides, cabin/odometer, and a close-up of any marks. Match the angle at handover.</p></div>
   <div className="flex flex-wrap gap-1.5">{conditionViews.map(v=><span key={v} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-extrabold ${photos.some(p=>p.label===v)?'bg-emerald-100 text-emerald-900':'border border-line bg-surface text-muted'}`}>{photos.some(p=>p.label===v)&&<Icon name="check" size={12}/>} {v}</span>)}</div>
   <Field label="View for the next photo"><Select options={[...conditionViews]} value={view} onChange={v=>setView(v as ConditionView)}/></Field>
   <div className="flex flex-wrap gap-2">
    <input ref={nativeCamera} aria-label="Take vehicle photo with device camera" type="file" accept="image/*" capture="environment" hidden onChange={e=>{const files=Array.from(e.target.files||[]);e.currentTarget.value='';void addPhotos(files)}}/>
    <input ref={upload} aria-label="Choose vehicle condition photos" type="file" accept="image/*" multiple hidden onChange={e=>{const files=Array.from(e.target.files||[]);e.currentTarget.value='';void addPhotos(files)}}/>
    <button ref={openCamera} type="button" className={primary} disabled={busy||photos.length===8} aria-expanded={camera} onClick={()=>{setIssue('');setCamera(true)}}><Icon name="camera" size={18}/>Take photo</button>
    <button type="button" className={secondary} disabled={busy||camera||photos.length===8} onClick={()=>upload.current?.click()}><Icon name="image" size={17}/>{busy?'Preparing photos…':'Upload photos'}</button>
   </div>
   {camera&&<VehicleCamera view={view} onClose={stopCamera} onNative={()=>{nativeCamera.current?.click();stopCamera()}} onPhoto={src=>{setPhotos(old=>old.length>=8?old:[...old,{id:`camera-${Date.now()}`,label:view,src,sample:false}]);setPhotoNote(`${view} photo captured. Review it below before saving.`);stopCamera()}}/>}
   <p role="status" className={photoNote?'text-pit font-bold':'sr-only'}>{photoNote}</p>
   {photos.length>0&&<div className="grid gap-2 sm:grid-cols-2">{photos.map((p,i)=><div key={p.id} className="grid min-w-0 gap-2 rounded-lg border border-line bg-surface p-2"><EvidenceImage photo={p}/><Field label={`Photo ${i+1} view`}><Select options={[...conditionViews]} value={p.label} onChange={v=>setPhotos(old=>old.map(x=>x.id===p.id?{...x,label:v as ConditionView}:x))}/></Field><button type="button" className={secondary} aria-label={`Remove photo ${i+1}`} onClick={()=>setPhotos(old=>old.filter(x=>x.id!==p.id))}>Remove photo</button></div>)}</div>}
   <p className="text-muted">Photos are saved with the work order. Include only relevant vehicle details.</p>
  </section>
  <label className="flex min-h-11 items-start gap-2 rounded-lg border border-line p-3 font-bold"><input className="mt-1 accent-pit" type="checkbox" required checked={verified} onChange={e=>setVerified(e.target.checked)}/>{handover?'I checked the recorded differences, photos and items returned.':'I checked the vehicle details, notes and photos against the condition at drop-off.'}</label>
  {issue&&<p role="alert" className="rounded-lg bg-rose-50 p-3 font-bold text-rose-900">{issue}</p>}
  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4"><p className="text-muted">Recorded by {reviewer}. Saved records are read-only.</p><button className={primary} disabled={busy||camera} type="submit"><Icon name="check" size={17}/>{handover?'Save handover condition':'Save intake condition'}</button></div>
 </form>
}

function EvidenceImage({photo}:{photo:ConditionPhoto}) {
 return <div className="relative grid min-h-20 overflow-hidden rounded-md bg-page"><span aria-hidden="true" className="absolute inset-0 grid place-items-center gap-1 text-muted"><Icon name="image" size={24}/><span className="sr-only">Photo unavailable</span></span><img src={photo.src} alt={`${photo.sample?'Demo image · ':''}${photo.label} condition view`} className="relative h-32 w-full object-cover sm:h-40" onError={e=>e.currentTarget.hidden=true}/>{photo.sample&&<span className="absolute bottom-1.5 left-1.5 rounded bg-[#12232e] px-2 py-1 text-xs font-extrabold text-white">DEMO PHOTO</span>}</div>
}
function EvidenceColumn({phase,record,onPreview,onCapture}:{phase:ConditionPhase;record?:ConditionSnapshot;onPreview:(photo:ConditionPhoto)=>void;onCapture?:()=>void}) {
 const intake=phase==='intake'
 return <section className="grid min-w-0 content-start gap-3 rounded-lg border border-line p-3 sm:p-4">
  <div className="flex flex-wrap items-start justify-between gap-2"><div className="flex items-center gap-2"><span className={`grid size-9 shrink-0 place-items-center rounded-lg ${intake?'bg-[#e8f1ff] text-[#315ba2]':'bg-[#daf3ec] text-pit'}`}><Icon name={intake?'car':'check'} size={18}/></span><h3 className="text-base font-extrabold">{intake?'01 · Intake':'02 · Handover'}</h3></div><span className={`rounded-full px-2.5 py-1 text-xs font-extrabold ${record?'bg-[#e6f7ef] text-emerald-900':'bg-amber-50 text-amber-900'}`}>{record?'Recorded':'Awaiting photos'}</span></div>
  {record?<><p className="text-muted">{dateTime(record.at)} · {record.by}</p><div className="grid grid-cols-3 gap-2 rounded-md bg-page p-2.5">{[['Odometer',`${record.odometer.toLocaleString('en-IN')} km`],['Fuel',record.fuel],['Keys',record.keys]].map(([k,v])=><div key={k}><p className="text-muted">{k}</p><strong>{v}</strong></div>)}</div>
  <p className="wrap-break-word"><strong>Condition:</strong> {record.notes}</p><p className="wrap-break-word"><strong>Belongings:</strong> {record.belongings||'None recorded'}</p><p><strong>Marked areas:</strong> {record.areas.join(', ')||'None noted'}</p>
  <div className="grid grid-cols-2 gap-2">{record.photos.map(p=><button key={p.id} onClick={()=>onPreview(p)} className="min-w-0 rounded-lg border border-line p-1 text-left hover:border-pit"><EvidenceImage photo={p}/><span className="block px-1 py-1.5 font-extrabold text-pit">{p.label}</span></button>)}</div></>:<p className="rounded-md bg-page p-3 text-muted">{intake?'Record existing marks, odometer, keys and belongings before starting work.':'After QC, photograph the same views and note changes before releasing the vehicle.'}</p>}
  {!record&&onCapture&&<button className={`${primary} w-fit`} onClick={onCapture}><Icon name="image" size={16}/>{intake?'Capture intake condition':'Capture handover condition'}</button>}
 </section>
}
export function ConditionReport({intake,handover,prior,receipt,registration,vin,onPreview,onIntake,onHandover,onAcknowledge}:{intake?:ConditionSnapshot;handover?:ConditionSnapshot;prior?:ConditionSnapshot[];receipt?:{at:string;by:string;method:string};registration:string;vin?:string;onPreview:(p:ConditionPhoto)=>void;onIntake?:()=>void;onHandover?:()=>void;onAcknowledge?:()=>void}) {
 return <section id="vehicle-condition" className={`${panel} grid scroll-mt-4 gap-4 p-4 sm:p-5`} aria-labelledby="condition-title">
  <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="mb-1 text-xs font-extrabold tracking-[.14em] text-pit uppercase">Job card · vehicle custody</p><h2 id="condition-title" className="text-xl font-extrabold">Before & after condition record</h2><p className="mt-1 text-muted">{registration}{vin&&` · VIN ${vin}`}</p></div><span className="rounded-md bg-page px-2.5 py-1 text-xs font-extrabold text-muted">DEMO DATA – NOT LIVE</span></div>
  <div className="grid gap-3 xl:grid-cols-2"><EvidenceColumn phase="intake" record={intake} onPreview={onPreview} onCapture={onIntake}/><EvidenceColumn phase="handover" record={handover} onPreview={onPreview} onCapture={onHandover}/></div>
  {handover&&intake&&<div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-raised p-3"><div><h3 className="font-extrabold">Handover review</h3><p className="text-muted">{(handover.odometer-intake.odometer).toLocaleString('en-IN')} km since intake · {intake.keys} received / {handover.keys} returned.</p><p className="text-muted">{receipt?`${receipt.method} · ${receipt.by} · ${dateTime(receipt.at)}`:'Acknowledgement not recorded yet.'}</p></div>{!receipt&&onAcknowledge&&<button className={secondary} onClick={onAcknowledge}>Record acknowledgement</button>}</div>}
  {prior&&prior.length>0&&<details className="rounded-lg border border-line p-2"><summary className="flex min-h-11 cursor-pointer items-center px-2 font-extrabold">Earlier handover records ({prior.length})</summary><div className="grid gap-2">{prior.map(r=><EvidenceColumn key={r.at} phase="handover" record={r} onPreview={onPreview}/>)}</div></details>}
 </section>
}
