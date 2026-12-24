import { createRoot } from 'react-dom/client'
import '@fontsource/dotgothic16/latin.css'
import '@fontsource/michroma/latin.css'
import './app.css'
import { App } from './App'
import { ios, notchSide } from './ios'

// The camera is drawn for an 800 x 363 screen. Scale it so every button fits on smaller or larger phones.
const root = document.getElementById('root')!
// iPhones report the notch on both sides, so work out which side it is really on. Their screens have none of this to spare.
const probe = document.createElement('div')
probe.style.cssText = 'position:fixed;visibility:hidden;padding-left:env(safe-area-inset-left)'
if (ios) { document.documentElement.classList.add('ios'); document.body.append(probe) }
const notch = () => (ios ? parseFloat(getComputedStyle(probe).paddingLeft) : 0)
const fit = () => {
  if (ios) document.documentElement.dataset.notch = notch() ? notchSide() : 'none'
  const s = Math.max(parent === window ? 0.6 : 0.3, Math.min(innerHeight / 363, (innerWidth - notch()) / 760))
  document.documentElement.style.setProperty('--fit', String(s))
  // Old iPhones leave text at full size inside `zoom`, so there the whole thing is scaled instead.
  Object.assign(root.style, ios ? { transform: `scale(${s})`, transformOrigin: '0 0' } : { zoom: String(s) }, { width: `${innerWidth / s}px`, height: `${innerHeight / s}px` })
}
fit()
addEventListener('resize', fit)
if (ios) addEventListener('orientationchange', fit)

createRoot(root).render(<App />)
