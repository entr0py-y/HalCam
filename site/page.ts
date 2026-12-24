import '@fontsource/m-plus-rounded-1c/latin-500.css'
import '@fontsource/m-plus-rounded-1c/latin-800.css'
import '@fontsource/michroma/latin.css'
import './page.css'
import { stickers } from './stickers'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const stage = $('stage'), camera = $<HTMLIFrameElement>('camera'), prints = $('prints'), note = $('aimnote')
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const tell = (m: object) => camera.contentWindow?.postMessage(m, location.origin)

// ---- everything on the page that has weight
// One loop moves it all. Things are pushed (by scrolling, a photo, a breath of wind) and settle by themselves,
// so nothing follows a fixed timeline and any two scrolls look a little different.
type Print = { el: HTMLElement; top: number; from: [x: number, y: number, r: number]; rest: number; weight: number; reach: number; at: number; v: number; sway: number; sv: number }
const strap = document.getElementById('strap')!, phone = stage.querySelector<HTMLElement>('.phone')!
let angle = 0, speed = 0
const swing = (push: number) => { speed += push }

const lands = [...document.querySelectorAll<HTMLElement>('.films li, .diagram, .diagram span, .install table, .qr')]
const luck = (i: number, k: number) => { const s = Math.sin(i * 91.7 + k * 37.3) * 4375.5; return (s - Math.floor(s)) * 2 - 1 }
const weighted: Print[] = lands.map((el, i) => {
  const dot = el.matches('.diagram span'), wide = el.matches('.diagram, table')
  return {
    el, top: 0, reach: 200, at: 1, v: 0, sway: 0, sv: 0,
    from: dot ? [0, -46 - 20 * Math.abs(luck(i, 1)), 0] : wide ? [luck(i, 1) * 14, 60, luck(i, 3) * 1.6] : [luck(i, 1) * 46, 90 + 50 * Math.abs(luck(i, 2)), luck(i, 3) * 13],
    rest: dot || wide || el.matches('.qr') ? 0 : luck(i, 4) * 1.7,
    weight: dot ? 0 : wide ? 0.25 : 0.7 + 0.5 * Math.abs(luck(i, 5)),
  }
})

// beads that roll along the scalloped edges, up and down over every bump
const R = 16, BEAD = 18, PITCH = 32
const beads = [...document.querySelectorAll<SVGElement>('.roll')].map((el, i) => ({ el, edge: el.parentElement!, top: 0, x: 0, v: 0, from: [0.12, 0.86, 0.2][i], to: [0.8, 0.16, 0.74][i], started: false }))

let vh = innerHeight, vw = innerWidth, y = scrollY, lastY = y, scrollSpeed = 0, gust = 3
function measure() {
  vh = innerHeight; vw = document.documentElement.clientWidth
  const top = (el: Element) => { let t = 0; for (let e = el as HTMLElement | null; e; e = e.offsetParent as HTMLElement | null) t += e.offsetTop; return t }
  const end = document.documentElement.scrollHeight
  // near the foot of the page there is less left to scroll, so those settle sooner
  for (const p of weighted) { p.top = top(p.el); p.reach = Math.max(40, Math.min(vh * 0.3, end - p.top - 60)) }
  for (const b of beads) b.top = top(b.edge)
}

