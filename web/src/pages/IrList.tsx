import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { must, supabase } from '../supabase'
import { IR_STATUS } from '../format'
import { Card, ErrorBox, Loading, Page, useLoad } from '../ui'
import { IrTable, type IrRow } from './Dashboard'

export default function IrList() {
  const { profile, isStaff } = useAuth()
  const [scope, setScope] = useState<'saya' | 'semua'>(isStaff ? 'semua' : 'saya')
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')

  const { data, error } = useLoad(async () => {
    let q = supabase.from('v_ir_list').select('*').order('created_at', { ascending: false }).limit(300)
    if (scope === 'saya') q = q.eq('requester_id', profile!.id)
    if (status) q = q.eq('status', status)
    return (await must(q)) as IrRow[]
  }, [scope, status])

  const s = search.toLowerCase()
  const rows = (data ?? []).filter((r) => !s || [r.ir_no, r.purpose, r.requester_name, r.department_name].some((v) => v?.toLowerCase().includes(s)))

  return (
    <Page title={scope === 'saya' ? 'IR Saya' : 'Semua IR'} actions={<Link to="/ir/baru"><button>Buat IR</button></Link>}>
      <Card>
        <div className="row">
          {isStaff && (
            <select style={{ width: 'auto' }} value={scope} onChange={(e) => setScope(e.target.value as 'saya' | 'semua')}>
              <option value="semua">Semua IR</option><option value="saya">IR saya</option>
            </select>
          )}
          <select style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Semua status</option>
            {Object.entries(IR_STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <input style={{ maxWidth: 280 }} placeholder="Cari no IR, keperluan, pengaju" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <ErrorBox error={error} />
        {data ? <IrTable rows={rows} /> : <Loading />}
      </Card>
    </Page>
  )
}
