import { FormEvent, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { addPr, type LineItem } from '../store'

const purchaseTypes = [
  { id: 'purchase_order', label: 'Purchase Order', hint: 'Number: PO-Entity-FY-####', icon: 'ri-file-list-3-line' },
  { id: 'work_order', label: 'Work Order', hint: 'Number: WO-Entity-FY-####', icon: 'ri-file-settings-line' },
  { id: 'sass', label: 'Cloud Subscription', hint: 'No PO · L1 → invoice path', icon: 'ri-cloud-fill' },
  { id: 'online_purchase', label: 'Online Purchase', hint: 'Number: OP-Entity-FY-####', icon: 'ri-shopping-cart-2-line' },
  { id: 'new_joiners_laptop', label: 'New Joiners Laptop', hint: 'HR roster → RFQ', icon: 'ri-macbook-line' },
] as const

const departments = ['Administration', 'Finance', 'Human Resources', 'Information Technology', 'Operations', 'Projects']
const entities = ['Head office', 'Plant', 'Projects', 'Corporate']
const currencies = [
  { code: 'INR', symbol: '₹' },
  { code: 'USD', symbol: '$' },
  { code: 'EUR', symbol: '€' },
]
const priorities = ['Low', 'Medium', 'High', 'Critical']
const uoms = ['Nos', 'Set', 'Kg', 'Ltr', 'Mtr']

const typeColors: Record<string, string> = {
  Capex: 'bg-[#EEF4FF] text-[#2B5AED] border-[#C7D2FE]',
  Opex: 'bg-[#E3F2FD] text-[#1E88E5] border-[#90CAF9]',
  Service: 'bg-amber-50 text-[#FB8C00] border-amber-200',
}
const priorityColors: Record<string, string> = {
  Low: 'bg-slate-100 text-slate-600',
  Medium: 'bg-[#E3F2FD] text-[#1E88E5]',
  High: 'bg-amber-50 text-[#FB8C00]',
  Critical: 'bg-red-50 text-[#E53935]',
}

function SearchField({
  label,
  required,
  placeholder,
  options,
  value,
  onChange,
}: {
  label: string
  required?: boolean
  placeholder: string
  options: string[]
  value: string
  onChange: (value: string) => void
}) {
  const [query, setQuery] = useState(value)
  const [open, setOpen] = useState(false)
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    return options.filter((item) => !q || item.toLowerCase().includes(q))
  }, [options, query])

  return (
    <div className="relative">
      <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#7F8C8D]">
        {label} {required ? <span className="text-red-500">*</span> : null}
      </label>
      <div className="cpr-ic-wrap">
        <i className="ri-search-line" aria-hidden />
        <input
          type="text"
          value={query}
          placeholder={placeholder}
          className="cpr-has-ic h-11 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm outline-none"
          onChange={(e) => {
            setQuery(e.target.value)
            onChange(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        />
      </div>
      {open ? (
        <ul className="absolute z-20 mt-1 max-h-48 w-full overflow-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
          {matches.length === 0 ? (
            <li className="px-3 py-2 text-sm text-slate-500">No matches. The typed value is kept.</li>
          ) : (
            matches.map((item) => (
              <li key={item}>
                <button
                  type="button"
                  className="w-full px-3 py-2 text-left text-sm hover:bg-[#E3F2FD]"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setQuery(item)
                    onChange(item)
                    setOpen(false)
                  }}
                >
                  {item}
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  )
}

function SelectField({
  label,
  value,
  onChange,
  options,
  required,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
  required?: boolean
}) {
  return (
    <div>
      <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#7F8C8D]">
        {label} {required ? <span className="text-red-500">*</span> : null}
      </label>
      <div className="relative">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-11 w-full cursor-pointer appearance-none rounded-xl border border-gray-200 bg-white pl-4 pr-10 text-sm text-[#2C3E50] outline-none"
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <i className="ri-arrow-down-s-line pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
      </div>
    </div>
  )
}

export default function CreatePrPage() {
  const navigate = useNavigate()
  const [tab, setTab] = useState<'basic' | 'items' | 'scm'>('basic')
  const [title, setTitle] = useState('')
  const [entity, setEntity] = useState('')
  const [department, setDepartment] = useState('')
  const [purchaseType, setPurchaseType] = useState<(typeof purchaseTypes)[number]['id']>('purchase_order')
  const [requiredDate, setRequiredDate] = useState('')
  const [currency, setCurrency] = useState('INR')
  const [requestType, setRequestType] = useState('Opex')
  const [requestCategory, setRequestCategory] = useState('Product')
  const [projectDetail, setProjectDetail] = useState('')
  const [specialNotes, setSpecialNotes] = useState('')
  const [priority, setPriority] = useState('Medium')
  const [flow, setFlow] = useState('standard')
  const [vendorSelection, setVendorSelection] = useState('scm')
  const [workStart, setWorkStart] = useState('')
  const [workEnd, setWorkEnd] = useState('')
  const [error, setError] = useState('')
  const [lines, setLines] = useState<LineItem[]>([{ id: '1', name: '', qty: '1', uom: 'Nos' }])

  const purchase = purchaseTypes.find((item) => item.id === purchaseType)!
  const requestTypes = purchaseType === 'work_order' ? ['Capex', 'Opex', 'Service'] : ['Capex', 'Opex']

  function submit(event: FormEvent, status: 'draft' | 'pending_approval') {
    event.preventDefault()
    if (!title.trim() || !entity.trim() || !department || !requiredDate) {
      setError('Title, entity, department, and required date are needed before this can be saved.')
      setTab('basic')
      return
    }
    addPr({
      id: crypto.randomUUID(),
      title: title.trim(),
      entity,
      department,
      purchaseType,
      purchaseLabel: purchase.label,
      requestType,
      requestCategory,
      priority,
      currency,
      requiredDate,
      projectDetail,
      specialNotes,
      vendorSelection,
      flow,
      status,
      lines: lines.filter((line) => line.name.trim()),
      createdAt: new Date().toISOString(),
    })
    navigate(status === 'draft' ? '/requester/track-pr' : '/requester/dashboard')
  }

  return (
    <form className="cpr-fx min-h-full font-sans text-[#0F172A]" onSubmit={(e) => submit(e, 'pending_approval')}>
      <header className="cpr-hero">
        <div className="cpr-art" aria-hidden />
        <div className="cpr-hero-inner">
          <div className="cpr-hero-text min-w-0">
            <div className="cpr-crumbs">
              <Link to="/requester/dashboard">Dashboard</Link>
              <i className="ri-arrow-right-s-line" />
              <span>Create Purchase Requisition</span>
            </div>
            <h1 className="cpr-title">New Purchase Requisition</h1>
            <p className="cpr-sub">Fill in the details to raise a new procurement request</p>
            <div className="cpr-chips">
              <span className={`cpr-chip ${typeColors[requestType]}`}>{requestType}</span>
              <span className={`cpr-chip ${priorityColors[priority]}`}>{priority} Priority</span>
              {department ? (
                <span className="cpr-chip cpr-chip-dept">
                  <i className="ri-building-line mr-1" />
                  {department}
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      <div className="cpr-body space-y-4 p-3 sm:p-4">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'basic' as const, label: 'Basic Details', icon: 'ri-information-line' },
            { id: 'items' as const, label: 'Line Items', icon: 'ri-shopping-cart-line' },
            { id: 'scm' as const, label: 'SCM Team', icon: 'ri-team-line' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold ${
                tab === item.id ? 'border-[#0f6b7a] bg-[#0f6b7a] text-white' : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              <i className={item.icon} />
              {item.label}
            </button>
          ))}
        </div>

        {error ? <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}

        {tab === 'basic' ? (
          <section className="overflow-hidden rounded-[20px] border border-white bg-white shadow-[0_14px_36px_-22px_rgba(13,95,110,0.35)]">
            <div className="cpr-sec-head flex items-center gap-3 border-b border-slate-100 px-4 py-3">
              <div>
                <i className="ri-information-line" />
              </div>
              <div>
                <h2>Basic Information</h2>
                <p>General details about this requisition</p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#7F8C8D]">PR Number</label>
                <div className="flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4">
                  <i className="ri-lock-line text-slate-400" />
                  <span className="text-sm font-bold text-slate-700">Assigned on submit</span>
                  <span className="ml-auto rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-500">On submit</span>
                </div>
              </div>
              <div>
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#7F8C8D]">
                  PR Title <span className="text-red-500">*</span>
                </label>
                <div className="cpr-ic-wrap">
                  <i className="ri-file-text-line" />
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Enter a short title for this purchase request"
                    className="cpr-has-ic h-11 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm outline-none"
                  />
                </div>
              </div>
              <SearchField
                label="Entity"
                required
                placeholder="Search entity by code, name, cost center…"
                options={entities}
                value={entity}
                onChange={setEntity}
              />
              <div className="sm:col-span-2">
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#7F8C8D]">
                  Purchase Type <span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  {purchaseTypes.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setPurchaseType(opt.id)
                        if (opt.id !== 'work_order' && requestType === 'Service') setRequestType('Opex')
                        if (opt.id === 'new_joiners_laptop' && !title.trim()) setTitle('New Joiners Laptop Purchase')
                      }}
                      className={`cpr-ptype${purchaseType === opt.id ? ' is-active' : ''}`}
                    >
                      <span className="cpr-ptype-ic">
                        <i className={opt.icon} />
                      </span>
                      {purchaseType === opt.id ? <i className="cpr-ptype-check ri-checkbox-circle-fill" /> : null}
                      <span className="min-w-0">
                        <span className="block truncate">{opt.label}</span>
                        <span className="cpr-ptype-hint block truncate">{opt.hint}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <SelectField
                label="Department"
                required
                value={department}
                onChange={setDepartment}
                options={[{ value: '', label: 'Choose a department' }, ...departments.map((name) => ({ value: name, label: name }))]}
              />
              <div>
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#7F8C8D]">
                  Required Date <span className="text-red-500">*</span>
                </label>
                <div className="cpr-ic-wrap">
                  <i className="ri-calendar-event-line" />
                  <input
                    type="date"
                    value={requiredDate}
                    onChange={(e) => setRequiredDate(e.target.value)}
                    className="cpr-has-ic h-11 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm outline-none"
                  />
                </div>
              </div>
              {purchaseType === 'work_order' ? (
                <>
                  <div>
                    <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#7F8C8D]">Work Start Date</label>
                    <input type="date" value={workStart} onChange={(e) => setWorkStart(e.target.value)} className="h-11 w-full rounded-xl border border-violet-200 bg-white px-4 text-sm" />
                  </div>
                  <div>
                    <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#7F8C8D]">Work End Date</label>
                    <input type="date" value={workEnd} min={workStart || undefined} onChange={(e) => setWorkEnd(e.target.value)} className="h-11 w-full rounded-xl border border-violet-200 bg-white px-4 text-sm" />
                  </div>
                </>
              ) : null}
              <div>
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#7F8C8D]">
                  Currency <span className="text-red-500">*</span>
                </label>
                <div className="flex h-11 items-center rounded-xl border border-gray-200 bg-white p-0.5">
                  {currencies.map((opt) => (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => setCurrency(opt.code)}
                      className={`h-10 flex-1 rounded-lg text-xs font-semibold ${currency === opt.code ? 'bg-[#0f6b7a] text-white' : 'text-gray-600'}`}
                    >
                      {opt.symbol} {opt.code}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#7F8C8D]">
                  Request Type <span className="text-red-500">*</span>
                </label>
                <div className="flex gap-2">
                  {requestTypes.map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setRequestType(type)}
                      className={`h-11 flex-1 rounded-xl border text-xs font-semibold ${
                        requestType === type ? typeColors[type] : 'border-gray-200 bg-white text-gray-500'
                      }`}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#7F8C8D]">
                  Request Category <span className="text-red-500">*</span>
                </label>
                <div className="flex gap-2">
                  {['Product', 'Service'].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setRequestCategory(cat)}
                      className={`h-11 flex-1 rounded-xl border text-xs font-semibold ${
                        requestCategory === cat
                          ? cat === 'Product'
                            ? 'border-sky-200 bg-sky-100 text-sky-700'
                            : 'border-amber-200 bg-amber-100 text-amber-700'
                          : 'border-gray-200 bg-white text-gray-500'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#7F8C8D]">Project Detail</label>
                <input
                  value={projectDetail}
                  onChange={(e) => setProjectDetail(e.target.value)}
                  placeholder="Project name, code, or reference"
                  className="h-11 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#7F8C8D]">Special Notes</label>
                <textarea
                  value={specialNotes}
                  onChange={(e) => setSpecialNotes(e.target.value)}
                  rows={3}
                  placeholder="Any special instructions or notes for SCM / vendors"
                  className="w-full resize-none rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none"
                />
              </div>
              <div>
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#7F8C8D]">Priority</label>
                <div className="flex gap-2">
                  {priorities.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setPriority(item)}
                      className={`h-11 flex-1 rounded-xl border text-xs font-semibold ${
                        priority === item ? `${priorityColors[item]} border-current` : 'border-gray-200 bg-white text-gray-500'
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>
              {purchaseType === 'online_purchase' || purchaseType === 'new_joiners_laptop' ? null : (
                <>
                  <SelectField
                    label="Flow"
                    required
                    value={flow}
                    onChange={setFlow}
                    options={[
                      { value: 'standard', label: 'Standard' },
                      { value: 'functional', label: 'Functional' },
                    ]}
                  />
                  <SelectField
                    label="Vendor Selection"
                    required
                    value={vendorSelection}
                    onChange={setVendorSelection}
                    options={[
                      { value: 'scm', label: 'SCM vendor Selection' },
                      { value: 'own', label: 'Own vendor' },
                      { value: 'it', label: 'IT Vendor Selection' },
                    ]}
                  />
                </>
              )}
            </div>
          </section>
        ) : null}

        {tab === 'items' ? (
          <section className="overflow-hidden rounded-[20px] border border-white bg-white">
            <div className="cpr-sec-head flex items-center gap-3 border-b border-slate-100 px-4 py-3">
              <div>
                <i className="ri-shopping-cart-line" />
              </div>
              <div>
                <h2>Line Items</h2>
                <p>What is being requested</p>
              </div>
            </div>
            <div className="space-y-3 p-4">
              {lines.map((line, index) => (
                <div key={line.id} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-100 p-3 sm:grid-cols-[1fr_120px_140px_auto]">
                  <SearchField
                    label={`Item ${index + 1}`}
                    placeholder="Search or type an item"
                    options={['Laptop', 'Desktop', 'Printer toner', 'Office chair', 'Network switch']}
                    value={line.name}
                    onChange={(name) => setLines((prev) => prev.map((row) => (row.id === line.id ? { ...row, name } : row)))}
                  />
                  <div>
                    <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#7F8C8D]">Qty</label>
                    <input
                      value={line.qty}
                      onChange={(e) => setLines((prev) => prev.map((row) => (row.id === line.id ? { ...row, qty: e.target.value } : row)))}
                      className="h-11 w-full rounded-xl border border-gray-200 px-3 text-sm"
                    />
                  </div>
                  <SelectField
                    label="UOM"
                    value={line.uom}
                    onChange={(uom) => setLines((prev) => prev.map((row) => (row.id === line.id ? { ...row, uom } : row)))}
                    options={uoms.map((uom) => ({ value: uom, label: uom }))}
                  />
                  <button
                    type="button"
                    className="self-end h-11 rounded-xl px-3 text-sm text-rose-600"
                    onClick={() => setLines((prev) => (prev.length === 1 ? prev : prev.filter((row) => row.id !== line.id)))}
                  >
                    Remove
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="rounded-xl border border-dashed border-[#90CAF9] px-3 py-2 text-sm font-semibold text-[#1565C0]"
                onClick={() => setLines((prev) => [...prev, { id: crypto.randomUUID(), name: '', qty: '1', uom: 'Nos' }])}
              >
                Add line
              </button>
            </div>
          </section>
        ) : null}

        {tab === 'scm' ? (
          <section className="overflow-hidden rounded-[20px] border border-white bg-white">
            <div className="cpr-sec-head flex items-center gap-3 border-b border-slate-100 px-4 py-3">
              <div>
                <i className="ri-team-line" />
              </div>
              <div>
                <h2>SCM Team</h2>
                <p>Who handles this request after it is submitted</p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
              <SelectField
                label="PO creation by"
                value="scm"
                onChange={() => undefined}
                options={[
                  { value: 'scm', label: 'SCM' },
                  { value: 'requester', label: 'Requester' },
                ]}
              />
              <SearchField
                label="Approver"
                placeholder="Search and select an approver"
                options={[]}
                value=""
                onChange={() => undefined}
              />
            </div>
          </section>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700"
            onClick={(e) => submit(e, 'draft')}
          >
            Save draft
          </button>
          <button type="submit" className="h-11 rounded-xl bg-[#0f6b7a] px-4 text-sm font-semibold text-white">
            Submit
          </button>
        </div>
      </div>
    </form>
  )
}
