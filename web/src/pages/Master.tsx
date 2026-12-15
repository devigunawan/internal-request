import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { must, supabase } from '../supabase'
import { ITEM_TYPE, ROLE_LABEL, rupiah } from '../format'
import { Card, ErrorBox, Field, Loading, Modal, Page, useAction, useLoad } from '../ui'

type Col = { key: string; label: string; type?: 'text' | 'bool' | 'select'; options?: [string, string][] }
type Row = Record<string, unknown> & { id: number }

const TABLES: Record<string, { title: string; table: string; cols: Col[]; order: string }> = {
  departemen: { title: 'Departemen', table: 'departments', order: 'code', cols: [
    { key: 'code', label: 'Kode' }, { key: 'name', label: 'Nama' }, { key: 'is_ws', label: 'Departemen WS', type: 'bool' }, { key: 'active', label: 'Aktif', type: 'bool' }] },
  jabatan: { title: 'Jabatan', table: 'positions', order: 'level', cols: [{ key: 'name', label: 'Nama' }, { key: 'level', label: 'Level' }] },
  vendor: { title: 'Vendor', table: 'vendors', order: 'name', cols: [
    { key: 'name', label: 'Nama' }, { key: 'npwp', label: 'NPWP' }, { key: 'address', label: 'Alamat' }, { key: 'phone', label: 'Telepon' },
    { key: 'email', label: 'Email' }, { key: 'bank_account', label: 'Rekening' }, { key: 'active', label: 'Aktif', type: 'bool' }] },
  kategori: { title: 'Kategori barang', table: 'item_categories', order: 'name', cols: [
    { key: 'name', label: 'Nama' }, { key: 'default_type', label: 'Jenis bawaan', type: 'select', options: Object.entries(ITEM_TYPE) }] },
}

export default function Master() {
  const [sp, setSp] = useSearchParams()
  const { has } = useAuth()
  const tab = sp.get('tab') ?? (has('admin') ? 'user' : 'vendor')
  const tabs: [string, string][] = [['user', 'Pengguna'], ['approval', 'Matriks approval'], ...Object.entries(TABLES).map(([k, v]) => [k, v.title] as [string, string])]
  return (
    <Page title="Master Data">
      <div className="tabs">{tabs.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setSp({ tab: k })}>{l}</button>)}</div>
      {tab === 'user' ? <Users /> : tab === 'approval' ? <ApprovalRules /> : <SimpleTable k={tab} />}
    </Page>
  )
}

function SimpleTable({ k }: { k: string }) {
  const t = TABLES[k]
  const [edit, setEdit] = useState<Row | null>(null)
  const { data, error, reload } = useLoad(async () => (await must(supabase.from(t.table).select('*').order(t.order))) as Row[], [k])
  const show = (c: Col, v: unknown) => (c.type === 'bool' ? (v ? 'Ya' : 'Tidak') : c.type === 'select' ? c.options?.find((o) => o[0] === v)?.[1] : String(v ?? ''))
  return (
    <Card title={t.title} actions={<button onClick={() => setEdit({ id: 0 })}>Tambah</button>}>
      <ErrorBox error={error} />
      {!data ? <Loading /> : (
        <table>
          <thead><tr>{t.cols.map((c) => <th key={c.key}>{c.label}</th>)}<th /></tr></thead>
          <tbody>{data.map((r) => (
            <tr key={r.id}>{t.cols.map((c) => <td key={c.key}>{show(c, r[c.key])}</td>)}<td><button className="small ghost" onClick={() => setEdit(r)}>Ubah</button></td></tr>
          ))}</tbody>
        </table>
      )}
      {edit && <EditRow t={t} row={edit} onClose={() => setEdit(null)} onDone={reload} />}
    </Card>
  )
}

