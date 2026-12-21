import {useEffect,useRef,useState} from 'react'
import {getAuthToken} from '../api/client'
import {input,secondary,primary} from '../pitlane-ui'
type Camera={id:string;name:string;zone:string;streamUrl:string;protocol:string}
export function CameraPlayer({cam}:{cam:Camera}){
 const ref=useRef<HTMLVideoElement>(null)
 const [state,status]=useState('Connecting')
 const [attempt,retry]=useState(0)
 useEffect(()=>{
  const v=ref.current!
  let dispose=()=>{},cancelled=false
  status('Connecting')
  const stream=cam.streamUrl
  const failed=()=>status('Disconnected')
  const timeout=setTimeout(()=>{if(!v.currentTime)failed()},16000)
  if(cam.protocol==='SIMULATED'||!stream)status('No stream configured')
  else if(/^rtsp:/i.test(stream))status('HLS gateway required')
  else if(!v.canPlayType('application/vnd.apple.mpegurl')&&(/\.m3u8/i.test(stream)||cam.protocol==='HLS')){
   void import('hls.js').then(({default:Hls})=>{
    if(cancelled)return
    if(!Hls.isSupported())return failed()
    const hls=new Hls({lowLatencyMode:true,maxBufferLength:10})
    dispose=()=>hls.destroy()
    hls.on(Hls.Events.ERROR,(_,data)=>{if(data.fatal)failed()})
    hls.loadSource(stream);hls.attachMedia(v)
   }).catch(failed)
  }else v.src=stream
  return ()=>{cancelled=true;clearTimeout(timeout);dispose();v.removeAttribute('src');v.load()}
 },[cam.streamUrl,cam.protocol,attempt])
 return <div className="relative"><video className="aspect-video w-full rounded bg-slate-950" muted autoPlay playsInline controls ref={ref} onPlaying={()=>status('Playing')} onPause={()=>status('Paused')} onWaiting={()=>status('Buffering')} onError={()=>status('Disconnected')}/>
 <div className="flex justify-between p-2 text-xs"><span>{state}</span><button type="button" onClick={()=>retry(a=>a+1)}>Reconnect</button></div></div>
}

export default function CameraWall({cameras,branch,admin,select,reload}:{cameras:Camera[];branch:string;admin:boolean;select:(id:string)=>void;reload:()=>void}){
 const [message,set]=useState('')
 const feeds=cameras.filter(c=>c.protocol!=='SIMULATED'&&c.streamUrl)
 return <section className="grid gap-3">
 <h3 className="font-bold">Camera wall · {feeds.length} configured</h3>
 {!feeds.length&&<p>No live streams connected to this branch.</p>}
 {admin&&<details><summary className="cursor-pointer">Connect camera</summary>
 <form className="my-2 grid gap-2 sm:grid-cols-2" onSubmit={async e=>{
  e.preventDefault();const form=e.currentTarget,d=new FormData(form)
  const url=new URL(String(d.get('url')))
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return set('Use a browser-accessible stream without embedded credentials.')
  try{
   const response=await fetch('/api/cctv/cameras',{method:'POST',headers:{Authorization:'Bearer '+getAuthToken(),'Content-Type':'application/json'},body:JSON.stringify({branch_id:branch,name:d.get('name'),zone:d.get('zone'),protocol:'HLS',stream_url:url.href,pos_x:feeds.length*2-6,pos_y:4,pos_z:4})})
   if(!response.ok)throw Error()
   form.reset();set('Camera saved. Checking stream.');reload()
  }catch{set('Could not register camera. Check branch and camera permissions.')}
 }}>
 <input name="name" placeholder="Camera name" required className={input}/><input name="zone" placeholder="Zone" required className={input}/>
 <input name="url" type="url" required placeholder="HLS stream URL (.m3u8)" className={input}/><button className={primary}>Connect HLS feed</button>
 </form>{message}</details>}
 <div className="grid gap-3 md:grid-cols-2">{feeds.map(c=><article key={c.id}><button className={secondary} onClick={()=>select(c.id)}>{c.name} · {c.zone}</button><CameraPlayer cam={c}/></article>)}</div>
 </section>
}
