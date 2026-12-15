import { useState } from 'react'
import { Link } from 'react-router-dom'
import { must, supabase } from '../supabase'
import { PAY_KIND, rupiah, tgl } from '../format'
import { Card, Empty, ErrorBox, Loading, Page, useLoad } from '../ui'
import type { PoSummary } from './PoList'

export default function Payments() {
  const [tab, setTab] = useState<'open' | 'history'>('open')
  const { data, error } = useLoad(async () => {
    const pos = (await must(supabase.from('v_po_summary').select('*').eq('status', 'issued').order('po_date'))) as PoSummary[]
    const pays = (await must(supabase.from('payments').select('*, purchase_orders(po_no, vendors(name))').order('pay_date', { ascending: false }).limit(200))) as History[]
    return { open: pos.filter((p) => Number(p.paid) < Number(p.total)), pays }
  })

  return (
    <Page title="Pembayaran">
      <div className="tabs">
        <button className={tab === 'open' ? 'on' : ''} onClick={() => setTab('open')}>PO belum lunas</button>
        <button className={tab === 'history' ? 'on' : ''} onClick={() => setTab('history')}>Riwayat pembayaran</button>
      </div>
      <ErrorBox error={error} />
      {!data ? <Loading /> : tab === 'open' ? (
        <Card>
          <div className="muted">"Bisa dibayar" = nilai barang yang sudah diterima dikurangi yang sudah dibayar (3-way match). Uang muka bisa dibayar sebelum barang datang.</div>
          {!data.open.length ? <Empty>Semua PO sudah lunas.</Empty> : (
            <table>
              <thead><tr><th>No PO</th><th>Vendor</th><th>Tanggal</th><th className="num">Nilai PO</th><th className="num">Diterima</th><th className="num">Dibayar</th><th className="num">Bisa dibayar</th><th className="num">Sisa tagihan</th></tr></thead>
              <tbody>{data.open.map((p) => (
                <tr key={p.id}>
                  <td><Link to={`/po/${p.id}`}>{p.po_no}</Link></td><td>{p.vendor_name}</td><td>{tgl(p.po_date)}</td>
                  <td className="num">{rupiah(p.total)}</td><td className="num">{rupiah(p.received_value)}</td><td className="num">{rupiah(p.paid)}</td>
                  <td className="num"><b>{rupiah(Math.max(0, Number(p.received_value) - Number(p.paid)))}</b></td>
                  <td className="num">{rupiah(Number(p.total) - Number(p.paid))}</td>
                </tr>))}
              </tbody>
            </table>
          )}
        </Card>
      ) : (
        <Card>
          {!data.pays.length ? <Empty>Belum ada pembayaran.</Empty> : (
            <table>
              <thead><tr><th>Tanggal</th><th>No PO</th><th>Vendor</th><th>Jenis</th><th>Invoice</th><th className="num">Nilai</th></tr></thead>
              <tbody>{data.pays.map((p) => (
                <tr key={p.id}>
                  <td>{tgl(p.pay_date)}</td><td><Link to={`/po/${p.po_id}`}>{p.purchase_orders.po_no}</Link></td><td>{p.purchase_orders.vendors?.name}</td>
                  <td>{PAY_KIND[p.kind]}</td><td>{p.invoice_no ?? '-'}</td><td className="num">{rupiah(p.amount)}</td>
                </tr>))}
              </tbody>
            </table>
          )}
        </Card>
      )}
    </Page>
  )
}

type History = { id: number; po_id: number; kind: string; amount: number; pay_date: string; invoice_no: string | null; purchase_orders: { po_no: string; vendors: { name: string } | null } }
