import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { installWholeNumberInputGuard } from './utils/wholeNumberInputs'
import { BRAND, IS_DEMO_BRAND } from './config/brand'

installWholeNumberInputGuard()

// The live demo build shows a neutral name and the RenderedBy icon in the browser tab.
if (IS_DEMO_BRAND) {
  document.title = `${BRAND.name} — ${BRAND.tagline}`
  document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="apple-touch-icon"]').forEach((l) => {
    l.href = l.sizes?.value === '32x32' ? '/brand/demo-favicon-32.png' : BRAND.icon
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
