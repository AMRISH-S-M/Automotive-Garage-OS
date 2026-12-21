import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { DRACOLoader, DRACO_GLTF_CONFIG } from 'three/addons/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { money, services } from '../pitlane'
import { Icon, panel, primary, secondary, Status } from '../pitlane-ui'
import QrCodeCard from './QrCodeCard'

type WashMode = 'foam' | 'underbody' | 'interior' | 'ceramic'

const MODE_META: Record<
  WashMode,
  { label: string; badge: string; paint: number; clearcoat: number; fog: string; accent: string; desc: string }
> = {
  foam: {
    label: 'Snow Foam Wash',
    badge: 'pH-Neutral Active Spray',
    paint: 0x1e40af,
    clearcoat: 0.9,
    fog: '#38bdf8',
    accent: '#38bdf8',
    desc: 'High-volume snow foam blanket with spinning soft-touch cobalt brushes and gentle rinse.',
  },
  underbody: {
    label: 'Underbody Rinse',
    badge: 'Chassis High-Pressure Jets',
    paint: 0x475569,
    clearcoat: 0.85,
    fog: '#60a5fa',
    accent: '#60a5fa',
    desc: 'Targeted upward high-pressure spray jets flushing mud, salt, and road grime from arches & chassis.',
  },
  interior: {
    label: 'Interior Deep Clean',
    badge: 'Cabin Steam & Sanitization',
    paint: 0x1f2937,
    clearcoat: 0.95,
    fog: '#e69f48',
    accent: '#e69f48',
    desc: 'Warm ambient cabin inspection glow for steam extraction, upholstery shampoo & leather conditioning.',
  },
  ceramic: {
    label: '9H Ceramic Shield',
    badge: 'Hydrophobic Mirror Gloss',
    paint: 0xa6101e,
    clearcoat: 1.0,
    fog: '#fbbf73',
    accent: '#e69f48',
    desc: 'Two-stage paint correction under honeycomb inspection LEDs delivering mirror-gloss hydrophobic protection.',
  },
}

function inferMode(serviceName: string): WashMode {
  const s = serviceName.toLowerCase()
  if (s.includes('underbody')) return 'underbody'
  if (s.includes('interior') || s.includes('seat') || s.includes('dashboard') || s.includes('vacuum')) return 'interior'
  if (s.includes('ceramic') || s.includes('polish') || s.includes('wax') || s.includes('detailing') || s.includes('monsoon'))
    return 'ceramic'
  return 'foam'
}

