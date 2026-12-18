import { useEffect, useState } from 'react'
import { ArrowRight, ShieldCheck, Smartphone } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { getApiError } from '../services/api'
import { getServerAddress } from '../services/server'
import { useAuth } from '../context/AppContexts'
import { Field } from '../components/Forms'
import { Logo } from '../components/Layout'
import { hasPanelAccess, homeRedirectFor } from '../utils/permissions'

// One sign-in for everyone who works for Janai: the owner, staff and delivery partners all use the ID and
// password the owner set up in Staff & Access (/auth/admin-login, the same as the website's admin and
// delivery logins). Where they land depends on their permissions, exactly as on the website.
export default function StaffLoginPage() {
  const { user, adminLogin, logout } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ adminId: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (hasPanelAccess(user)) navigate(homeRedirectFor(user), { replace: true })
  }, [user, navigate])

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const account = await adminLogin({ adminId: form.adminId.trim(), password: form.password })
      if (!hasPanelAccess(account)) {
        logout()
        setError('This app is for Janai staff. Customers can order on the Janai website.')
        return
      }
      navigate(homeRedirectFor(account), { replace: true })
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setBusy(false)
    }
  }

  const server = getServerAddress().replace(/^https?:\/\//, '')
  return <div className="rider-auth-page app-auth-page">
    <div className="rider-auth-card">
      <Logo className="rider-auth-logo" to={null} />
      <span className="eyebrow rider-auth-eyebrow"><Smartphone size={14} />JANAI STAFF APP</span>
      <h1 className="rider-auth-title">Sign in</h1>
      <p className="rider-auth-description">Owner, staff and delivery partners: use the ID and password from the owner.</p>
      <form className="auth-form" onSubmit={submit}>
        <Field label="Login ID" required><input required autoComplete="username" autoCapitalize="none" autoCorrect="off" value={form.adminId} onChange={(event) => { setForm({ ...form, adminId: event.target.value }); setError('') }} /></Field>
        <Field label="Password" required><input required type="password" autoComplete="current-password" value={form.password} onChange={(event) => { setForm({ ...form, password: event.target.value }); setError('') }} /></Field>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="button button-primary button-full" disabled={busy || !form.adminId.trim() || !form.password}>{busy ? 'Signing in…' : 'Sign in'}<ArrowRight size={16} /></button>
        <p className="auth-secure"><ShieldCheck size={14} />Only active Janai staff accounts can sign in.</p>
      </form>
      <p className="rider-auth-footer">Server: <strong>{server}</strong> · <Link to="/server">Change</Link></p>
    </div>
  </div>
}
