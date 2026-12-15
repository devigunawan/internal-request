import { useState } from 'react'
import { Link } from 'react-router-dom'
import { must, supabase } from '../supabase'
import { rupiah, tgl } from '../format'
import { Card, ErrorBox, Loading, Page, PoBadge, useLoad } from '../ui'

export type PoSummary = {
  id: number; po_no: string; vendor_id: number; vendor_name: string; po_date: string; status: string; notes: string | null
  total: number; received_value: number; paid: number; issued_at: string | null; created_by: string
}

export default function PoList() {
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const { data, error } = useLoad(async () => {
    let q = supabase.from('v_po_summary').select('*').order('id', { ascending: false }).limit(300)
    if (status) q = q.eq('status', status)
    return (await must(q)) as PoSummary[]
  }, [status])
  const s = search.toLowerCase()
  const rows = (data ?? []).filter((r) => !s || r.po_no.toLowerCase().includes(s) || r.vendor_name.toLowerCase().includes(s))

  return (
    <Page title="Purchase Order">
      <Card>
        <div className="row">
          <select style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Semua status</option><option value="draft">Draft</option><option value="issued">Terbit</option><option value="cancelled">Batal</option>
          </select>
          <input style={{ maxWidth: 260 }} placeholder="Cari no PO atau vendor" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <ErrorBox error={error} />
        {!data ? <Loading /> : (
          <table>
            <thead><tr><th>No PO</th><th>Vendor</th><th>Tanggal</th><th className="num">Nilai PO</th><th className="num">Barang diterima</th><th className="num">Dibayar</th><th className="num">Sisa tagihan</th><th>Status</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id}>
                <td><Link to={`/po/${r.id}`}>{r.po_no}</Link></td><td>{r.vendor_name}</td><td>{tgl(r.po_date)}</td>
                <td className="num">{rupiah(r.total)}</td><td className="num">{rupiah(r.received_value)}</td>
                <td className="num">{rupiah(r.paid)}</td><td className="num">{rupiah(Number(r.total) - Number(r.paid))}</td>
                <td><PoBadge s={r.status} /></td>
              </tr>))}
            </tbody>
          </table>
        )}
      </Card>
    </Page>
  )
}