export default function InteractiveCarWash({
  selectedServiceIndex = 1,
  onSelectService,
  onBook,
  vehicleReg = '', classIndex=0,branchPrice=749,
  compact = false,
}: {
  selectedServiceIndex?: number
  onSelectService?: (index: number) => void
  onBook?: (serviceIndex: number) => void
  classIndex?:number
  branchPrice?:number
  vehicleReg?: string
  compact?: boolean
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [mode, setMode] = useState<WashMode>(() => inferMode(services[selectedServiceIndex]?.[0] || ''))
  const modeRef = useRef<WashMode>(mode)
  modeRef.current = mode

  useEffect(() => {
    setMode(inferMode(services[selectedServiceIndex]?.[0] || ''))
  }, [selectedServiceIndex])

  useEffect(() => {
    const el = hostRef.current
    if (!el) return
    const width = el.clientWidth || 640
    const height = el.clientHeight || (compact ? 250 : 340)

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#131b26')

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.2, 60)
    camera.position.set(5.4, 2.75, 5.8)

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    } catch {
      return
    }
    renderer.setSize(width, height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.shadowMap.enabled = true
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.12
    el.innerHTML = ''
    el.appendChild(renderer.domElement)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.autoRotate = true
    controls.autoRotateSpeed = 0.85
    controls.target.set(0, 0.85, 0)
    controls.minDistance = 4.2
    controls.maxDistance = 12
    controls.maxPolarAngle = Math.PI / 2.08

    // Lighting
    const hemi = new THREE.HemisphereLight('#dceeff', '#121923', 0.95)
    scene.add(hemi)
    const key = new THREE.DirectionalLight('#fff6e8', 2.2)
    key.position.set(4, 7, 5)
    key.castShadow = true
    const rim = new THREE.DirectionalLight('#60a5fa', 1.8)
    rim.position.set(-5, 3.5, -4)
    const accentLight = new THREE.PointLight('#38bdf8', 3.4, 14)
    accentLight.position.set(0, 3.4, 0)
    scene.add(key, rim, accentLight)

    // Wet epoxy studio floor + stainless drain grate
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.MeshStandardMaterial({ color: '#1a2432', roughness: 0.16, metalness: 0.35 }),
    )
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    scene.add(floor)

    const grate = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 5.2),
      new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.85, roughness: 0.28 }),
    )
    grate.rotation.x = -Math.PI / 2
    grate.position.y = 0.008
    scene.add(grate)

    // Honeycomb LED detailing ceiling grid
    const gridMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#dbeeff',
      emissiveIntensity: 1.8,
    })
    for (let i = -2; i <= 2; i++) {
      const bx = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.06, 0.07), gridMat)
      bx.position.set(0, 3.55, i * 1.15)
      const bz = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 5.6), gridMat)
      bz.position.set(i * 1.15, 3.55, 0)
      scene.add(bx, bz)
    }

    // Back glass panel frame
    const glassBack = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 3.6, 0.06),
      new THREE.MeshPhysicalMaterial({ color: '#60a5fa', transparent: true, opacity: 0.12, roughness: 0.08 }),
    )
    glassBack.position.set(0, 1.8, -3.5)
    scene.add(glassBack)

    // Car container + paint material ref
    const carHolder = new THREE.Group()
    scene.add(carHolder)
    let bodyMat: THREE.MeshPhysicalMaterial | null = null

    // Sculta Wash Gantry container
    const gantryHolder = new THREE.Group()
    scene.add(gantryHolder)

    // Foam / Spray / Ceramic shimmer particles
    const pCount = 180
    const pPos = new Float32Array(pCount * 3)
    for (let i = 0; i < pCount; i++) {
      pPos[i * 3] = (Math.random() - 0.5) * 3.8
      pPos[i * 3 + 1] = Math.random() * 2.8
      pPos[i * 3 + 2] = (Math.random() - 0.5) * 1.4
    }
    const pGeo = new THREE.BufferGeometry()
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3))
    const pMat = new THREE.PointsMaterial({ color: '#38bdf8', size: 0.11, transparent: true, opacity: 0.85 })
    const sprayPoints = new THREE.Points(pGeo, pMat)
    gantryHolder.add(sprayPoints)

    const mgr = new THREE.LoadingManager()
    const draco = new DRACOLoader(mgr).setDecoderPath(DRACO_GLTF_CONFIG).setWorkerLimit(1)
    const loader = new GLTFLoader(mgr).setDRACOLoader(draco)
    let dead = false

    void loader.loadAsync(`${import.meta.env.BASE_URL}intro-sports-car.glb`).then((gltf) => {
      if (dead) return
      const car = gltf.scene
      bodyMat = new THREE.MeshPhysicalMaterial({
        color: MODE_META[modeRef.current].paint,
        metalness: 0.58,
        roughness: 0.16,
        clearcoat: MODE_META[modeRef.current].clearcoat,
        clearcoatRoughness: 0.02,
      })
      car.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return
        o.castShadow = true
        if (o.name.toLowerCase() === 'body') o.material = bodyMat!
      })
      car.scale.setScalar(0.92)
      carHolder.add(car)
    })

    // Load Sculta-built parametric wash-gantry.glb!
    void loader.loadAsync(`${import.meta.env.BASE_URL}models/wash-gantry.glb`).then((gltf) => {
      if (dead) return
      const g = gltf.scene
      g.traverse((o) => {
        if (o instanceof THREE.Mesh) o.castShadow = true
      })
      // Sculta outputs Z-up? Let's orient cleanly for Three.js Y-up
      g.scale.setScalar(0.96)
      gantryHolder.add(g)
    })

    const onResize = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      if (!w || !h) return
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    const ro = new ResizeObserver(onResize)
    ro.observe(el)

    let raf = 0
    let prev = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - prev) / 1000)
      prev = now
      const m = modeRef.current
      const meta = MODE_META[m]

      if (bodyMat) {
        bodyMat.color.lerp(new THREE.Color(meta.paint), 0.1)
        bodyMat.clearcoat = meta.clearcoat
      }
      accentLight.color.lerp(new THREE.Color(meta.accent), 0.1)
      pMat.color.set(meta.fog)
      gridMat.emissive.set(m === 'ceramic' || m === 'interior' ? '#fff3d6' : '#dbeeff')

      gantryHolder.visible = m === 'foam' || m === 'underbody'
      gantryHolder.position.z = Math.sin(now * 0.0012) * 2.0

      const attr = pGeo.getAttribute('position') as THREE.BufferAttribute
      for (let i = 0; i < pCount; i++) {
        let y = attr.getY(i)
        if (m === 'underbody') {
          y += dt * 2.1
          if (y > 1.05) y = 0.04
        } else {
          y -= dt * 1.6
          if (y < 0.08) y = 2.65
        }
        attr.setY(i, y)
      }
      attr.needsUpdate = true

      controls.update()
      renderer.render(scene, camera)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    return () => {
      dead = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      controls.dispose()
      draco.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    }
  }, [compact])

  const priced=(rate:number)=>Math.round((rate+branchPrice-749)*(1+classIndex*.18))
  const activeService = services[selectedServiceIndex] || services[1]
  const meta = MODE_META[mode]

  return (
    <section className={`${panel} grid gap-4 p-4`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold tracking-widest text-mint uppercase">
            <Icon name="wash" size={14} /> Interactive 3D Car Wash &amp; Detailing Studio
          </p>
          <h3 className="font-display text-xl font-bold text-ink">{activeService[0]}</h3>
          <p className="text-xs text-muted">{meta.desc}</p>
        </div>
        <Status value={meta.badge} />
      </div>

      {/* Mode toggles */}
      <div className="flex flex-wrap gap-1.5">
        {(['foam', 'underbody', 'interior', 'ceramic'] as WashMode[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={mode === k}
            onClick={() => {
              setMode(k)
              const match = k === 'foam' ? 1 : k === 'underbody' ? 3 : k === 'interior' ? 5 : 13
              onSelectService?.(match)
            }}
            className={`min-h-9 rounded-lg px-3 text-xs font-bold transition ${
              mode === k
                ? 'bg-[#e69f48] text-[#131b26] shadow-xs'
                : 'border border-line bg-raised text-ink hover:border-mint/50'
            }`}
          >
            {MODE_META[k].label}
          </button>
        ))}
      </div>

      <div className={`grid gap-4 ${compact ? '' : 'xl:grid-cols-[1.45fr_.85fr]'}`}>
        <div className="overflow-hidden rounded-xl border border-line bg-[#131b26]">
          <div ref={hostRef} className={compact ? 'h-[250px] w-full' : 'h-[340px] w-full'} />
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-3 py-2 text-[11px] font-semibold text-muted">
            <span>Sculta Wash Gantry · Draco 3D Coupe · Drag to rotate</span>
            <span className="font-mono text-mint">
              {money(priced(activeService[2]))} · {activeService[3]} min
            </span>
          </div>
        </div>

        {!compact && (
          <div className="grid content-start gap-3">
            
            {onBook && (
              <button className={primary} onClick={() => onBook(selectedServiceIndex)}>
                <Icon name="check" size={16} /> Book {activeService[0]} ({money(priced(activeService[2]))})
              </button>
            )}
            <div className="grid grid-cols-2 gap-1.5">
              {[1, 3, 5, 13].map((idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    onSelectService?.(idx)
                    setMode(inferMode(services[idx][0]))
                  }}
                  className={`${secondary} !min-h-10 justify-between !px-2.5 text-xs`}
                >
                  <span className="truncate">{services[idx][0]}</span>
                  <span className="font-mono text-mint">{money(priced(services[idx][2]))}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
