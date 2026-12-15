import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { must, rpc, supabase } from '../supabase'
import { DECISION, IR_STATUS, ITEM_TYPE, PAY_KIND, num, rupiah, tgl, waktu } from '../format'
import { Badge, Card, ErrorBox, Field, IrBadge, Loading, Modal, NoteDialog, Page, PoBadge, useAction, useLoad } from '../ui'

type Item = {
  id: number; line_no: number; item_name: string; specification: string | null; qty: number; uom: string; est_price: number
  item_type: string; category_id: number | null; qty_on_po: number; qty_ordered: number; qty_received: number
}

export default function IrDetail() {
  const { id } = useParams()
  const irId = Number(id)
  const nav = useNavigate()
  const { profile, has } = useAuth()
  const [dialog, setDialog] = useState<'reject' | 'returned' | 'cancel' | null>(null)
  const [typeFix, setTypeFix] = useState<Item | null>(null)
  const act = useAction()

  const { data, error, reload } = useLoad(async () => {
    const ir = await must(supabase.from('v_ir_list').select('*').eq('id', irId).single())
    const items = (await must(supabase.from('v_ir_item_progress').select('*').eq('ir_id', irId).order('line_no'))) as Item[]
    const cats = await must(supabase.from('item_categories').select('id,name'))
    const approvals = await must(supabase.from('ir_approvals').select('*, profiles(full_name)').eq('ir_id', irId).order('round').order('step_no'))
    const itemIds = items.map((i) => i.id)
    const poItems = itemIds.length ? await must(supabase.from('po_items').select('*, purchase_orders(id,po_no,status,po_date,vendors(name))').in('ir_item_id', itemIds)) : []
    const poItemIds = (poItems as { id: number }[]).map((p) => p.id)
    const bapbItems = poItemIds.length ? await must(supabase.from('bapb_items').select('*, bapb(id,bapb_no,received_date,profiles(full_name)), assets(*)').in('po_item_id', poItemIds)) : []
    const logs = await must(supabase.from('status_logs').select('*, profiles:actor_id(full_name)').eq('entity', 'ir').eq('entity_id', irId).order('id'))
    const atts = await must(supabase.from('attachments').select('*').eq('ir_id', irId).order('id'))
    const poIds = [...new Set((poItems as { po_id: number }[]).map((p) => p.po_id))]
    const pays = poIds.length ? await must(supabase.from('payments').select('*, purchase_orders(po_no)').in('po_id', poIds).order('pay_date')) : []
    return { ir, items, cats, approvals, poItems, bapbItems, logs, atts, pays } as unknown as Detail
  }, [irId])

  if (error) return <Page title="IR"><ErrorBox error={error} /></Page>
  if (!data) return <Loading />
  const { ir, items, cats, approvals, poItems, bapbItems, logs, atts, pays } = data
  const mine = ir.requester_id === profile!.id
  const isApprover = ir.status === 'waiting_approval' && ir.current_approver_id === profile!.id
  const canEdit = mine && ['draft', 'revision'].includes(ir.status)
  const canCancel = (mine || has('procurement')) && ['draft', 'revision', 'waiting_approval', 'approved'].includes(ir.status)
  const canFixType = (has('procurement') || has('accounting') || has('ws')) && !['draft', 'cancelled', 'rejected'].includes(ir.status)
  const catName = (cid: number | null) => cats.find((c) => c.id === cid)?.name ?? '-'
  const run = (fn: () => Promise<unknown>) => act.run(async () => { await fn(); await reload() })

  async function upload(f: File) {
    await run(async () => {
      const path = `ir/${irId}/${Date.now()}-${f.name.replace(/[^\w.-]+/g, '_')}`
      const { error } = await supabase.storage.from('lampiran').upload(path, f)
      if (error) throw new Error(error.message)
      await must(supabase.from('attachments').insert({ ir_id: irId, file_name: f.name, storage_path: path }).select())
    })
  }
  async function open(path: string) {
    const { data: s, error } = await supabase.storage.from('lampiran').createSignedUrl(path, 300)
    if (error) return act.setError(error.message)
    window.open(s.signedUrl, '_blank')
  }

  return (
    <Page title={ir.ir_no ?? `Draft IR #${ir.id}`} actions={
      <div className="row no-print">
        {canEdit && <Link to={`/ir/${irId}/ubah`}><button className="ghost">Ubah</button></Link>}
        {canEdit && <button disabled={act.busy} onClick={() => run(() => rpc('submit_ir', { p_ir: irId }))}>Submit</button>}
        {mine && ir.status === 'draft' && !ir.ir_no && <button className="ghost" disabled={act.busy}
          onClick={() => act.run(async () => { await must(supabase.from('ir_headers').delete().eq('id', irId).select()); nav('/ir') })}>Hapus draft</button>}
        {canCancel && <button className="ghost" onClick={() => setDialog('cancel')}>Batalkan IR</button>}
        {isApprover && <>
          <button disabled={act.busy} onClick={() => run(() => rpc('decide_ir', { p_ir: irId, p_decision: 'approved', p_note: null }))}>Setujui</button>
          <button className="ghost" onClick={() => setDialog('returned')}>Kembalikan</button>
          <button className="danger" onClick={() => setDialog('reject')}>Tolak</button>
        </>}
        <button className="ghost" onClick={() => window.print()}>Cetak</button>
      </div>
    }>
      <ErrorBox error={act.error} />
      <Card>
        <div className="grid">
          <Field label="Status"><div><IrBadge s={ir.status} />{ir.current_approver && <span className="muted"> di {ir.current_approver}</span>}</div></Field>
          <Field label="Pengaju"><div>{ir.requester_name}</div></Field>
          <Field label="Departemen"><div>{ir.department_name ?? '-'}</div></Field>
          <Field label="Dibutuhkan"><div>{tgl(ir.needed_date)}</div></Field>
          <Field label="Total estimasi"><div>{rupiah(ir.total_estimate || items.reduce((s, i) => s + i.qty * i.est_price, 0))}</div></Field>
          <Field label="Disubmit"><div>{waktu(ir.submitted_at)}</div></Field>
          <Field label="Keperluan" wide><div>{ir.purpose}</div></Field>
          {ir.notes && <Field label="Catatan" wide><div>{ir.notes}</div></Field>}
        </div>
      </Card>

      <Card title="Barang">
        <table>
          <thead><tr><th>#</th><th>Barang</th><th>Kategori</th><th>Jenis</th><th className="num">Qty</th><th className="num">Harga est.</th><th className="num">Di PO</th><th className="num">Diterima</th>{canFixType && <th />}</tr></thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id}>
                <td>{i.line_no}</td>
                <td>{i.item_name}{i.specification && <div className="muted">{i.specification}</div>}</td>
                <td>{catName(i.category_id)}</td>
                <td>{ITEM_TYPE[i.item_type]}</td>
                <td className="num">{num(i.qty)} {i.uom}</td>
                <td className="num">{rupiah(i.est_price)}</td>
                <td className="num">{num(i.qty_on_po)}</td>
                <td className="num">{num(i.qty_received)}</td>
                {canFixType && <td>{Number(i.qty_received) === 0 && <button className="ghost small no-print" onClick={() => setTypeFix(i)}>Koreksi jenis</button>}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card title="Approval">
        {!approvals.length ? <div className="muted">Belum disubmit.</div> : (
          <table>
            <thead><tr><th>Putaran</th><th>Layer</th><th>Approver</th><th>Keputusan</th><th>Catatan</th><th>Waktu</th></tr></thead>
            <tbody>{approvals.map((a) => (
              <tr key={a.id}>
                <td>{a.round}</td><td>{a.step_no}</td><td>{a.profiles?.full_name}</td>
                <td><Badge color={{ approved: 'green', rejected: 'red', returned: 'amber', pending: 'blue' }[a.decision] ?? 'grey'}>{DECISION[a.decision]}</Badge></td>
                <td>{a.note ?? ''}</td><td>{waktu(a.decided_at)}</td>
              </tr>))}
            </tbody>
          </table>
        )}
      </Card>

      {poItems.length > 0 && (
        <Card title="Purchase Order">
          <table>
            <thead><tr><th>No PO</th><th>Vendor</th><th>Tanggal</th><th>Barang</th><th className="num">Qty</th><th className="num">Harga</th><th>Status</th></tr></thead>
            <tbody>{poItems.map((p) => (
              <tr key={p.id}>
                <td>{has('procurement') || has('finance') || has('ws') || has('accounting') || has('admin') ? <Link to={`/po/${p.po_id}`}>{p.purchase_orders.po_no}</Link> : p.purchase_orders.po_no}</td>
                <td>{p.purchase_orders.vendors?.name}</td><td>{tgl(p.purchase_orders.po_date)}</td>
                <td>{items.find((i) => i.id === p.ir_item_id)?.item_name}</td>
                <td className="num">{num(p.qty)}</td><td className="num">{rupiah(p.unit_price)}</td>
                <td><PoBadge s={p.purchase_orders.status} /></td>
              </tr>))}
            </tbody>
          </table>
          {mine && poItems.some((p) => p.purchase_orders.status === 'issued') && (
            <div className="row no-print">{[...new Set(poItems.filter((p) => p.purchase_orders.status === 'issued').map((p) => p.po_id))].map((pid) => (
              <Link key={pid} to={`/po/${pid}?bapb=1`}><button>Buat BAPB untuk {poItems.find((p) => p.po_id === pid)!.purchase_orders.po_no}</button></Link>
            ))}</div>
          )}
        </Card>
      )}

      {bapbItems.length > 0 && (
        <Card title="Penerimaan barang (BAPB) dan aset">
          <table>
            <thead><tr><th>No BAPB</th><th>Tanggal</th><th>Penerima</th><th>Barang</th><th className="num">Qty</th><th>Kondisi</th><th>Nomor aset (WS)</th><th>Ref. ERP</th></tr></thead>
            <tbody>{bapbItems.map((b) => {
              const pi = poItems.find((p) => p.id === b.po_item_id)
              const it = items.find((i) => i.id === pi?.ir_item_id)
              const asset: AssetRow | null = Array.isArray(b.assets) ? b.assets[0] ?? null : b.assets
              return (
                <tr key={b.id}>
                  <td>{b.bapb.bapb_no}</td><td>{tgl(b.bapb.received_date)}</td><td>{b.bapb.profiles?.full_name}</td>
                  <td>{it?.item_name}</td><td className="num">{num(b.qty_received)}</td><td>{b.condition}</td>
                  <td>{it?.item_type === 'konsumtif' ? <span className="muted">Konsumtif</span> : asset?.asset_no ?? <Badge color="amber">Menunggu WS</Badge>}</td>
                  <td>{it?.item_type !== 'aset_on_bs' ? <span className="muted">-</span> : asset?.erp_ref ?? <Badge color="amber">Menunggu Accounting</Badge>}</td>
                </tr>)
            })}</tbody>
          </table>
        </Card>
      )}

      {pays.length > 0 && (
        <Card title="Pembayaran PO terkait">
          <table>
            <thead><tr><th>PO</th><th>Jenis</th><th>Tanggal</th><th>Invoice</th><th className="num">Nilai</th></tr></thead>
            <tbody>{pays.map((p) => (
              <tr key={p.id}><td>{p.purchase_orders.po_no}</td><td>{PAY_KIND[p.kind]}</td><td>{tgl(p.pay_date)}</td><td>{p.invoice_no ?? '-'}</td><td className="num">{rupiah(p.amount)}</td></tr>
            ))}</tbody>
          </table>
        </Card>
      )}

      <Card title="Lampiran" actions={<label className="no-print"><input type="file" style={{ display: 'none' }} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} /><span className="badge blue" style={{ cursor: 'pointer' }}>Unggah file</span></label>}>
        {!atts.length ? <div className="muted">Belum ada lampiran (penawaran, foto, spesifikasi).</div> : (
          <ul>{atts.map((a) => <li key={a.id}><a href="#" onClick={(e) => { e.preventDefault(); open(a.storage_path) }}>{a.file_name}</a> <span className="muted">{waktu(a.created_at)}</span></li>)}</ul>
        )}
      </Card>

      <Card title="Riwayat">
        <ul className="timeline">{logs.map((l) => (
          <li key={l.id}><span className="muted">{waktu(l.created_at)}</span>
            <span>{IR_STATUS[l.to_status ?? '']?.[0] ?? l.to_status}{l.note ? ` · ${l.note}` : ''}{l.profiles?.full_name ? ` · ${l.profiles.full_name}` : ''}</span></li>
        ))}</ul>
      </Card>

      {dialog === 'reject' && <NoteDialog title="Tolak IR" label="Alasan penolakan" required onClose={() => setDialog(null)}
        onSubmit={(n) => rpc('decide_ir', { p_ir: irId, p_decision: 'rejected', p_note: n }).then(reload)} />}
      {dialog === 'returned' && <NoteDialog title="Kembalikan untuk revisi" label="Apa yang perlu diperbaiki" required onClose={() => setDialog(null)}
        onSubmit={(n) => rpc('decide_ir', { p_ir: irId, p_decision: 'returned', p_note: n }).then(reload)} />}
      {dialog === 'cancel' && <NoteDialog title="Batalkan IR" label="Alasan pembatalan" onClose={() => setDialog(null)}
        onSubmit={(n) => rpc('cancel_ir', { p_ir: irId, p_note: n || null }).then(reload)} />}
      {typeFix && <TypeFix item={typeFix} onClose={() => setTypeFix(null)} onDone={reload} />}
    </Page>
  )
}

