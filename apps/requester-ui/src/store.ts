export type PrStatus = 'draft' | 'pending_approval' | 'approved' | 'rejected' | 'returned'

export type LineItem = {
  id: string
  name: string
  qty: string
  uom: string
}

export type PrRecord = {
  id: string
  title: string
  entity: string
  department: string
  purchaseType: string
  purchaseLabel: string
  requestType: string
  requestCategory: string
  priority: string
  currency: string
  requiredDate: string
  projectDetail: string
  specialNotes: string
  vendorSelection: string
  flow: string
  status: PrStatus
  lines: LineItem[]
  createdAt: string
}

const KEY = 'viman-requester-prs'

export function loadPrs(): PrRecord[] {
  try {
    const raw = localStorage.getItem(KEY)
    const parsed = raw ? (JSON.parse(raw) as PrRecord[]) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function savePrs(rows: PrRecord[]) {
  localStorage.setItem(KEY, JSON.stringify(rows))
  window.dispatchEvent(new Event('requester-prs'))
}

export function addPr(row: PrRecord) {
  savePrs([row, ...loadPrs()])
}
