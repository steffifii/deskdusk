import { useState, type FormEvent } from 'react'
import { Button, ErrorBanner, Field, inputClass } from './ui'

const MIN_LENGTH = 10

/** New password, typed twice. With `askCurrent` it also asks for the one in use now. */
export function PasswordForm({ askCurrent, submitLabel, onSubmit }: { askCurrent?: boolean; submitLabel: string; onSubmit: (next: string, current: string) => Promise<void> }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (next.length < MIN_LENGTH) return setError(`Use at least ${MIN_LENGTH} characters for the password.`)
    if (next !== again) return setError('The two new passwords are not the same.')
    setError(null)
    setBusy(true)
    try {
      await onSubmit(next, current)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {askCurrent && (
        <Field label="Current password">
          <input className={inputClass} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
        </Field>
      )}
      <Field label="New password" hint={`At least ${MIN_LENGTH} characters.`}>
        <input className={inputClass} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />
      </Field>
      <Field label="New password again">
        <input className={inputClass} type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required />
      </Field>
      <ErrorBanner error={error} />
      <Button type="submit" className="w-full" loading={busy}>
        {submitLabel}
      </Button>
    </form>
  )
}