function TypeFix({ item, onClose, onDone }: { item: Item; onClose: () => void; onDone: () => void }) {
  const [type, setType] = useState(item.item_type)
  const [reason, setReason] = useState('')
  const act = useAction()
  return (
    <Modal title={`Koreksi jenis: ${item.item_name}`} onClose={onClose}>
      <Field label="Jenis barang"><select value={type} onChange={(e) => setType(e.target.value)}>
        {Object.entries(ITEM_TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="Alasan"><textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      <ErrorBox error={act.error} />
      <div className="row end"><button disabled={act.busy || !reason.trim()} onClick={async () => {
        if (await act.run(() => rpc('set_item_type', { p_item: item.id, p_type: type, p_reason: reason }))) { onDone(); onClose() }
      }}>Simpan</button></div>
    </Modal>
  )
}

type AssetRow = { asset_no: string | null; erp_ref: string | null }
type Detail = {
  ir: {
    id: number; ir_no: string | null; status: string; requester_id: string; requester_name: string; department_name: string | null
    current_approver: string | null; current_approver_id: string | null; needed_date: string | null; total_estimate: number
    submitted_at: string | null; purpose: string; notes: string | null
  }
  items: Item[]
  cats: { id: number; name: string }[]
  approvals: { id: number; round: number; step_no: number; decision: string; note: string | null; decided_at: string | null; profiles: { full_name: string } | null }[]
  poItems: { id: number; po_id: number; ir_item_id: number; qty: number; unit_price: number; purchase_orders: { po_no: string; status: string; po_date: string; vendors: { name: string } | null } }[]
  bapbItems: { id: number; po_item_id: number; qty_received: number; condition: string; bapb: { bapb_no: string; received_date: string; profiles: { full_name: string } | null }; assets: AssetRow[] | AssetRow | null }[]
  logs: { id: number; created_at: string; to_status: string | null; note: string | null; profiles: { full_name: string } | null }[]
  atts: { id: number; file_name: string; storage_path: string; created_at: string }[]
  pays: { id: number; kind: string; pay_date: string; invoice_no: string | null; amount: number; purchase_orders: { po_no: string } }[]
}
