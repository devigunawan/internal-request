import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { must, rpc, supabase } from '../supabase'
import { ITEM_TYPE, num, rupiah, today } from '../format'
import { Card, Empty, ErrorBox, Field, Loading, Page, useAction, useLoad } from '../ui'

type Line = {
  id: number; ir_id: number; line_no: number; item_name: string; specification: string | null; qty: number; uom: string
  est_price: number; item_type: string; qty_on_po: number; ir_no: string; purpose: string; requester_name: string
}
type Pick = { qty: string; price: string }

/** Antrian Procurement: baris IR yang sudah disetujui dan belum seluruhnya masuk PO. */
export default function Procurement() {
  const nav = useNavigate()
  const [picked, setPicked] = useState<Record<number, Pick>>({})
  const [vendor, setVendor] = useState('')
  const [poDate, setPoDate] = useState(today())
  const [notes, setNotes] = useState('')
  const act = useAction()

  const { data, error } = useLoad(async () => {
    const irs = (await must(supabase.from('v_ir_list').select('id, ir_no, purpose, requester_name').in('status', ['approved', 'in_procurement', 'ordered', 'partially_received']))) as { id: number; ir_no: string; purpose: string; requester_name: string }[]
    const items = irs.length ? ((await must(supabase.from('v_ir_item_progress').select('*').in('ir_id', irs.map((i) => i.id)).order('ir_id').order('line_no'))) as Line[]) : []
    const open = items.filter((i) => Number(i.qty_on_po) < Number(i.qty)).map((i) => ({ ...i, ...irs.find((r) => r.id === i.ir_id)! , id: i.id }))
    const vendors = (await must(supabase.from('vendors').select('id,name').eq('active', true).order('name'))) as { id: number; name: string }[]
    return { open, vendors }
  })

  const lines = data?.open ?? []
  const total = useMemo(() => Object.values(picked).reduce((s, p) => s + Number(p.qty || 0) * Number(p.price || 0), 0), [picked])
  const toggle = (l: Line) => {
    const next = { ...picked }
    if (next[l.id]) delete next[l.id]
    else next[l.id] = { qty: String(Number(l.qty) - Number(l.qty_on_po)), price: String(l.est_price) }
    setPicked(next)
  }

  const create = () => act.run(async () => {
    if (!vendor) throw new Error('Pilih vendor')
    const items = Object.entries(picked).map(([k, p]) => ({ ir_item_id: Number(k), qty: Number(p.qty), unit_price: Number(p.price) }))
    if (!items.length) throw new Error('Pilih minimal satu baris')
    const id = await rpc<number>('create_po', { p_vendor: Number(vendor), p_po_date: poDate, p_notes: notes || null, p_items: items })
    nav(`/po/${id}`)
  })

  return (
    <Page title="Antrian PO" actions={<Link to="/master?tab=vendor"><button className="ghost">Kelola vendor</button></Link>}>
      <ErrorBox error={error} />
      {!data ? <Loading /> : (
        <>
          <Card title="Baris IR yang belum dibuat PO">
            <div className="muted">Centang baris dari satu atau beberapa IR untuk digabung ke satu PO. Sisa qty bisa dibuatkan PO lain ke vendor berbeda.</div>
            {!lines.length ? <Empty>Tidak ada baris IR yang menunggu PO.</Empty> : (
              <table>
                <thead><tr><th /><th>No IR</th><th>Pengaju</th><th>Barang</th><th>Jenis</th><th className="num">Sisa qty</th><th className="num">Harga est.</th><th className="num">Qty PO</th><th className="num">Harga PO</th></tr></thead>
                <tbody>{lines.map((l) => {
                  const p = picked[l.id]
                  return (
                    <tr key={l.id}>
                      <td><input type="checkbox" style={{ width: 'auto' }} checked={!!p} onChange={() => toggle(l)} /></td>
                      <td><Link to={`/ir/${l.ir_id}`}>{l.ir_no}</Link><div className="muted">{l.purpose}</div></td>
                      <td>{l.requester_name}</td>
                      <td>{l.item_name}{l.specification && <div className="muted">{l.specification}</div>}</td>
                      <td>{ITEM_TYPE[l.item_type]}</td>
                      <td className="num">{num(Number(l.qty) - Number(l.qty_on_po))} {l.uom}</td>
                      <td className="num">{rupiah(l.est_price)}</td>
                      <td className="num">{p && <input type="number" min="0" step="any" style={{ width: 80 }} value={p.qty} onChange={(e) => setPicked({ ...picked, [l.id]: { ...p, qty: e.target.value } })} />}</td>
                      <td className="num">{p && <input type="number" min="0" step="any" style={{ width: 130 }} value={p.price} onChange={(e) => setPicked({ ...picked, [l.id]: { ...p, price: e.target.value } })} />}</td>
                    </tr>)
                })}</tbody>
              </table>
            )}
          </Card>
          {Object.keys(picked).length > 0 && (
            <Card title={`Buat PO (${Object.keys(picked).length} baris, ${rupiah(total)})`}>
              <div className="grid">
                <Field label="Vendor"><select value={vendor} onChange={(e) => setVendor(e.target.value)}>
                  <option value="">Pilih vendor</option>{data.vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
                <Field label="Tanggal PO"><input type="date" value={poDate} onChange={(e) => setPoDate(e.target.value)} /></Field>
                <Field label="Catatan" wide><textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
              </div>
              <ErrorBox error={act.error} />
              <div className="row end"><button disabled={act.busy} onClick={create}>Buat PO (draft)</button></div>
            </Card>
          )}
        </>
      )}
    </Page>
  )
}
