import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { applyTheme, getTheme } from './lib/theme'
import { captureAuthUrlError } from './lib/authUrlError'

// Apply the saved theme before React renders to avoid a flash of the wrong mode.
applyTheme(getTheme())
// Remember a failed email-link redirect (#error=…) before the router navigates away from it.
captureAuthUrlError()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Register the service worker (built by vite-plugin-pwa) for offline support.
import { registerSW } from 'virtual:pwa-register'
registerSW({ immediate: true })
