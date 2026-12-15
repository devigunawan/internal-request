import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

export type Profile = {
  id: string
  full_name: string
  email: string | null
  department_id: number | null
  position_id: number | null
  manager_id: string | null
  roles: string[]
  active: boolean
  is_ws?: boolean
}

type Ctx = {
  session: Session | null
  profile: Profile | null
  loading: boolean
  has: (role: string) => boolean
  isStaff: boolean
  reload: () => Promise<void>
}

const AuthCtx = createContext<Ctx>(null as unknown as Ctx)
export const useAuth = () => useContext(AuthCtx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)

  async function loadProfile(uid: string | undefined) {
    if (!uid) { setProfile(null); return }
    const { data } = await supabase.from('profiles').select('*, departments(is_ws)').eq('id', uid).single()
    if (data) {
      const d = data as Profile & { departments: { is_ws: boolean } | null }
      setProfile({ ...d, is_ws: d.departments?.is_ws ?? false })
    }
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session)
      await loadProfile(data.session?.user.id)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s)
      loadProfile(s?.user.id)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  const roles = profile?.roles ?? []
  const value: Ctx = {
    session,
    profile,
    loading,
    has: (r) => roles.includes(r),
    isStaff: roles.length > 0,
    reload: () => loadProfile(session?.user.id),
  }
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>
}
