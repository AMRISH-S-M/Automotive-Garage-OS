import DamageMap from './components/DamageMap'
import { useState, type FormEvent } from 'react'
import { localDay, money, type Branch, type Job, type Vehicle } from './pitlane'
import { Field, FormGrid, Icon, input, primary, secondary, Select } from './pitlane-ui'

export const SERVICE_PRESETS = [
  'Periodic maintenance',
  'Brake pad & rotor inspection',
  'Engine diagnostics & OBD scan',
  'AC cooling & gas recharge',
  'Wheel alignment & balancing',
  'Suspension & steering overhaul',
  'Clutch & transmission repair',
  'EV high-voltage battery check',
  'Electrical & battery replacement',
  'Denting, painting & insurance repair',
]

const DAMAGE_ZONES = ['Front bumper', 'Rear bumper', 'Left side', 'Right side', 'Hood / Roof', 'Windshield / Glass']

export interface ScalableRepairPayload {
  vehicleId: string
  newCustomer?: { name: string; phone: string; email: string; channel: string }
  newVehicle?: { reg: string; make: string; model: string; variant: string; year: string; km: string; category: string; vin: string }
  title: string
  branch: string
  date: string
  slot: string
  promised: string
  priority: 'Standard' | 'High'
  bay: string
  tech: string
  estimatedCost: number
  damage: string[]
  notes: string
  captureNow: boolean
  duration: number
}