function frame(dt: number, now: number) {
  // a little wind now and then, never on a beat
  if (now / 1000 > gust) { gust = now / 1000 + 3 + Math.random() * 5; swing((Math.random() - 0.5) * 34) }
  const raw = (y - lastY) / Math.max(dt, 0.008)
  lastY = y
  scrollSpeed += (Math.max(-4000, Math.min(4000, raw)) - scrollSpeed) * Math.min(1, dt * 9)

  // the strap hangs from the phone, so moving the page drags it
  speed += (-34 * angle - 1.25 * speed + scrollSpeed * 0.028 * Math.cos(now / 700)) * dt
  angle = Math.max(-38, Math.min(38, angle + speed * dt))
  strap.setAttribute('transform', `rotate(${angle.toFixed(2)} 45 0)`)

  // the camera tips back as it leaves
  if (!stage.classList.contains('open') && y < vh * 1.3) {
    const away = Math.max(0, Math.min(1, y / (vh * 0.9)))
    phone.style.transform = away > 0.001 ? `perspective(1500px) rotateX(${(away * 13).toFixed(2)}deg) rotate(${(away * -0.7).toFixed(2)}deg)` : ''
  }

  for (const p of weighted) {
    const seen = y + vh - p.top
    if (seen < -300 || seen > vh + 1600) continue
    // how far it has come into view decides where it wants to be, the spring decides how it gets there
    const want = Math.max(0, Math.min(1, (seen - 20) / p.reach))
    p.v += ((want - p.at) * (90 - 34 * p.weight) - p.v * 13) * dt
    p.at += p.v * dt
    p.sv += (-70 * p.sway - 7.5 * p.sv + scrollSpeed * 0.055 * p.weight) * dt
    p.sway += p.sv * dt
    const off = 1 - p.at, [fx, fy, fr] = p.from
    p.el.style.transform = `translate(${(fx * off).toFixed(2)}px, ${(fy * off + p.sway * 1.5).toFixed(2)}px) rotate(${(p.rest + fr * off + p.sway * 0.16 * Math.sign(p.rest || 1)).toFixed(3)}deg)`
    if (p.el.matches('.diagram span')) p.el.style.opacity = String(Math.max(0, Math.min(1, p.at * 1.6)))
  }

  for (const b of beads) {
    const seen = (y + vh - b.top) / (vh + 100)
    if (seen < -0.3 || seen > 1.4) continue
    const want = (b.from + (b.to - b.from) * Math.max(0, Math.min(1, seen))) * vw
    if (!b.started) { b.started = true; b.x = want }
    b.v += ((want - b.x) * 26 - b.v * 7) * dt
    b.x += b.v * dt
    const dx = ((((b.x % PITCH) + PITCH) % PITCH) - PITCH / 2), h = Math.sqrt((R + BEAD) ** 2 - dx * dx)
    b.el.style.transform = `translate(${b.x.toFixed(2)}px, ${(-h).toFixed(2)}px) rotate(${((b.x / BEAD) * 57.3).toFixed(1)}deg)`
  }
}

let clock = 0
function tick(now: number) {
  requestAnimationFrame(tick)
  y = scrollY
  let dt = Math.min(0.05, (now - clock) / 1000)
  clock = now
  for (; dt > 0; dt -= 0.0125) frame(Math.min(dt, 0.0125), now) // small steps keep the springs steady on slow phones
}
measure()
addEventListener('resize', measure)
addEventListener('load', measure)
new ResizeObserver(measure).observe(document.body)
if (calm.matches) for (const b of beads) b.el.style.transform = `translate(${b.to * vw}px, ${-(R + BEAD)}px)`
else {
  // things further down wait off their mark. What is already on screen starts where it belongs.
  for (const p of weighted) p.at = Math.max(0, Math.min(1, (scrollY + vh - p.top - 20) / p.reach))
  clock = performance.now()
  requestAnimationFrame(tick)
}

// ---- photos taken with the camera land on the page as prints
function drop(photo: Blob) {
  const url = URL.createObjectURL(photo), n = prints.childElementCount
  const item = document.createElement('li'), link = document.createElement('a'), img = new Image()
  img.src = url; img.alt = 'Your pic. Tap to save it.'; img.width = 1600; img.height = 900
  link.href = url; link.download = `halcam-${Date.now()}.jpg`; link.append(img)
  link.style.setProperty('--tilt', `${[-4, 3, -2, 5, -3][n % 5]}deg`)
  item.append(link); prints.prepend(item)
  while (prints.childElementCount > 5) { const old = prints.lastElementChild!; URL.revokeObjectURL(old.querySelector('a')!.href); old.remove() }
  $('hint').hidden = true
  if (!calm.matches) item.animate([{ transform: 'translateY(-90px) scale(.86)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' })
  swing(60 * (Math.random() > 0.5 ? 1 : -1))
}

addEventListener('message', e => {
  if (e.origin !== location.origin || e.source !== camera.contentWindow) return
  if (e.data?.halcam === 'photo') drop(e.data.photo)
  if (e.data?.halcam === 'no-webcam') note.textContent = 'Your webcam said no. Allow it in your browser, then try again.'
})
$('next').onclick = () => { tell({ halcam: 'next' }); note.textContent = 'Ooh. Your pics never leave your browser.' }
$('webcam').onclick = () => { tell({ halcam: 'webcam' }); note.textContent = 'Ok, gorgeous. Your pics never leave your browser.' }

// the camera rests while it is off screen
new IntersectionObserver(([e]) => tell({ halcam: 'seen', on: e.isIntersecting })).observe(stage)

// ---- on phones, pick the camera up to use it
const put = (up: boolean) => {
  phone.style.transform = ''
  stage.classList.toggle('open', up)
  document.documentElement.style.overflow = up ? 'hidden' : ''
  if (up) $('close').focus({ preventScroll: true }); else $('open').focus({ preventScroll: true })
}
$('open').onclick = () => { history.pushState({ camera: true }, ''); put(true) }
$('close').onclick = () => history.back()
addEventListener('popstate', () => { if (stage.classList.contains('open')) put(false) })
addEventListener('keydown', e => { if (e.key === 'Escape' && stage.classList.contains('open')) history.back() })

stickers(calm.matches)
swing(40)
