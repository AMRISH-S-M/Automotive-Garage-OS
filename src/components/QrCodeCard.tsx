import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Icon, secondary } from '../pitlane-ui'

export default function QrCodeCard({
  value,
  title = 'Scannable QR Code',
  subtitle,
  size = 144,
  compact = false,
}: {
  value: string
  title?: string
  subtitle?: string
  size?: number
  compact?: boolean
}) {
  const [dataUrl, setDataUrl] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let active = true
    void QRCode.toDataURL(value, {
      width: Math.max(240, size * 2),
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url)
      })
      .catch(() => {
        if (active) setDataUrl('')
      })
    return () => {
      active = false
    }
  }, [value, size])

  const download = () => {
    if (!dataUrl) return
    const a = document.createElement('a')
    a.href = dataUrl
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-qr.png`
    a.click()
  }

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // ignore clipboard restrictions
    }
  }

  if (compact) {
    return (
      <div className="inline-flex flex-col items-center gap-1.5 rounded-xl border border-line bg-surface p-2">
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={`Scannable QR code for ${title}`}
            width={size}
            height={size}
            className="rounded-lg bg-white p-1"
          />
        ) : (
          <div style={{ width: size, height: size }} className="grid place-items-center rounded-lg bg-raised text-xs text-muted">
            Generating…
          </div>
        )}
        <span className="max-w-36 truncate font-mono text-[10px] font-bold text-mint">{title}</span>
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-[#131b26]/90 p-3.5">
      <div className="shrink-0 rounded-xl border border-white/15 bg-white p-2 shadow-lg">
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={`Scannable QR code for ${title}`}
            width={size}
            height={size}
            className="block rounded"
          />
        ) : (
          <div style={{ width: size, height: size }} className="grid place-items-center text-xs text-slate-600">
            Generating QR…
          </div>
        )}
      </div>
      <div className="grid min-w-0 flex-1 gap-2">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-mint uppercase">
            <Icon name="qr" size={14} /> Verified Scannable QR
          </p>
          <strong className="mt-0.5 block text-base text-ink">{title}</strong>
          {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
        </div>
        <code className="block truncate rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-[11px] text-[#cbd5e1]">
          {value}
        </code>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`${secondary} !min-h-9 !px-3 text-xs`} onClick={download} disabled={!dataUrl}>
            <Icon name="download" size={14} /> Download PNG
          </button>
          <button type="button" className={`${secondary} !min-h-9 !px-3 text-xs`} onClick={copyText}>
            <Icon name={copied ? 'check' : 'layers'} size={14} /> {copied ? 'Copied payload' : 'Copy data'}
          </button>
        </div>
      </div>
    </div>
  )
}
