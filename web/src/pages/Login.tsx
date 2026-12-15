import { useState } from 'react'
import { supabase } from '../supabase'
import { Card, ErrorBox, Field, useAction } from '../ui'

export default function Login() {
  const [mode, setMode] = useState<'masuk' | 'daftar'>('masuk')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [info, setInfo] = useState('')
  const act = useAction()

  const submit = () => act.run(async () => {
    setInfo('')
    if (mode === 'masuk') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Email atau password salah' : error.message)
    } else {
      const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: name } } })
      if (error) throw new Error(error.message)
      if (!data.session) setInfo('Akun dibuat. Cek email Anda untuk konfirmasi, lalu masuk.')
    }
  })

  return (
    <div className="login">
      <Card title={mode === 'masuk' ? 'Masuk ke Internal Request' : 'Daftar akun baru'}>
        <form className="grid" style={{ gridTemplateColumns: '1fr' }} onSubmit={(e) => { e.preventDefault(); submit() }}>
          {mode === 'daftar' && <Field label="Nama lengkap"><input value={name} onChange={(e) => setName(e.target.value)} required /></Field>}
          <Field label="Email kantor"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
          <Field label="Password"><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} /></Field>
          <ErrorBox error={act.error} />
          {info && <div className="warn">{info}</div>}
          <button disabled={act.busy}>{mode === 'masuk' ? 'Masuk' : 'Daftar'}</button>
        </form>
        <button className="ghost" onClick={() => setMode(mode === 'masuk' ? 'daftar' : 'masuk')}>
          {mode === 'masuk' ? 'Belum punya akun? Daftar' : 'Sudah punya akun? Masuk'}
        </button>
      </Card>
    </div>
  )
}
