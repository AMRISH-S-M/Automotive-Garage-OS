import CameraWall,{CameraPlayer} from './CameraWall'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { DRACOLoader, DRACO_GLTF_CONFIG } from 'three/addons/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'
import {
  fetchCameraEvents,
  fetchDigitalTwin,
  fetchDigitalTwinFleet,
  getAuthToken,
  reviewAnprEvent,
  triggerAnprEvent,
} from '../api/client'
import type { Branch, Job, Vehicle } from '../pitlane'
import { Icon, panel, primary, secondary, Status } from '../pitlane-ui'
import garageCrew from './garageCrew'
import QrCodeCard from './QrCodeCard'
import LiveCameraFeed from './LiveCameraFeed'

export interface TwinBay {
  id: string
  name: string
  category: string
  status: string
  liftRaised?: boolean
  position: { x: number; z: number }
  currentJob: {
    id: string
    vehicle: string
    reg: string
    tech: string
    status: string
    service?: string
  } | null
}

export interface TwinCamera {
  id: string
  name: string
  zone: string
  protocol: string
  streamUrl: string
  status: string
  position: { x: number; y: number; z: number }
  eventCount: number
}

export interface TwinWashItem {
  id: string
  customerName: string
  vehicleName?: string
  vehicleReg: string
  slotTime?: string
  staff?: string
  status: string
}

export interface ReplayEvent {
  source: string
  id: string
  label: string
  status: string
  refId: string
  timestamp: string
}

export interface TwinPayload {
  branch: {
    id: string
    name: string
    city: string
    manager?: string
    repairBays: number
    washBays: number
  }
  bays: TwinBay[]
  washQueue: TwinWashItem[]
  inventorySummary: {
    totalSkus: number
    lowStockCount: number
    items?: { id: string; name: string; stock: number; reorder: number; category?: string }[]
  }
  staffOnFloor?: { id: string; name: string; role: string }[]
  cameras: TwinCamera[]
  replayEvents: ReplayEvent[]
}

export interface FleetBranchSummary {
  id: string
  name: string
  city: string
  repairBays: number
  washBays: number
  occupiedBays: number
  totalBays: number
  activeWashes: number
  camerasOnline: number
}

const views = {
  showroom: ['Showroom', [11,9.3,55], [3,2.5,5], 'zone-showroom.jpg', 'Main entrance and drive-in service lanes.', 'Dashboard'],
  parking: ['Parking & gate', [-19,3.8,25], [-13,1.3,15.5], 'intake-rear.jpg', 'Vehicle arrival and number plate check.', 'Control Tower'],
  reception: ['Reception', [-20.8,1.75,8.9], [-23,1.27,5.7], 'zone-reception.jpg', 'Check in with a service advisor.', 'Customers'],
  lounge: ['Lounge', [-20.1,1.7,0.4], [-24,1,-2.5], 'zone-lounge.jpg', 'Customer seating and waiting area.', 'Customers'],
  inspection: ['Inspection', [-10.6,1.9,11.72], [-13.45,1.1,8], 'intake-front-scuff.jpg', 'Record the condition of each arriving car.', 'Workshop'],
  bays: ['Service bays', [-6,3.8,10.6], [0,1.64,-1.7], 'zone-inspection.jpg', 'Select any lift to inspect its job or change its height.', 'Workshop'],
  mechanic: ['Workbench', [-10.25,1.73,2.22], [-11.78,1.26,-0.26], 'zone-inspection.jpg', 'Tool drawers, diagnostics and the first service lift.', 'Workshop'],
  wheels: ['Tyres & brakes', [-12.1,1.42,-6.38], [-14.24,1,-9.25], 'part-brakes.jpg', 'Wheel balancing, alloy rims and brake inspection.', 'Inventory'],
  compressor: ['Air supply', [13,1.8,-10.6], [15.6,1,-13.7], 'zone-warehouse.jpg', 'Pneumatic tools and compressed air supply.', 'Workshop'],
  parts: ['Parts & warehouse', [4.4,1.78,-7.7], [-0.8,1.68,-13.7], 'zone-parts-store.jpg', 'Stock racks and the parts collection aisle.', 'Inventory'],
  office: ['Office & finance', [-23.05,5.53,-8.47], [-24.62,4.55,-11.85], 'zone-reception.jpg', 'Mezzanine office and billing desks.', 'Billing & Finance'],
  wash: ['Wash tunnel', [20.9,1.88,11.5], [23.2,1.46,4.7], 'zone-inspection.jpg', 'Spray gantry and wash lane.', 'Car Wash & Detailing'],
  detailing: ['Detailing', [19.6,2.14,-2.83], [23.1,1.56,-7.7], 'zone-inspection.jpg', 'Paint correction and final polish under inspection lights.', 'Car Wash & Detailing'],
  delivery: ['Handover', [31.8,2.18,11.1], [35.5,1.62,4], 'intake-rear.jpg', 'Final check and customer collection under the east canopy.', 'Workshop'],
  cctv: ['CCTV', [8,5.9,10], [0,0.4,-1], 'zone-warehouse.jpg', 'Camera coverage across the service floor.', 'Control Tower'],
  cutaway: ['Aerial view', [12,51,43], [4,0,2], 'zone-showroom.jpg', 'Full site including the forecourt and handover pavilion.'],
  walkthrough: ['Free walk', [0,1.72,9.1], [0,1.55,-1], 'zone-showroom.jpg', 'Drag to look around, use arrows to walk and scroll to zoom.'],
} as const

type CameraPreset = keyof typeof views
const ZONE_WALKTHROUGH = (Object.keys(views) as CameraPreset[]).map(id=>{
  const [label,cam,target,file,summary,route] = views[id]
  return { id,label,cam,target,photo:'/images/'+file,summary,route }
})
const tour = ZONE_WALKTHROUGH.filter(z=>z.id !== 'walkthrough')

type ZoneFocus = 'reception' | 'wash' | 'detailing' | 'parts' | 'office' | 'inspection' | 'parking' | null

const BAY_PAINTS = [0x1e40af, 0xa6101e, 0xcbd5e1, 0x0f172a, 0x0f766e, 0xb45309]

const BRANCH_META: Record<
  string,
  { name: string; city: string; manager: string; repairBays: number; washBays: number }
> = {
  'BR-01': { name: 'Chennai Central', city: 'Chennai', manager: 'Meera Raman', repairBays: 6, washBays: 4 },
  'BR-02': { name: 'Coimbatore West', city: 'Coimbatore', manager: 'Kavin Raj', repairBays: 4, washBays: 3 },
  'BR-03': { name: 'Madurai South', city: 'Madurai', manager: 'Nila Selvan', repairBays: 4, washBays: 2 },
}

function buildFallbackScene(
  branchId: string,
  branches?: Branch[],
  jobs?: Job[],
  vehicles?: Vehicle[],
  parts?: { id: string; name: string; branch: string; stock: number; min: number; reserved: number }[],
): TwinPayload {
  const bInfo = branches?.find((b) => b.id === branchId)
  const meta = BRANCH_META[branchId] || {
    name: bInfo?.name || 'Chennai Central',
    city: bInfo?.area || 'Chennai',
    manager: bInfo?.manager || 'Branch Lead',
    repairBays: bInfo?.bays || 6,
    washBays: bInfo?.wash || 3,
  }
  const bayCount = bInfo?.bays || meta.repairBays
  const categories = [
    'General Repair Lift',
    'Diagnostics & ECU',
    'Wheel & Brake',
    'Heavy Drivetrain Lift',
    'EV High-Voltage',
    'Express Pit',
  ]
  const branchJobs = (jobs || []).filter(
    (j) => j.branch === branchId && j.div === 'repair' && !['Completed', 'Cancelled', 'No-show','Ready for Delivery'].includes(j.status),
  )

  const defaultSamples: { id: string; vehicle: string; reg: string; tech: string; status: string }[] =
    branchId === 'BR-01'
      ? [
          { id: 'RO-1048', vehicle: 'Hyundai Creta SX', reg: 'TN 09 CK 4821', tech: 'Siva Kumar', status: 'Work in Progress' },
          { id: 'RO-1047', vehicle: 'Honda City VX', reg: 'TN 07 DK 2198', tech: 'Farhan Ali', status: 'Estimate Pending' },
          { id: 'RO-1046', vehicle: 'BMW 330Li', reg: 'TN 09 DL 9091', tech: 'Siva Kumar', status: 'QC' },
          { id: 'RO-1050', vehicle: 'Tata Nexon EV', reg: 'TN 01 AB 7710', tech: 'Arun Prakash', status: 'Work in Progress' },
        ]
      : branchId === 'BR-02'
        ? [{ id: 'RO-1045', vehicle: 'Maruti Swift ZXI', reg: 'TN 38 DA 7512', tech: 'Kavin Raj', status: 'Inspection' }]
        : [{ id: 'RO-1049', vehicle: 'Mahindra XUV700', reg: 'TN 58 GH 6543', tech: 'Karthik Raja', status: 'In Progress' }]

  const bays: TwinBay[] = Array.from({ length: bayCount }, (_, idx) => {
    const codeNum = String(idx + 1).padStart(2, '0')
    const bayId = branchId === 'BR-01' ? `BAY-${codeNum}` : `${branchId.slice(-2)}-${codeNum}`
    const matchedJob = branchJobs.find((j) => j.bay === 'Bay '+codeNum && j.status!=='Scheduled')
    let currentJob: TwinBay['currentJob'] = null

    if (matchedJob) {
      const veh = vehicles?.find((v) => v.id === matchedJob.vehicle)
      currentJob = {
        id: matchedJob.id,
        vehicle: veh ? `${veh.make} ${veh.model}` : matchedJob.vehicle,
        reg: veh?.reg || matchedJob.vehicle,
        tech: matchedJob.tech || 'Siva Kumar',
        status: matchedJob.status,
        service: matchedJob.title,
      }
    } else if (!jobs && idx < defaultSamples.length) {
      currentJob = defaultSamples[idx]
    }

    const startX = -13.0
    const xPos = startX + (idx % 6) * 5.0

    return {
      id: bayId,
      name: `Bay ${codeNum} · ${categories[idx % categories.length].split(' ')[0]}`,
      category: categories[idx % categories.length],
      status: currentJob ? 'Occupied' : 'Available',
      liftRaised: Boolean(currentJob && ['Work in Progress', 'In Progress', 'QC'].includes(currentJob.status)),
      position: { x: xPos, z: -2 - 20*Math.floor(idx/6) },
      currentJob,
    }
  })

  const branchWash = (jobs || []).filter(
    (j) => j.branch === branchId && j.div === 'wash' && !['Completed', 'Cancelled', 'No-show'].includes(j.status),
  )
  const branchParts = (parts || []).filter((p) => p.branch === branchId)

  return {
    branch: {
      id: branchId,
      name: bInfo?.name || meta.name,
      city: meta.city,
      manager: meta.manager,
      repairBays: bayCount,
      washBays: bInfo?.wash || meta.washBays,
    },
    bays,
    washQueue: branchWash.length
      ? branchWash.map((w) => {
          const v = vehicles?.find((x) => x.id === w.vehicle)
          return {
            id: w.id,
            customerName: w.title,
            vehicleName: v ? `${v.make} ${v.model}` : 'Booked Vehicle',
            vehicleReg: v?.reg || w.vehicle,
            slotTime: w.slot || 'Live',
            staff: w.tech || 'Nila Selvan',
            status: w.status,
          }
        })
      : [
          {
            id: 'WD-2036',
            customerName: '9H Ceramic & Snow Foam Detail',
            vehicleName: 'BMW 3 Series',
            vehicleReg: 'TN 09 DL 9091',
            slotTime: '11:00',
            staff: 'Nila Selvan',
            status: 'Washing',
          },
        ],
    inventorySummary: {
      totalSkus: branchParts.length || 14,
      lowStockCount: branchParts.length ? branchParts.filter((p) => p.stock - p.reserved <= p.min).length : 2,
      items: branchParts.length
        ? branchParts.slice(0, 6).map((p) => ({ id: p.id, name: p.name, stock: p.stock, reorder: p.min }))
        : [
            { id: 'PT-101', name: 'Synthetic Engine Oil 5W-30', stock: 18, reorder: 6 },
            { id: 'PT-102', name: 'Front Brake Pad Set (OEM)', stock: 3, reorder: 5 },
            { id: 'PT-104', name: 'pH-Neutral Snow Foam (5L)', stock: 4, reorder: 6 },
          ],
    },
    staffOnFloor: [
      { id: 'EM-01', name: 'Meera Raman', role: 'Branch Manager' },
      { id: 'EM-02', name: 'Siva Kumar', role: 'Senior Tech' },
      { id: 'EM-03', name: 'Nila Selvan', role: 'Detailing Specialist' },
      { id: 'EM-04', name: 'Farhan Ali', role: 'Diagnostics Tech' },
    ],
    cameras: [
      {
        id: `${branchId}-CAM-01`,
        name: 'Front Glass Showroom & ANPR',
        zone: 'Entrance',
        protocol: 'SIMULATED',
        streamUrl: `/hls/${branchId.toLowerCase()}-entrance/index.m3u8`,
        status: 'Simulated',
        position: { x: -16.5, y: 4.5, z: 10.6 },
        eventCount: 4,
      },
      {
        id: `${branchId}-CAM-02`,
        name: 'Hydraulic Service Bay Row',
        zone: 'Repair Bay',
        protocol: 'SIMULATED',
        streamUrl: `/hls/${branchId.toLowerCase()}-repair/index.m3u8`,
        status: 'Simulated',
        position: { x: 0.0, y: 5.5, z: -4.2 },
        eventCount: 3,
      },
      {
        id: `${branchId}-CAM-03`,
        name: 'Wash Tunnel & Ceramic Studio',
        zone: 'Wash Bay',
        protocol: 'SIMULATED',
        streamUrl: `/hls/${branchId.toLowerCase()}-wash/index.m3u8`,
        status: 'Simulated',
        position: { x: 16.5, y: 5.1, z: 2.2 },
        eventCount: 2,
      },
      {
        id: `${branchId}-CAM-04`,
        name: 'Reception & Customer Lounge',
        zone: 'Reception',
        protocol: 'SIMULATED',
        streamUrl: `/hls/${branchId.toLowerCase()}-lounge/index.m3u8`,
        status: 'Simulated',
        position: { x: -18.5, y: 4.4, z: -3.5 },
        eventCount: 1,
      },
      {
        id: `${branchId}-CAM-05`,
        name: 'Parts Store & Warehouse Racks',
        zone: 'Parts Vault',
        protocol: 'SIMULATED',
        streamUrl: `/hls/${branchId.toLowerCase()}-parts/index.m3u8`,
        status: 'Simulated',
        position: { x: 3.5, y: 5.0, z: -11.5 },
        eventCount: 2,
      },
    ],
    replayEvents: [
      {
        source: 'cctv',
        id: 'evt-gate-in',
        label: 'ANPR_DETECTED (TN 09 CK 4821) -> Front Gate Open',
        status: 'Confirmed',
        refId: bays[0]?.id || 'BAY-01',
        timestamp: '2026-12-19T09:05:00Z',
      },
      {
        source: 'cctv',
        id: 'evt-staff-bay',
        label: 'PERSON_TRACKED · Siva Kumar inspecting BAY-01 lift',
        status: 'Active',
        refId: bays[0]?.id || 'BAY-01',
        timestamp: '2026-12-19T09:18:00Z',
      },
      {
        source: 'wash',
        id: 'evt-wash-foam',
        label: 'WASH_STAGE · Snow Foam & Soft-Touch Brush Cycle',
        status: 'Washing',
        refId: `${branchId}-CAM-03`,
        timestamp: '2026-12-19T10:10:00Z',
      },
      {
        source: 'workflow',
        id: 'evt-qc-check',
        label: 'workshop.qc · Final Road-Test Verification',
        status: 'QC',
        refId: bays[2]?.id || 'BAY-03',
        timestamp: '2026-12-19T11:25:00Z',
      },
    ],
  }
}

