import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { must, rpc, supabase } from '../supabase'
import { DECISION, rupiah, tgl, waktu } from '../format'
import { Card, Empty, ErrorBox, IrBadge, Loading, NoteDialog, Page, useAction, useLoad } from '../ui'
import type { IrRow } from './Dashboard'

export default function Approvals() {
  const { profile } = useAuth()
  const uid = profile!.id
  const [dialog, setDialog] = useState<{ id: number; kind: 'rejected' | 'returned' } | null>(null)
  const act = useAction()

  const { data, error, reload } = useLoad(async () => {
    const pending = (await must(supabase.from('v_ir_list').select('*').eq('status', 'waiting_approval').eq('current_approver_id', uid).order('submitted_at'))) as IrRow[]
    const history = (await must(supabase.from('ir_approvals').select('*, ir_headers(id, ir_no, purpose, status)')
      .eq('approver_id', uid).in('decision', ['approved', 'rejected', 'returned']).order('decided_at', { ascending: false }).limit(50))) as History[]
    return { pending, history }
  }, [uid])

  return (
    <Page title="Approval">
      <ErrorBox error={error || act.error} />
      {!data ? <Loading /> : (
        <>
          <Card title={`Menunggu keputusan saya (${data.pending.length})`}>
            {!data.pending.length ? <Empty>Tidak ada IR yang menunggu approval Anda.</Empty> : (
              <table>
                <thead><tr><th>No IR</th><th>Keperluan</th><th>Pengaju</th><th>Departemen</th><th className="num">Estimasi</th><th>Disubmit</th><th /></tr></thead>
                <tbody>{data.pending.map((r) => (
                  <tr key={r.id}>
                    <td><Link to={`/ir/${r.id}`}>{r.ir_no}</Link></td><td>{r.purpose}</td><td>{r.requester_name}</td><td>{r.department_name}</td>
                    <td className="num">{rupiah(r.total_estimate)}</td><td>{tgl((r as IrRow & { submitted_at: string }).submitted_at)}</td>
                    <td><div className="row">
                      <button className="small" disabled={act.busy} onClick={() => act.run(async () => { await rpc('decide_ir', { p_ir: r.id, p_decision: 'approved', p_note: null }); await reload() })}>Setujui</button>
                      <button className="small ghost" onClick={() => setDialog({ id: r.id, kind: 'returned' })}>Kembalikan</button>
                      <button className="small danger" onClick={() => setDialog({ id: r.id, kind: 'rejected' })}>Tolak</button>
                    </div></td>
                  </tr>))}
                </tbody>
              </table>
            )}
          </Card>
          <Card title="Riwayat keputusan saya">
            {!data.history.length ? <Empty>Belum ada.</Empty> : (
              <table>
                <thead><tr><th>No IR</th><th>Keperluan</th><th>Keputusan</th><th>Catatan</th><th>Waktu</th><th>Status IR sekarang</th></tr></thead>
                <tbody>{data.history.map((h) => (
                  <tr key={h.id}>
                    <td><Link to={`/ir/${h.ir_headers.id}`}>{h.ir_headers.ir_no}</Link></td><td>{h.ir_headers.purpose}</td>
                    <td>{DECISION[h.decision]}</td><td>{h.note}</td><td>{waktu(h.decided_at)}</td><td><IrBadge s={h.ir_headers.status} /></td>
                  </tr>))}
                </tbody>
              </table>
            )}
          </Card>
        </>
      )}
      {dialog && <NoteDialog title={dialog.kind === 'rejected' ? 'Tolak IR' : 'Kembalikan untuk revisi'}
        label={dialog.kind === 'rejected' ? 'Alasan penolakan' : 'Apa yang perlu diperbaiki'} required onClose={() => setDialog(null)}
        onSubmit={(n) => rpc('decide_ir', { p_ir: dialog.id, p_decision: dialog.kind, p_note: n }).then(reload)} />}
    </Page>
  )
}

type History = { id: number; decision: string; note: string | null; decided_at: string; ir_headers: { id: number; ir_no: string; purpose: string; status: string } }
