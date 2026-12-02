import { StrictMode, startTransition } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { StartClient } from '@tanstack/react-start/client'
import { startErrorCollection } from './observability/browser.js'

try { startErrorCollection() } catch { /* Rendering remains available if telemetry initialization fails. */ }
startTransition(() => {
  hydrateRoot(document, <StrictMode><StartClient /></StrictMode>)
})
