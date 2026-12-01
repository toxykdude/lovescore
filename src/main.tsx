import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { applyTheme, getTheme } from './lib/theme'

// Apply the saved theme before React renders to avoid a flash of the wrong mode.
applyTheme(getTheme())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Register the service worker (built by vite-plugin-pwa) for offline support.
import { registerSW } from 'virtual:pwa-register'
registerSW({ immediate: true })
