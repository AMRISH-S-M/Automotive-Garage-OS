import type { ReactNode } from 'react'

const paths: Record<string, string> = {
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  wrench: 'M14.7 6.3a4.1 4.1 0 0 0-5.4 5.4l-5.5 5.5a2 2 0 1 0 2.8 2.8l5.5-5.5a4.1 4.1 0 0 0 5.6-5.4l-2.7 2.7-2.8-2.8z',
  wash: 'M12 2.8c2 3 6.8 7.9 6.8 12a6.8 6.8 0 1 1-13.6 0c0-4.1 4.8-9 6.8-12z M8.7 15.5c.2 1.4 1.3 2.5 2.8 2.8',
  users: 'M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2 M21 21v-2c0-2-1.4-3.5-3-4 M13.5 7a3.8 3.8 0 1 1-7.6 0 3.8 3.8 0 0 1 7.6 0z M16.5 3.4a3.8 3.8 0 0 1 0 7.2',
  box: 'm12 2 9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5',
  wallet: 'M20 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-3 M3 8h17a1 1 0 0 1 1 1v5h-5a2.5 2.5 0 0 1 0-5 M17 11.5h.1',
  shield: 'M12 22s7-3 7-9V5l-7-3-7 3v8c0 6 7 9 7 9z M9 12l2 2 4-4',
  badge: 'M4 5h16v15H4z M9 5V3h6v2 M8 16a4 4 0 0 1 8 0 M14 11a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  building: 'M3 22h18 M6 22V4h12v18 M10 22v-4h4v4 M9 8h.1 M15 8h.1 M9 12h.1 M15 12h.1',
  chart: 'M4 3v17h17 M8 16v-4 M13 16V8 M18 16V5',
  settings: 'M12 2l2 2 3-.1 1.1 2.8L21 8l-.4 3L22 14l-2.1 2-1 3-3 .1L13 22l-2.5-1.4-3 .4-1.6-2.7L3 17l.1-3L2 11l2.2-2 .9-3 3-.3z M15.4 12a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 0 1 6.8 0z',
  server: 'M3 4h18v7H3z M3 13h18v7H3z M7 7.5h.1 M7 16.5h.1 M11 7.5h7 M11 16.5h7',
  down: 'm6 9 6 6 6-6', right: 'm9 6 6 6-6 6', arrow: 'M4 12h15 M13 6l6 6-6 6', arrowUp: 'M7 17 17 7 M7 7h10v10',
  search: 'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0z M15 15l5 5',
  bell: 'M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4',
  calendar: 'M3 5h18v16H3z M7 3v4 M17 3v4 M3 10h18',
  plus: 'M12 5v14 M5 12h14', car: 'M5 16v3 M19 16v3 M3 12l2-2 2-5h10l2 5 2 2v4H3z M5 10h14 M7 13h1 M16 13h1',
  activity: 'M2 12h4l3-7 5 14 3-7h5', rupee: 'M6 4h12 M6 8h12 M9 4c8 0 8 9 0 9H6l10 7',
  timer: 'M10 2h4 M12 6v6l3 2 M21 13a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M19 6l2-2',
  filter: 'M4 7h16 M7 12h10 M10 17h4', dots: 'M5 12h.1 M12 12h.1 M19 12h.1',
  menu: 'M4 6h16 M4 12h16 M4 18h16', close: 'm6 6 12 12 M18 6 6 18', check: 'm5 12 4 4L19 6',
  info: 'M12 10v7 M12 7h.1 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z',
  play: 'm8 4 12 8-12 8z', logout: 'M9 4H4v16h5 M10 12h11 M17 8l4 4-4 4',
  layers: 'm12 3 9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5',
  image: 'M3 4h18v16H3z M3 17l5-5 4 4 3-3 6 5 M16 8h.1',
  download: 'M12 3v12 M7 10l5 5 5-5 M4 16v4h16v-4',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3z M15.5 13a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0z',
  finger: 'M3 11a9 9 0 0 1 18 0 M5 17v-5a7 7 0 0 1 14 0v4 M8 21l1-4v-5a3 3 0 0 1 6 0v4l-1 6 M12 12v5l-1 5 M17 18l-.5 3',
  qr: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M6 6h.1 M17 6h.1 M6 17h.1 M14 14h3v3h-3z M19 14h2v2h-2z M14 19h2v2h-2z M18 18h3v3h-3z',
  expand: 'M15 3h6v6 M9 21H3v-6 M21 3l-7 7 M3 21l7-7',
  collapse: 'M4 14h6v6 M20 10h-6V4 M14 10l7-7 M3 21l7-7',
  sidebar: 'M3 4h18v16H3z M9 4v16',
  face: 'M3 8V3h5 M16 3h5v5 M21 16v5h-5 M8 21H3v-5 M8 10h.1 M16 10h.1 M9 15q3 3 6 0',
}

