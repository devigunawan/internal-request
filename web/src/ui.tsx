import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { IR_STATUS, PO_STATUS } from './format'

/** Muat data async dengan status loading/error dan fungsi reload. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps)
  const reload = useCallback(async () => {
    setLoading(true)
    try { setData(await run()); setError(null) } catch (e) { setError((e as Error).message) }
    setLoading(false)
  }, [run])
  useEffect(() => { reload() }, [reload])
  return { data, error, loading, reload }
}

/** Jalankan aksi dengan pesan error dan status sibuk. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError(null)
    try { await fn(); setBusy(false); return true } catch (e) { setError((e as Error).message); setBusy(false); return false }
  }
  return { busy, error, setError, run }
}

export const Page = ({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) => (
  <div className="page">
    <div className="page-head"><h1>{title}</h1><div className="row">{actions}</div></div>
    {children}
  </div>
)

export const Card = ({ title, actions, children }: { title?: ReactNode; actions?: ReactNode; children: ReactNode }) => (
  <section className="card">
    {(title || actions) && <div className="card-head"><h2>{title}</h2><div className="row">{actions}</div></div>}
    {children}
  </section>
)

export const ErrorBox = ({ error }: { error: string | null | undefined }) => (error ? <div className="error">{error}</div> : null)

export const Loading = () => <div className="muted pad">Memuat...</div>

export const Empty = ({ children }: { children: ReactNode }) => <div className="muted pad">{children}</div>

export const Badge = ({ color, children }: { color: string; children: ReactNode }) => <span className={`badge ${color}`}>{children}</span>

export const IrBadge = ({ s }: { s: string }) => {
  const [l, c] = IR_STATUS[s] ?? [s, 'grey']
  return <Badge color={c}>{l}</Badge>
}

export const PoBadge = ({ s }: { s: string }) => {
  const [l, c] = PO_STATUS[s] ?? [s, 'grey']
  return <Badge color={c}>{l}</Badge>
}

export const Field = ({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) => (
  <label className={wide ? 'field wide' : 'field'}><span>{label}</span>{children}</label>
)

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="card-head"><h2>{title}</h2><button className="ghost" onClick={onClose}>Tutup</button></div>
        {children}
      </div>
    </div>
  )
}

/** Dialog berisi satu isian catatan (untuk tolak / kembalikan / alasan). */
export function NoteDialog({ title, label, required, onSubmit, onClose }: {
  title: string; label: string; required?: boolean; onSubmit: (note: string) => Promise<unknown>; onClose: () => void
}) {
  const [note, setNote] = useState('')
  const act = useAction()
  return (
    <Modal title={title} onClose={onClose}>
      <Field label={label} wide><textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} autoFocus /></Field>
      <ErrorBox error={act.error} />
      <div className="row end">
        <button disabled={act.busy || (required && !note.trim())}
          onClick={async () => { if (await act.run(() => onSubmit(note))) onClose() }}>Kirim</button>
      </div>
    </Modal>
  )
}
