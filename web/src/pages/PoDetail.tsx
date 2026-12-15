import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { must, rpc, supabase } from '../supabase'
import { ITEM_TYPE, PAY_KIND, num, rupiah, tgl, today } from '../format'
import { Card, ErrorBox, Field, Loading, Modal, NoteDialog, Page, PoBadge, useAction, useLoad } from '../ui'
import type { PoSummary } from './PoList'

type PoLine = {
  id: number; qty: number; unit_price: number; ir_item_id: number
  ir_items: { item_name: string; uom: string; item_type: string; ir_id: number; ir_headers: { ir_no: string; requester_id: string; profiles: { full_name: string } | null } }
  received: number
}
type Bapb = { id: number; bapb_no: string; received_date: string; notes: string | null; profiles: { full_name: string } | null; bapb_items: { po_item_id: number; qty_received: number; condition: string }[] }
type Pay = { id: number; kind: string; amount: number; pay_date: string; invoice_no: string | null; invoice_date: string | null; bapb_id: number | null; note: string | null; proof_path: string | null }

export default function PoDetail() {
  const { id } = useParams()
  const poId = Number(id)
  const [sp] = useSearchParams()
  const { profile, has } = useAuth()
  const [showBapb, setShowBapb] = useState(sp.get('bapb') === '1')
  const [showPay, setShowPay] = useState(false)
  const [cancel, setCancel] = useState(false)
  const act = useAction()

  const { data, error, reload } = useLoad(async () => {
    const po = (await must(supabase.from('v_po_summary').select('*').eq('id', poId).single())) as PoSummary
    const lines = (await must(supabase.from('po_items').select('*, ir_items(item_name, uom, item_type, ir_id, ir_headers(ir_no, requester_id, profiles(full_name)))').eq('po_id', poId).order('id'))) as PoLine[]
    const bapbs = (await must(supabase.from('bapb').select('*, profiles(full_name), bapb_items(*)').eq('po_id', poId).order('id'))) as Bapb[]
    const pays = (await must(supabase.from('payments').select('*').eq('po_id', poId).order('pay_date'))) as Pay[]
    for (const l of lines) l.received = bapbs.flatMap((b) => b.bapb_items).filter((b) => b.po_item_id === l.id).reduce((s, b) => s + Number(b.qty_received), 0)
    return { po, lines, bapbs, pays }
  }, [poId])

  if (error) return <Page title="PO"><ErrorBox error={error} /></Page>
  if (!data) return <Loading />
  const { po, lines, bapbs, pays } = data
  const run = (fn: () => Promise<unknown>) => act.run(async () => { await fn(); await reload() })
  const canBapbAll = has('procurement') || has('ws') || has('admin')
  const bapbLines = lines.filter((l) => l.received < Number(l.qty) && (canBapbAll || l.ir_items.ir_headers.requester_id === profile!.id))
  const outstanding = Number(po.total) - Number(po.paid)

  return (
    <Page title={po.po_no} actions={
      <div className="row no-print">
        {has('procurement') && po.status === 'draft' && <button disabled={act.busy} onClick={() => run(() => rpc('issue_po', { p_po: poId }))}>Terbitkan PO</button>}
        {has('procurement') && po.status !== 'cancelled' && !bapbs.length && !pays.length && <button className="ghost" onClick={() => setCancel(true)}>Batalkan PO</button>}
        {po.status === 'issued' && bapbLines.length > 0 && <button onClick={() => setShowBapb(true)}>Buat BAPB</button>}
        {has('finance') && po.status === 'issued' && outstanding > 0 && <button onClick={() => setShowPay(true)}>Catat pembayaran</button>}
        <button className="ghost" onClick={() => window.print()}>Cetak</button>
      </div>
    }>
      <ErrorBox error={act.error} />
      <Card>
        <div className="grid">
          <Field label="Status"><div><PoBadge s={po.status} /></div></Field>
          <Field label="Vendor"><div>{po.vendor_name}</div></Field>
          <Field label="Tanggal PO"><div>{tgl(po.po_date)}</div></Field>
          <Field label="Nilai PO"><div>{rupiah(po.total)}</div></Field>
          <Field label="Nilai barang diterima"><div>{rupiah(po.received_value)}</div></Field>
          <Field label="Sudah dibayar / sisa"><div>{rupiah(po.paid)} / {rupiah(outstanding)}</div></Field>
          {po.notes && <Field label="Catatan" wide><div>{po.notes}</div></Field>}
        </div>
      </Card>

      <Card title="Baris PO">
        <table>
          <thead><tr><th>IR</th><th>Pengaju</th><th>Barang</th><th>Jenis</th><th className="num">Qty</th><th className="num">Harga</th><th className="num">Subtotal</th><th className="num">Diterima</th></tr></thead>
          <tbody>{lines.map((l) => (
            <tr key={l.id}>
              <td><Link to={`/ir/${l.ir_items.ir_id}`}>{l.ir_items.ir_headers.ir_no}</Link></td>
              <td>{l.ir_items.ir_headers.profiles?.full_name}</td>
              <td>{l.ir_items.item_name}</td><td>{ITEM_TYPE[l.ir_items.item_type]}</td>
              <td className="num">{num(l.qty)} {l.ir_items.uom}</td><td className="num">{rupiah(l.unit_price)}</td>
              <td className="num">{rupiah(Number(l.qty) * Number(l.unit_price))}</td><td className="num">{num(l.received)}</td>
            </tr>))}
          </tbody>
        </table>
      </Card>

      <Card title="BAPB">
        {!bapbs.length ? <div className="muted">Belum ada barang diterima.</div> : (
          <table>
            <thead><tr><th>No BAPB</th><th>Tanggal</th><th>Penerima</th><th>Barang diterima</th><th>Catatan</th></tr></thead>
            <tbody>{bapbs.map((b) => (
              <tr key={b.id}>
                <td>{b.bapb_no}</td><td>{tgl(b.received_date)}</td><td>{b.profiles?.full_name}</td>
                <td>{b.bapb_items.map((bi, k) => {
                  const l = lines.find((x) => x.id === bi.po_item_id)
                  return <div key={k}>{l?.ir_items.item_name}: {num(bi.qty_received)} {l?.ir_items.uom} ({bi.condition})</div>
                })}</td>
                <td>{b.notes}</td>
              </tr>))}
            </tbody>
          </table>
        )}
      </Card>

      {(has('finance') || has('procurement') || has('accounting') || has('admin')) && (
        <Card title="Pembayaran">
          {!pays.length ? <div className="muted">Belum ada pembayaran.</div> : (
            <table>
              <thead><tr><th>Tanggal</th><th>Jenis</th><th>Invoice</th><th>BAPB</th><th className="num">Nilai</th><th>Catatan</th><th>Bukti</th></tr></thead>
              <tbody>{pays.map((p) => (
                <tr key={p.id}>
                  <td>{tgl(p.pay_date)}</td><td>{PAY_KIND[p.kind]}</td><td>{p.invoice_no ?? '-'}{p.invoice_date && <div className="muted">{tgl(p.invoice_date)}</div>}</td>
                  <td>{bapbs.find((b) => b.id === p.bapb_id)?.bapb_no ?? '-'}</td><td className="num">{rupiah(p.amount)}</td><td>{p.note}</td>
                  <td>{p.proof_path && <a href="#" onClick={async (e) => {
                    e.preventDefault()
                    const { data: s } = await supabase.storage.from('lampiran').createSignedUrl(p.proof_path!, 300)
                    if (s) window.open(s.signedUrl, '_blank')
                  }}>Lihat</a>}</td>
                </tr>))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {showBapb && <BapbForm poId={poId} lines={bapbLines} onClose={() => setShowBapb(false)} onDone={reload} />}
      {showPay && <PaymentForm po={po} bapbs={bapbs} onClose={() => setShowPay(false)} onDone={reload} />}
      {cancel && <NoteDialog title="Batalkan PO" label="Alasan" required onClose={() => setCancel(false)}
        onSubmit={(n) => rpc('cancel_po', { p_po: poId, p_note: n }).then(reload)} />}
    </Page>
  )
}

function BapbForm({ poId, lines, onClose, onDone }: { poId: number; lines: PoLine[]; onClose: () => void; onDone: () => void }) {
  const [date, setDate] = useState(today())
  const [notes, setNotes] = useState('')
  const [rows, setRows] = useState(lines.map((l) => ({ id: l.id, qty: String(Number(l.qty) - l.received), condition: 'baik' })))
  const act = useAction()
  return (
    <Modal title="Berita Acara Penerimaan Barang" onClose={onClose}>
      <div className="grid">
        <Field label="Tanggal diterima"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Catatan" wide><textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
      <table>
        <thead><tr><th>Barang</th><th className="num">Sisa</th><th className="num">Qty diterima</th><th>Kondisi</th></tr></thead>
        <tbody>{lines.map((l, i) => (
          <tr key={l.id}>
            <td>{l.ir_items.item_name}<div className="muted">{l.ir_items.ir_headers.ir_no}</div></td>
            <td className="num">{num(Number(l.qty) - l.received)}</td>
            <td><input type="number" min="0" step="any" value={rows[i].qty} onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, qty: e.target.value } : r)))} style={{ width: 90 }} /></td>
            <td><select value={rows[i].condition} onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, condition: e.target.value } : r)))}>
              <option value="baik">Baik</option><option value="rusak">Rusak</option><option value="tidak sesuai">Tidak sesuai</option></select></td>
          </tr>))}
        </tbody>
      </table>
      <div className="muted">Isi 0 untuk barang yang belum datang. Barang Aset otomatis masuk antrian WS untuk diberi nomor aset.</div>
      <ErrorBox error={act.error} />
      <div className="row end"><button disabled={act.busy} onClick={async () => {
        const items = rows.filter((r) => Number(r.qty) > 0).map((r) => ({ po_item_id: r.id, qty_received: Number(r.qty), condition: r.condition }))
        if (await act.run(async () => {
          if (!items.length) throw new Error('Isi qty diterima minimal satu barang')
          await rpc('create_bapb', { p_po: poId, p_date: date, p_notes: notes || null, p_items: items })
        })) { onDone(); onClose() }
      }}>Simpan BAPB</button></div>
    </Modal>
  )
}