export function Icon({ name, size = 19, className = '' }: { name: string; size?: number; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
    >
      <path d={paths[name] || paths.layers} />
    </svg>
  )
}

export function Emblem({ className = '' }: { className?: string }) {
  return (
    <span
      className={`grid size-10 shrink-0 place-items-center rounded-xl border border-[#e69f48]/40 bg-gradient-to-br from-[#233246] via-[#192433] to-[#131b26] text-[#e69f48] shadow-[0_4px_14px_rgba(230,159,72,0.22)] ${className}`}
    >
      <svg aria-hidden="true" width="24" height="24" viewBox="0 0 32 32" fill="none">
        <path d="M4 21c2.5-6 7.5-9 13-9 4.5 0 8.5 1.8 11 5.5" stroke="#e69f48" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M6.5 21.5h19" stroke="#3b82f6" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="10.5" cy="22" r="2.6" fill="#eef3f8" />
        <circle cx="21.5" cy="22" r="2.6" fill="#eef3f8" />
      </svg>
    </span>
  )
}

export const panel =
  'rounded-xl border border-line/90 bg-surface/95 shadow-[0_2px_10px_rgba(5,10,18,0.28),inset_0_1px_0_rgba(255,255,255,0.03)] backdrop-blur-xs'
export const input =
  'min-h-11 w-full rounded-lg border border-line bg-[#111924] px-3 text-sm font-semibold text-ink shadow-[inset_0_1px_3px_rgba(0,0,0,0.28)] placeholder:text-muted/70 focus:border-pit'
