import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { must, supabase } from '../supabase'
import { rupiah, tgl } from '../format'
import { Card, ErrorBox, IrBadge, Loading, Page, useLoad } from '../ui'

type Count = { label: string; to: string; n: number }

export default function Dashboard() {
  const { profile, has, isStaff } = useAuth()
  const uid = profile!.id

  const { data, error } = useLoad(async () => {
    const c = async (q: PromiseLike<{ count: number | null; error: { message: string } | null }>) => {
      const { count, error } = await q
      if (error) throw new Error(error.message)
      return count ?? 0
    }
    const head = { count: 'exact' as const, head: true }
    const counts: Count[] = [
      { label: 'IR saya yang berjalan', to: '/ir', n: await c(supabase.from('ir_headers').select('id', head).eq('requester_id', uid).not('status', 'in', '(completed,cancelled,rejected)')) },
      { label: 'Menunggu approval saya', to: '/approval', n: await c(supabase.from('v_ir_list').select('id', head).eq('status', 'waiting_approval').eq('current_approver_id', uid)) },
    ]
    if (has('procurement')) counts.push({ label: 'IR siap dibuat PO', to: '/procurement', n: await c(supabase.from('ir_headers').select('id', head).in('status', ['approved', 'in_procurement'])) })
    if (has('ws')) counts.push({ label: 'Aset perlu nomor', to: '/aset', n: await c(supabase.from('assets').select('id', head).is('asset_no', null)) })
    if (has('accounting')) counts.push({ label: 'Aset perlu input ERP', to: '/aset', n: await c(supabase.from('assets').select('id', head).eq('asset_type', 'aset_on_bs').not('asset_no', 'is', null).is('erp_ref', null)) })
    if (has('finance')) counts.push({ label: 'IR menunggu pembayaran', to: '/pembayaran', n: await c(supabase.from('ir_headers').select('id', head).eq('status', 'waiting_payment')) })
    let q = supabase.from('v_ir_list').select('*').order('created_at', { ascending: false }).limit(10)
    if (!isStaff) q = q.eq('requester_id', uid)
    const recent = await must(q)
    return { counts, recent: recent as IrRow[] }
  }, [uid])

  return (
    <Page title={`Halo, ${profile!.full_name}`}>
      <ErrorBox error={error} />
      {!data ? <Loading /> : (
        <>
          <div className="stats">
            {data.counts.map((c) => (
              <Link key={c.label} to={c.to} className="stat"><span className="muted">{c.label}</span><b>{c.n}</b></Link>
            ))}
          </div>
          <Card title="IR terbaru" actions={<Link to="/ir/baru"><button>Buat IR</button></Link>}>
            <IrTable rows={data.recent} />
          </Card>
        </>
      )}
    </Page>
  )
}

export type IrRow = {
  id: number; ir_no: string | null; purpose: string; status: string; total_estimate: number; created_at: string
  requester_name: string; department_name: string | null; current_approver: string | null; needed_date: string | null
}

export function IrTable({ rows }: { rows: IrRow[] }) {
  if (!rows.length) return <div className="muted">Belum ada IR.</div>
  return (
    <table>
      <thead><tr><th>No IR</th><th>Keperluan</th><th>Pengaju</th><th>Departemen</th><th className="num">Estimasi</th><th>Dibuat</th><th>Status</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td><Link to={`/ir/${r.id}`}>{r.ir_no ?? `Draft #${r.id}`}</Link></td>
            <td>{r.purpose || <span className="muted">(belum diisi)</span>}</td>
            <td>{r.requester_name}</td>
            <td>{r.department_name ?? '-'}</td>
            <td className="num">{rupiah(r.total_estimate)}</td>
            <td>{tgl(r.created_at)}</td>
            <td><IrBadge s={r.status} />{r.current_approver && <div className="muted" style={{ fontSize: 12 }}>di {r.current_approver}</div>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
