import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import ScrollToTop from '../components/ScrollToTop'
import { DialogProvider } from '../components/DialogProvider'
import { DeliveryProvider } from '../components/DeliveryProvider'
import { EmptyState, Loader } from '../components/UI'
import { AuthProvider, CartProvider, ToastProvider, useAuth } from '../context/AppContexts'
import { LiveProvider } from '../context/LiveContext'
import { adminRoutes, deliveryRoutes } from '../routes/StaffRoutes'
import { hasServerAddress } from '../services/server'
import { hasPanelAccess, homeRedirectFor } from '../utils/permissions'
import AppTabBar from './AppTabBar'
import { enableAlerts, presentAlert, setNavigator } from './native'
import ServerSetup from './ServerSetup'
import StaffLoginPage from './StaffLoginPage'

// Opening the app lands each person where they work: riders on their deliveries, everyone else in the panel.
function StaffHome() {
  const { user, authLoading, logout } = useAuth()
  if (authLoading) return <Loader label="Opening Janai" />
  if (!user) return <Navigate to="/login" replace />
  if (!hasPanelAccess(user)) {
    return <div className="rider-auth-page app-auth-page">
      <EmptyState icon={ShieldAlert} title="Staff accounts only" message="This app is for the Janai owner, staff and delivery partners. Customers can order on the Janai website." />
      <button type="button" className="button button-outline" onClick={logout}>Sign out</button>
    </div>
  }
  return <Navigate to={homeRedirectFor(user)} replace />
}

// "Change server" from the sign-in screen. Changing it signs out: a session belongs to one server.
function ServerSettingsRoute() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  return <ServerSetup signedIn={Boolean(user)} onCancel={() => navigate(-1)} onDone={() => { if (user) logout(); navigate('/login', { replace: true }) }} />
}

// Lets phone notifications open screens, and turns alerts on once someone who works for Janai signs in.
function NativeBridge() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const panel = hasPanelAccess(user)
  useEffect(() => {
    setNavigator(navigate)
    return () => setNavigator(null)
  }, [navigate])
  useEffect(() => { if (panel) enableAlerts() }, [panel, user?._id])
  return null
}

export default function StaffApp() {
  const [serverReady, setServerReady] = useState(hasServerAddress)
  // Before anything talks to the API, the app must know which server to use.
  if (!serverReady) return <ServerSetup onDone={() => setServerReady(true)} />

  return <ToastProvider><DialogProvider><AuthProvider><LiveProvider onAlert={presentAlert}><CartProvider><DeliveryProvider><BrowserRouter>
    <NativeBridge />
    <ScrollToTop />
    <Routes>
      <Route index element={<StaffHome />} />
      <Route path="login" element={<StaffLoginPage />} />
      {/* The shared route guards send signed-out visitors to these; the app has one sign-in for all. */}
      <Route path="admin/login" element={<Navigate to="/login" replace />} />
      <Route path="delivery/login" element={<Navigate to="/login" replace />} />
      <Route path="server" element={<ServerSettingsRoute />} />
      {deliveryRoutes()}
      {adminRoutes({ bottomBar: (openMenu) => <AppTabBar onMenu={openMenu} /> })}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </BrowserRouter></DeliveryProvider></CartProvider></LiveProvider></AuthProvider></DialogProvider></ToastProvider>
}