export const primary =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#2563eb] px-4 text-sm font-bold text-white shadow-[0_4px_14px_rgba(37,99,235,0.32)] transition hover:bg-[#3b82f6] disabled:bg-raised disabled:text-muted disabled:shadow-none'
export const secondary =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-raised/90 px-4 text-sm font-bold text-ink transition hover:border-mint/55 hover:bg-[#27384d] disabled:bg-page disabled:text-muted'

export function Status({ value }: { value: string }) {
  const tone =
    /completed|active|paid|ready|received|approved|present|settled|achieved|live|online|confirmed/i.test(value) &&
    !/unpaid|part paid/i.test(value)
      ? 'border border-[#10b981]/35 bg-[#10b981]/15 text-[#6ee7b7]'
      : /pending|waiting|draft|requested|due|unpaid|hold|estimate|low/i.test(value)
        ? 'border border-[#e69f48]/35 bg-[#e69f48]/15 text-[#fbbf73]'
        : /cancel|denied|rejected|declined|no-show|offline|dismissed/i.test(value)
          ? 'border border-[#f43f5e]/35 bg-[#f43f5e]/15 text-[#fda4af]'
          : /washing|progress|recorded|booked|qc|inspection|inspecting/i.test(value)
            ? 'border border-[#3b82f6]/35 bg-[#3b82f6]/15 text-[#93c5fd]'
            : 'border border-line bg-raised text-muted'
  return (
    <span
      className={`inline-flex w-fit items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-bold whitespace-nowrap ${tone}`}
    >
      <span className="size-1.5 rounded-full bg-current" /> {value}
    </span>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1.5 text-sm font-extrabold text-ink">
      {label}
      {children}
    </label>
  )
}

export function FormGrid({ children }: { children: ReactNode }) {
  return <div className="grid gap-4 sm:grid-cols-2">{children}</div>
}

export function Select({
  options,
  value,
  onChange,
  name,
  required = false,
}: {
  options: (string | { id: string; name: string })[]
  value?: string
  onChange?: (v: string) => void
  name?: string
  required?: boolean
}) {
  return (
    <select
      className={input}
      name={name}
      value={value}
      onChange={onChange ? (e) => onChange(e.target.value) : undefined}
      required={required}
    >
      {options.map((o) =>
        typeof o === 'string' ? (
          <option key={o}>{o}</option>
        ) : (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ),
      )}
    </select>
  )
}

export function Empty({
  title = 'No records found',
  text = 'Try another filter or add a record to get started.',
}: {
  title?: string
  text?: string
}) {
  return (
    <div className="grid place-items-center gap-2 rounded-xl border border-dashed border-line bg-page/70 p-8 text-center">
      <span className="grid size-11 place-items-center rounded-full bg-raised text-pit">
        <Icon name="box" size={22} />
      </span>
      <strong>{title}</strong>
      <p className="text-muted">{text}</p>
    </div>
  )
}

export function Photo({
  sheet,
  position = 0,
  className = '',
}: {
  sheet: 'detailing' | 'roles'
  position?: number
  className?: string
}) {
  const n = sheet === 'roles' ? 3 : 2
  return (
    <div className={`relative isolate overflow-hidden bg-[#1c3144] ${className}`} aria-hidden="true">
      <div className="absolute inset-0 grid place-items-center text-[#e6a972]">
        <Icon name={sheet === 'roles' ? 'wrench' : 'car'} size={38} />
      </div>
      <img
        className="absolute max-w-none"
        alt=""
        src={`/${sheet}.png`}
        onError={(e) => (e.currentTarget.hidden = true)}
        style={{
          width: `${100 * n}%`,
          height: `${100 * n}%`,
          left: `-${(position % n) * 100}%`,
          top: `-${Math.floor(position / n) * 100}%`,
        }}
      />
    </div>
  )
}

export function Metric({
  label,
  value,
  foot,
  icon,
  tone = 'teal',
  onClick,
}: {
  label: string
  value: string
  foot: string
  icon: string
  tone?: string
  onClick: () => void
}) {
  const tones: Record<string, string> = {
    teal: 'border border-[#10b981]/30 bg-[#10b981]/15 text-[#34d399]',
    blue: 'border border-[#3b82f6]/30 bg-[#3b82f6]/15 text-[#60a5fa]',
    violet: 'border border-[#e69f48]/30 bg-[#e69f48]/15 text-[#f0b464]',
    orange: 'border border-[#f97316]/30 bg-[#f97316]/15 text-[#fb923c]',
  }
  return (
    <button
      onClick={onClick}
      className={`${panel} group grid min-w-0 gap-2 p-3.5 text-left transition hover:-translate-y-0.5 hover:border-pit/60 hover:shadow-[0_12px_28px_rgba(37,99,235,0.14)] sm:grid-cols-[auto_1fr] sm:p-4`}
    >
      <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${tones[tone] || tones.teal}`}>
        <Icon name={icon} size={21} />
      </span>
      <span className="min-w-0">
        <span className="block text-xs font-bold tracking-wide text-muted uppercase">{label}</span>
        <strong className="mt-0.5 block font-mono text-[25px] leading-8 font-bold tracking-tight text-ink">
          {value}
        </strong>
        <span className="mt-1 flex items-center gap-1 text-xs font-bold text-mint">{foot}</span>
      </span>
    </button>
  )
}

export function DataTable({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  if (!rows.length) return <Empty />
  return (
    <div className="overflow-hidden rounded-xl border border-line/80 bg-surface">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="hidden border-b border-line bg-page/90 text-xs tracking-wide text-muted uppercase md:table-header-group">
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className="px-4 py-3 font-extrabold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line/80">
          {rows.map((r, i) => (
            <tr key={i} className="block px-3 py-2 transition-colors hover:bg-page/70 md:table-row md:p-0">
              {r.map((c, j) => (
                <td
                  key={j}
                  className="flex min-h-8 items-center justify-between gap-3 py-1 text-right md:table-cell md:px-4 md:py-2.5 md:text-left"
                >
                  <span className="text-left font-bold text-muted md:hidden">{head[j]}</span>
                  <span className="min-w-0 wrap-break-word">{c}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
