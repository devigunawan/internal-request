import { HashRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth'
import { supabase } from './supabase'
import { ROLE_LABEL } from './format'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import IrList from './pages/IrList'
import IrForm from './pages/IrForm'
import IrDetail from './pages/IrDetail'
import Approvals from './pages/Approvals'
import Procurement from './pages/Procurement'
import PoList from './pages/PoList'
import PoDetail from './pages/PoDetail'
import Assets from './pages/Assets'
import Payments from './pages/Payments'
import Master from './pages/Master'

function Shell() {
  const { session, profile, loading, has, isStaff } = useAuth()
  if (loading) return <div className="pad muted">Memuat...</div>
  if (!session) return <Login />
  if (!profile) return <div className="pad muted">Menyiapkan profil...</div>

  const nav: [string, string, boolean][] = [
    ['/', 'Dasbor', true],
    ['/ir', isStaff ? 'Daftar IR' : 'IR Saya', true],
    ['/ir/baru', 'Buat IR', true],
    ['/approval', 'Approval', true],
    ['/procurement', 'Antrian PO', has('procurement')],
    ['/po', 'Purchase Order', isStaff],
    ['/aset', 'Aset', has('ws') || has('accounting') || has('admin')],
    ['/pembayaran', 'Pembayaran', has('finance')],
    ['/master', 'Master Data', has('admin')],
  ]

  return (
    <div className="shell">
      <aside>
        <div className="brand">Internal Request</div>
        <nav>
          {nav.filter((n) => n[2]).map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/' || to === '/ir'}>{label}</NavLink>
          ))}
        </nav>
        <div className="me">
          <b>{profile.full_name}</b>
          <span className="muted">{profile.roles.map((r) => ROLE_LABEL[r]).join(', ') || 'Karyawan'}</span>
          <button className="ghost" onClick={() => supabase.auth.signOut()}>Keluar</button>
        </div>
      </aside>
      <main>
        {!profile.department_id && (
          <div className="warn">Departemen Anda belum diatur. Minta admin melengkapi data Anda di Master Data sebelum mengajukan IR.</div>
        )}
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/ir" element={<IrList />} />
          <Route path="/ir/baru" element={<IrForm />} />
          <Route path="/ir/:id" element={<IrDetail />} />
          <Route path="/ir/:id/ubah" element={<IrForm />} />
          <Route path="/approval" element={<Approvals />} />
          <Route path="/procurement" element={<Procurement />} />
          <Route path="/po" element={<PoList />} />
          <Route path="/po/:id" element={<PoDetail />} />
          <Route path="/aset" element={<Assets />} />
          <Route path="/pembayaran" element={<Payments />} />
          <Route path="/master" element={<Master />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <HashRouter>
        <Shell />
      </HashRouter>
    </AuthProvider>
  )
}
