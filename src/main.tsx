import { createRoot } from 'react-dom/client'
import '@fontsource/dotgothic16/latin.css'
import '@fontsource/michroma/latin.css'
import './app.css'
import { App } from './App'

// The camera is drawn for an 800 x 363 screen. Scale it so every button fits on smaller or larger phones.
const root = document.getElementById('root')!
const fit = () => {
  const s = Math.max(parent === window ? 0.6 : 0.3, Math.min(innerHeight / 363, innerWidth / 760))
  document.documentElement.style.setProperty('--fit', String(s))
  Object.assign(root.style, { zoom: String(s), width: `${innerWidth / s}px`, height: `${innerHeight / s}px` })
}
fit()
addEventListener('resize', fit)

createRoot(root).render(<App />)
