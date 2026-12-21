import * as THREE from 'three'
import { DRACOLoader, DRACO_GLTF_CONFIG } from 'three/addons/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const ARRIVAL = 3.65
const HEADLIGHT_ON = ARRIVAL + 0.12
const REVEAL = HEADLIGHT_ON + 0.38
const radius = 0.354
const wheelNames = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'] as const
const DEPTH = 6.4
const SAMPLES = 120
const approach = (s: number) => 0.25 * (1 - s) + 0.75 * (1 - s) ** 1.8
const motionAt = (time: number) => {
  const t = THREE.MathUtils.clamp(time / ARRIVAL, 0, 1)
  return 1 - (1 - t) ** 1.75
}

function makeDarkStudioEnvironment() {
  const studio = new THREE.Scene()
  studio.background = new THREE.Color(0x0b1119)
  const roomBox = new THREE.Mesh(
    new THREE.BoxGeometry(26, 12, 26),
    new THREE.MeshBasicMaterial({ color: 0x0e1520, side: THREE.BackSide }),
  )
  studio.add(roomBox)
  // Crisp cool overhead showroom LED light-bars + warm amber roofline strips for Metallic Rosso Crimson clearcoat
  const tubeMat = new THREE.MeshBasicMaterial({ color: 0xf4f8ff })
  ;[
    [-2.4, 5.2, 0, 9.0, 0.14, 0.22],
    [2.4, 5.2, -1.2, 9.0, 0.14, 0.22],
    [0, 4.9, 4.5, 7.6, 0.12, 0.18],
  ].forEach(([x, y, z, w, h, d]) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), tubeMat)
    bar.position.set(x, y, z)
    studio.add(bar)
  })
  // Warm amber architectural LED strip & cool steel-blue side softbox
  const warmSide = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.55, 9), new THREE.MeshBasicMaterial({ color: 0xe69f48 }))
  warmSide.position.set(-9.5, 2.1, -0.5)
  const coolSide = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.55, 9), new THREE.MeshBasicMaterial({ color: 0x60a5fa }))
  coolSide.position.set(9.5, 2.3, 0)
  studio.add(warmSide, coolSide)
  return studio
}

function makeGlowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  gradient.addColorStop(0, 'rgba(244,252,255,1)')
  gradient.addColorStop(0.16, 'rgba(175,228,255,.72)')
  gradient.addColorStop(0.45, 'rgba(117,204,247,.2)')
  gradient.addColorStop(1, 'rgba(117,204,247,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(canvas)
}

function makeFloorAlphaMap() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const grad = ctx.createRadialGradient(128, 128, 28, 128, 128, 128)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(0.58, 'rgba(255,255,255,0.72)')
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 256, 256)
  return new THREE.CanvasTexture(canvas)
}

function makeFloorTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#05070a'
  ctx.fillRect(0, 0, 256, 256)
  // Subtle micro-concrete epoxy grain
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 256
    const y = Math.random() * 256
    const v = Math.floor(6 + Math.random() * 14)
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`
    ctx.fillRect(x, y, 1.4, 1.4)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(8, 8)
  return tex
}

function disposeModel(root: THREE.Object3D) {
  const materials = new Set<THREE.Material>()
  const geometries = new Set<THREE.BufferGeometry>()
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    geometries.add(o.geometry)
    for (const material of Array.isArray(o.material) ? o.material : [o.material]) {
      materials.add(material)
    }
  })
  geometries.forEach((g) => g.dispose())
  materials.forEach((m) => m.dispose())
}

export function mountDrive(host: HTMLElement, ready: () => void, arrived: () => void, failed: () => void) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setClearColor(0x000000, 0)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.02
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.domElement.style.cssText = 'display:block; width:100%; height:100%;'
  renderer.domElement.setAttribute('aria-hidden', 'true')
  host.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 80)
  camera.position.set(0, 1.34, -9.3)
  camera.lookAt(0, 0.94, 2)

  const pmrem = new THREE.PMREMGenerator(renderer)
  const studioScene = makeDarkStudioEnvironment()
  const environment = pmrem.fromScene(studioScene, 0.025)
  scene.environment = environment.texture
  // Controlled twilight studio reflections so Metallic Rosso Crimson clearcoat shines vividly
  scene.environmentIntensity = 1.15
  studioScene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose()
      if (o.material instanceof THREE.Material) o.material.dispose()
    }
  })
  pmrem.dispose()

  scene.add(new THREE.HemisphereLight(0xaec8f0, 0x101824, 0.58))
  const key = new THREE.DirectionalLight(0xfff4e6, 2.4)
  key.position.set(-6.0, 8.2, 1.5)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.camera.near = 1
  key.shadow.camera.far = 30
  key.shadow.camera.left = -8
  key.shadow.camera.right = 8
  key.shadow.camera.top = 8
  key.shadow.camera.bottom = -8
  const rim = new THREE.DirectionalLight(0x60a5fa, 3.1)
  rim.position.set(6.2, 3.8, 7.8)
  const edge = new THREE.DirectionalLight(0xe69f48, 1.65)
  edge.position.set(-8.8, 2.6, 3.2)
  const warmAccent = new THREE.DirectionalLight(0xf2b56b, 1.1)
  warmAccent.position.set(7.5, 1.4, -7.2)
  scene.add(key, rim, edge, warmAccent)

  // Wet-epoxy bay floor beneath parked car — radial feathered so headlights & bodywork reflect organically
  const floorTex = makeFloorTexture()
  const floorAlpha = makeFloorAlphaMap()
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x040609,
    map: floorTex,
    alphaMap: floorAlpha,
    roughness: 0.28,
    metalness: 0.22,
    envMapIntensity: 0.65,
    transparent: true,
    opacity: 0.62,
  })
  const bayFloor = new THREE.Mesh(new THREE.CircleGeometry(13.5, 48), floorMat)
  bayFloor.rotation.x = -Math.PI / 2
  bayFloor.position.set(-2.5, 0.002, -1.6)
  bayFloor.receiveShadow = true
  scene.add(bayFloor)

  const rig = new THREE.Group()
  scene.add(rig)

  const shadowTexture = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}intro-car-shadow.png`)
  const shadowMaterial = new THREE.MeshBasicMaterial({
    color: 0x010203,
    alphaMap: shadowTexture,
    transparent: true,
    opacity: 0.97,
    depthWrite: false,
  })
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.68, 5.25), shadowMaterial)
  shadow.rotation.x = -Math.PI / 2
  shadow.position.set(0, 0.012, 0.08)
  rig.add(shadow)

  const glow = makeGlowTexture()
  const headlightSpot = new THREE.SpotLight(0xdaf3ff, 0, 18, Math.PI / 4.8, 0.65, 1.4)
  headlightSpot.position.set(0, 0.75, -1.8)
  headlightSpot.target.position.set(0, 0.1, -9)
  rig.add(headlightSpot, headlightSpot.target)

  const beams = [-0.73, 0.73].map((x) => {
    const lens = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glow,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        opacity: 0,
      }),
    )
    lens.position.set(x, 0.685, -1.94)
    lens.scale.set(0.48, 0.36, 1)
    const spill = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 5.9),
      new THREE.MeshBasicMaterial({
        map: glow,
        transparent: true,
        depthWrite: false,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        color: 0x99dcff,
        toneMapped: false,
      }),
    )
    spill.rotation.x = -Math.PI / 2
    spill.position.set(x, 0.018, -4.15)
    rig.add(lens, spill)
    return { lens, spill }
  })

  const loading = new THREE.LoadingManager()
  const decoder = new DRACOLoader(loading).setDecoderPath(DRACO_GLTF_CONFIG).setWorkerLimit(1)
  const loader = new GLTFLoader(loading).setDRACOLoader(decoder)

  let dead = false
  let frame = 0
  let start = 0
  let clock = 0
  let model: THREE.Object3D | undefined
  let tailLampMat: THREE.MeshPhysicalMaterial | undefined
  let headLampMat: THREE.MeshPhysicalMaterial | undefined
  let drlMat: THREE.MeshStandardMaterial | undefined
  let parkX = -2.5
  let lateral = 9
  let distances: number[] = []
  let wheels: { pivot: THREE.Group; rotor: THREE.Group; front: boolean; side: number }[] = []

  const heading = (s: number) => -Math.atan((lateral * (0.25 + 1.35 * (1 - s) ** 0.8)) / DEPTH)
  const travelled = (s: number) => {
    const index = s * SAMPLES
    const i = Math.min(SAMPLES - 1, Math.floor(index))
    return THREE.MathUtils.lerp(distances[i], distances[i + 1], index - i)
  }

  const draw = (time: number) => {
    clock = time
    const s = motionAt(time)
    rig.position.set(parkX - lateral * approach(s), 0, -1.55 + DEPTH * (1 - s))
    const yaw = heading(s)
    rig.rotation.y = yaw

    // Realistic braking suspension kinematics: gentle forward weight transfer settling at rest
    const brakeWindow = THREE.MathUtils.smoothstep(time, 0.35, 1.4) * (1 - THREE.MathUtils.smoothstep(time, ARRIVAL - 0.55, ARRIVAL + 0.15))
    const rebound = Math.sin(THREE.MathUtils.clamp((time - (ARRIVAL - 0.25)) * 7.5, 0, Math.PI)) * (time > ARRIVAL - 0.25 && time < ARRIVAL + 0.25 ? 0.004 : 0)
    rig.rotation.x = -brakeWindow * 0.011 + rebound

    const a = Math.max(0, s - 0.002)
    const b = Math.min(1, s + 0.002)
    const curvature = (heading(b) - heading(a)) / (travelled(b) - travelled(a))
    const straighten = 1 - THREE.MathUtils.smoothstep(s, 0.91, 1)
    const steer = THREE.MathUtils.clamp(Math.atan(2.65 * curvature) * straighten, -0.32, 0.32)
    const distance = travelled(s)
    for (const wheel of wheels) {
      const trackDistance = distance + wheel.side * 0.83 * (yaw - heading(0))
      wheel.pivot.rotation.y = wheel.front ? steer * (1 - wheel.side * steer * 0.3) : 0
      wheel.rotor.rotation.x = (-trackDistance / radius) * (wheel.front ? 1.019 : 1)
    }

    const ignition = THREE.MathUtils.smoothstep(time, HEADLIGHT_ON, HEADLIGHT_ON + 0.22)
    headlightSpot.intensity = ignition * 7.6
    if (headLampMat) {
      headLampMat.emissiveIntensity = 0.45 + ignition * 3.6
    }
    if (drlMat) {
      drlMat.emissiveIntensity = 1.25 + ignition * 2.8
    }
    if (tailLampMat) {
      const brakingIntensity = time < ARRIVAL ? 1.2 + brakeWindow * 1.6 : 0.65
      tailLampMat.emissiveIntensity = brakingIntensity
    }

    for (const { lens, spill } of beams) {
      lens.visible = spill.visible = ignition > 0
      lens.material.opacity = ignition * 0.98
      spill.material.opacity = ignition * 0.44
    }
    renderer.render(scene, camera)
  }

  const renderFrame = (now: number) => {
    if (dead) return
    const t = Math.min((now - start) / 1000, REVEAL)
    draw(t)
    if (t < REVEAL) frame = requestAnimationFrame(renderFrame)
    else arrived()
  }

  const resize = () => {
    const { width, height } = host.getBoundingClientRect()
    if (!width || !height) return
    camera.aspect = width / height
    const mobile = width < 640
    const startX = mobile ? -2.2 : 0
    const cameraZ = mobile ? -13.6 : width / height < 1.35 ? -10.8 : -9.3
    parkX = mobile ? startX : -Math.min(4.6, camera.aspect * 1.32)
    lateral = mobile ? 5.4 : Math.max(7.5, 5.6 * camera.aspect)
    bayFloor.position.x = parkX
    distances = [0]
    for (let i = 1; i <= SAMPLES; i++) {
      const dx = lateral * (approach((i - 1) / SAMPLES) - approach(i / SAMPLES))
      distances.push(distances[i - 1] + Math.hypot(dx, DEPTH / SAMPLES))
    }
    camera.position.set(startX, 1.34, cameraZ)
    camera.lookAt(startX, mobile ? 2.8 : 0.94, 2)
    camera.fov = mobile ? 40 : 35
    camera.updateProjectionMatrix()
    renderer.setSize(width, height, false)
    if (model) draw(clock)
  }

  const replay = () => {
    if (!model || dead || !distances.length) return
    cancelAnimationFrame(frame)
    start = performance.now()
    draw(0)
    frame = requestAnimationFrame(renderFrame)
  }

  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()
  const contextLost = () => {
    cancelAnimationFrame(frame)
    if (!dead) failed()
  }
  renderer.domElement.addEventListener('webglcontextlost', contextLost)

  void loader
    .loadAsync(`${import.meta.env.BASE_URL}intro-sports-car.glb`)
    .then((gltf) => {
      if (dead) {
        disposeModel(gltf.scene)
        return
      }
      model = gltf.scene
      rig.add(model)

      // Metallic Rosso Crimson signature showroom finish — matches reference detailing studio & warm amber LEDs
      const body = model.getObjectByName('body')
      if (body instanceof THREE.Mesh && body.material instanceof THREE.MeshStandardMaterial) {
        const original = body.material
        body.material = new THREE.MeshPhysicalMaterial({
          color: 0xa6101e,
          metalness: 0.62,
          roughness: 0.19,
          clearcoat: 1.0,
          clearcoatRoughness: 0.025,
          ior: 1.56,
          specularIntensity: 1.0,
          envMapIntensity: 1.18,
        })
        body.castShadow = true
        original.dispose()
      }

      const chrome = model.getObjectByName('chrome')
      if (chrome instanceof THREE.Mesh && chrome.material instanceof THREE.MeshStandardMaterial) {
        chrome.material.color.setHex(0xb8c4d0)
        chrome.material.metalness = 0.92
        chrome.material.roughness = 0.16
      }

      const glass = model.getObjectByName('glass')
      if (glass instanceof THREE.Mesh && glass.material instanceof THREE.MeshStandardMaterial) {
        const origGlass = glass.material
        glass.material = new THREE.MeshPhysicalMaterial({
          color: 0x0b1218,
          metalness: 0.08,
          roughness: 0.05,
          clearcoat: 1.0,
          clearcoatRoughness: 0.02,
          envMapIntensity: 1.35,
          opacity: 0.86,
          transparent: true,
          depthWrite: false,
        })
        origGlass.dispose()
      }

      const lights = model.getObjectByName('lights')
      if (lights instanceof THREE.Mesh && lights.material instanceof THREE.MeshStandardMaterial) {
        const origL = lights.material
        headLampMat = new THREE.MeshPhysicalMaterial({
          color: 0x8db2c9,
          emissive: 0xd9f2ff,
          emissiveIntensity: 0.25,
          metalness: 0.4,
          roughness: 0.12,
          clearcoat: 1,
        })
        lights.material = headLampMat
        origL.dispose()
      }

      const tail = model.getObjectByName('lights_red')
      if (tail instanceof THREE.Mesh && tail.material instanceof THREE.MeshStandardMaterial) {
        const origT = tail.material
        tailLampMat = new THREE.MeshPhysicalMaterial({
          color: 0x450508,
          emissive: 0xe61c24,
          emissiveIntensity: 0.6,
          roughness: 0.15,
          clearcoat: 1,
        })
        tail.material = tailLampMat
        origT.dispose()
      }

      const leds = model.getObjectByName('leds')
      if (leds instanceof THREE.Mesh && leds.material instanceof THREE.MeshStandardMaterial) {
        const origLeds = leds.material
        drlMat = new THREE.MeshStandardMaterial({
          color: 0xeef8ff,
          emissive: 0xcbeeff,
          emissiveIntensity: 0.8,
          roughness: 0.2,
        })
        leds.material = drlMat
        origLeds.dispose()
      }

      // Carbon fiber aerodynamic splitters & matte tires & anodized calipers
      model.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return
        obj.castShadow = true
        const n = obj.name.toLowerCase()
        if (n.includes('carbon') && obj.material instanceof THREE.MeshStandardMaterial) {
          obj.material.color.setHex(0x090b0f)
          obj.material.roughness = 0.28
          obj.material.metalness = 0.25
        } else if (n === 'tire' && obj.material instanceof THREE.MeshStandardMaterial) {
          obj.material.color.setHex(0x0a0c0f)
          obj.material.roughness = 0.88
          obj.material.metalness = 0.04
        } else if ((n === 'brake' || n === 'brakes') && obj.material instanceof THREE.MeshStandardMaterial) {
          obj.material.color.setHex(0xe69f48)
          obj.material.metalness = 0.72
          obj.material.roughness = 0.24
        }
      })

      for (const name of ['rim_fl', 'rim_fr', 'rim_rl', 'rim_rr']) {
        const rim = model.getObjectByName(name)
        if (rim instanceof THREE.Mesh && rim.material instanceof THREE.MeshStandardMaterial) {
          rim.material.color.setHex(0x525c66)
          rim.material.metalness = 0.94
          rim.material.roughness = 0.16
        }
      }

      wheels = wheelNames.map((name) => {
        const original = model!.getObjectByName(name)
        if (!original || !original.parent) throw new Error(`Missing ${name}`)
        const pivot = new THREE.Group()
        const rotor = new THREE.Group()
        pivot.position.copy(original.position)
        original.parent.add(pivot)
        pivot.add(rotor)
        const caliper = original.children.find((child) => child.name.startsWith('brake'))
        original.position.set(0, 0, 0)
        rotor.add(original)
        if (caliper) {
          pivot.updateWorldMatrix(true, true)
          pivot.attach(caliper)
        }
        return { pivot, rotor, front: name.startsWith('wheel_f'), side: pivot.position.x < 0 ? -1 : 1 }
      })

      replay()
      ready()
    })
    .catch(() => {
      if (!dead) failed()
    })

  return {
    replay,
    dispose: () => {
      dead = true
      cancelAnimationFrame(frame)
      observer.disconnect()
      decoder.dispose()
      shadowTexture.dispose()
      floorTex.dispose()
      floorAlpha.dispose()
      floorMat.dispose()
      glow.dispose()
      environment.dispose()
      for (const { lens, spill } of beams) lens.material.dispose()
      disposeModel(rig)
      renderer.domElement.removeEventListener('webglcontextlost', contextLost)
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    },
  }
}
