import {useEffect,useRef,useState} from 'react'
import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {DRACOLoader,DRACO_GLTF_CONFIG} from 'three/addons/loaders/DRACOLoader.js'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'

export default function DamageMap({areas,change}:{areas:string[];change:(areas:string[])=>void}){
 const ref=useRef<HTMLDivElement>(null)
 const current=useRef({areas,change});current.current={areas,change}
 const [status,set]=useState('Loading vehicle…')
 const refresh=useRef(()=>{})
 useEffect(()=>refresh.current(),[areas])
 useEffect(()=>{
  const el=ref.current!
  let renderer:T.WebGLRenderer
  try{renderer=new T.WebGLRenderer({antialias:true})}catch{set('3D unavailable. Select damage areas below.');return}
  const canvas=renderer.domElement
  el.appendChild(canvas)
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(38,1,.05,80)
  camera.position.set(4,2.8,5.4)
  const controls=new OrbitControls(camera,canvas)
  controls.enablePan=false;controls.minDistance=2;controls.maxDistance=12;controls.maxPolarAngle=1.66
  scene.background=new T.Color(0x202e3d)
  const pm=new T.PMREMGenerator(renderer),room=new RoomEnvironment(),env=pm.fromScene(room)
  scene.environment=env.texture;room.dispose()
  scene.add(new T.HemisphereLight(0xffffff,0x777888,1.4))
  const render=()=>renderer.render(scene,camera)
  const resize=new ResizeObserver(()=>{camera.aspect=el.clientWidth/260;camera.updateProjectionMatrix();renderer.setSize(el.clientWidth,260);render()})
  resize.observe(el);controls.addEventListener('change',render)
  const pins=new T.Group(),sphere=new T.SphereGeometry(.065),red=new T.MeshBasicMaterial({color:0xff531e})
  scene.add(pins)
  refresh.current=()=>{
   pins.clear()
   current.current.areas.filter(a=>a.startsWith('Mark ')).forEach(a=>{
    const mesh=new T.Mesh(sphere,red)
    mesh.position.fromArray(a.slice(5).split(',').map(Number))
    pins.add(mesh)
   })
   render()
  }
  const draco=new DRACOLoader().setDecoderPath(DRACO_GLTF_CONFIG)
  let disposed=false,model:T.Object3D|undefined
  const free=(obj:T.Object3D)=>obj.traverse(n=>{if(n instanceof T.Mesh){n.geometry.dispose();[n.material].flat().forEach(m=>m.dispose())}})
  new GLTFLoader().setDRACOLoader(draco).load('/models/garage-coupe.glb',g=>{
   if(disposed){free(g.scene);return}
   model=g.scene
   const bounds=new T.Box3().setFromObject(model)
   const size=bounds.getSize(new T.Vector3())
   model.scale.multiplyScalar(4.5/Math.max(size.x,size.z))
   model.position.sub(new T.Box3().setFromObject(model).getCenter(new T.Vector3()))
   scene.add(model);set('Drag to orbit, scroll or pinch to zoom. Tap a panel to mark it or tap a pin to remove it.');render()
  },undefined,()=>set('Vehicle unavailable. Select areas below.'))
  let x=0,y=0
  canvas.onpointerdown=e=>{x=e.clientX;y=e.clientY}
  canvas.onpointerup=e=>{
   if(!model||Math.hypot(e.clientX-x,e.clientY-y)>5)return
   const b=canvas.getBoundingClientRect(),ray=new T.Raycaster()
   ray.setFromCamera(new T.Vector2(2*(e.clientX-b.left)/b.width-1,1-2*(e.clientY-b.top)/b.height),camera)
   const hit=ray.intersectObjects([pins,model],true)[0]
   if(!hit)return
   const pos=hit.object.parent===pins?hit.object.position:hit.point
   const tag='Mark '+pos.toArray().map(v=>v.toFixed(3)).join(',')
   const {areas,change}=current.current
   change(areas.includes(tag)?areas.filter(t=>t!==tag):[...areas,tag])
  }
  return ()=>{disposed=true;refresh.current=()=>{};controls.dispose();resize.disconnect();draco.dispose();if(model)free(model);sphere.dispose();red.dispose();env.dispose();pm.dispose();renderer.dispose();canvas.remove()}
 },[])
 return <div className="min-w-0"><div ref={ref} className="h-[260px] w-full overflow-hidden rounded-lg"/><p className="my-2 text-xs text-muted">{status} · {areas.filter(a=>a.startsWith('Mark ')).length} marks</p></div>
}
