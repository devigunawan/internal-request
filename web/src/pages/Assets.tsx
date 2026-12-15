import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { must, rpc, supabase } from '../supabase'
import { ITEM_TYPE, num, rupiah, tgl, today } from '../format'
import { Card, Empty, ErrorBox, Field, Loading, Modal, Page, useAction, useLoad } from '../ui'

type Asset = {
  id: number; asset_type: string; name: string; qty: number; asset_no: string | null; location: string | null; pic_name: string | null
  condition: string | null; acquisition_value: number | null; acquisition_date: string | null; erp_ref: string | null; notes: string | null
  bapb_items: {
    bapb: { bapb_no: string; received_date: string }
    po_items: { po_id: number; purchase_orders: { po_no: string; vendors: { name: string } | null }; ir_items: { ir_id: number; ir_headers: { ir_no: string; profiles: { full_name: string } | null } } }
  } | null
}

const SELECT = '*, bapb_items(bapb(bapb_no, received_date), po_items(po_id, purchase_orders(po_no, vendors(name)), ir_items(ir_id, ir_headers(ir_no, profiles(full_name)))))'

export default function Assets() {
  const { has } = useAuth()
  const tabs = [
    has('ws') && ['ws', 'Perlu nomor aset (WS)'],
    has('accounting') && ['erp', 'Perlu input ERP (Accounting)'],
    ['all', 'Register aset'],
  ].filter(Boolean) as [string, string][]
  const [tab, setTab] = useState(tabs[0][0])
  const [search, setSearch] = useState('')
  const [type, setType] = useState('')
  const [edit, setEdit] = useState<Asset | null>(null)
  const [erp, setErp] = useState<Asset | null>(null)
  const [manual, setManual] = useState(false)

  const { data, error, reload } = useLoad(async () => {
    let q = supabase.from('assets').select(SELECT).order('id', { ascending: false }).limit(500)
    if (tab === 'ws') q = q.is('asset_no', null)
    if (tab === 'erp') q = q.eq('asset_type', 'aset_on_bs').not('asset_no', 'is', null).is('erp_ref', null)
    if (type) q = q.eq('asset_type', type)
    return (await must(q)) as unknown as Asset[]
  }, [tab, type])

  const s = search.toLowerCase()
  const rows = (data ?? []).filter((a) => !s || [a.name, a.asset_no, a.location, a.pic_name, a.erp_ref, a.bapb_items?.po_items.ir_items.ir_headers.ir_no]
    .some((v) => v?.toLowerCase().includes(s)))

  return (
    <Page title="Aset" actions={has('ws') && <button onClick={() => setManual(true)}>Tambah aset manual</button>}>
      <div className="tabs">{tabs.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      <Card>
        <div className="row">
          <select style={{ width: 'auto' }} value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Semua jenis</option><option value="aset_on_bs">On Balance Sheet</option><option value="aset_off_bs">Off Balance Sheet</option>
          </select>
          <input style={{ maxWidth: 300 }} placeholder="Cari nama, nomor aset, lokasi, PIC, IR" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <ErrorBox error={error} />
        {!data ? <Loading /> : !rows.length ? <Empty>Tidak ada aset di daftar ini.</Empty> : (
          <table>
            <thead><tr><th>Nama</th><th>Jenis</th><th className="num">Qty</th><th>Asal</th><th>Nomor aset</th><th>Lokasi / PIC</th><th className="num">Nilai perolehan</th><th>Ref. ERP</th><th /></tr></thead>
            <tbody>{rows.map((a) => {
              const src = a.bapb_items
              return (
                <tr key={a.id}>
                  <td>{a.name}{a.condition && <div className="muted">{a.condition}</div>}</td>
                  <td>{ITEM_TYPE[a.asset_type]}</td>
                  <td className="num">{num(a.qty)}</td>
                  <td>{src ? <>
                    <Link to={`/ir/${src.po_items.ir_items.ir_id}`}>{src.po_items.ir_items.ir_headers.ir_no}</Link>
                    <div className="muted">{src.po_items.purchase_orders.po_no} · {src.bapb.bapb_no} · {tgl(src.bapb.received_date)}</div>
                  </> : <span className="muted">Input manual</span>}</td>
                  <td>{a.asset_no ?? <span className="muted">belum</span>}</td>
                  <td>{a.location ?? '-'}{a.pic_name && <div className="muted">{a.pic_name}</div>}</td>
                  <td className="num">{a.acquisition_value != null ? rupiah(a.acquisition_value) : '-'}</td>
                  <td>{a.asset_type === 'aset_off_bs' ? <span className="muted">Tidak ke ERP</span> : a.erp_ref ?? <span className="muted">belum</span>}</td>
                  <td><div className="row">
                    {has('ws') && <button className="small ghost" onClick={() => setEdit(a)}>{a.asset_no ? 'Ubah' : 'Beri nomor'}</button>}
                    {has('accounting') && a.asset_type === 'aset_on_bs' && a.asset_no && <button className="small ghost" onClick={() => setErp(a)}>{a.erp_ref ? 'Ubah ERP' : 'Input ERP'}</button>}
                  </div></td>
                </tr>)
            })}</tbody>
          </table>
        )}
      </Card>
      {edit && <WsForm a={edit} onClose={() => setEdit(null)} onDone={reload} />}
      {erp && <ErpForm a={erp} onClose={() => setErp(null)} onDone={reload} />}
      {manual && <ManualForm onClose={() => setManual(false)} onDone={reload} />}
    </Page>
  )
}

function WsForm({ a, onClose, onDone }: { a: Asset; onClose: () => void; onDone: () => void }) {
  const [no, setNo] = useState(a.asset_no ?? '')
  const [loc, setLoc] = useState(a.location ?? '')
  const [pic, setPic] = useState(a.pic_name ?? '')
  const [cond, setCond] = useState(a.condition ?? 'baik')
  const act = useAction()
  return (
    <Modal title={`Nomor aset: ${a.name}`} onClose={onClose}>
      <div className="grid">
        <Field label="Nomor aset"><input value={no} onChange={(e) => setNo(e.target.value)} autoFocus /></Field>
        <Field label="Lokasi"><input value={loc} onChange={(e) => setLoc(e.target.value)} /></Field>
        <Field label="Penanggung jawab"><input value={pic} onChange={(e) => setPic(e.target.value)} /></Field>
        <Field label="Kondisi"><input value={cond} onChange={(e) => setCond(e.target.value)} /></Field>
      </div>
      <div className="muted">{a.asset_type === 'aset_on_bs' ? 'Aset On Balance Sheet: setelah ini masuk antrian Accounting untuk input ke ERP.' : 'Aset Off Balance Sheet: datanya hanya tersimpan di register WS ini.'}</div>
      <ErrorBox error={act.error} />
      <div className="row end"><button disabled={act.busy || !no.trim()} onClick={async () => {
        if (await act.run(() => rpc('record_asset_ws', { p_asset: a.id, p_asset_no: no, p_location: loc || null, p_pic: pic || null, p_condition: cond || null }))) { onDone(); onClose() }
      }}>Simpan</button></div>
    </Modal>
  )
}

function ErpForm({ a, onClose, onDone }: { a: Asset; onClose: () => void; onDone: () => void }) {
  const [ref, setRef] = useState(a.erp_ref ?? '')
  const act = useAction()
  return (
    <Modal title={`Input ERP: ${a.name} (${a.asset_no})`} onClose={onClose}>
      <div className="muted">Input aset ini ke QAD, lalu catat nomor / referensi aset dari QAD di sini.</div>
      <Field label="Referensi ERP (QAD)"><input value={ref} onChange={(e) => setRef(e.target.value)} autoFocus /></Field>
      <ErrorBox error={act.error} />
      <div className="row end"><button disabled={act.busy || !ref.trim()} onClick={async () => {
        if (await act.run(() => rpc('record_asset_erp', { p_asset: a.id, p_erp_ref: ref }))) { onDone(); onClose() }
      }}>Simpan</button></div>
    </Modal>
  )
}

function ManualForm({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ type: 'aset_off_bs', name: '', no: '', loc: '', pic: '', cond: 'baik', value: '', date: today(), notes: '' })
  const act = useAction()
  const up = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  return (
    <Modal title="Tambah aset manual (aset lama / tanpa IR)" onClose={onClose}>
      <div className="grid">
        <Field label="Jenis"><select value={f.type} onChange={up('type')}><option value="aset_off_bs">Off Balance Sheet</option><option value="aset_on_bs">On Balance Sheet</option></select></Field>
        <Field label="Nama aset"><input value={f.name} onChange={up('name')} /></Field>
        <Field label="Nomor aset"><input value={f.no} onChange={up('no')} /></Field>
        <Field label="Lokasi"><input value={f.loc} onChange={up('loc')} /></Field>
        <Field label="Penanggung jawab"><input value={f.pic} onChange={up('pic')} /></Field>
        <Field label="Kondisi"><input value={f.cond} onChange={up('cond')} /></Field>
        <Field label="Nilai perolehan"><input type="number" value={f.value} onChange={up('value')} /></Field>
        <Field label="Tanggal perolehan"><input type="date" value={f.date} onChange={up('date')} /></Field>
        <Field label="Catatan" wide><input value={f.notes} onChange={up('notes')} /></Field>
      </div>
      <ErrorBox error={act.error} />
      <div className="row end"><button disabled={act.busy || !f.name.trim()} onClick={async () => {
        if (await act.run(() => rpc('create_manual_asset', {
          p_type: f.type, p_name: f.name, p_asset_no: f.no || null, p_location: f.loc || null, p_pic: f.pic || null,
          p_condition: f.cond || null, p_value: f.value ? Number(f.value) : null, p_date: f.date || null, p_notes: f.notes || null,
        }))) { onDone(); onClose() }
      }}>Simpan</button></div>
    </Modal>
  )
}