/* ---------- Procedural High-Detail PBR Textures ---------- */

function createWetEpoxyTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#2e3744'
  ctx.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * 512
    const y = Math.random() * 512
    const v = 38 + Math.floor(Math.random() * 24)
    ctx.fillStyle = `rgb(${v},${v + 6},${v + 15})`
    ctx.fillRect(x, y, 2.2, 2.2)
  }
  ctx.strokeStyle = 'rgba(148,163,184,0.18)'
  ctx.lineWidth = 2
  for (let p = 0; p <= 512; p += 128) {
    ctx.beginPath()
    ctx.moveTo(p, 0)
    ctx.lineTo(p, 512)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(0, p)
    ctx.lineTo(512, p)
    ctx.stroke()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(9, 6)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createAsphaltTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#1f2630'
  ctx.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 8000; i++) {
    const x = Math.random() * 512
    const y = Math.random() * 512
    const v = 24 + Math.floor(Math.random() * 22)
    ctx.fillStyle = `rgb(${v},${v + 4},${v + 10})`
    ctx.fillRect(x, y, 1.5, 1.5)
  }
  ctx.fillStyle = 'rgba(226,232,240,0.58)'
  for (let x = 20; x < 512; x += 96) ctx.fillRect(x, 252, 50, 7)
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(6, 1)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createSignTexture(title: string, subtitle: string) {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 192
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#121a25'
  ctx.fillRect(0, 0, 1024, 192)
  ctx.strokeStyle = '#e69f48'
  ctx.lineWidth = 6
  ctx.strokeRect(10, 10, 1004, 172)
  ctx.fillStyle = '#eef3f8'
  ctx.font = 'bold 64px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(title, 512, 102)
  ctx.fillStyle = '#e69f48'
  ctx.font = 'bold 28px monospace'
  ctx.fillText(subtitle.toUpperCase(), 512, 148)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createFloorLabelTexture(code: string, sub: string, accent: string) {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const ctx = c.getContext('2d')!
  ctx.fillStyle = 'rgba(19,27,38,0.92)'
  ctx.fillRect(8, 16, 240, 96)
  ctx.strokeStyle = accent
  ctx.lineWidth = 5
  ctx.strokeRect(10, 18, 236, 92)
  ctx.fillStyle = '#eef3f8'
  ctx.font = 'bold 38px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(code, 128, 66)
  ctx.fillStyle = accent
  ctx.font = 'bold 17px monospace'
  ctx.fillText(sub.slice(0, 18), 128, 94)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function paintClonedCar(template: THREE.Object3D, hexPaint: number, headlightActive = false) {
  const car = cloneSkeleton(template)
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: hexPaint,
    metalness: hexPaint === 0x0f172a ? 0.22 : 0.62,
    roughness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.025,
    envMapIntensity: 1.25,
  })
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    metalness: 0.1,
    roughness: 0.05,
    clearcoat: 1,
    opacity: 0.85,
    transparent: true,
    depthWrite: false,
  })
  car.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    o.castShadow = true
    o.receiveShadow = true
    const n = o.name.toLowerCase()
    if (n === 'body') o.material = paintMat
    else if (n === 'glass') o.material = glassMat
    else if (n === 'lights') {
      o.material = new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0xdbeafe,
        emissiveIntensity: headlightActive ? 2.6 : 0.55,
      })
    } else if (n === 'lights_red') {
      o.material = new THREE.MeshStandardMaterial({
        color: 0x7f1d1d,
        emissive: 0xef4444,
        emissiveIntensity: headlightActive ? 1.4 : 0.35,
      })
    }
  })
  car.scale.setScalar(0.86)
  return car
}

/* ---------- Component ---------- */

