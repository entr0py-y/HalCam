import '@fontsource/m-plus-rounded-1c/latin-500.css'
import '@fontsource/m-plus-rounded-1c/latin-800.css'
import '@fontsource/michroma/latin.css'
import './page.css'
import './cursor.css'
import { motion } from './motion'
import { stickers } from './stickers'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const stage = $('stage'), camera = $<HTMLIFrameElement>('camera'), prints = $('prints'), note = $('aimnote')
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const tell = (m: object) => camera.contentWindow?.postMessage(m, location.origin)

// An iPhone can't do anything with the Android file, so show it the way in instead.
if (/iPhone|iPod/.test(navigator.userAgent)) {
  const grab = $<HTMLAnchorElement>('grab')
  grab.removeAttribute('download'); grab.href = '#iphone'
  $('fits').textContent = 'Free, iOS\u00a015 and up. Even your crusty old one.'
  $('version').textContent = $('version').dataset.iphone!
  const file = $<HTMLAnchorElement>('ipa')
  if (navigator.share) {
    file.textContent = 'Send this to my laptop'
    file.onclick = e => {
      e.preventDefault()
      navigator.share({ title: 'HalCam', url: 'https://halcam.sylk.monster/#iphone' }).catch(err => { if (err.name !== 'AbortError') location.href = file.href })
    }
  }
}

stickers(calm.matches)
const { swing } = motion(calm.matches, stage)

// ---- the update log. /#updates opens it straight away
const log = $<HTMLDialogElement>('log')
const read = () => { log.showModal(); log.querySelector('ol')!.scrollTop = 0; document.documentElement.style.overflow = 'hidden' }
$('news').onclick = read
$('shut').onclick = () => log.close()
const get = log.querySelector<HTMLAnchorElement>('.get')! // this is where the app sends people when there is a newer one
if (/iPhone|iPod/.test(navigator.userAgent)) get.hash = '#iphone'
get.onclick = () => log.close()
log.onclick = e => { if (e.target === log) log.close() } // a tap beside it
log.onclose = () => { document.documentElement.style.overflow = '' }
if (location.hash === '#updates') read()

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
// The camera sleeps until someone wakes it, so nobody is asked for theirs without tapping.
const phoneSized = matchMedia('(max-width: 760px), (max-height: 480px) and (pointer: coarse)')
let awake = false
const wake = () => { awake = true; $('open').ariaLabel = 'Pick the camera up'; $('hint').textContent = 'Awake! Smash the big shiny button and your pic falls out here.' }
$('webcam').onclick = () => {
  wake()
  // the back camera on a phone or tablet, the one facing you on a laptop
  tell({ halcam: 'webcam', front: !matchMedia('(pointer: coarse)').matches })
  note.textContent = 'Ok, gorgeous. Your pics never leave your browser.'
  if (phoneSized.matches) lift()
}
$('next').onclick = () => { wake(); $('next').textContent = 'Another one'; tell({ halcam: 'next' }); note.textContent = 'Your pics never leave your browser.' }

// the camera rests while it is off screen
new IntersectionObserver(([e]) => tell({ halcam: 'seen', on: e.isIntersecting })).observe(stage)

// ---- on phones, pick the camera up to use it
const put = (up: boolean) => {
  stage.querySelector<HTMLElement>('.phone')!.style.transform = ''
  stage.classList.toggle('open', up)
  document.documentElement.style.overflow = up ? 'hidden' : ''
  turn()
  if (up) $('close').focus({ preventScroll: true }); else $('open').focus({ preventScroll: true })
}
const lift = () => { if (!stage.classList.contains('open')) { history.pushState({ camera: true }, ''); put(true) } }
$('open').onclick = () => (awake ? lift() : $('webcam').click())
// tell the camera when the page has it on its side, so it can keep the picture the right way up
const upright = matchMedia('(orientation: portrait)')
const turn = () => tell({ halcam: 'turned', on: stage.classList.contains('open') && upright.matches })
upright.addEventListener('change', turn)
// How the phone is held, as seen from the camera on the page. It keeps the spirit level honest and saves photos the right way up.
addEventListener('devicemotion', e => {
  const g = e.accelerationIncludingGravity
  if (!awake || g?.x == null || g.y == null || g.z == null) return
  const angle = stage.classList.contains('open') && upright.matches ? 90 : screen.orientation?.angle ?? 0
  const [x, y] = angle === 90 ? [-g.y, g.x] : angle === 270 ? [g.y, -g.x] : [g.x, g.y]
  tell({ halcam: 'tilt', x, y, z: g.z })
})
$('close').onclick = () => history.back()
addEventListener('popstate', () => { if (stage.classList.contains('open')) put(false) })
addEventListener('keydown', e => { if (e.key === 'Escape' && stage.classList.contains('open')) history.back() })

swing(40)

// My portfolio opens this page inside its own circle and waits for this before showing it. It says nothing about the visitor.
if (parent !== window) requestAnimationFrame(() => parent.postMessage('site-ready', '*'))
