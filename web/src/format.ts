export const rupiah = (n: number | string | null | undefined) =>
  'Rp ' + Number(n ?? 0).toLocaleString('id-ID', { maximumFractionDigits: 0 })

export const num = (n: number | string | null | undefined) => Number(n ?? 0).toLocaleString('id-ID')

export const tgl = (d: string | null | undefined) =>
  d ? new Date(d.length === 10 ? d + 'T00:00:00' : d).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'

export const waktu = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-'

export const today = () => new Date().toLocaleDateString('sv-SE')

export const IR_STATUS: Record<string, [string, string]> = {
  draft: ['Draft', 'grey'],
  waiting_approval: ['Menunggu Approval', 'amber'],
  revision: ['Revisi', 'amber'],
  rejected: ['Ditolak', 'red'],
  approved: ['Disetujui', 'blue'],
  in_procurement: ['Proses PO', 'blue'],
  ordered: ['PO Terbit', 'blue'],
  partially_received: ['Diterima Sebagian', 'blue'],
  waiting_asset: ['Menunggu Pencatatan Aset', 'purple'],
  waiting_payment: ['Menunggu Pembayaran', 'purple'],
  completed: ['Selesai', 'green'],
  cancelled: ['Dibatalkan', 'grey'],
}

export const ITEM_TYPE: Record<string, string> = {
  konsumtif: 'Konsumtif',
  aset_on_bs: 'Aset On Balance Sheet',
  aset_off_bs: 'Aset Off Balance Sheet',
}

export const PAY_KIND: Record<string, string> = {
  down_payment: 'Uang muka',
  termin: 'Termin',
  settlement: 'Pelunasan',
}

export const PO_STATUS: Record<string, [string, string]> = {
  draft: ['Draft', 'grey'],
  issued: ['Terbit', 'blue'],
  cancelled: ['Batal', 'red'],
}

export const DECISION: Record<string, string> = {
  pending: 'Menunggu',
  approved: 'Disetujui',
  rejected: 'Ditolak',
  returned: 'Dikembalikan',
  skipped: 'Dilewati',
  cancelled: 'Dibatalkan',
}

export const ROLE_LABEL: Record<string, string> = {
  procurement: 'Procurement',
  ws: 'Work Space',
  accounting: 'Accounting',
  finance: 'Finance',
  admin: 'Admin',
}