export default function GarageDigitalTwin({
  branchId = 'BR-01',
  onBranchChange,
  branches,
  jobs,
  vehicles,
  parts,
  isAdmin = true,
  authenticated = false,
  onSelectJob,
  onNewJob,
  routes,
  onNavigate,
  onClose,
}: {
  branchId?: string
  onBranchChange?: (branchId: string) => void
  branches?: Branch[]
  jobs?: Job[]
  vehicles?: Vehicle[]
  parts?: { id: string; name: string; branch: string; stock: number; min: number; reserved: number }[]
  isAdmin?: boolean
  authenticated?: boolean
  onNewJob?: (branch:string,bay:string)=>void
  routes?: string[]
  onSelectJob?: (jobId: string) => void
  onNavigate?: (page: string, tab?: string) => void
  onClose?: () => void
}) {
  const mountRef = useRef<HTMLDivElement>(null)
  const activeBranchId = branchId === 'all' ? 'BR-01' : branchId

  const [fleet, setFleet] = useState<FleetBranchSummary[]>([])
  const [floorReady,setFloorReady] = useState(false)
  const [data, setData] = useState<TwinPayload>(() => buildFallbackScene(activeBranchId, branches, jobs, vehicles, parts))
  useEffect(()=>{
    if(!authenticated)return
    let active=true
    const id=setInterval(()=>{if(!document.hidden)void fetchCameraEvents(activeBranchId).then(events=>{if(active)setPendingCctvEvents(events)})},15000)
    return ()=>{active=false;clearInterval(id)}
  },[authenticated,activeBranchId])
  const [liveLoaded, setLiveLoaded] = useState(false)
  const [assetsReady, setAssetsReady] = useState(false)

  const [loadIssue,setLoadIssue] = useState('')
  const [isFullscreen, setIsFullscreen] = useState(false)
  useEffect(()=>{
    if(!isFullscreen)return
    const original=document.body.style.overflow
    document.body.style.overflow='hidden'
    return ()=>{document.body.style.overflow=original}
  },[isFullscreen])
  const [preset, setPreset] = useState<CameraPreset>('showroom')
  const [daylightMode, setDaylightMode] = useState(false) // Default Twilight Showroom matching references!
  const [showCones, setShowCones] = useState(false)
  const [showFrontGlass, setShowFrontGlass] = useState(true)
  const [showRoof, setShowRoof] = useState(true)
  const [showStaff, setShowStaff] = useState(true)
  const [autoOrbit, setAutoOrbit] = useState(false)
  const [washRunning, setWashRunning] = useState(true)
  const [raisedMap, setRaisedMap] = useState<Record<string, boolean>>({})

  const [selectedBayId, setSelectedBayId] = useState<string | null>(null)
  const [selectedCamId, setSelectedCamId] = useState<string | null>(null)
  const [selectedZone, setSelectedZone] = useState<ZoneFocus>(null)
  const [gateBusy, setGateBusy] = useState(false)
  const [anprToast, setAnprToast] = useState('')
  const [pendingCctvEvents, setPendingCctvEvents] = useState<Record<string, unknown>[]>([])
  const [replayIdx, setReplayIdx] = useState(0)
  const [replayPlaying, setReplayPlaying] = useState(false)

  const simRef = useRef({
    preset: 'showroom' as CameraPreset,
    presetTrigger: 0,
    bayX: undefined as number|undefined,
    panDeltaX: 0,
    panDeltaZ: 0,
    zoomDelta: 0,
    daylightMode: false,
    showCones: false,
    showFrontGlass: true,
    showRoof: true,
    showStaff: true,
    autoOrbit: false,
    washRunning: true,
    raisedMap: {} as Record<string, boolean>,
    selectedBayId: null as string | null,
    selectedCamId: null as string | null,
    gateArrivalProgress: -1,
    arrivingTargetX: -13.0,
    arrivingTargetZ: -2.0,
  })

  useEffect(() => {
    simRef.current.daylightMode = daylightMode
    simRef.current.showCones = showCones
    simRef.current.showFrontGlass = showFrontGlass
    simRef.current.showRoof = showRoof
    simRef.current.showStaff = showStaff
    simRef.current.autoOrbit = autoOrbit
    simRef.current.washRunning = washRunning
    simRef.current.raisedMap = raisedMap
    simRef.current.selectedBayId = selectedBayId
    simRef.current.selectedCamId = selectedCamId
  }, [daylightMode, showCones, showFrontGlass, showRoof, showStaff, autoOrbit, washRunning, raisedMap, selectedBayId, selectedCamId])

  // Escape exits fullscreen cleanly
  useEffect(() => {
    if (!isFullscreen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isFullscreen])

  const [playing,setPlaying] = useState(false)
  const tourIndex = tour.findIndex(z=>z.id===preset)
  const jumpPreset = (next: CameraPreset, play=false, bayX?:number) => {
    setPlaying(play)
    setAutoOrbit(false)
    if(bayX===undefined)setSelectedBayId(null)
    simRef.current.bayX = bayX
    if(next==='cutaway') {setShowRoof(false);setShowFrontGlass(false)}
    if(next==='showroom'){setShowRoof(true);setShowFrontGlass(true)}
    if(next==='cctv') setShowCones(true)
    else if(play||preset==='cctv') setShowCones(false)
    setPreset(next)
    if(next==='walkthrough'){setShowRoof(true);setShowFrontGlass(true)}
    simRef.current.preset = next
    simRef.current.presetTrigger += 1
  }

  const stepTour = (direction:number, play=false) => {
    jumpPreset(tour[(Math.max(0,tourIndex)+direction+tour.length)%tour.length].id,play)
  }
  useEffect(()=>{
    if(!playing || !assetsReady) return
    const timer = window.setTimeout(()=>{
      if(tourIndex===tour.length-1) setPlaying(false)
      else stepTour(1,true)
    },5300)
    return ()=>window.clearTimeout(timer)
  },[playing,tourIndex,assetsReady])

  const nudgeCamera = (dx: number, dz: number, zoom = 0) => {
    setAutoOrbit(false)
    setPlaying(false)
    simRef.current.panDeltaX += dx
    simRef.current.panDeltaZ += dz
    simRef.current.zoomDelta += zoom
  }

  // Backend sync guarded by auth token
  useEffect(() => {
    let active = true
    const floor = buildFallbackScene(activeBranchId, branches, jobs, vehicles, parts)
    setFloorReady(false)
    setData({...floor,cameras:[],replayEvents:[]})
    setLiveLoaded(false)
    setSelectedBayId(null)
    setSelectedCamId(null)
    setSelectedZone(null)
    setReplayIdx(0)

    if (!authenticated || !getAuthToken()) {setFloorReady(true);return () => { active = false }}
    const fallback=window.setTimeout(()=>{if(active)setFloorReady(true)},3000)

    void fetchDigitalTwinFleet().then((list) => {
      if (!active || !list.length) return
      setFleet(list as unknown as FleetBranchSummary[])
    })
    void fetchDigitalTwin(activeBranchId).then((res) => {
      if(!active)return
      window.clearTimeout(fallback)
      setFloorReady(true)
      if(!res)return
      const payload = res as unknown as TwinPayload
      payload.cameras=payload.cameras.filter(c=>c.protocol!=='SIMULATED')
      const remapped = jobs ? {...payload, branch:floor.branch, bays:floor.bays, washQueue:floor.washQueue, inventorySummary:floor.inventorySummary} : payload
      setData(remapped)
      setLiveLoaded(true)
      const raises: Record<string, boolean> = {}
      remapped.bays.forEach((b) => {
        if (b.liftRaised) raises[b.id] = true
      })
      setRaisedMap(raises)
    })
    void fetchCameraEvents(activeBranchId).then((evts) => {
      if (!active || !evts.length) return
      setPendingCctvEvents(evts)
    })
    return () => { active = false;window.clearTimeout(fallback) }
  }, [activeBranchId, authenticated, branches, jobs, vehicles, parts])

  useEffect(() => {
    if (liveLoaded) return
    const next: Record<string, boolean> = {}
    data.bays.forEach((b) => {
      if (b.liftRaised) next[b.id] = true
    })
    setRaisedMap(next)
  }, [data, liveLoaded])

  useEffect(() => {
    if (!replayPlaying || !data.replayEvents.length) return
    const t = window.setInterval(() => {
      setReplayIdx((idx) => (idx + 1) % data.replayEvents.length)
    }, 2400)
    return () => window.clearInterval(t)
  }, [replayPlaying, data.replayEvents.length])

  /* ---------- Full Glass-Front Showroom 3D Scene (Sculta + Draco) ---------- */
  useEffect(() => {
    const el = mountRef.current
    if (!el || !floorReady) return

    const width = el.clientWidth || 1040
    const height = el.clientHeight || 580

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#131b26')
    scene.fog = new THREE.Fog('#131b26', 64, 155)

    const camera = new THREE.PerspectiveCamera(54, width / height, 0.045, 350)
    camera.position.set(22.5, 11.2, 42.0)

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    } catch {
      setLoadIssue('WebGL 2 is unavailable. Enable hardware acceleration to explore the 3D floor.')
      return
    }
    const gl=renderer.getContext()
    const ext=gl.getExtension('WEBGL_debug_renderer_info')
    const software=Boolean(ext && /swiftshader|llvmpipe|software/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)))
    const resize = (w:number,h:number)=>{
      const ratio=Math.min(window.devicePixelRatio||1,Math.sqrt((software?320000:2200000)/(w*h)),1.65)
      renderer.setPixelRatio(ratio)
      renderer.setSize(w,h)
    }
    resize(width,height)
    renderer.shadowMap.enabled = !software
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.93
    el.innerHTML = ''
    el.appendChild(renderer.domElement)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.06
    controls.enablePan = true
    controls.screenSpacePanning = true
    controls.panSpeed = 1.15
    controls.zoomSpeed = 1.15
    controls.target.set(0, 2.2, 0.0)
    controls.minDistance = 0.45
    controls.maxDistance = 200
    controls.maxPolarAngle = Math.PI * 0.54

    const pmrem = new THREE.PMREMGenerator(renderer)
    const room = new RoomEnvironment()
    const envTarget = pmrem.fromScene(room, 0.04)
    scene.environment = envTarget.texture
    scene.environmentIntensity = 0.48
    room.dispose()
    pmrem.dispose()

    const textures: THREE.Texture[] = []
    const regTex = <T extends THREE.Texture>(t: T): T => {
      textures.push(t)
      return t
    }

    // Twilight Showroom Architectural Lighting (matches References 1 & 3!)
    const hemi = new THREE.HemisphereLight('#b9d6f8', '#151e2b', 0.85)
    scene.add(hemi)
    const sun = new THREE.DirectionalLight('#ffe4c4', 1.55)
    sun.position.set(28, 34, 30)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.normalBias = 0.026
    sun.shadow.camera.far = 120
    sun.shadow.bias = -0.00015
    sun.shadow.camera.left = -46
    sun.shadow.camera.right = 46
    sun.shadow.camera.top = 34
    sun.shadow.camera.bottom = -34
    scene.add(sun)

    // Glowing Interior Amber & Cool-White Showroom Lights
    const receptionAmber = new THREE.PointLight('#e69f48', 5.8, 24)
    receptionAmber.position.set(-23.2, 4.4, 5.2)
    const baysCoolA = new THREE.PointLight('#e8f2ff', 5.2, 28)
    baysCoolA.position.set(-7.0, 5.6, -1.6)
    const baysCoolB = new THREE.PointLight('#e8f2ff', 5.2, 28)
    baysCoolB.position.set(7.5, 5.6, -1.6)
    const washLed = new THREE.PointLight('#38bdf8', 5.8, 22)
    washLed.position.set(23.5, 5.0, 4.2)
    const detailWarm = new THREE.PointLight('#fff0d1', 5.4, 20)
    detailWarm.position.set(23.5, 5.0, -7.8)
    const soffitAmberL = new THREE.PointLight('#e69f48', 4.6, 28)
    soffitAmberL.position.set(-15, 5.8, 13.8)
    const soffitAmberR = new THREE.PointLight('#e69f48', 4.6, 28)
    soffitAmberR.position.set(15, 5.8, 13.8)
    receptionAmber.intensity=30
    baysCoolA.intensity=baysCoolB.intensity=57
    washLed.intensity=38
    detailWarm.intensity=56
    if(software)scene.add(receptionAmber,baysCoolA,baysCoolB)
    else scene.add(receptionAmber, baysCoolA, baysCoolB, washLed, detailWarm, soffitAmberL, soffitAmberR)

    // ---------- 1. EXPANDED CAMPUS FORECOURT, BOULEVARD, LAMP POSTS & PARKING ----------
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(144, 114),
      new THREE.MeshStandardMaterial({ color: '#18212e', roughness: 0.78, metalness: 0.12 }),
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.06
    ground.receiveShadow = true
    scene.add(ground)

    const asphaltTex = regTex(createAsphaltTexture())
    asphaltTex.repeat.set(9, 1)
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(108, 9.6),
      new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.4, metalness: 0.28 }),
    )
    road.rotation.x = -Math.PI / 2
    road.position.set(0, -0.015, 25.0)
    road.receiveShadow = true
    scene.add(road)

    // Wet-look reflective showroom concrete apron
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(84, 0.08, 42),
      new THREE.MeshStandardMaterial({ color: '#242f3d', roughness: 0.24, metalness: 0.28 }),
    )
    apron.position.set(0, -0.01, -0.6)
    apron.receiveShadow = true
    scene.add(apron)

    // Customer & Delivery Parking Stalls across Left & Right Forecourt
    const lineMat = new THREE.MeshBasicMaterial({ color: '#e69f48' })
    const parkingHolders: THREE.Group[] = []
    for (let i = 0; i < 6; i++) {
      const px = -22 + i * 3.8
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 4.9), lineMat)
      stripe.rotation.x = -Math.PI / 2
      stripe.position.set(px - 1.85, 0.04, 17.2)
      scene.add(stripe)
      if (i === 0 || i === 4) {
        const parkHolder = new THREE.Group()
        parkHolder.position.set(px, 0.04, 17.2)
        parkHolder.rotation.y = Math.PI
        scene.add(parkHolder)
        parkingHolders.push(parkHolder)
      }
    }
    for (let i = 0; i < 4; i++) {
      const px = 14 + i * 3.8
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 4.9), lineMat)
      stripe.rotation.x = -Math.PI / 2
      stripe.position.set(px - 1.85, 0.04, 17.2)
      scene.add(stripe)
      if (i === 1) {
        const parkHolder = new THREE.Group()
        parkHolder.position.set(px, 0.04, 17.2)
        parkHolder.rotation.y = Math.PI
        scene.add(parkHolder)
        parkingHolders.push(parkHolder)
      }
    }

    // Architectural Exterior Trees & Amber Lamp Posts around Expanded Campus
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#453226', roughness: 0.9 })
    const shrubMat = new THREE.MeshStandardMaterial({ color: '#1b4332', roughness: 0.85 })
    const ledDotMat = new THREE.MeshBasicMaterial({ color: '#fbbf73' })
    ;[
      [-34, 17.5], [-34, 4.0], [-34, -10.5],
      [34, 17.5], [41, 4.0], [34, -10.5],
      [-26, 20.8], [26, 20.8],
    ].forEach(([tx, tz]) => {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 2.2, 8), trunkMat)
      trunk.position.set(tx, 1.1, tz)
      trunk.castShadow = true
      const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45, 1), shrubMat)
      canopy.position.set(tx, 2.9, tz)
      canopy.castShadow = true
      scene.add(trunk, canopy)
    })
    ;[[-28, 21.4], [-9, 21.4], [9, 21.4], [28, 21.4]].forEach(([lx, lz]) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 4.6, 8), new THREE.MeshStandardMaterial({ color: '#141c28', metalness: 0.7 }))
      pole.position.set(lx, 2.3, lz)
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.12, 0.28), ledDotMat)
      head.position.set(lx, 4.62, lz + 0.16)
      scene.add(pole, head)
    })

    // Exterior landscaped planter beds with glowing amber ground LEDs
    ;[
      [-27.5, 14.4, 7.2],
      [27.5, 14.4, 7.2],
      [0.0, 14.4, 5.4],
    ].forEach(([px, pz, w]) => {
      const bed = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.35, 1.1),
        new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.65 }),
      )
      bed.position.set(px, 0.18, pz)
      scene.add(bed)
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, 0.06), ledDotMat)
      strip.position.set(px, 0.08, pz + 0.56)
      scene.add(strip)
      for (let i = -2; i <= 2; i++) {
        const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 1), shrubMat)
        bush.position.set(px + i * (w / 5.4), 0.56, pz)
        bush.castShadow = true
        scene.add(bush)
      }
    })

    // ---------- 2. EXPANDED MAIN SHOWROOM BUILDING (60m × 29m) ----------
    const epoxyTex = regTex(createWetEpoxyTexture())
    epoxyTex.repeat.set(11, 7)
    const workshopFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(60.0, 29.0),
      new THREE.MeshStandardMaterial({
        map: epoxyTex,
        roughness: 0.18,
        metalness: 0.28,
        envMapIntensity: 1.15,
      }),
    )
    workshopFloor.rotation.x = -Math.PI / 2
    workshopFloor.position.set(0, 0.04, -2.5)
    workshopFloor.receiveShadow = true
    scene.add(workshopFloor)

    const steelMat = new THREE.MeshStandardMaterial({ color: '#141c28', metalness: 0.78, roughness: 0.32 })
    const wallMat = new THREE.MeshStandardMaterial({ color: '#202b3a', roughness: 0.75, metalness: 0.22 })
    const amberLedMat = new THREE.MeshStandardMaterial({
      color: '#fbbf73',
      emissive: '#e69f48',
      emissiveIntensity: 2.3,
      roughness: 0.2,
    })

    // Solid architectural rear & side walls
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(60.4, 6.6, 0.44), wallMat)
    backWall.position.set(0, 3.3, -17.0)
    backWall.castShadow = true
    backWall.receiveShadow = true
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.44, 6.6, 29.0), wallMat)
    leftWall.position.set(-30.0, 3.3, -2.5)
    leftWall.castShadow = true
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.44, 6.6, 17.5), wallMat)
    rightWall.position.set(30.0, 3.3, -8.2)
    scene.add(backWall, leftWall, rightWall)

    // ---------- 3. FULL FRONT GLASS SHOWROOM FACADE + WARM AMBER ROOFLINE LED ----------
    const glassCurtainMat = new THREE.MeshPhysicalMaterial({
      color: '#a9d6f5',
      roughness: 0.06,
      metalness: 0.12,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      envMapIntensity: 1.4,
    })
    const frontGlassGroup = new THREE.Group()
    scene.add(frontGlassGroup)

    // Floor-to-ceiling glass showroom wing on LEFT (Reception/Lounge) & RIGHT (Wash/Detailing)
    const leftShowroomGlass = new THREE.Mesh(new THREE.BoxGeometry(13.2, 5.8, 0.12), glassCurtainMat)
    leftShowroomGlass.position.set(-23.4, 2.95, 12.0)
    const rightShowroomGlass = new THREE.Mesh(new THREE.BoxGeometry(13.2, 5.8, 0.12), glassCurtainMat)
    rightShowroomGlass.position.set(23.4, 2.95, 12.0)
    frontGlassGroup.add(leftShowroomGlass, rightShowroomGlass)

    // Openable glass bay overhead transoms & steel mullions across the 60m facade
    for (let x = -30; x <= 30; x += 5.0) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.24, 6.5, 0.28), steelMat)
      mullion.position.set(x, 3.25, 12.0)
      mullion.castShadow = true
      frontGlassGroup.add(mullion)
    }
    // Raised roll-up glass showroom doors above service bays (open for clear view inside!)
    for (let i = 0; i < 6; i++) {
      const bx = -13.0 + i * 5.0
      const openGlassDoor = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.45, 0.1), glassCurtainMat)
      openGlassDoor.position.set(bx, 5.2, 12.0)
      const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.12, 0.18), steelMat)
      doorFrame.position.set(bx, 4.45, 12.0)
      frontGlassGroup.add(openGlassDoor, doorFrame)
    }

    // Overhanging Fascia Roof Canopy + Glowing Warm Amber Soffit LED Strip
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(62.8, 1.2, 3.0), steelMat)
    fascia.position.set(0, 6.8, 12.4)
    fascia.castShadow = true
    const ledFront = new THREE.Mesh(new THREE.BoxGeometry(62.2, 0.12, 0.14), amberLedMat)
    ledFront.position.set(0, 6.2, 13.85)
    const ledLeftSide = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 30.2), amberLedMat)
    ledLeftSide.position.set(-30.2, 6.55, -2.1)
    const ledRightSide = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 30.2), amberLedMat)
    ledRightSide.position.set(30.2, 6.55, -2.1)
    scene.add(fascia, ledFront, ledLeftSide, ledRightSide)

    // Illuminated Main Facade Brand Sign ("AUTOMOTIVE GARAGE OS")
    const mainSignTex = regTex(createSignTexture('AUTOMOTIVE GARAGE OS', `${data.branch.name} · Service · Repair · Detailing`))
    const mainSign = new THREE.Mesh(
      new THREE.BoxGeometry(19.5, 2.35, 0.24),
      new THREE.MeshBasicMaterial({ map: mainSignTex }),
    )
    mainSign.position.set(0, 7.35, 13.95)
    scene.add(mainSign)

    // Overhead Roof Trusses + Shop Linear LED Battens (toggleable!)
    const roofGroup = new THREE.Group()
    scene.add(roofGroup)
    for (let x = -30; x <= 30; x += 10) {
      const beamZ = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 29.0), steelMat)
      beamZ.position.set(x, 6.35, -2.5)
      roofGroup.add(beamZ)
    }
    ;[-16.8, -8.5, -0.5, 7.2].forEach((bz) => {
      const beamX = new THREE.Mesh(new THREE.BoxGeometry(60.0, 0.3, 0.24), steelMat)
      beamX.position.set(0, 6.35, bz)
      roofGroup.add(beamX)
    })
    const battenMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#e8f4ff', emissiveIntensity: 1.9 })
    ;[-12.5, -2.5, 7.5].forEach((lx) => {
      const batten = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.08, 0.22), battenMat)
      batten.position.set(lx, 6.1, -2.0)
      roofGroup.add(batten)
    })

    // Raycast registry
    const pickables: THREE.Object3D[] = []
    const registerPick = (obj: THREE.Object3D, kind: 'bay' | 'cam' | 'zone', id: string) => {
      obj.userData = { kind, id }
      pickables.push(obj)
    }

    // ---------- 4. ALL 8 INTERIOR FACILITY ZONES (Expanded 60m × 29m Floor) ----------

    // (A) Reception Desk & Glass Waiting Lounge (Left Wing — Sculta reception-desk.glb & lounge-sofa.glb!)
    const receptionFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(13.2, 28.4),
      new THREE.MeshStandardMaterial({ color: '#3b332c', roughness: 0.32, metalness: 0.08 }),
    )
    receptionFloor.rotation.x = -Math.PI / 2
    receptionFloor.position.set(-23.2, 0.05, -2.5)
    scene.add(receptionFloor)

    const receptionDeskHolder = new THREE.Group()
    receptionDeskHolder.position.set(-23.0, 0.05, 6.2)
    const loungeSofaAHolder = new THREE.Group()
    loungeSofaAHolder.position.set(-24.8, 0.05, -2.0)
    loungeSofaAHolder.rotation.y = Math.PI / 2
    const loungeSofaBHolder = new THREE.Group()
    loungeSofaBHolder.position.set(-22.2, 0.05, -4.6)
    const coffeeTable = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.42, 0.85),
      new THREE.MeshStandardMaterial({ color: '#1b2430', metalness: 0.35, roughness: 0.25 }),
    )
    coffeeTable.position.set(-22.8, 0.26, -2.0)
    coffeeTable.castShadow = true
    scene.add(receptionDeskHolder, loungeSofaAHolder, loungeSofaBHolder, coffeeTable)
    const recHit = new THREE.Mesh(new THREE.BoxGeometry(13.0, 4.8, 27.6), new THREE.MeshBasicMaterial({ visible: false }))
    recHit.position.set(-23.2, 2.4, -2.5)
    scene.add(recHit)
    registerPick(recHit, 'zone', 'reception')

    // (B) Elevated Glass Management & Finance Office (Mezzanine — Sculta office-desk.glb!)
    const officeDeck = new THREE.Mesh(
      new THREE.BoxGeometry(12.8, 0.24, 9.2),
      new THREE.MeshStandardMaterial({ color: '#1b2635', roughness: 0.35 }),
    )
    officeDeck.position.set(-23.2, 3.4, -12.1)
    const officeGlass = new THREE.Mesh(new THREE.BoxGeometry(12.8, 2.4, 0.1), glassCurtainMat)
    officeGlass.position.set(-23.2, 4.7, -7.55)
    const officeDeskAHolder = new THREE.Group()
    officeDeskAHolder.position.set(-25.4, 3.52, -11.4)
    const officeDeskBHolder = new THREE.Group()
    officeDeskBHolder.position.set(-21.2, 3.52, -11.4)
    scene.add(officeDeck, officeGlass, officeDeskAHolder, officeDeskBHolder)
    const officeHit = new THREE.Mesh(new THREE.BoxGeometry(12.8, 3.2, 9.2), new THREE.MeshBasicMaterial({ visible: false }))
    officeHit.position.set(-23.2, 4.8, -12.1)
    scene.add(officeHit)
    registerPick(officeHit, 'zone', 'office')

    // (C) Multi-Tier Spare Parts Store & Warehouse (Rear Wing — Sculta parts-rack.glb!)
    const rackHolders: THREE.Group[] = []
    ;[-11.5, -6.5, -1.5, 3.5, 8.5, 13.5].forEach((rx) => {
      const rh = new THREE.Group()
      rh.position.set(rx, 0.04, -14.2)
      scene.add(rh)
      rackHolders.push(rh)
    })
    const partsHit = new THREE.Mesh(new THREE.BoxGeometry(31, 4.2, 4.6), new THREE.MeshBasicMaterial({ visible: false }))
    partsHit.position.set(1.0, 2.1, -14.2)
    scene.add(partsHit)
    registerPick(partsHit, 'zone', 'parts')

    // Extra Workshop Equipment Bays — Sculta wheel-balancer.glb & air-compressor.glb!
    const wheelBalancerHolders: THREE.Group[] = []
    ;[
      [-15.2, -9.2, 0.3],
      [14.2, -9.2, -0.35],
    ].forEach(([wx, wz, ry]) => {
      const h = new THREE.Group()
      h.position.set(wx, 0.04, wz)
      h.rotation.y = ry
      scene.add(h)
      wheelBalancerHolders.push(h)
    })
    const compressorHolders: THREE.Group[] = []
    ;[
      [-16.2, -14.0, 0],
      [16.0, -14.0, 0],
    ].forEach(([cx, cz, ry]) => {
      const h = new THREE.Group()
      h.position.set(cx, 0.04, cz)
      h.rotation.y = ry
      scene.add(h)
      compressorHolders.push(h)
    })

    // (D) Enclosed Glass Car Wash Tunnel (Right Front — Sculta wash-gantry.glb!)
    const washGroup = new THREE.Group()
    washGroup.position.set(23.2, 0, 4.8)
    scene.add(washGroup)
    const washPad = new THREE.Mesh(
      new THREE.BoxGeometry(8.8, 0.06, 10.6),
      new THREE.MeshStandardMaterial({ color: '#162230', roughness: 0.16, metalness: 0.4 }),
    )
    washPad.position.y = 0.05
    washGroup.add(washPad)
    const washGlassL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 4.9, 10.6), glassCurtainMat)
    washGlassL.position.set(-4.4, 2.5, 0)
    washGroup.add(washGlassL)
    const washGantryHolder = new THREE.Group()
    washGroup.add(washGantryHolder)
    const washCarHolder = new THREE.Group()
    washCarHolder.position.set(0, 0.08, -0.3)
    washCarHolder.rotation.y = Math.PI
    washGroup.add(washCarHolder)

    // Snow foam particles
    const foamCount = 1450
    const foamPos = new Float32Array(foamCount * 3)
    for (let i = 0; i < foamCount; i++) {
      foamPos[i * 3] = (Math.random() - 0.5) * 4.4
      foamPos[i * 3 + 1] = 0.2 + Math.random() * 2.8
      foamPos[i * 3 + 2] = (Math.random() - 0.5) * 1.5
    }
    const foamGeo = new THREE.BufferGeometry()
    foamGeo.setAttribute('position', new THREE.BufferAttribute(foamPos, 3))
    const foamPts = new THREE.Points(foamGeo, new THREE.PointsMaterial({ color: '#7dd3fc', size: 0.13, transparent: true, opacity: 0.8 }))
    washGantryHolder.add(foamPts)
    const washHit = new THREE.Mesh(new THREE.BoxGeometry(8.8, 4.9, 10.6), new THREE.MeshBasicMaterial({ visible: false }))
    washHit.position.y = 2.45
    washGroup.add(washHit)
    registerPick(washHit, 'zone', 'wash')

    // (E) Honeycomb LED Ceramic Detailing Studio (Right Rear!)
    const detailGroup = new THREE.Group()
    detailGroup.position.set(23.2, 0, -7.8)
    scene.add(detailGroup)
    const detailPad = new THREE.Mesh(
      new THREE.BoxGeometry(8.8, 0.07, 10.4),
      new THREE.MeshStandardMaterial({ color: '#1b2430', roughness: 0.15, metalness: 0.35 }),
    )
    detailPad.position.y = 0.05
    detailGroup.add(detailPad)
    const honeyMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff4d6', emissiveIntensity: 2.0 })
    for (let i = -2; i <= 2; i++) {
      const bx = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.07, 0.08), honeyMat)
      bx.position.set(0, 4.8, i * 1.75)
      const bz = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 9.0), honeyMat)
      bz.position.set(i * 1.55, 4.8, 0)
      detailGroup.add(bx, bz)
    }
    const detailCarHolder = new THREE.Group()
    detailCarHolder.position.set(0, 0.08, 0)
    detailCarHolder.rotation.y = Math.PI * 0.88
    detailGroup.add(detailCarHolder)
    const detailHit = new THREE.Mesh(new THREE.BoxGeometry(8.8, 4.9, 10.4), new THREE.MeshBasicMaterial({ visible: false }))
    detailHit.position.y = 2.45
    detailGroup.add(detailHit)
    registerPick(detailHit, 'zone', 'detailing')

    // (F) Hydraulic Service Bays (6 bays — Sculta two-post-lift.glb + tool-chest.glb + obd-cart.glb!)
    interface BayNode {
      bay: TwinBay
      carriage: THREE.Group
      liftHolder: THREE.Group
      chestHolder: THREE.Group
      cartHolder: THREE.Group
      carHolder: THREE.Group
      ringMesh: THREE.Mesh
      height: number
    }
    const bayNodes: BayNode[] = []
    const yellowLineMat = new THREE.MeshBasicMaterial({ color: '#f59e0b' })

    data.bays.forEach((b) => {
      const bg = new THREE.Group()
      bg.position.set(b.position.x, 0, b.position.z)
      scene.add(bg)
      const occupied = b.status === 'Occupied' || Boolean(b.currentJob)

      // Yellow bay safety border (Reference 1 & 2!)
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(3.5, 0.03, 6.2)),
        new THREE.LineBasicMaterial({ color: occupied ? '#e69f48' : '#10b981' }),
      )
      edges.position.y = 0.06
      bg.add(edges)

      const stripL = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 5.8), yellowLineMat)
      stripL.rotation.x = -Math.PI / 2
      stripL.position.set(-1.68, 0.055, 0)
      const stripR = stripL.clone()
      stripR.position.x = 1.68
      bg.add(stripL, stripR)

      const labelTex = regTex(createFloorLabelTexture(b.id, b.currentJob?.reg || 'OPEN BAY', occupied ? '#e69f48' : '#10b981'))
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.8), new THREE.MeshBasicMaterial({ map: labelTex, transparent: true }))
      decal.rotation.x = -Math.PI / 2
      decal.position.set(0, 0.06, 2.5)
      bg.add(decal)

      const halo = new THREE.Mesh(
        new THREE.RingGeometry(1.6, 1.82, 32),
        new THREE.MeshBasicMaterial({ color: '#e69f48', side: THREE.DoubleSide, transparent: true, opacity: 0 }),
      )
      halo.rotation.x = -Math.PI / 2
      halo.position.y = 0.075
      bg.add(halo)

      const liftHolder = new THREE.Group()
      const chestHolder = new THREE.Group()
      chestHolder.position.set(1.52, 0.04, 1.45)
      const cartHolder = new THREE.Group()
      cartHolder.position.set(-1.42, 0.04, 1.85)
      cartHolder.rotation.y = 0.55
      bg.add(liftHolder, chestHolder, cartHolder)

      const carriage = new THREE.Group()
      bg.add(carriage)
      ;[-1.12, 1.12].forEach((ax) => {
        ;[-0.9, 0.9].forEach((az) => {
          const arm = new THREE.Mesh(
            new THREE.BoxGeometry(0.9, 0.07, 0.12),
            new THREE.MeshStandardMaterial({ color: '#e69f48', metalness: 0.45, roughness: 0.35 }),
          )
          arm.position.set(ax * 0.78, 0.1, az)
          carriage.add(arm)
        })
      })
      const carHolder = new THREE.Group()
      carHolder.rotation.y = Math.PI
      carriage.add(carHolder)

      const hit = new THREE.Mesh(new THREE.BoxGeometry(3.4, 4.2, 6.2), new THREE.MeshBasicMaterial({ visible: false }))
      hit.position.y = 2.0
      bg.add(hit)
      registerPick(hit, 'bay', b.id)

      bayNodes.push({ bay: b, carriage, liftHolder, chestHolder, cartHolder, carHolder, ringMesh: halo, height: 0 })
    })

    // Drive-in inspection lane and the sheltered east delivery apron.
    for(let row=1;row<Math.ceil(data.bays.length/6);row++) {
      block(0,0,-2-row*20,36,0.08,20,wallMat)
      for (const x of [-16,16]) block(x,3,-2-row*20,0.13,6,0.13,steelMat)
      block(0,6,-2-row*20,32,0.14,0.28,battenMat)
    }
    const inspectionCar = new THREE.Group()
    const handoverCar = new THREE.Group()
    inspectionCar.position.set(-13,0.06,8)
    handoverCar.position.set(35.5,0.06,4)
    handoverCar.rotation.y = Math.PI
    scene.add(inspectionCar, handoverCar)
    function block(x:number,y:number,z:number,w:number,h:number,d:number,material:THREE.Material) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material)
      mesh.position.set(x,y,z)
      mesh.castShadow = material === steelMat
      mesh.receiveShadow = true
      scene.add(mesh)
      return mesh
    }
    function sign(title:string, caption:string, x:number,y:number,z:number,w:number) {
      const mat = new THREE.MeshBasicMaterial({map:regTex(createSignTexture(title,caption))})
      block(x,y,z,w,w*0.1875,0.07,mat)
    }
    for (const side of [-1,1]) {
      for (const z of [0,8]) block(35.5+side*3.8,2.18,z,0.2,4.36,0.2,steelMat)
      block(35.5+side*2.6,4.15,4,0.09,0.08,8,battenMat)
      block(-13+side*2.12,1.62,8,0.14,3.24,0.35,steelMat)
      block(-13+side*2.03,1.62,8,0.045,2.9,0.25,battenMat)
      for (const x of [-13,35.5]) block(x+side*1.96,0.06,x<0?8:4,0.08,0.012,6.8,yellowLineMat)
    }
    block(-13,3.26,8,4.4,0.16,0.55,steelMat)
    block(-13,3.15,8,3.98,0.055,0.22,battenMat)
    block(35.5,4.36,4,8.4,0.32,9.2,steelMat)
    block(35.5,4.23,8.61,8.4,0.07,0.05,amberLedMat)
    block(35.5,2,0,7.6,4,0.14,wallMat)
    sign('HANDOVER','FINAL CHECK  /  DELIVERY',35.5,4.5,8.66,4.5)
    sign('INSPECTION','VEHICLE INTAKE',-13,3.52,8.3,3.3)
    sign('TYRES & BRAKES','BALANCE  /  ALIGNMENT',-14.2,2.52,-10.3,3.8)
    sign('PARTS STORE','COLLECTION  /  STOCK',0,4.15,-14,6)
    sign('RECEPTION','CHECK-IN  /  BILLING',-23,3,-7.38,5)
    sign('SERVICE','WORKSHOP FLOOR',0,4.8,-16.82,8)
    sign('DETAILING','POLISH  /  CERAMIC',23.2,3.2,-16.82,5)
    for (const x of [-15.9, -12.5]) block(x,1.28,-10.4,0.08,2.56,0.08,steelMat)
    // Mezzanine support posts and stairs.
    for(const x of [-29.2,-17.2]) for(const z of [-8,-16]) block(x,1.7,z,0.22,3.4,0.22,steelMat)
    for(let step=0;step<18;step++){
      block(-28.25,0.18+step*0.19,-2.15-step*0.32,1.48,0.11,0.34,wallMat)
    }
    for(const x of [-29,-27.5]) {
      block(x,2.65,-4.9,0.055,0.055,6.7,steelMat).rotation.x=0.535
      for(let i=0;i<6;i++)block(x,0.7+i*0.57,-2.15-i*0.96,0.04,1,0.04,steelMat)
    }

    // Soft contact remains visible when a device cannot afford a shadow pass.
    const shadowMap = document.createElement('canvas')
    shadowMap.width=shadowMap.height=128
    const ctx=shadowMap.getContext('2d')!
    const gradient=ctx.createRadialGradient(64,64,0,64,64,64)
    gradient.addColorStop(0,'rgba(0,0,0,.83)')
    gradient.addColorStop(.5,'rgba(0,0,0,.53)')
    gradient.addColorStop(1,'rgba(0,0,0,0)')
    ctx.fillStyle=gradient
    ctx.fillRect(0,0,128,128)
    const shade=new THREE.MeshBasicMaterial({map:regTex(new THREE.CanvasTexture(shadowMap)),transparent:true,depthWrite:false})
    const plane=new THREE.PlaneGeometry(1,1)
    function contact(x:number,y:number,z:number,w:number,d:number,parent:THREE.Object3D=scene){
      const patch=new THREE.Mesh(plane,shade)
      patch.rotation.x=-Math.PI/2
      patch.position.set(x,y,z)
      patch.scale.set(w,d,1)
      parent.add(patch)
      return patch
    }
    for(const h of [inspectionCar,handoverCar,...parkingHolders]) contact(h.position.x,h.position.y+0.004,h.position.z,3.35,5.8)
    contact(23.2,0.095,-7.8,3.45,5.9).rotation.z=0.12*Math.PI
    contact(23.2,0.097,4.5,3.35,5.9)
    for(const bay of data.bays) {
      const {x,z}=bay.position
      if(bay.currentJob)contact(x,0.067,z,3.6,5.7)
      contact(x+1.52,0.068,z+1.45,1.75,1.04)
      contact(x-1.42,0.068,z+1.85,1.25,0.95)
    }
    for (const x of [-14.2,-13.42,-12.64,13.2])contact(x,0.051,-9.2,0.63,0.45)
    for(const rack of rackHolders)contact(rack.position.x,0.05,-14.2,5.7,2.3)
    for(const desk of [officeDeskAHolder,officeDeskBHolder])contact(desk.position.x,3.528,desk.position.z,3,2)
    contact(-23,0.063,6.2,6,2.8)
    contact(-24.8,0.064,-2,2.1,4.1)
    contact(-22.2,0.064,-4.6,4.1,2.1)
    contact(-22.8,0.064,-2,2.7,1.8)

    // Cladding, clerestory panels and a suspended lighting grid.
    const reveal=new THREE.MeshStandardMaterial({color:'#0e1724',roughness:0.73})
    const windowMat=new THREE.MeshStandardMaterial({color:'#607e98',emissive:'#415771',roughness:0.17,metalness:0.5})
    for(let i=0;i<15;i++){
      const x=-28+i*4
      block(x,3.22,-16.75,0.075,6.4,0.08,steelMat)
      block(x,5.56,-16.72,3.78,1.18,0.09,windowMat)
      block(x,5.56,-16.65,0.06,1.18,0.1,reveal)
    }
    for(const side of [-1,1]){
      for(let i=0;i<8;i++){
        const z=-15+i*3.55
        block(side*29.78,2.94,z,0.14,5.8,0.07,reveal)
        if(side<0) block(side*29.74,5.37,z,0.075,1.56,3.32,windowMat)
      }
    }
    block(0,1.03,-16.65,59.6,0.12,0.08,amberLedMat)
    block(-29.71,0.13,-2.5,0.1,0.25,28.7,reveal)
    block(-29.7,2.83,-2.5,0.08,0.05,28.7,amberLedMat)
    for(const z of [-12,-5,2,9]) {
      for(const x of [-22,-12,-2,8,18,26]){
        roofGroup.add(block(x,6.04,z,5.3,0.09,0.24,steelMat))
        roofGroup.add(block(x,5.98,z,5.1,0.046,0.18,battenMat))
      }
    }
    // Keep the ceiling out of aerial and cutaway views.
    const ceiling=block(0,6.68,-2.5,60,0.09,29,reveal)
    roofGroup.add(ceiling)
    for (const x of [19.18,27.22]) {
      for (const z of [-11,-8,-5]) {
        block(x,1.96,z,0.15,3.9,0.17,reveal)
        block(x,2,z+0.1,0.1,3.5,0.06,battenMat)
      }
    }
    sign('DELIVERY','VEHICLE HANDOVER',35.5,2.75,0.09,4)
    sign('OPERATIONS','FINANCE  /  ADMINISTRATION',-23.3,4.58,-16.57,4)
    ctx.globalCompositeOperation='source-in'
    ctx.fillStyle='#fff'
    ctx.fillRect(0,0,128,128)
    shade.color.set(0x000000)
    const spray=foamPts.material as THREE.PointsMaterial
    spray.map=shade.map
    spray.depthWrite=false
    spray.size=0.082
    spray.opacity=0.62

    // (G) Automated ANPR Entrance Gate
    const gatePivot = new THREE.Group()
    gatePivot.position.set(-15.5, 1.05, 15.2)
    const gatePed = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.25, 0.45), steelMat)
    gatePed.position.set(-15.5, 0.62, 15.2)
    const gateArm = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.1, 0.12), amberLedMat)
    gateArm.position.x = 2.4
    gatePivot.add(gateArm)
    scene.add(gatePed, gatePivot)

    const arrivingCarHolder = new THREE.Group()
    arrivingCarHolder.visible = false
    scene.add(arrivingCarHolder)

    // (H) Smart CCTV Cameras + FOV Cones
    const camNodes: { cam: TwinCamera; cone: THREE.Mesh; beacon: THREE.Mesh }[] = []
    data.cameras.forEach((cam) => {
      const cg = new THREE.Group()
      cg.position.set(cam.position.x, cam.position.y, cam.position.z)
      scene.add(cg)
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 14), new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.3 }))
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), new THREE.MeshBasicMaterial({ color: '#10b981' }))
      beacon.position.set(0, -0.24, 0.16)
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(3.2, 4.6, 22, 1, true),
        new THREE.MeshBasicMaterial({ color: '#3b82f6', transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false }),
      )
      cone.position.y = -2.4
      const hit = new THREE.Mesh(new THREE.SphereGeometry(0.85, 10, 10), new THREE.MeshBasicMaterial({ visible: false }))
      cg.add(dome, beacon, cone, hit)
      registerPick(hit, 'cam', cam.id)
      camNodes.push({ cam, cone, beacon })
    })

    const staffGroup = new THREE.Group()
    scene.add(staffGroup)
    const crew = garageCrew(staffGroup, data.bays, shade)
    setAssetsReady(false)
    setLoadIssue('')

    const loadingMgr = new THREE.LoadingManager()
    const draco = new DRACOLoader(loadingMgr).setDecoderPath(DRACO_GLTF_CONFIG).setWorkerLimit(1)
    const loader = new GLTFLoader(loadingMgr).setDRACOLoader(draco)
    let dead = false

    const baseUrl = import.meta.env.BASE_URL
    void Promise.allSettled([
      loader.loadAsync(`${baseUrl}models/garage-coupe.glb`),
      loader.loadAsync(`${baseUrl}models/two-post-lift.glb`),
      loader.loadAsync(`${baseUrl}models/tool-chest.glb`),
      loader.loadAsync(`${baseUrl}models/obd-cart.glb`),
      loader.loadAsync(`${baseUrl}models/parts-rack.glb`),
      loader.loadAsync(`${baseUrl}models/wash-gantry.glb`),
      loader.loadAsync(`${baseUrl}models/alloy-wheel.glb`),
      loader.loadAsync(`${baseUrl}models/wheel-balancer.glb`),
      loader.loadAsync(`${baseUrl}models/air-compressor.glb`),
      loader.loadAsync(`${baseUrl}models/lounge-sofa.glb`),
      loader.loadAsync(`${baseUrl}models/reception-desk.glb`),
      loader.loadAsync(`${baseUrl}models/office-desk.glb`),
    ]).then(([carRes, liftRes, chestRes, cartRes, rackRes, gantryRes, wheelRes, balancerRes, compRes, sofaRes, recDeskRes, offDeskRes]) => {
      if (dead) return
      void crew.ready.then(ok=>{
        if (dead) return
        if (!ok || carRes.status !== 'fulfilled' || liftRes.status !== 'fulfilled') setLoadIssue('Some models could not load. Refresh to retry.')
        setAssetsReady(true)
      })

      if (carRes.status === 'fulfilled') {
        const carTemplate = carRes.value.scene
        const nearCars: {lod:THREE.LOD;color:number;lit:boolean}[]=[]
        const carAt = (color:number,lit=false)=>{
          const lod=new THREE.LOD()
          lod.addLevel(paintClonedCar(carTemplate,color,lit),software?7:16)
          nearCars.push({lod,color,lit})
          return lod
        }
        bayNodes.forEach(({ bay, carHolder }, idx) => {
          if (bay.status === 'Occupied' || bay.currentJob) {
            carHolder.add(carAt(BAY_PAINTS[idx % BAY_PAINTS.length], false))
          }
        })
        washCarHolder.add(carAt(0x0f172a, false))
        detailCarHolder.add(carAt(0xa6101e, true))
        arrivingCarHolder.add(carAt(0x1d4ed8, true))
        inspectionCar.add(carAt(0x485760))
        handoverCar.add(carAt(0xede7da))
        parkingHolders.forEach((ph, i) => {
          ph.add(carAt([0xe2e8f0, 0x334155, 0x1e40af, 0xa6101e][i % 4], false))
        })
        void loader.loadAsync(baseUrl+'intro-sports-car.glb').then(({scene:model})=>{
          if(dead)return
          for(const {lod,color,lit} of nearCars)lod.addLevel(paintClonedCar(model,color,lit),0)
        }).catch(()=>{ /* The lightweight model is already visible. */ })
      }

      if (liftRes.status === 'fulfilled') {
        const t = liftRes.value.scene
        bayNodes.forEach(({ liftHolder }) => {
          const clone = t.clone(true)
          clone.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true })
          liftHolder.add(clone)
        })
      }

      if (chestRes.status === 'fulfilled') {
        const t = chestRes.value.scene
        bayNodes.forEach(({ chestHolder }) => {
          const clone = t.clone(true)
          clone.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true })
          chestHolder.add(clone)
        })
      }

      if (cartRes.status === 'fulfilled') {
        const t = cartRes.value.scene
        bayNodes.forEach(({ bay, cartHolder }) => {
          if (bay.status === 'Occupied' || bay.currentJob) {
            const clone = t.clone(true)
            clone.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true })
            cartHolder.add(clone)
          }
        })
      }

      if (rackRes.status === 'fulfilled') {
        const t = rackRes.value.scene
        rackHolders.forEach((rh) => {
          const clone = t.clone(true)
          clone.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true })
          rh.add(clone)
        })
      }

      if (gantryRes.status === 'fulfilled') {
        const g = gantryRes.value.scene
        g.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true })
        g.scale.setScalar(1.16)
        washGantryHolder.add(g)
      }

      if (wheelRes.status === 'fulfilled') {
        for (const x of [-14.2,-13.42,-12.64,13.2]) {
          const wheel = wheelRes.value.scene.clone(true)
          wheel.position.set(x,0.365,-9.2)
          wheel.traverse(o=>{ if(o instanceof THREE.Mesh) o.castShadow = true })
          scene.add(wheel)
        }
      }

      if (balancerRes.status === 'fulfilled') {
        const t = balancerRes.value.scene
        wheelBalancerHolders.forEach((h) => {
          const clone = t.clone(true)
          clone.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true })
          h.add(clone)
        })
      }

      if (compRes.status === 'fulfilled') {
        const t = compRes.value.scene
        compressorHolders.forEach((h) => {
          const clone = t.clone(true)
          clone.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true })
          h.add(clone)
        })
      }

      if (sofaRes.status === 'fulfilled') {
        const t = sofaRes.value.scene
        ;[loungeSofaAHolder, loungeSofaBHolder].forEach((h) => {
          const clone = t.clone(true)
          clone.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true })
          clone.scale.setScalar(0.96)
          h.add(clone)
        })
      }

      if (recDeskRes.status === 'fulfilled') {
        const clone = recDeskRes.value.scene.clone(true)
        clone.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true })
        clone.scale.setScalar(1.15)
        receptionDeskHolder.add(clone)
      }

      if (offDeskRes.status === 'fulfilled') {
        const t = offDeskRes.value.scene
        ;[officeDeskAHolder, officeDeskBHolder].forEach((h) => {
          h.rotation.y = Math.PI
          const clone = t.clone(true)
          clone.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true })
          clone.scale.setScalar(1.08)
          h.add(clone)
        })
      }
    })

    // ---------- 7. RAYCASTING, WASD WALKTHROUGH & RESIZE ----------
    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    let downPos = { x: 0, y: 0 }

    const stopMotion = () => {
      goalCam = goalTarget = null
      setPlaying(false)
      setAutoOrbit(false)
    }
    controls.addEventListener('start',stopMotion)
    const onDown = (e: PointerEvent) => { stopMotion();renderer.domElement.focus({preventScroll:true}); downPos = { x: e.clientX, y: e.clientY } }
    const onUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return
      const rect = renderer.domElement.getBoundingClientRect()
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointer, camera)
      const hits = raycaster.intersectObjects(pickables, false)
      if (!hits.length) return
      const { kind, id } = hits[0].object.userData as { kind: string; id: string }
      if (kind === 'bay') { setSelectedBayId(id); setSelectedCamId(null); setSelectedZone(null) }
      else if (kind === 'cam') { setSelectedCamId(id); setSelectedBayId(null); setSelectedZone(null) }
      else if (kind === 'zone') { setSelectedZone(id as ZoneFocus); setSelectedBayId(null); setSelectedCamId(null) }
    }
    const keys: Record<string, boolean> = {}
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return
      const key = e.key.toLowerCase()
      if(!['w','a','s','d','arrowup','arrowleft','arrowright','arrowdown','+','=','-'].includes(key) || e.altKey || e.ctrlKey || e.metaKey) return
      const rect=el.getBoundingClientRect()
      if(rect.bottom<0||rect.top>window.innerHeight||document.querySelector('dialog[open]'))return
      e.preventDefault()
      stopMotion()
      if(['+','=','-'].includes(key)) nudgeCamera(0,0,key==='-'?6:-6)
      else keys[key]=true
    }
    const onKeyUp = (e: KeyboardEvent) => { keys[e.key.toLowerCase()] = false }

    renderer.domElement.tabIndex=0
    renderer.domElement.setAttribute('aria-label','Interactive garage. Drag to look around. Move with W A S D or arrow keys.')
    const resetKeys = ()=>Object.keys(keys).forEach(k=>{keys[k]=false})
    window.addEventListener('blur',resetKeys)
    renderer.domElement.addEventListener('pointerdown', onDown)
    renderer.domElement.addEventListener('pointerup', onUp)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)

    const look = (e:PointerEvent)=>{
      if (simRef.current.preset!=='walkthrough' || !e.buttons) return
      stopMotion()
      const offset = controls.target.clone().sub(camera.position)
      const yaw = Math.atan2(offset.x, -offset.z)+e.movementX*0.004
      const pitch = THREE.MathUtils.clamp(Math.atan2(offset.y,Math.hypot(offset.x,offset.z))-e.movementY*0.004,-1.05,0.67)
      controls.target.set(Math.sin(yaw),Math.tan(pitch),-Math.cos(yaw)).multiplyScalar(5).add(camera.position)
    }
    const walkZoom = (e:WheelEvent)=>{
      if(simRef.current.preset!=='walkthrough') return
      e.preventDefault()
      nudgeCamera(0,0,Math.sign(e.deltaY)*3)
    }
    renderer.domElement.addEventListener('pointermove',look)
    renderer.domElement.addEventListener('wheel',walkZoom,{passive:false})

    const ro = new ResizeObserver(() => {
      const w = el.clientWidth
      const h = el.clientHeight
      if (!w || !h) return
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      resize(w,h)
    })
    ro.observe(el)

    let lastTrigger = -1
    let goalCam: THREE.Vector3 | null = null
    let goalTarget: THREE.Vector3 | null = null
    let raf = 0
    let prev = performance.now()

    const animate = (now: number) => {
      const dt = Math.max(0,Math.min(0.25, (now - prev) / 1000))
      prev = now
      const st = simRef.current

      // Smooth Twilight Showroom vs Daylight Studio switch
      const alpha = Math.min(1, 1 - Math.exp(-8 * Math.max(dt, 0.08)))
      const targetBg = st.daylightMode ? new THREE.Color('#dbe4ee') : new THREE.Color('#131b26')
      ;(scene.background as THREE.Color).lerp(targetBg, alpha)
      if (scene.fog instanceof THREE.Fog) scene.fog.color.lerp(targetBg, alpha)
      sun.intensity = THREE.MathUtils.lerp(sun.intensity, st.daylightMode ? 2.4 : 1.12, alpha)
      hemi.intensity = THREE.MathUtils.lerp(hemi.intensity, st.daylightMode ? 1.45 : 0.54, alpha)

      const walk = st.preset==='walkthrough'
      controls.enableRotate = !walk
      controls.enablePan = !walk
      controls.enableZoom = !walk
      frontGlassGroup.visible = st.showFrontGlass
      roofGroup.visible = st.showRoof
      ceiling.visible = camera.position.y<6.5 || camera.position.z>14
      staffGroup.visible = st.showStaff
      controls.autoRotate = st.autoOrbit
      controls.autoRotateSpeed = 0.55

      if (st.presetTrigger !== lastTrigger) {
        lastTrigger = st.presetTrigger
        const [,pos,focus] = views[st.preset]
        goalCam = new THREE.Vector3(...pos)
        goalTarget = new THREE.Vector3(...focus)
        if (st.preset==='mechanic') {
          const bay = data.bays.find(b=>b.position.x===st.bayX && b.id===st.selectedBayId) ?? data.bays[0]
          const shift = new THREE.Vector3((bay?.position.x??-13)+13,0,(bay?.position.z??-2)+2)
          goalCam.add(shift)
          goalTarget.add(shift)
        }
        if(st.preset==='cutaway'||st.preset==='showroom'){
          const scale = Math.max(1,1.72/camera.aspect)
          goalCam.sub(goalTarget).multiplyScalar(Math.min(2.6,scale)).add(goalTarget)
        }
        camera.fov = walk ? 68 : 54
        camera.updateProjectionMatrix()
        // Cut between distant rooms to avoid passing through the intervening walls.
        if (camera.position.distanceTo(goalCam)>13 || walk || lastTrigger===0){
          camera.position.copy(goalCam).lerp(goalTarget,walk ? 0 : -0.09)
          controls.target.copy(goalTarget)
        }
      }
      if (goalCam && goalTarget) {
        const blend = software?1:1 - Math.exp(-5*dt)
        camera.position.lerp(goalCam,blend)
        controls.target.lerp(goalTarget,blend)
        if (camera.position.distanceTo(goalCam)<0.015 && controls.target.distanceTo(goalTarget)<0.015) {
          goalCam = goalTarget = null
        }
      }
      const distance = controls.getDistance()
      const speed = (walk ? 2.7 : THREE.MathUtils.clamp(distance*0.45,3,19)) * dt
      const step = walk ? 0.95 : THREE.MathUtils.clamp(distance*0.13,0.35,5)
      const dx = st.panDeltaX/6*step + (Number(!!(keys.d||keys.arrowright))-Number(!!(keys.a||keys.arrowleft)))*speed
      const dz = -st.panDeltaZ/6*step + (Number(!!(keys.w||keys.arrowup))-Number(!!(keys.s||keys.arrowdown)))*speed
      if (dx || dz || st.zoomDelta) {
        goalCam = goalTarget = null
        const fwd = camera.getWorldDirection(new THREE.Vector3())
        fwd.y = 0
        fwd.normalize()
        const move = new THREE.Vector3(-fwd.z,0,fwd.x).multiplyScalar(dx).addScaledVector(fwd,dz)
        if (walk) {
          move.x = THREE.MathUtils.clamp(camera.position.x+move.x,-41,41)-camera.position.x
          move.z = THREE.MathUtils.clamp(camera.position.z+move.z,-20-20*Math.floor((data.bays.length-1)/6),30)-camera.position.z
          move.y = 1.72-camera.position.y
        }
        camera.position.add(move)
        controls.target.add(move)
        if(st.zoomDelta){
          if(walk) {
            camera.fov=THREE.MathUtils.clamp(camera.fov+st.zoomDelta*1.33,22,88)
            camera.updateProjectionMatrix()
          } else {
            const offset = camera.position.clone().sub(controls.target)
            offset.setLength(THREE.MathUtils.clamp(distance*Math.exp(st.zoomDelta*0.037),controls.minDistance,controls.maxDistance))
            camera.position.copy(controls.target).add(offset)
          }
        }
        st.panDeltaX = st.panDeltaZ = st.zoomDelta = 0
      }

      // Hydraulic 2-Post Lift interpolation
      bayNodes.forEach((n) => {
        const target = st.raisedMap[n.bay.id] ? 1.48 : 0.0
        n.height = THREE.MathUtils.lerp(n.height, target, 1-Math.exp(-3.8*dt))
        n.carriage.position.y = n.height
        const m = n.ringMesh.material as THREE.MeshBasicMaterial
        m.opacity = st.selectedBayId === n.bay.id ? 0.55 + 0.35 * Math.sin(now * 0.006) : 0
      })

      // Wash Gantry oscillation + foam spray particles
      foamPts.visible=st.washRunning
      if (st.washRunning) {
        washGantryHolder.position.z = Math.sin(now * 0.0014) * 2.5
        const attr = foamGeo.getAttribute('position') as THREE.BufferAttribute
        for (let i = 0; i < foamCount; i++) {
          let y = attr.getY(i) - dt * 1.5
          if (y < 0.15) y += 2.6
          attr.setY(i, y)
        }
        attr.needsUpdate = true
      }

      crew.update(dt)

      // CCTV Cone toggles
      camNodes.forEach(({ cam, cone, beacon }) => {
        cone.visible = st.showCones
        const sel = st.selectedCamId === cam.id
        ;(cone.material as THREE.MeshBasicMaterial).color.set(sel ? '#e69f48' : '#3b82f6')
        ;(cone.material as THREE.MeshBasicMaterial).opacity = sel ? 0.28 : 0.12
        ;(beacon.material as THREE.MeshBasicMaterial).color.set(sel ? '#fbbf73' : '#10b981')
      })

      // ANPR Gate Boom & Arriving Car trajectory
      if (st.gateArrivalProgress >= 0 && st.gateArrivalProgress <= 1.05) {
        st.gateArrivalProgress += dt * 0.14
        const p = Math.min(1, st.gateArrivalProgress)
        const gateOpen = p < 0.7 ? THREE.MathUtils.smoothstep(p, 0, 0.2) : 1 - THREE.MathUtils.smoothstep(p, 0.7, 0.95)
        gatePivot.rotation.z = gateOpen * (Math.PI / 2.2)
        inspectionCar.visible = false
        arrivingCarHolder.visible = true
        const startPos = new THREE.Vector3(-13.5, 0.05, 25.0)
        const midPos = new THREE.Vector3(-13.0, 0.05, 13.5)
        const endPos = new THREE.Vector3(st.arrivingTargetX, 0.05, st.arrivingTargetZ)
        const cur = p < 0.45 ? startPos.clone().lerp(midPos, p / 0.45) : midPos.clone().lerp(endPos, THREE.MathUtils.smoothstep((p - 0.45) / 0.55, 0, 1))
        arrivingCarHolder.position.copy(cur)
        const nextP = p < 0.45 ? midPos : endPos
        const dir = new THREE.Vector3().subVectors(nextP, cur)
        if (dir.lengthSq() > 0.001) arrivingCarHolder.rotation.y = Math.atan2(-dir.x, -dir.z)
      } else {
        inspectionCar.visible = true
        gatePivot.rotation.z = THREE.MathUtils.lerp(gatePivot.rotation.z, 0, 0.1)
      }

      controls.update(dt)
      if(el.getBoundingClientRect().bottom>0 && el.getBoundingClientRect().top<window.innerHeight)renderer.render(scene, camera)
      raf = requestAnimationFrame(animate)
    }
    raf = requestAnimationFrame(animate)

    return () => {
      dead = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      renderer.domElement.removeEventListener('pointerdown', onDown)
      renderer.domElement.removeEventListener('pointerup', onUp)
      window.removeEventListener('blur',resetKeys)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      crew.dispose()
      renderer.domElement.removeEventListener('pointermove',look)
      renderer.domElement.removeEventListener('wheel',walkZoom)
      controls.dispose()
      const materials = new Set<THREE.Material>()
      scene.traverse(o=>{
        if (o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Points) {
          o.geometry.dispose()
          for (const mat of Array.isArray(o.material)?o.material:[o.material]) materials.add(mat)
        }
      })
      materials.forEach(m=>m.dispose())
      sun.shadow.dispose()
      draco.dispose()
      textures.forEach((t) => t.dispose())
      envTarget.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    }
  }, [data, isFullscreen,floorReady])

  const selectedBay = useMemo(() => data.bays.find((b) => b.id === selectedBayId) || null, [data.bays, selectedBayId])
  const selectedCam = useMemo(() => data.cameras.find((c) => c.id === selectedCamId) || null, [data.cameras, selectedCamId])
  const occupiedCount = data.bays.filter((b) => b.status === 'Occupied' || Boolean(b.currentJob)).length
  const activeWalkthrough = ZONE_WALKTHROUGH.find((z) => z.id === preset) || ZONE_WALKTHROUGH[0]

  const handleReviewAnpr = async (eventId: string, decision: 'Confirmed' | 'Dismissed') => {
    const event=pendingCctvEvents.find(e=>e.id===eventId)
    const plate=String(event?.detectedPlate||'').replace(/\s/g,'').toUpperCase()
    const match=data.bays.find(b=>plate&&b.currentJob?.reg.replace(/\s/g,'').toUpperCase()===plate)
    if(!liveLoaded||!await reviewAnprEvent(eventId,decision,decision==='Confirmed'?match?.currentJob?.id||'':'')){
      setAnprToast('Review failed. Check camera permissions.');return
    }
    setPendingCctvEvents((old) => old.map((e) => (e.id === eventId ? { ...e, reviewStatus: decision } : e)))
    setAnprToast(`ANPR event ${eventId} marked ${decision}.`)
  }

  const twinContent = (
    <section
      className={
        isFullscreen
          ? 'fixed inset-0 z-[100] grid h-dvh w-screen gap-3 overflow-y-auto bg-[#131b26] p-4'
          : `${panel} grid min-w-0 gap-3 p-2 sm:p-4`
      }
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-xs font-bold tracking-widest text-mint uppercase">
            <span className="size-2 rounded-full bg-[#10b981]" />
            Garage floor · {data.branch.name}
          </p>
          <h2 className="font-display text-2xl font-bold text-ink sm:text-3xl">
            Digital twin
          </h2>
          <p className="text-xs text-muted sm:text-sm">
            {liveLoaded ? 'Branch records connected' : 'Interactive Facility Simulation'} · {occupiedCount}/{data.bays.length} bays active ·{' '}
            {data.cameras.length} smart cameras {assetsReady ? '· 3D floor ready' : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">

          <button className={secondary} onClick={() => setDaylightMode((v) => !v)}>
            {daylightMode ? 'Twilight Showroom' : 'Daylight Studio'}
          </button>
          <button
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#e69f48]/50 bg-[#e69f48]/15 px-4 text-sm font-bold text-[#fbbf73] transition hover:bg-[#e69f48]/25"
            onClick={() => setIsFullscreen((v) => !v)}
          >
            <Icon name={isFullscreen ? 'collapse' : 'expand'} size={16} />
            {isFullscreen ? 'Exit Fullscreen (Esc)' : 'Expand Fullscreen'}
          </button>
          {onClose && !isFullscreen && (
            <button className={secondary} onClick={onClose}>
              <Icon name="close" size={16} /> Close
            </button>
          )}
        </div>
      </div>

      {/* Super Admin Branch Selector */}
      {isAdmin && !isFullscreen && (
        <div className="grid gap-2 sm:grid-cols-3">
          {branches?.map((site) => {
            const bid = site.id
            const f = fleet.find((x) => x.id === bid)
            const m = {name:site.name, repairBays:site.bays,washBays:site.wash}
            const active = activeBranchId === bid
            return (
              <button
                key={bid}
                onClick={() => onBranchChange?.(bid)}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                  active ? 'border-mint bg-[#e69f48]/10' : 'border-line bg-page hover:border-pit/50'
                }`}
              >
                <div>
                  <span className="block font-mono text-xs font-bold text-mint">{bid}</span>
                  <strong className="text-sm text-ink">{m.name}</strong>
                  <span className="block text-xs text-muted">
                    {m.repairBays} lifts · {m.washBays} wash {f && `· ${f.camerasOnline} cameras`}
                  </span>
                </div>
                {active && <Status value="Inspecting 3D" />}
              </button>
            )
          })}
        </div>
      )}

      {anprToast && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-mint/40 bg-mint/15 px-4 py-2 text-sm font-bold text-[#fbbf73]">
          <span className="flex items-center gap-2"><Icon name="camera" size={16} /> {anprToast}</span>
          <button className="text-xs underline" onClick={() => setAnprToast('')}>Dismiss</button>
        </div>
      )}


      <div className="grid gap-2 rounded-xl border border-line bg-page/80 p-2.5">
        <div className="flex flex-wrap gap-1.5">
          {ZONE_WALKTHROUGH.map((z) => (
            <button
              key={z.id}
              onClick={() => jumpPreset(z.id)}
              aria-pressed={preset === z.id}
              className={`min-h-8 rounded-lg px-2.5 text-xs font-bold transition ${
                preset === z.id
                  ? 'bg-[#e69f48] text-[#131b26] shadow-xs'
                  : 'border border-line bg-surface text-ink hover:border-mint/50'
              }`}
            >
              {z.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5 border-t border-line/60 pt-2">
          {[
            ['Front Glass', showFrontGlass, () => setShowFrontGlass((v) => !v)],
            ['Roof Trusses', showRoof, () => setShowRoof((v) => !v)],
            ['Live Staff', showStaff, () => setShowStaff((v) => !v)],
            ['CCTV Cones', showCones, () => setShowCones((v) => !v)],
            ['Wash Gantry', washRunning, () => setWashRunning((v) => !v)],
            ['Auto-Orbit', autoOrbit, () => setAutoOrbit((v) => !v)],
          ].map(([label, on, fn]) => (
            <button
              key={String(label)}
              disabled={label==='Auto-Orbit' && preset==='walkthrough'} onClick={()=>{if(label==='Auto-Orbit')setPlaying(false);(fn as ()=>void)()}}
              aria-pressed={Boolean(on)}
              className={`min-h-8 rounded-lg border px-2.5 text-[11px] font-bold ${
                on ? 'border-[#10b981]/45 bg-[#10b981]/15 text-[#6ee7b7]' : 'border-line bg-surface text-muted'
              }`}
            >
              {String(label)}
            </button>
          ))}
        </div>
      </div>

      {/* Main 3D Canvas + Right Dock */}
      <div className="grid min-w-0 gap-4">
        <div className="relative flex min-h-0 flex-col overflow-hidden rounded-xl border border-line bg-[#131b26]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-page px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="min-h-10 rounded-lg bg-mint px-4 text-sm font-bold text-page" onClick={()=>{
                if(playing)setPlaying(false)
                else if(tourIndex<0||tourIndex===tour.length-1)jumpPreset('showroom',true)
                else jumpPreset(preset,true)
              }}>{playing?'Pause tour':tourIndex>0&&tourIndex<tour.length-1?'Resume tour':'Start tour'}</button>
              <button className={secondary} onClick={()=>stepTour(-1)}>← Prev</button>
              <button className={secondary} onClick={()=>stepTour(1)}>Next →</button>
            </div>
            <span className="text-sm font-bold text-ink" aria-live="polite">{tourIndex>=0 && <span className="mr-2 font-mono text-mint">{tourIndex+1} / {tour.length}</span>}{activeWalkthrough.label}</span>
          </div>
          <div className="relative">
            <div ref={mountRef} className={isFullscreen ? 'h-[76dvh] min-h-96 w-full' : 'h-[62dvh] min-h-96 w-full md:h-[72dvh] md:min-h-[550px]'} />
            {selectedBay && <div className="absolute top-3 right-3 grid max-w-60 gap-2 rounded-lg border border-line bg-page/95 p-3 text-xs text-ink">
              <div className="flex items-center justify-between gap-4"><strong>{selectedBay.name}</strong><button aria-label="Dismiss bay" onClick={()=>setSelectedBayId(null)}>✕</button></div>
              {selectedBay.currentJob?<button onClick={()=>onSelectJob?.(selectedBay.currentJob!.id)} className="text-left text-mint">Open {selectedBay.currentJob.id} · {selectedBay.currentJob.reg}</button>:onNewJob&&<button className={primary} onClick={()=>{setIsFullscreen(false);onNewJob(data.branch.id,selectedBay.name.split(' · ')[0])}}>New job card</button>}
              <button className={secondary} onClick={()=>setRaisedMap(m=>({...m,[selectedBay.id]:!m[selectedBay.id]}))}>{raisedMap[selectedBay.id]?'Lower':'Raise'} lift</button>
            </div>}
            {(!assetsReady || loadIssue) && <p role="status" className="pointer-events-none absolute top-4 left-4 rounded-md bg-page/90 px-3 py-2 text-xs font-bold text-mint">{loadIssue||'Preparing garage and staff…'}</p>}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-linear-to-t from-black/85 to-transparent px-4 pt-14 pb-4">
              <div>
                <p className="font-display text-xl font-bold text-white">{activeWalkthrough.label}</p>
                <p className="mt-0.5 text-xs text-gray-200">{activeWalkthrough.summary}</p>
              </div>
              <button className={secondary+' pointer-events-auto shrink-0'} onClick={()=>setIsFullscreen(v=>!v)}>{isFullscreen?'Exit fullscreen':'Fullscreen'}</button>
            </div>
          </div>
          {/* On-Screen Pan / Zoom Navigation HUD (Always Accessible!) */}
          <div
            aria-label="3D Camera Controls"
            className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-[#161f2c]/95 px-3 py-2 backdrop-blur-sm"
          >
            <div className="flex flex-wrap items-center gap-1">
              <span className="mr-1 font-mono text-[10px] font-bold tracking-wider text-muted uppercase">Pan</span>
              <button type="button" onClick={() => nudgeCamera(-6, 0)} title="Pan Left (A / ←)" className="min-h-10 rounded-md border border-line bg-surface px-2.5 text-xs font-bold text-ink transition hover:border-mint hover:text-mint">← Left</button>
              <button type="button" onClick={() => nudgeCamera(6, 0)} title="Pan Right (D / →)" className="min-h-10 rounded-md border border-line bg-surface px-2.5 text-xs font-bold text-ink transition hover:border-mint hover:text-mint">Right →</button>
              <button type="button" onClick={() => nudgeCamera(0, -6)} title="Move Forward (W / ↑)" className="min-h-10 rounded-md border border-line bg-surface px-2.5 text-xs font-bold text-ink transition hover:border-mint hover:text-mint">↑ Forward</button>
              <button type="button" onClick={() => nudgeCamera(0, 6)} title="Move Back (S / ↓)" className="min-h-10 rounded-md border border-line bg-surface px-2.5 text-xs font-bold text-ink transition hover:border-mint hover:text-mint">↓ Back</button>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <span className="mr-1 font-mono text-[10px] font-bold tracking-wider text-muted uppercase">Zoom</span>
              <button type="button" onClick={() => nudgeCamera(0, 0, -6)} title="Zoom In" className="min-h-10 rounded-md border border-line bg-surface px-2.5 text-xs font-bold text-ink transition hover:border-mint hover:text-mint">Zoom +</button>
              <button type="button" onClick={() => nudgeCamera(0, 0, 6)} title="Zoom Out" className="min-h-10 rounded-md border border-line bg-surface px-2.5 text-xs font-bold text-ink transition hover:border-mint hover:text-mint">Zoom −</button>
              <button type="button" onClick={() => jumpPreset('showroom')} title="Reset Showroom View" className="min-h-10 rounded-md border border-mint/40 bg-[#e69f48]/15 px-2.5 text-xs font-bold text-[#fbbf73] transition hover:bg-[#e69f48]/25">Reset</button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-4 py-2 text-xs font-semibold text-muted">
            <span className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-[#10b981]" /> Open</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-[#e69f48]" /> Occupied / Active Lift</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-[#3b82f6]" /> Animated staff</span>
              <span>{preset==='walkthrough'?'Drag to look · WASD / arrows to walk · Scroll to zoom':'Drag to orbit · Right-drag / arrows to pan · Pinch or scroll to zoom'}</span>
            </span>
            <span className="font-mono text-mint uppercase">
              {preset === 'walkthrough' ? 'WASD FREE WALK (1.75M)' : `${activeWalkthrough.label}`}
            </span>
          </div>
        </div>

        {/* Right Side Inspector: Real Zone Preview Card + Bay/Cam Matrix */}
        <div className="grid min-w-0 content-start gap-3 md:grid-cols-2 xl:grid-cols-3">
          {/* Active Zone Photorealistic Reference Card */}
          <div className="overflow-hidden rounded-xl border border-line bg-page">
            <img src={activeWalkthrough.photo} alt={activeWalkthrough.label} className="h-32 w-full object-cover" onError={(e) => (e.currentTarget.hidden = true)} />
            <div className="grid gap-1.5 p-3">
              <div className="flex items-center justify-between">
                <strong className="text-sm text-ink">{activeWalkthrough.label}</strong>
                <span className="font-mono text-[10px] font-bold text-mint uppercase">Zone View</span>
              </div>
              <p className="text-xs text-muted">{activeWalkthrough.summary}</p>
              {activeWalkthrough.route && onNavigate && (!routes || routes.includes(activeWalkthrough.route) || activeWalkthrough.route==='Dashboard') && (
                <button className={`${secondary} !min-h-8 mt-1 w-fit !px-3 text-xs`} onClick={() => onNavigate(activeWalkthrough.route!)}>
                  Open {activeWalkthrough.route} <Icon name="arrow" size={13} />
                </button>
              )}
            </div>
          </div>

          {/* Bay / Cam / Zone Selected Details */}
          {(selectedBay || selectedCam || selectedZone) && (
            <div className="rounded-xl border border-mint/45 bg-surface p-3.5">
              {selectedBay && (
                <div className="grid gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-bold text-mint">{selectedBay.id}</span>
                      <h3 className="text-base font-bold text-ink">{selectedBay.name}</h3>
                    </div>
                    <Status value={selectedBay.status} />
                  </div>
                  {selectedBay.currentJob ? (
                    <div className="rounded-lg border border-line bg-page p-2.5 text-xs">
                      <p className="font-bold text-ink">{selectedBay.currentJob.id} · {selectedBay.currentJob.vehicle}</p>
                      <p className="font-mono text-muted">{selectedBay.currentJob.reg} · {selectedBay.currentJob.tech}</p>
                      <div className="mt-2 flex items-center justify-between">
                        <Status value={selectedBay.currentJob.status} />
                        {onSelectJob && (
                          <button className="font-bold text-pit underline" onClick={() => onSelectJob(selectedBay.currentJob!.id)}>Open Job</button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs font-bold text-[#34d399]">Open bay ready for vehicle assignment.</p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {!selectedBay.currentJob && onNewJob && <button className={primary} onClick={()=>{setIsFullscreen(false);onNewJob(data.branch.id,selectedBay.name.split(' · ')[0])}}>New job card</button>}
                    <button className={`${secondary} !min-h-9 text-xs`} onClick={() => setRaisedMap((m) => ({ ...m, [selectedBay.id]: !m[selectedBay.id] }))}>
                      {raisedMap[selectedBay.id] ? 'Lower Lift' : 'Raise 2-Post Lift'}
                    </button>
                  </div>
                  {selectedBay.currentJob && (
                    <QrCodeCard
                      compact
                      value={`GARAGEOS:JOB:${selectedBay.currentJob.id}:${selectedBay.currentJob.reg}`}
                      title={selectedBay.currentJob.id}
                      size={88}
                    />
                  )}
                </div>
              )}

              {selectedCam && (
                <div className="grid gap-2">
                  <span className="font-mono text-xs font-bold text-mint">{selectedCam.id} · {selectedCam.zone}</span>
                  <h3 className="text-sm font-bold text-ink">{selectedCam.name}</h3>
                  <CameraPlayer cam={selectedCam}/>
                  {pendingCctvEvents.filter(e=>e.cameraId===selectedCam.id).slice(0, 1).map((ev) => (
                    <div key={String(ev.id)} className="flex items-center justify-between rounded bg-page p-2 text-xs">
                      <span><strong>{String(ev.detectedPlate || 'Vehicle')}</strong> · {String(ev.reviewStatus || 'Pending')}</span>
                      {ev.reviewStatus === 'Pending Review' && (
                        <span className="flex gap-1">
                          <button className="rounded bg-[#10b981] px-2 py-0.5 font-bold text-[#0b131d]" onClick={() => void handleReviewAnpr(String(ev.id), 'Confirmed')}>Confirm</button>
                          <button className="rounded bg-[#f43f5e] px-2 py-0.5 font-bold text-white" onClick={() => void handleReviewAnpr(String(ev.id), 'Dismissed')}>Dismiss</button>
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {selectedZone && (
                <div className="grid gap-1 text-xs">
                  <strong className="text-sm text-ink capitalize">{selectedZone} Zone</strong>
                  <p className="text-muted">Select a bay or camera for details.</p>
                </div>
              )}
            </div>
          )}

          {/* Bay List */}
          <div className="rounded-xl border border-line bg-page p-3">
            <div className="flex items-center justify-between text-xs font-bold tracking-wider text-muted uppercase">
              <span>Hydraulic Service Bays</span>
              <span className="font-mono text-mint">{occupiedCount}/{data.bays.length}</span>
            </div>
            <div className="mt-2 grid gap-1.5">
              {data.bays.map((b) => (
                <button
                  key={b.id}
                  onClick={() => { setSelectedBayId(b.id); setSelectedCamId(null); setSelectedZone(null); jumpPreset('mechanic',false,b.position.x) }}
                  className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                    selectedBayId === b.id ? 'border-mint bg-surface' : 'border-line bg-surface/65 hover:border-pit/45'
                  }`}
                >
                  <span className="min-w-0 truncate">
                    <strong className="text-ink">{b.name}</strong>
                    {b.currentJob && <span className="block truncate text-[11px] text-muted">{b.currentJob.id} · {b.currentJob.vehicle}</span>}
                  </span>
                  <Status value={b.currentJob ? b.currentJob.status : b.status} />
                </button>
              ))}
            </div>
          </div>

          {/* Replay Scrubber */}
          {data.replayEvents.length > 0 && (
            <div className="rounded-xl border border-line bg-page p-3">
              <div className="flex items-center justify-between text-xs font-bold text-muted uppercase">
                <span>CCTV Timeline Replay</span>
                <button className="rounded border border-line bg-surface px-2 py-0.5 text-[11px] text-mint" onClick={() => setReplayPlaying((v) => !v)}>
                  {replayPlaying ? 'Pause' : 'Play'}
                </button>
              </div>
              <input
                type="range"
                min={0}
                max={Math.max(0, data.replayEvents.length - 1)}
                value={replayIdx}
                onChange={(e) => { setReplayPlaying(false); setReplayIdx(Number(e.target.value)) }}
                className="mt-2 w-full accent-[#e69f48]"
              />
              {data.replayEvents[replayIdx] && (
                <p className="mt-1 text-xs text-ink">
                  <span className="font-mono text-mint uppercase">[{data.replayEvents[replayIdx].source}]</span> {data.replayEvents[replayIdx].label}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Real-Time Hardware Camera Console (WebRTC / getUserMedia + CCTV Fallback) */}
      <LiveCameraFeed branchName={data.branch.name} defaultZone="Main Entrance" />

      {/* Multi-Feed Live CCTV Wall (Reference 4 Style!) */}
      <CameraWall cameras={liveLoaded?data.cameras:[]} branch={activeBranchId} admin={isAdmin} select={id=>{setSelectedCamId(id);setSelectedBayId(null);jumpPreset('cctv')}} reload={()=>void fetchDigitalTwin(activeBranchId).then(d=>{if(d)setData(old=>({...old,cameras:(d as unknown as TwinPayload).cameras.filter(c=>c.protocol!=='SIMULATED')}))})}/>
    </section>
  )
  return isFullscreen ? createPortal(twinContent, document.body) : twinContent
}