function EditRow({ t, row, onClose, onDone }: { t: (typeof TABLES)[string]; row: Row; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState<Record<string, unknown>>(() => Object.fromEntries(t.cols.map((c) => [c.key, row[c.key] ?? (c.type === 'bool' ? c.key === 'active' : c.type === 'select' ? c.options![0][0] : '')])))
  const act = useAction()
  return (
    <Modal title={`${row.id ? 'Ubah' : 'Tambah'} ${t.title.toLowerCase()}`} onClose={onClose}>
      <div className="grid">{t.cols.map((c) => (
        <Field key={c.key} label={c.label}>
          {c.type === 'bool' ? <input type="checkbox" style={{ width: 'auto' }} checked={!!v[c.key]} onChange={(e) => setV({ ...v, [c.key]: e.target.checked })} />
            : c.type === 'select' ? <select value={String(v[c.key])} onChange={(e) => setV({ ...v, [c.key]: e.target.value })}>{c.options!.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select>
              : <input value={String(v[c.key] ?? '')} onChange={(e) => setV({ ...v, [c.key]: e.target.value })} />}
        </Field>))}
      </div>
      <ErrorBox error={act.error} />
      <div className="row end">
        {row.id > 0 && <button className="ghost" disabled={act.busy} onClick={async () => {
          if (await act.run(async () => { await must(supabase.from(t.table).delete().eq('id', row.id).select()) })) { onDone(); onClose() }
        }}>Hapus</button>}
        <button disabled={act.busy} onClick={async () => {
          const clean = Object.fromEntries(Object.entries(v).map(([a, b]) => [a, b === '' ? null : b]))
          if (await act.run(async () => {
            if (row.id) await must(supabase.from(t.table).update(clean).eq('id', row.id).select())
            else await must(supabase.from(t.table).insert(clean).select())
          })) { onDone(); onClose() }
        }}>Simpan</button>
      </div>
    </Modal>
  )
}

type Profile = { id: string; full_name: string; email: string; department_id: number | null; position_id: number | null; manager_id: string | null; roles: string[]; active: boolean }

function Users() {
  const [edit, setEdit] = useState<Profile | null>(null)
  const { data, error, reload } = useLoad(async () => ({
    users: (await must(supabase.from('profiles').select('*').order('full_name'))) as Profile[],
    depts: (await must(supabase.from('departments').select('id,name').order('name'))) as { id: number; name: string }[],
    pos: (await must(supabase.from('positions').select('id,name').order('level'))) as { id: number; name: string }[],
  }))
  const { reload: reloadMe } = useAuth()
  return (
    <Card title="Pengguna">
      <div className="muted">Pengguna mendaftar sendiri dari halaman login. Admin melengkapi departemen, jabatan, atasan, dan peran di sini.</div>
      <ErrorBox error={error} />
      {!data ? <Loading /> : (
        <table>
          <thead><tr><th>Nama</th><th>Email</th><th>Departemen</th><th>Jabatan</th><th>Atasan</th><th>Peran</th><th>Aktif</th><th /></tr></thead>
          <tbody>{data.users.map((u) => (
            <tr key={u.id}>
              <td>{u.full_name}</td><td>{u.email}</td>
              <td>{data.depts.find((d) => d.id === u.department_id)?.name ?? <span className="muted">belum</span>}</td>
              <td>{data.pos.find((p) => p.id === u.position_id)?.name ?? '-'}</td>
              <td>{data.users.find((x) => x.id === u.manager_id)?.full_name ?? '-'}</td>
              <td>{u.roles.map((r) => ROLE_LABEL[r]).join(', ') || 'Karyawan'}</td>
              <td>{u.active ? 'Ya' : 'Tidak'}</td>
              <td><button className="small ghost" onClick={() => setEdit(u)}>Ubah</button></td>
            </tr>))}
          </tbody>
        </table>
      )}
      {edit && data && <UserForm u={edit} data={data} onClose={() => setEdit(null)} onDone={async () => { await reload(); await reloadMe() }} />}
    </Card>
  )
}

function UserForm({ u, data, onClose, onDone }: { u: Profile; data: { users: Profile[]; depts: { id: number; name: string }[]; pos: { id: number; name: string }[] }; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState({ ...u })
  const act = useAction()
  return (
    <Modal title={`Ubah ${u.full_name}`} onClose={onClose}>
      <div className="grid">
        <Field label="Nama"><input value={v.full_name} onChange={(e) => setV({ ...v, full_name: e.target.value })} /></Field>
        <Field label="Departemen"><select value={v.department_id ?? ''} onChange={(e) => setV({ ...v, department_id: e.target.value ? Number(e.target.value) : null })}>
          <option value="">-</option>{data.depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
        <Field label="Jabatan"><select value={v.position_id ?? ''} onChange={(e) => setV({ ...v, position_id: e.target.value ? Number(e.target.value) : null })}>
          <option value="">-</option>{data.pos.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
        <Field label="Atasan langsung"><select value={v.manager_id ?? ''} onChange={(e) => setV({ ...v, manager_id: e.target.value || null })}>
          <option value="">-</option>{data.users.filter((x) => x.id !== u.id).map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}</select></Field>
        <Field label="Aktif"><input type="checkbox" style={{ width: 'auto' }} checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} /></Field>
        <Field label="Peran" wide><div className="row">{Object.entries(ROLE_LABEL).map(([k, l]) => (
          <label key={k} className="row" style={{ gap: 4 }}><input type="checkbox" style={{ width: 'auto' }} checked={v.roles.includes(k)}
            onChange={(e) => setV({ ...v, roles: e.target.checked ? [...v.roles, k] : v.roles.filter((r) => r !== k) })} />{l}</label>))}
        </div></Field>
      </div>
      <ErrorBox error={act.error} />
      <div className="row end"><button disabled={act.busy} onClick={async () => {
        if (await act.run(async () => {
          await must(supabase.from('profiles').update({ full_name: v.full_name, department_id: v.department_id, position_id: v.position_id, manager_id: v.manager_id, roles: v.roles, active: v.active }).eq('id', u.id).select())
        })) { onDone(); onClose() }
      }}>Simpan</button></div>
    </Modal>
  )
}

type Rule = { id: number; name: string; department_id: number | null; category_id: number | null; min_amount: number; max_amount: number | null; priority: number; active: boolean; approval_rule_steps: Step[] }
type Step = { id?: number; step_no: number; approver_type: string; position_id: number | null; user_id: string | null }
type Refs = { depts: { id: number; name: string }[]; cats: { id: number; name: string }[]; pos: { id: number; name: string }[]; users: { id: string; full_name: string }[] }

function ApprovalRules() {
  const [edit, setEdit] = useState<Rule | null>(null)
  const { data, error, reload } = useLoad(async () => ({
    rules: (await must(supabase.from('approval_rules').select('*, approval_rule_steps(*)').order('priority').order('min_amount'))) as Rule[],
    refs: {
      depts: (await must(supabase.from('departments').select('id,name').order('name'))),
      cats: (await must(supabase.from('item_categories').select('id,name').order('name'))),
      pos: (await must(supabase.from('positions').select('id,name').order('level'))),
      users: (await must(supabase.from('profiles').select('id,full_name').order('full_name'))),
    } as Refs,
  }))
  const stepLabel = (s: Step, r: Refs) => s.approver_type === 'manager' ? 'Atasan langsung' : s.approver_type === 'position'
    ? `Jabatan: ${r.pos.find((p) => p.id === s.position_id)?.name}` : `User: ${r.users.find((u) => u.id === s.user_id)?.full_name}`
  return (
    <Card title="Matriks approval" actions={<button onClick={() => setEdit({ id: 0, name: '', department_id: null, category_id: null, min_amount: 0, max_amount: null, priority: 100, active: true, approval_rule_steps: [{ step_no: 1, approver_type: 'manager', position_id: null, user_id: null }] })}>Tambah aturan</button>}>
      <div className="muted">Saat IR disubmit, sistem memilih aturan aktif yang cocok dengan departemen, total nilai IR, dan kategori barang. Kolom kosong berarti berlaku untuk semua; aturan yang lebih spesifik menang. Jika tidak ada aturan cocok, IR cukup disetujui atasan langsung.</div>
      <ErrorBox error={error} />
      {!data ? <Loading /> : (
        <table>
          <thead><tr><th>Nama</th><th>Departemen</th><th>Kategori</th><th className="num">Nilai IR</th><th>Layer approval</th><th>Aktif</th><th /></tr></thead>
          <tbody>{data.rules.map((r) => (
            <tr key={r.id}>
              <td>{r.name}</td>
              <td>{data.refs.depts.find((d) => d.id === r.department_id)?.name ?? 'Semua'}</td>
              <td>{data.refs.cats.find((d) => d.id === r.category_id)?.name ?? 'Semua'}</td>
              <td className="num">{rupiah(r.min_amount)} s.d. {r.max_amount != null ? rupiah(r.max_amount) : 'tak terbatas'}</td>
              <td>{[...r.approval_rule_steps].sort((a, b) => a.step_no - b.step_no).map((s) => <div key={s.step_no}>{s.step_no}. {stepLabel(s, data.refs)}</div>)}</td>
              <td>{r.active ? 'Ya' : 'Tidak'}</td>
              <td><button className="small ghost" onClick={() => setEdit(r)}>Ubah</button></td>
            </tr>))}
          </tbody>
        </table>
      )}
      {edit && data && <RuleForm rule={edit} refs={data.refs} onClose={() => setEdit(null)} onDone={reload} />}
    </Card>
  )
}

function RuleForm({ rule, refs, onClose, onDone }: { rule: Rule; refs: Refs; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState({ ...rule, min_amount: String(rule.min_amount), max_amount: rule.max_amount == null ? '' : String(rule.max_amount) })
  const [steps, setSteps] = useState<Step[]>([...rule.approval_rule_steps].sort((a, b) => a.step_no - b.step_no))
  const act = useAction()
  const setStep = (i: number, p: Partial<Step>) => setSteps(steps.map((s, j) => (j === i ? { ...s, ...p } : s)))
  return (
    <Modal title={rule.id ? 'Ubah aturan approval' : 'Tambah aturan approval'} onClose={onClose}>
      <div className="grid">
        <Field label="Nama aturan"><input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <Field label="Departemen"><select value={v.department_id ?? ''} onChange={(e) => setV({ ...v, department_id: e.target.value ? Number(e.target.value) : null })}>
          <option value="">Semua</option>{refs.depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
        <Field label="Kategori barang"><select value={v.category_id ?? ''} onChange={(e) => setV({ ...v, category_id: e.target.value ? Number(e.target.value) : null })}>
          <option value="">Semua</option>{refs.cats.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
        <Field label="Nilai IR minimal"><input type="number" value={v.min_amount} onChange={(e) => setV({ ...v, min_amount: e.target.value })} /></Field>
        <Field label="Nilai IR maksimal (kosong = tak terbatas)"><input type="number" value={v.max_amount} onChange={(e) => setV({ ...v, max_amount: e.target.value })} /></Field>
        <Field label="Prioritas (kecil didahulukan)"><input type="number" value={v.priority} onChange={(e) => setV({ ...v, priority: Number(e.target.value) })} /></Field>
        <Field label="Aktif"><input type="checkbox" style={{ width: 'auto' }} checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} /></Field>
      </div>
      <h2>Layer approval (berurutan)</h2>
      <table>
        <thead><tr><th>Layer</th><th>Approver</th><th>Jabatan / user</th><th /></tr></thead>
        <tbody>{steps.map((s, i) => (
          <tr key={i}>
            <td>{i + 1}</td>
            <td><select value={s.approver_type} onChange={(e) => setStep(i, { approver_type: e.target.value, position_id: null, user_id: null })}>
              <option value="manager">Atasan langsung</option><option value="position">Jabatan</option><option value="user">User tertentu</option></select></td>
            <td>{s.approver_type === 'position' ? <select value={s.position_id ?? ''} onChange={(e) => setStep(i, { position_id: Number(e.target.value) })}>
              <option value="">Pilih</option>{refs.pos.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              : s.approver_type === 'user' ? <select value={s.user_id ?? ''} onChange={(e) => setStep(i, { user_id: e.target.value })}>
                <option value="">Pilih</option>{refs.users.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select> : <span className="muted">-</span>}</td>
            <td>{steps.length > 1 && <button className="small ghost" onClick={() => setSteps(steps.filter((_, j) => j !== i))}>Hapus</button>}</td>
          </tr>))}
        </tbody>
      </table>
      <div><button className="ghost small" onClick={() => setSteps([...steps, { step_no: steps.length + 1, approver_type: 'position', position_id: null, user_id: null }])}>Tambah layer</button></div>
      <div className="muted">Jabatan dicari dulu di departemen pengaju, lalu di seluruh perusahaan. Layer yang approver-nya sama dengan pengaju atau layer sebelumnya dilewati otomatis.</div>
      <ErrorBox error={act.error} />
      <div className="row end">
        {rule.id > 0 && <button className="ghost" disabled={act.busy} onClick={async () => {
          if (await act.run(async () => { await must(supabase.from('approval_rules').delete().eq('id', rule.id).select()) })) { onDone(); onClose() }
        }}>Hapus</button>}
        <button disabled={act.busy} onClick={async () => {
          if (await act.run(async () => {
            if (!v.name.trim()) throw new Error('Nama aturan wajib diisi')
            if (steps.some((s) => (s.approver_type === 'position' && !s.position_id) || (s.approver_type === 'user' && !s.user_id))) throw new Error('Lengkapi jabatan / user di setiap layer')
            const row = { name: v.name, department_id: v.department_id, category_id: v.category_id, min_amount: Number(v.min_amount || 0),
              max_amount: v.max_amount === '' ? null : Number(v.max_amount), priority: v.priority, active: v.active }
            let id = rule.id
            if (id) await must(supabase.from('approval_rules').update(row).eq('id', id).select())
            else id = ((await must(supabase.from('approval_rules').insert(row).select('id').single())) as { id: number }).id
            await must(supabase.from('approval_rule_steps').delete().eq('rule_id', id).select())
            await must(supabase.from('approval_rule_steps').insert(steps.map((s, i) => ({ rule_id: id, step_no: i + 1, approver_type: s.approver_type, position_id: s.position_id, user_id: s.user_id }))).select())
          })) { onDone(); onClose() }
        }}>Simpan</button>
      </div>
    </Modal>
  )
}
