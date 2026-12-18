import { useEffect, useState } from 'react'
import { ArrowRight, ShieldCheck, Truck } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { getApiError } from '../services/api'
import { useAuth, useToast } from '../context/AppContexts'
import { useBusinessSettings } from '../hooks/useBusinessSettings'
import { isDeliveryStaff } from '../utils/permissions'
import { Field } from '../components/Forms'
import { Logo } from '../components/Layout'

// Delivery staff sign in with the login ID and password the owner set up for them in Staff & Access, the
// same credentials and session as the admin panel (/auth/admin-login). Deliberately not AuthFrame (that
// wrapper's copy and photo are grocery-shopper marketing) but reuses the shared form styles
// (.auth-form, .button, .form-error) so it still looks and behaves like the rest of Janai.
export default function DeliveryLoginPage() {
  const { user, adminLogin, logout } = useAuth()
  const { businessName } = useBusinessSettings()
  const toast = useToast()
  const navigate = useNavigate()
  const [form, setForm] = useState({ adminId: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Already signed in as an eligible rider? Skip straight to the dashboard.
  useEffect(() => {
    if (isDeliveryStaff(user)) navigate('/delivery', { replace: true })
  }, [user, navigate])

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const rider = await adminLogin({ adminId: form.adminId.trim(), password: form.password })
      // The same login also opens the owner's and other staff members' accounts; only delivery staff belong here.
      if (!isDeliveryStaff(rider)) { logout(); setError('This account is not a delivery staff account.'); return }
      toast(`Welcome back, ${rider.firstName || 'partner'}.`)
      navigate('/delivery', { replace: true })
    } catch (requestError) { setError(getApiError(requestError)) } finally { setBusy(false) }
  }

  return <div className="rider-auth-page">
    <div className="rider-auth-card">
      <Logo className="rider-auth-logo" alt={businessName} />
      <span className="eyebrow rider-auth-eyebrow"><Truck size={14} />JANAI DELIVERY PARTNERS</span>
      <h1 className="rider-auth-title">Delivery Partner Login</h1>
      <p className="rider-auth-description">Sign in with your delivery ID and password to see your assigned deliveries.</p>
      <form className="auth-form" onSubmit={submit}>
        <Field label="Delivery ID" required><input required autoComplete="username" autoCapitalize="none" value={form.adminId} onChange={(event) => { setForm({ ...form, adminId: event.target.value }); setError('') }} /></Field>
        <Field label="Password" required><input required type="password" autoComplete="current-password" value={form.password} onChange={(event) => { setForm({ ...form, password: event.target.value }); setError('') }} /></Field>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="button button-primary button-full" disabled={busy || !form.adminId.trim() || !form.password}>{busy ? 'Signing in…' : 'Sign in'}<ArrowRight size={16} /></button>
        <p className="auth-secure"><ShieldCheck size={14} />Only active delivery staff accounts can sign in here.</p>
      </form>
      <p className="rider-auth-footer">Not a delivery partner? <Link to="/login">Customer sign in</Link> · <Link to="/admin/login">Admin sign in</Link></p>
    </div>
  </div>
}
