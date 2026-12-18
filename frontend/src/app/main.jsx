import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import '../Janai.css'
import './staffApp.css'
import StaffApp from './StaffApp.jsx'
import { startNative } from './native'

// Entry point of the Janai staff app (app.html, built by `npm run build:app` into dist-app/ for Capacitor).
startNative()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <StaffApp />
  </StrictMode>,
)
