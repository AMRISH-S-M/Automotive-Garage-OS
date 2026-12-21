import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon, panel, primary, secondary, Status } from '../pitlane-ui'

interface LiveCameraFeedProps {
  branchName?: string
  defaultZone?: string
  compact?: boolean
}

const SIM_FEEDS = [
  { id: 'CAM-01', name: 'Main Entrance & ANPR Gate', zone: 'Entrance', img: '/images/zone-showroom.jpg', plate: 'TN 09 CK 4821' },
  { id: 'CAM-02', name: 'Hydraulic Service Bay Row', zone: 'Repair Bays', img: '/images/zone-inspection.jpg', plate: 'TN 07 DK 2198' },
  { id: 'CAM-03', name: 'Reception & Waiting Lounge', zone: 'Lounge', img: '/images/zone-lounge.jpg', plate: 'TN 10 BN 6034' },
  { id: 'CAM-04', name: 'Parts Vault & Warehouse', zone: 'Parts Store', img: '/images/zone-warehouse.jpg', plate: 'TN 09 DL 9091' },
]

export default function LiveCameraFeed({
  branchName = 'Chennai Central',
  defaultZone = 'Main Entrance',
  compact = false,
}: LiveCameraFeedProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const [mode, setMode] = useState<'device' | 'simulated'>('simulated')
  const [active, setActive] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [selectedDeviceId, setSelectedDeviceId] = useState('')
  const [simIndex, setSimIndex] = useState(0)
  const [zone, setZone] = useState(defaultZone)
  const [nowText, setNowText] = useState(() => new Date().toLocaleTimeString('en-IN'))
  const [snapshotUrl, setSnapshotUrl] = useState<string | null>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)

  useEffect(() => {
    const t = window.setInterval(() => setNowText(new Date().toLocaleTimeString('en-IN')), 1000)
    return () => window.clearInterval(t)
  }, [])

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setActive(false)
  }, [])

  useEffect(() => {
    return () => stopCamera()
  }, [stopCamera])

  const startDeviceCamera = async (deviceId?: string) => {
    setError('')
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('This browser does not expose camera access (use HTTPS or localhost). Showing simulated CCTV feed instead.')
      setMode('simulated')
      return
    }
    setBusy(true)
    stopCamera()
    try {
      const constraints: MediaStreamConstraints = {
        video: deviceId
          ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
          : { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      }
      const stream = await navigator.mediaDevices.getUserMedia(constraints)
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play().catch(() => {})
      }
      setMode('device')
      setActive(true)
      const all = await navigator.mediaDevices.enumerateDevices()
      const cams = all.filter((d) => d.kind === 'videoinput')
      setDevices(cams)
      if (!deviceId && cams[0]?.deviceId) {
        setSelectedDeviceId(cams[0].deviceId)
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Camera permission denied or no camera found.'
      setError(`Could not open live camera (${msg}). You can continue monitoring via the simulated CCTV feeds.`)
      setMode('simulated')
      setActive(false)
    } finally {
      setBusy(false)
    }
  }

  const takeSnapshot = () => {
    const c = canvasRef.current
    if (!c) return
    const w = 1280
    const h = 720
    c.width = w
    c.height = h
    const ctx = c.getContext('2d')
    if (!ctx) return

    if (mode === 'device' && videoRef.current && videoRef.current.readyState >= 2) {
      ctx.drawImage(videoRef.current, 0, 0, w, h)
    } else {
      const img = document.getElementById(`sim-feed-img-${simIndex}`) as HTMLImageElement | null
      if (img && img.complete) {
        ctx.drawImage(img, 0, 0, w, h)
      } else {
        ctx.fillStyle = '#131b26'
        ctx.fillRect(0, 0, w, h)
      }
    }
    // Stamp live telemetry watermark
    ctx.fillStyle = 'rgba(12,19,29,0.72)'
    ctx.fillRect(24, h - 76, 560, 52)
    ctx.fillStyle = '#e69f48'
    ctx.font = 'bold 20px monospace'
    ctx.fillText(`AUTOMOTIVE GARAGE OS · ${branchName.toUpperCase()} · ${zone.toUpperCase()}`, 38, h - 46)
    ctx.fillStyle = '#6ee7b7'
    ctx.font = '15px monospace'
    ctx.fillText(`${new Date().toLocaleString('en-IN')} · ${mode === 'device' ? 'LIVE HARDWARE CAMERA' : SIM_FEEDS[simIndex].id}`, 38, h - 28)

    setSnapshotUrl(c.toDataURL('image/png'))
  }

  const currentSim = SIM_FEEDS[simIndex]

  return (
    <section
      className={
        isFullscreen
          ? 'fixed inset-0 z-[110] flex flex-col gap-3 bg-[#101824] p-4'
          : `${panel} grid gap-3 p-4`
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="flex items-center gap-2 font-mono text-xs font-bold tracking-wider text-mint uppercase">
            <span className={`size-2 rounded-full ${active ? 'animate-pulse bg-[#f43f5e]' : 'bg-[#10b981]'}`} />
            Real-Time Camera Console · {branchName}
          </p>
          <h3 className="font-display text-xl font-bold text-ink">
            {mode === 'device' && active ? 'Live Hardware Camera Feed' : `Simulated CCTV · ${currentSim.name}`}
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Status value={active && mode === 'device' ? 'LIVE CAMERA' : 'CCTV ACTIVE'} />
          {!active || mode !== 'device' ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void startDeviceCamera(selectedDeviceId || undefined)}
              className={primary}
            >
              <Icon name="camera" size={16} />
              {busy ? 'Starting Camera…' : 'Start Real Camera'}
            </button>
          ) : (
            <button type="button" onClick={() => { stopCamera(); setMode('simulated') }} className={secondary}>
              <Icon name="close" size={16} /> Stop Camera
            </button>
          )}
          <button type="button" onClick={takeSnapshot} className={secondary}>
            <Icon name="image" size={16} /> Capture Snapshot
          </button>
          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            className={secondary}
            title={isFullscreen ? 'Exit Fullscreen' : 'Expand Camera'}
          >
            <Icon name={isFullscreen ? 'collapse' : 'expand'} size={16} />
            {isFullscreen ? 'Exit' : 'Expand'}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-[#e69f48]/40 bg-[#e69f48]/12 px-3 py-2 text-xs font-semibold text-[#fbbf73]">
          {error}
        </div>
      )}

      {/* Controls Row */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label className="flex items-center gap-1.5 text-muted">
          <span className="font-bold uppercase">Zone:</span>
          <select
            className="min-h-8 rounded-lg border border-line bg-page px-2 font-semibold text-ink"
            value={zone}
            onChange={(e) => setZone(e.target.value)}
          >
            <option>Main Entrance</option>
            <option>Hydraulic Bay 01</option>
            <option>Hydraulic Bay 02</option>
            <option>Car Wash Tunnel</option>
            <option>Detailing Studio</option>
            <option>Parts Vault</option>
          </select>
        </label>

        {mode === 'device' && devices.length > 1 && (
          <label className="flex items-center gap-1.5 text-muted">
            <span className="font-bold uppercase">Camera:</span>
            <select
              className="min-h-8 rounded-lg border border-line bg-page px-2 font-semibold text-ink"
              value={selectedDeviceId}
              onChange={(e) => {
                setSelectedDeviceId(e.target.value)
                void startDeviceCamera(e.target.value)
              }}
            >
              {devices.map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || `Camera ${i + 1}`}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="ml-auto flex flex-wrap gap-1">
          {SIM_FEEDS.map((f, i) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                if (active) stopCamera()
                setMode('simulated')
                setSimIndex(i)
                setZone(f.zone)
              }}
              className={`min-h-8 rounded-md px-2 font-mono text-[11px] font-bold transition ${
                mode === 'simulated' && simIndex === i
                  ? 'bg-[#e69f48] text-[#131b26]'
                  : 'border border-line bg-page text-muted hover:text-ink'
              }`}
            >
              {f.id}
            </button>
          ))}
        </div>
      </div>

      {/* Live Video / Simulated CCTV Viewport */}
      <div className={`relative overflow-hidden rounded-xl border border-line bg-[#0c131d] ${isFullscreen ? 'flex-1 min-h-[420px]' : compact ? 'h-64' : 'h-80 sm:h-96'}`}>
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`size-full object-cover ${mode === 'device' && active ? 'block' : 'hidden'}`}
        />
        {mode !== 'device' || !active ? (
          <img
            id={`sim-feed-img-${simIndex}`}
            src={currentSim.img}
            alt={currentSim.name}
            className="size-full object-cover brightness-[0.88]"
          />
        ) : null}

        {/* Live Telemetry HUD Overlay */}
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(12,19,29,0.58)_0%,transparent_28%,transparent_68%,rgba(12,19,29,0.82)_100%)]" />
        <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-[#0c131d]/85 px-2.5 py-1 font-mono text-[11px] font-bold text-[#f87171]">
            <span className="size-2 animate-pulse rounded-full bg-[#ef4444]" />
            {mode === 'device' && active ? 'REC · LIVE WEBCAM' : `LIVE · ${currentSim.id}`}
          </span>
          <span className="rounded-md bg-[#0c131d]/80 px-2 py-1 font-mono text-[11px] font-bold text-[#e2e8f0]">
            {nowText}
          </span>
        </div>
        <div className="pointer-events-none absolute top-3 right-3 rounded-md border border-dashed border-[#e69f48]/80 bg-[#0c131d]/80 px-2.5 py-1 font-mono text-[11px] font-bold text-[#fbbf73]">
          {mode === 'device' && active ? 'ANPR READY' : currentSim.plate}
        </div>
        <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-white">
          <span>
            {branchName} · {zone}
          </span>
          <span className="font-mono text-[11px] text-[#6ee7b7]">
            {mode === 'device' && active ? 'HD 720p · DEVICE STREAM' : 'SIMULATED CCTV FEED · 30 FPS'}
          </span>
        </div>
      </div>

      {/* Hidden Snapshot Canvas */}
      <canvas ref={canvasRef} className="hidden" />

      {snapshotUrl && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#10b981]/35 bg-[#10b981]/10 p-2.5">
          <div className="flex items-center gap-3">
            <img src={snapshotUrl} alt="Captured camera snapshot" className="h-14 w-24 rounded-lg border border-line object-cover" />
            <div className="text-xs">
              <strong className="block text-ink">Snapshot captured</strong>
              <span className="text-muted">{branchName} · {zone}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={snapshotUrl}
              download={`garage-camera-${zone.toLowerCase().replaceAll(/\s+/g, '-')}.png`}
              className={`${primary} !min-h-9 !px-3 text-xs`}
            >
              <Icon name="download" size={14} /> Download PNG
            </a>
            <button type="button" onClick={() => setSnapshotUrl(null)} className="text-xs font-bold text-muted hover:text-ink">
              Dismiss
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