export function ScalableRepairModal({
  appointment,
  initialVehicleId,
  initialBay,
  vehicles,
  branches,
  employees,
  jobs,
  activeBranch,
  onSave,
  onCancel,
}: {
  appointment: boolean
  initialVehicleId?: string
  initialBay?: string
  vehicles: Vehicle[]
  branches: Branch[]
  employees: { id: string; name: string; branch: string; role: string }[]
  jobs: Job[]
  activeBranch: string
  onSave: (data: ScalableRepairPayload) => void
  onCancel: () => void
}) {
  const defaultBranch = branches.some((b) => b.id === activeBranch) ? activeBranch : branches[0]?.id || 'BR-01'
  const [newMode, setNewMode] = useState(!vehicles.length)
  const [vehicleId, setVehicleId] = useState(initialVehicleId || vehicles[0]?.id || '')
  const [branch, setBranch] = useState(defaultBranch)
  const [title, setTitle] = useState('Periodic maintenance')
  const [date, setDate] = useState(localDay())
  const [slot, setSlot] = useState(new Date().toTimeString().slice(0, 5))
  const [promised, setPromised] = useState('')
  const [priority, setPriority] = useState<'Standard' | 'High'>('Standard')
  const [bay, setBay] = useState(initialBay||'')
  const [duration,setDuration]=useState('60')
  const [tech, setTech] = useState('')
  const [estimatedCost, setEstimatedCost] = useState('4200')
  const [damage, setDamage] = useState<string[]>([])
  const [notes, setNotes] = useState('')
  const [captureNow, setCaptureNow] = useState(!appointment)

  // Inline new customer & vehicle fields (scalable onboarding!)
  const [custName, setCustName] = useState('')
  const [custPhone, setCustPhone] = useState('')
  const [custEmail, setCustEmail] = useState('')
  const [custChannel, setCustChannel] = useState('WhatsApp')
  const [reg, setReg] = useState('')
  const [make, setMake] = useState('')
  const [model, setModel] = useState('')
  const [variant, setVariant] = useState('')
  const [year, setYear] = useState('')
  const [km, setKm] = useState('')
  const [category, setCategory] = useState('SUV')
  const [vin, setVin] = useState('')
  const [error, setError] = useState('')

  const site = branches.find((b) => b.id === branch)
  const start = Date.parse(date+'T'+slot)
  const overlaps = (j:Job) => {
    if(j.branch!==branch || j.div!=='repair' || ['Completed','Cancelled','No-show','Ready for Delivery'].includes(j.status))return false
    if(!appointment && j.status!=='Scheduled') return true
    if(!j.slot)return j.date===date
    const then=Date.parse(j.date+'T'+j.slot)
    return start<then+j.duration*60000 && then<start+Number(duration)*60000
  }
  const bayOptions = Array.from({ length: site?.bays || 6 }, (_, i) => {
    const label = `Bay ${String(i + 1).padStart(2, '0')}`
    const occupied = jobs.some(j=> j.bay===label && overlaps(j))
    return { id: label, occupied, name: `${label} · ${occupied ? 'Occupied' : 'Open'}` }
  })
  const techOptions = employees
    .filter((e) => e.branch === branch && /technician|mechanic/i.test(e.role))
    .map((e) => ({ id: e.name, name: `${e.name} · ${e.role}` }))

  const toggleDamage = (zone: string) =>
    setDamage((old) => (old.includes(zone) ? old.filter((z) => z !== zone) : [...old, zone]))

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (newMode) {
      if (!custEmail.trim() || !year || km==='' || !custName.trim() || !custPhone.trim() || !reg.trim() || !make.trim() || !model.trim()) {
        setError('Please complete name, phone, email, registration, year, mileage, make and model.')
        return
      }
      if (vehicles.some((v) => v.reg.replaceAll(' ', '').toUpperCase() === reg.replaceAll(' ', '').toUpperCase())) {
        setError(`Vehicle ${reg.toUpperCase()} already exists. Switch to "Existing vehicle" to select it.`)
        return
      }
    } else if (!vehicleId) {
      setError('Select a vehicle or add a new customer & vehicle.')
      return
    }
    if(!notes.trim())return setError('Describe the concern or reason for the visit.')
    if(!title.trim())return setError('Enter a service or concern.')
    if(appointment && start<Date.now()-60000)return setError('Choose a future appointment time.')
    if(promised && Date.parse(promised)<start+Number(duration)*60000)return setError('Allow enough time for the planned work before delivery.')
    if(bay && bayOptions.find(b=>b.id===bay)?.occupied)return setError('Choose another bay or assign one later.')
    if(tech && jobs.some(j=>j.tech===tech && overlaps(j)))return setError('This technician is already scheduled. Choose another technician or assign later.')
    onSave({
      duration:Number(duration),
      vehicleId,
      ...(newMode
        ? {
            newCustomer: {
              name: custName.trim(),
              phone: custPhone.trim(),
              email: custEmail.trim(),
              channel: custChannel,
            },
            newVehicle: {
              reg: reg.trim().toUpperCase(),
              make: make.trim(),
              model: model.trim(),
              variant: variant.trim(),
              year: year,
              km: km || '0',
              category,
              vin: vin.trim(),
            },
          }
        : {}),
      title: title.trim() || 'Periodic maintenance',
      branch,
      date,
      slot,
      promised,
      priority,
      bay,
      tech,
      estimatedCost: Math.max(0, Number(estimatedCost) || 0),
      damage,
      notes: notes.trim(),
      captureNow,
    })
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4">
      <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-page p-1">
        <button
          type="button"
          onClick={() => { setNewMode(false); setError('') }}
          className={`min-h-9 rounded-lg text-xs font-bold transition ${
            !newMode ? 'bg-surface text-ink shadow-xs' : 'text-muted hover:text-ink'
          }`}
        >
          Existing Customer / Vehicle
        </button>
        <button
          type="button"
          onClick={() => { setNewMode(true); setError('') }}
          className={`min-h-9 rounded-lg text-xs font-bold transition ${
            newMode ? 'bg-[#e69f48] text-[#131b26] shadow-xs' : 'text-muted hover:text-ink'
          }`}
        >
          + New Customer &amp; Vehicle
        </button>
      </div>

      {!newMode ? (
        <Field label="Select Vehicle">
          <Select
            value={vehicleId}
            onChange={setVehicleId}
            options={vehicles.map((v) => ({ id: v.id, name: `${v.reg} · ${v.make} ${v.model} (${v.category})` }))}
          />
        </Field>
      ) : (
        <div className="grid gap-3 rounded-xl border border-mint/35 bg-page/70 p-3.5">
          <p className="font-mono text-[11px] font-bold tracking-wider text-mint uppercase">
            Inline Customer &amp; Vehicle Onboarding
          </p>
          <FormGrid>
            <Field label="Customer Name *">
              <input className={input} placeholder="e.g. Suresh Babu" value={custName} onChange={(e) => setCustName(e.target.value)} />
            </Field>
            <Field label="Mobile Phone *">
              <input className={input} placeholder="+91 98400 00000" value={custPhone} onChange={(e) => setCustPhone(e.target.value)} />
            </Field>
            <Field label="Email">
              <input className={input} type="email" placeholder="customer@example.in" value={custEmail} onChange={(e) => setCustEmail(e.target.value)} />
            </Field>
            <Field label="Preferred Channel">
              <Select value={custChannel} onChange={setCustChannel} options={['WhatsApp', 'SMS', 'Email', 'No messages']} />
            </Field>
            <Field label="Registration No *">
              <input className={input} placeholder="TN 09 AB 1234" value={reg} onChange={(e) => setReg(e.target.value.toUpperCase())} />
            </Field>
            <Field label="Make *">
              <input className={input} placeholder="e.g. Hyundai" value={make} onChange={(e) => setMake(e.target.value)} />
            </Field>
            <Field label="Model *">
              <input className={input} placeholder="e.g. Creta" value={model} onChange={(e) => setModel(e.target.value)} />
            </Field>
            <Field label="Variant">
              <input className={input} placeholder="SX (O) Turbo" value={variant} onChange={(e) => setVariant(e.target.value)} />
            </Field>
            <Field label="Model Year">
              <input className={input} type="number" min={1990} max={2027} value={year} onChange={(e) => setYear(e.target.value)} />
            </Field>
            <Field label="Odometer (km)">
              <input className={input} type="number" min={0} value={km} onChange={(e) => setKm(e.target.value)} />
            </Field>
            <Field label="Category">
              <Select value={category} onChange={setCategory} options={['Hatchback', 'Sedan', 'SUV', 'MUV', 'Luxury/Premium']} />
            </Field>
            <Field label="VIN / Chassis (optional)">
              <input className={input} placeholder="Auto-generated if blank" value={vin} onChange={(e) => setVin(e.target.value)} />
            </Field>
          </FormGrid>
        </div>
      )}

      <FormGrid>
        <Field label="Service Package / Preset">
          <Select value={SERVICE_PRESETS.includes(title) ? title : SERVICE_PRESETS[0]} onChange={v=>{setTitle(v);setEstimatedCost(String([4200,950,1200,1850,900,3500,4800,2100,1100,3200][SERVICE_PRESETS.indexOf(v)]||1000))}} options={SERVICE_PRESETS} />
        </Field>
        <Field label="Job Title / Primary Concern">
          <input className={input} required value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Service Branch">
          <Select value={branch} onChange={v=>{setBranch(v);setTech('');setBay('')}} options={branches.map((b) => ({ id: b.id, name: b.name }))} />
        </Field>
        <Field label="Priority Level">
          <Select value={priority} onChange={(v) => setPriority(v as 'Standard' | 'High')} options={['Standard', 'High']} />
        </Field>
        <Field label={appointment ? 'Appointment Date' : 'Intake Date'}>
          <input className={input} type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={appointment ? 'Time Slot' : 'Check-in Time'}>
          <input className={input} type="time" required value={slot} onChange={(e) => setSlot(e.target.value)} />
        </Field>
        <Field label="Assign Bay (Live Status)">
          <select className={input} value={bay} onChange={(e) => setBay(e.target.value)}>
            <option value="">Assign later</option>
            {bayOptions.map((b) => (
              <option key={b.id} value={b.id} disabled={b.occupied}>{b.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Assign Technician">
          <select className={input} value={tech} onChange={(e) => setTech(e.target.value)}>
            <option value="">Assign later</option>
            {techOptions.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Planned duration (minutes)">
          <input type="number" className={input} min={1} required value={duration} onChange={e=>setDuration(e.target.value)}/>
        </Field>
        <Field label="Promised Delivery">
          <input className={input} type="datetime-local" value={promised} onChange={(e) => setPromised(e.target.value)} />
        </Field>
        <Field label="Initial Estimate (₹)">
          <input className={input} type="number" min={0} value={estimatedCost} onChange={(e) => setEstimatedCost(e.target.value)} />
        </Field>
      </FormGrid>

      <div>
        <p className="mb-1.5 text-xs font-bold tracking-wider text-muted uppercase">Pre-Tag Visible Damage Areas</p><DamageMap areas={damage} change={setDamage}/>
        <div className="flex flex-wrap gap-1.5">
          {DAMAGE_ZONES.map((z) => {
            const on = damage.includes(z)
            return (
              <button
                key={z}
                type="button"
                aria-pressed={on}
                onClick={() => toggleDamage(z)}
                className={`min-h-8 rounded-lg border px-2.5 text-xs font-bold transition ${
                  on ? 'border-[#e69f48] bg-[#e69f48]/20 text-[#fbbf73]' : 'border-line bg-page text-muted hover:text-ink'
                }`}
              >
                {z}
              </button>
            )
          })}
        </div>
      </div>

      <Field label="Customer Complaint / Advisor Notes">
        <textarea
          rows={2}
          className={`${input} py-2`}
          placeholder="Describe warning lights, noises, requested oil grade, or pickup instructions…"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </Field>

      {!appointment && (
        <label className="flex min-h-10 items-center gap-2.5 rounded-lg border border-line bg-page px-3 text-xs font-bold text-ink">
          <input type="checkbox" className="accent-mint" checked={captureNow} onChange={(e) => setCaptureNow(e.target.checked)} />
          Launch intake condition &amp; photo capture immediately after creating job card
        </label>
      )}

      {error && (
        <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/15 p-2.5 text-xs font-bold text-rose-200">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
        <span className="text-xs text-muted">
          Initial budget preview: <strong className="text-ink">{money(Number(estimatedCost) || 0)}</strong>
        </span>
        <div className="flex gap-2">
          <button type="button" className={secondary} onClick={onCancel}>Cancel</button>
          <button type="submit" className={primary}>
            <Icon name="check" size={16} />
            {appointment ? 'Schedule Appointment' : captureNow ? 'Create & Capture Intake' : 'Create Job Card'}
          </button>
        </div>
      </div>
    </form>
  )
}

export interface InvoiceLine {
  id: string
  description: string
  kind: 'Labour' | 'Part' | 'Wash' | 'Consumable'
  qty: number
  rate: number
  discount: number
}

export function ScalableInvoiceBuilder({
  jobTitle,
  scope,
  initialAmount,
  wash,
  onSave,
  onCancel,
}: {
  scope?:{name:string;amount:number}[]
  jobTitle: string
  initialAmount: number
  wash: boolean
  onSave: (payload: { base: number; tax: number; interState: boolean; lines: InvoiceLine[]; immediatePay: number; method: string }) => void
  onCancel: () => void
}) {
  const [lines, setLines] = useState<InvoiceLine[]>((scope?.length?scope:[{name:jobTitle,amount:initialAmount}]).map((line,i)=>({id:String(i+1),description:line.name,kind:wash?'Wash':'Labour',qty:1,rate:line.amount,discount:0})))
  const [tax, setTax] = useState(18)
  const [interState, setInterState] = useState(false)
  const [immediatePay, setImmediatePay] = useState('0')
  const [method, setMethod] = useState('UPI')

  const subtotal = Math.max(
    0,
    lines.reduce((s, l) => s + Math.max(0, l.qty * l.rate - l.discount), 0),
  )
  const gstAmount = Math.round((subtotal * tax) / 100)
  const grandTotal = subtotal + gstAmount

  const updateLine = (id: string, patch: Partial<InvoiceLine>) =>
    setLines((old) => old.map((l) => (l.id === id ? { ...l, ...patch } : l)))

  const addLine = () =>
    setLines((old) => [...old, { id: String(Date.now()), description: '', kind: 'Part', qty: 1, rate: 0, discount: 0 }])

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (subtotal <= 0) return
        onSave({ base: subtotal, tax, interState, lines, immediatePay: Math.min(grandTotal, Math.max(0, Number(immediatePay) || 0)), method })
      }}
      className="grid gap-4"
    >
      <div className="grid gap-2">
        <div className="hidden gap-2 px-2.5 text-xs text-muted sm:grid sm:grid-cols-[1.6fr_.7fr_.5fr_.7fr_.6fr_auto]"><span>Description</span><span>Type</span><span>Qty</span><span>Rate ₹</span><span>Discount ₹</span><span className="size-9"> </span></div>
        {lines.map((l) => (
          <div key={l.id} className="grid gap-2 rounded-xl border border-line bg-page p-2.5 sm:grid-cols-[1.6fr_.7fr_.5fr_.7fr_.6fr_auto] sm:items-center">
            <input
              className={input}
              placeholder="Line item description"
              required
              value={l.description}
              onChange={(e) => updateLine(l.id, { description: e.target.value })}
            />
            <select className={input} value={l.kind} onChange={(e) => updateLine(l.id, { kind: e.target.value as InvoiceLine['kind'] })}>
              <option>Labour</option>
              <option>Part</option>
              <option>Wash</option>
              <option>Consumable</option>
            </select>
            <input
              className={input}
              type="number"
              min={1}
              title="Qty"
              value={l.qty}
              onChange={(e) => updateLine(l.id, { qty: Math.max(1, Number(e.target.value) || 1) })}
            />
            <input
              className={input}
              type="number"
              min={0}
              title="Unit Rate (₹)"
              value={l.rate}
              onChange={(e) => updateLine(l.id, { rate: Math.max(0, Number(e.target.value) || 0) })}
            />
            <input
              className={input}
              type="number"
              min={0}
              max={l.qty*l.rate}
              title="Discount (₹)"
              value={l.discount}
              onChange={(e) => updateLine(l.id, { discount: Math.max(0, Number(e.target.value) || 0) })}
            />
            <button
              type="button"
              disabled={lines.length === 1}
              onClick={() => setLines((old) => old.filter((x) => x.id !== l.id))}
              className="grid size-9 place-items-center rounded-lg border border-line text-muted hover:text-rose-300 disabled:opacity-30"
              aria-label="Remove line"
            >
              <Icon name="close" size={14} />
            </button>
          </div>
        ))}
        <button type="button" onClick={addLine} className={`${secondary} !min-h-9 w-fit text-xs`}>
          <Icon name="plus" size={14} /> Add Line Item
        </button>
      </div>

      <FormGrid>
        <Field label="GST Rate (%)">
          <select className={input} value={tax} onChange={(e) => setTax(Number(e.target.value))}>
            {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}% GST</option>)}
          </select>
        </Field>
        <Field label="Tax Split Mode">
          <select className={input} value={interState ? 'IGST' : 'CGST+SGST'} onChange={(e) => setInterState(e.target.value === 'IGST')}>
            <option value="CGST+SGST">Intra-state (CGST {tax / 2}% + SGST {tax / 2}%)</option>
            <option value="IGST">Inter-state (IGST {tax}%)</option>
          </select>
        </Field>
        <p>Record single or split payments after saving the invoice.</p>
      </FormGrid>

      <div className="grid gap-1.5 rounded-xl border border-line bg-page p-3.5 text-sm">
        <div className="flex justify-between"><span>Subtotal</span><strong>{money(subtotal)}</strong></div>
        {interState ? (
          <div className="flex justify-between text-muted"><span>IGST ({tax}%)</span><span>{money(gstAmount)}</span></div>
        ) : (
          <>
            <div className="flex justify-between text-muted"><span>CGST ({tax / 2}%)</span><span>{money(Math.floor(gstAmount / 2))}</span></div>
            <div className="flex justify-between text-muted"><span>SGST ({tax / 2}%)</span><span>{money(gstAmount - Math.floor(gstAmount / 2))}</span></div>
          </>
        )}
        <div className="flex justify-between border-t border-line pt-2 text-base font-extrabold text-mint">
          <span>Grand Total</span><span>{money(grandTotal)}</span>
        </div>
      </div>

      <div className="flex justify-end gap-2 border-t border-line pt-3">
        <button type="button" className={secondary} onClick={onCancel}>Cancel</button>
        <button type="submit" disabled={subtotal <= 0} className={primary}>
          <Icon name="check" size={16} /> Generate Itemised Invoice &amp; UPI QR
        </button>
      </div>
    </form>
  )
}
