import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { must, rpc, supabase } from '../supabase'
import { ITEM_TYPE, rupiah } from '../format'
import { Card, ErrorBox, Field, Loading, Page, useAction, useLoad } from '../ui'

type Line = { id?: number; item_name: string; specification: string; qty: string; uom: string; est_price: string; category_id: string; item_type: string }
type Category = { id: number; name: string; default_type: string }

const blank = (): Line => ({ item_name: '', specification: '', qty: '1', uom: 'pcs', est_price: '0', category_id: '', item_type: 'konsumtif' })

export default function IrForm() {
  const { id } = useParams()
  const nav = useNavigate()
  const { profile } = useAuth()
  const isWs = !!profile?.is_ws
  const [purpose, setPurpose] = useState('')
  const [neededDate, setNeededDate] = useState('')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<Line[]>([blank()])
  const [removed, setRemoved] = useState<number[]>([])
  const act = useAction()

  const cats = useLoad(async () => (await must(supabase.from('item_categories').select('*').order('name'))) as Category[])
  const existing = useLoad(async () => {
    if (!id) return null
    const h = await must(supabase.from('ir_headers').select('*').eq('id', id).single())
    const items = await must(supabase.from('ir_items').select('*').eq('ir_id', id).order('line_no'))
    return { h, items } as unknown as { h: Record<string, string>; items: Record<string, string | number>[] }
  }, [id])

  useEffect(() => {
    const d = existing.data
    if (!d) return
    setPurpose(d.h.purpose ?? ''); setNeededDate(d.h.needed_date ?? ''); setNotes(d.h.notes ?? '')
    setLines(d.items.map((i) => ({
      id: Number(i.id), item_name: String(i.item_name), specification: String(i.specification ?? ''), qty: String(i.qty),
      uom: String(i.uom), est_price: String(i.est_price), category_id: i.category_id ? String(i.category_id) : '', item_type: String(i.item_type),
    })))
  }, [existing.data])

  const set = (i: number, patch: Partial<Line>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  const total = lines.reduce((s, l) => s + Number(l.qty || 0) * Number(l.est_price || 0), 0)

  async function save(submit: boolean) {
    const ok = await act.run(async () => {
      if (!purpose.trim()) throw new Error('Keperluan wajib diisi')
      if (lines.some((l) => !l.item_name.trim() || Number(l.qty) <= 0)) throw new Error('Setiap baris perlu nama barang dan qty lebih dari 0')
      if (!isWs && lines.some((l) => l.item_type !== 'konsumtif')) throw new Error('Barang Aset hanya bisa diajukan oleh user departemen WS')
      let irId = id ? Number(id) : 0
      const head = { purpose: purpose.trim(), needed_date: neededDate || null, notes: notes || null }
      if (irId) await must(supabase.from('ir_headers').update(head).eq('id', irId).select())
      else irId = (await must(supabase.from('ir_headers').insert(head).select('id').single()) as { id: number }).id
      if (removed.length) await must(supabase.from('ir_items').delete().in('id', removed).select())
      for (const [n, l] of lines.entries()) {
        const row = {
          ir_id: irId, line_no: n + 1, item_name: l.item_name.trim(), specification: l.specification || null, qty: Number(l.qty),
          uom: l.uom || 'pcs', est_price: Number(l.est_price || 0), category_id: l.category_id ? Number(l.category_id) : null, item_type: l.item_type,
        }
        if (l.id) await must(supabase.from('ir_items').update(row).eq('id', l.id).select())
        else await must(supabase.from('ir_items').insert(row).select())
      }
      if (submit) await rpc('submit_ir', { p_ir: irId })
      nav(`/ir/${irId}`)
    })
    return ok
  }

  if (id && !existing.data && !existing.error) return <Loading />
  return (
    <Page title={id ? 'Ubah IR' : 'Buat IR'}>
      <ErrorBox error={existing.error || cats.error} />
      <Card title="Data pengajuan">
        <div className="grid">
          <Field label="Keperluan" wide><input value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="Mis. kebutuhan ATK bulan Januari" /></Field>
          <Field label="Dibutuhkan tanggal"><input type="date" value={neededDate} onChange={(e) => setNeededDate(e.target.value)} /></Field>
          <Field label="Catatan" wide><textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        </div>
      </Card>
      <Card title="Barang" actions={<button className="ghost" onClick={() => setLines([...lines, blank()])}>Tambah baris</button>}>
        {!isWs && <div className="muted">Pengaju di luar departemen WS hanya bisa mengajukan barang Konsumtif. Kebutuhan aset diajukan lewat WS.</div>}
        <table>
          <thead><tr><th>#</th><th>Nama barang</th><th>Spesifikasi</th><th>Kategori</th><th>Jenis</th><th className="num">Qty</th><th>Satuan</th><th className="num">Harga estimasi</th><th className="num">Subtotal</th><th /></tr></thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                <td><input value={l.item_name} onChange={(e) => set(i, { item_name: e.target.value })} /></td>
                <td><input value={l.specification} onChange={(e) => set(i, { specification: e.target.value })} /></td>
                <td>
                  <select value={l.category_id} onChange={(e) => {
                    const c = cats.data?.find((x) => String(x.id) === e.target.value)
                    set(i, { category_id: e.target.value, ...(c && (isWs || c.default_type === 'konsumtif') ? { item_type: c.default_type } : {}) })
                  }}>
                    <option value="">-</option>
                    {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </td>
                <td>
                  <select value={l.item_type} onChange={(e) => set(i, { item_type: e.target.value })} disabled={!isWs}>
                    {Object.entries(ITEM_TYPE).filter(([k]) => isWs || k === 'konsumtif').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </td>
                <td><input type="number" min="0" step="any" value={l.qty} onChange={(e) => set(i, { qty: e.target.value })} style={{ width: 80 }} /></td>
                <td><input value={l.uom} onChange={(e) => set(i, { uom: e.target.value })} style={{ width: 70 }} /></td>
                <td><input type="number" min="0" step="any" value={l.est_price} onChange={(e) => set(i, { est_price: e.target.value })} style={{ width: 130 }} /></td>
                <td className="num">{rupiah(Number(l.qty) * Number(l.est_price))}</td>
                <td>{lines.length > 1 && <button className="ghost small" onClick={() => {
                  if (l.id) setRemoved([...removed, l.id])
                  setLines(lines.filter((_, j) => j !== i))
                }}>Hapus</button>}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td colSpan={8} className="num"><b>Total estimasi</b></td><td className="num"><b>{rupiah(total)}</b></td><td /></tr></tfoot>
        </table>
      </Card>
      <ErrorBox error={act.error} />
      <div className="row end">
        <button className="ghost" disabled={act.busy} onClick={() => save(false)}>Simpan draft</button>
        <button disabled={act.busy} onClick={() => save(true)}>Simpan dan submit</button>
      </div>
    </Page>
  )
}