function PaymentForm({ po, bapbs, onClose, onDone }: { po: PoSummary; bapbs: Bapb[]; onClose: () => void; onDone: () => void }) {
  const outstanding = Number(po.total) - Number(po.paid)
  const [kind, setKind] = useState(bapbs.length ? 'termin' : 'down_payment')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(today())
  const [inv, setInv] = useState('')
  const [invDate, setInvDate] = useState('')
  const [bapb, setBapb] = useState(bapbs.at(-1)?.id ? String(bapbs.at(-1)!.id) : '')
  const [note, setNote] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const act = useAction()
  const maxNow = kind === 'down_payment' ? outstanding : Math.max(0, Number(po.received_value) - Number(po.paid))

  return (
    <Modal title={`Catat pembayaran ${po.po_no}`} onClose={onClose}>
      <table>
        <tbody>
          <tr><td>Nilai PO</td><td className="num">{rupiah(po.total)}</td></tr>
          <tr><td>Nilai barang diterima (BAPB)</td><td className="num">{rupiah(po.received_value)}</td></tr>
          <tr><td>Sudah dibayar</td><td className="num">{rupiah(po.paid)}</td></tr>
          <tr><td><b>Maksimal dibayar sekarang</b></td><td className="num"><b>{rupiah(maxNow)}</b></td></tr>
        </tbody>
      </table>
      <div className="grid">
        <Field label="Jenis pembayaran"><select value={kind} onChange={(e) => { setKind(e.target.value); if (e.target.value === 'settlement') setAmount(String(outstanding)) }}>
          {Object.entries(PAY_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="Nilai bayar"><input type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="Tanggal bayar"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        {kind !== 'down_payment' && <>
          <Field label="No invoice vendor"><input value={inv} onChange={(e) => setInv(e.target.value)} /></Field>
          <Field label="Tanggal invoice"><input type="date" value={invDate} onChange={(e) => setInvDate(e.target.value)} /></Field>
          <Field label="BAPB"><select value={bapb} onChange={(e) => setBapb(e.target.value)}>
            <option value="">Pilih BAPB</option>{bapbs.map((b) => <option key={b.id} value={b.id}>{b.bapb_no} ({tgl(b.received_date)})</option>)}</select></Field>
        </>}
        <Field label="Bukti transfer"><input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
        <Field label="Catatan" wide><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      {kind !== 'down_payment' && <div className="muted">3-way match: pembayaran termin dan pelunasan butuh PO, BAPB, dan invoice vendor, serta semua aset dari PO ini sudah dicatat WS (dan Accounting untuk On Balance Sheet).</div>}
      <ErrorBox error={act.error} />
      <div className="row end"><button disabled={act.busy} onClick={async () => {
        if (await act.run(async () => {
          let proof: string | null = null
          if (file) {
            proof = `bayar/${po.id}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, '_')}`
            const { error } = await supabase.storage.from('lampiran').upload(proof, file)
            if (error) throw new Error(error.message)
          }
          await rpc('record_payment', {
            p_po: po.id, p_kind: kind, p_amount: Number(amount), p_pay_date: date, p_invoice_no: inv || null,
            p_invoice_date: invDate || null, p_bapb: bapb ? Number(bapb) : null, p_note: note || null, p_proof: proof,
          })
        })) { onDone(); onClose() }
      }}>Simpan pembayaran</button></div>
    </Modal>
  )
}
