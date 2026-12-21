import * as THREE from 'three'
import { AvatarAnimator, clipSkeletonFor, clipSetUrl, loadAvatar, loadClipSet } from 'rocketbox-threejs'
import type { TwinBay } from './GarageDigitalTwin'

const base = import.meta.env.BASE_URL + 'models/humans/'
type Station = [string, string, number, number, number, number?, number?]

// Paths consist of two straight aisles joined by semicircles. The same clock drives
// footfalls and distance, including on turns and after a paused or dropped frame.
function patrol(root: THREE.Object3D, distance: number, halfLength: number) {
  const radius = 0.72
  const line = 2 * halfLength
  const arc = Math.PI * radius
  const d = distance % (2 * (line + arc))
  const returning = d >= line + arc
  const side = returning ? -1 : 1
  const s = returning ? d - line - arc : d
  const angle = Math.max(0, s - line) / radius
  root.position.x = side * (Math.min(s, line) - halfLength + radius * Math.sin(angle))
  root.position.z = side * radius * Math.cos(angle)
  root.rotation.y = (side * Math.PI) / 2 + angle
}

export default function garageCrew(parent: THREE.Group, bays: TwinBay[],shade: THREE.Material) {
  const stations: Station[] = [
    ['Business_Female_01','talk',-23,5.2,0],
    ['Male_Adult_08','listen',-23,7.35,Math.PI],
    ['Female_Adult_08','sit_chair_idle',-24.53,-2,Math.PI/2,0.115],
    ['Business_Male_06','sit_table_idle',-25.4,-12.22,0,3.52],
    ['Business_Female_01','sit_table_idle',-21.2,-12.22,0,3.52],
    ['Construction_Male_08','walk',0,-11,0,0.05,7],
    ['Construction_Male_02','stroll',1,5.1,0,0.05,9],
    ['Male_Adult_09','idle_look_around',20.14,7.1,Math.PI/2,0.085],
    ['Construction_Male_03','idle_breathe',21.3,-7.11,Math.PI/2,0.09],
    ['Business_Male_06','idle',34,4.7,Math.PI/2],
    ['Male_Adult_08','idle_look_around',-15,8,Math.PI/2],
  ]
  bays.forEach((bay, i) => {
    if (!bay.currentJob) return
    stations.push([i%2 ? 'Construction_Male_02':'Construction_Male_03',
      i%2 ? 'idle_look_around' : 'work_table', bay.position.x + (i%2 ? -1.32 : 1.52),
      bay.position.z + (i%2 ? -1.12 : 2.03), i%2 ? Math.PI/2 : Math.PI])
  })

  const templates = new Map<string, ReturnType<typeof loadAvatar>>()
  const frames: ((dt:number)=>void)[] = []
  const cleanups: (()=>void)[] = []
  let disposed = false
  const ready = Promise.allSettled(stations.map(async ([id, motion, x, z, heading, y=0.06, path], i) => {
    if (!templates.has(id)) templates.set(id, loadAvatar(base + id + '.mid.glb'))
    const template = await templates.get(id)!
    if (disposed) return
    const clips = await loadClipSet(clipSetUrl(clipSkeletonFor(template) || 'male', base))
    if (disposed) return
    const actor = template.clone()
    const clip = clips.clipFor(motion, actor)!
    const anim = new AvatarAnimator(actor, { inPlace: true })
    const pace = 0.91 + (i%4)*0.04
    const action = anim.play(clip, { loop: true, fade: 0, timeScale: pace })
    action.time = (0.37*i) % clip.duration
    anim.update(0)
    const anchor = new THREE.Group()
    anchor.position.set(x,y,z)
    anchor.rotation.y = heading
    actor.scene.traverse(obj => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true
        obj.receiveShadow = true
      }
    })
    const shadow=new THREE.Mesh(new THREE.PlaneGeometry(0.93,0.76),shade)
    shadow.rotation.x=-Math.PI/2
    shadow.position.y=0.009
    anchor.add(actor.scene,shadow)
    parent.add(anchor)
    const speed = (clips.info(motion)?.speed || 1.25) * clips.scaleFor(template) * pace
    let distance = i*2.4
    frames.push(dt => {
      anim.update(dt)
      if (path) {
        patrol(actor.scene, distance += speed*dt, path)
        shadow.position.set(actor.scene.position.x,0.01,actor.scene.position.z)
      }
    })
    cleanups.push(() => {
      shadow.geometry.dispose()
      anim.dispose()
      actor.dispose()
      anchor.removeFromParent()
    })
  })).then(results => {
    for (const t of templates.values()) void t.then(a=>a.dispose(),()=>{})
    return results.every(r => r.status === 'fulfilled')
  })
  return { ready, update(dt:number) { if (parent.visible) frames.forEach(fn=>fn(dt)) },
    dispose() { disposed = true; cleanups.forEach(fn=>fn()) } }
}
