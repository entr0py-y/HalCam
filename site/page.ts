import '@fontsource/m-plus-rounded-1c/latin-500.css'
import '@fontsource/m-plus-rounded-1c/latin-800.css'
import '@fontsource/michroma/latin.css'
import './page.css'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const stage = $('stage'), camera = $<HTMLIFrameElement>('camera'), prints = $('prints'), note = $('aimnote')
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const tell = (m: object) => camera.contentWindow?.postMessage(m, location.origin)

// ---- the phone strap: a real pendulum, so a second photo adds to the swing instead of restarting it
const strap = document.getElementById('strap')!
let angle = 0, speed = 0, moving = false
function swing(push: number) {
  if (calm.matches) return
  speed += push
  if (moving) return
  moving = true
  let last = performance.now()
  const step = (now: number) => {
    const dt = Math.min(0.032, (now - last) / 1000)
    last = now
    speed += (-34 * angle - 1.1 * speed) * dt
    angle += speed * dt
    strap.setAttribute('transform', `rotate(${angle.toFixed(2)} 45 0)`)
    if (Math.abs(angle) > 0.05 || Math.abs(speed) > 0.3) requestAnimationFrame(step)
    else moving = false
  }
  requestAnimationFrame(step)
}

// ---- photos taken with the camera land on the page as prints
function drop(photo: Blob) {
  const url = URL.createObjectURL(photo), n = prints.childElementCount
  const item = document.createElement('li'), link = document.createElement('a'), img = new Image()
  img.src = url; img.alt = 'Your photo. Click to save it.'; img.width = 1600; img.height = 900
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
  if (e.data?.halcam === 'no-webcam') note.textContent = 'Your webcam didn’t open. Allow it in your browser, then try again.'
})
$('next').onclick = () => { tell({ halcam: 'next' }); note.textContent = 'Photos stay in your browser.' }
$('webcam').onclick = () => { tell({ halcam: 'webcam' }); note.textContent = 'Smile. Photos stay in your browser.' }

// the camera rests while it is off screen
new IntersectionObserver(([e]) => tell({ halcam: 'seen', on: e.isIntersecting })).observe(stage)

// ---- on phones, pick the camera up to use it
const put = (up: boolean) => {
  stage.classList.toggle('open', up)
  document.documentElement.style.overflow = up ? 'hidden' : ''
  if (up) $('close').focus({ preventScroll: true }); else $('open').focus({ preventScroll: true })
}
$('open').onclick = () => { history.pushState({ camera: true }, ''); put(true) }
$('close').onclick = () => history.back()
addEventListener('popstate', () => { if (stage.classList.contains('open')) put(false) })
addEventListener('keydown', e => { if (e.key === 'Escape' && stage.classList.contains('open')) history.back() })

swing(26)
