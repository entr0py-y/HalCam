// Little vinyl stickers. Drawn on a 100 x 100 square; the white cut edge is added by a filter.
const INK = '#3b0b24', PINK = '#ff5c9d', BLUE = '#7ccbff', LEMON = '#ffe25c', MINT = '#9be7ad', LILAC = '#c9a7ff'
const line = `stroke="${INK}" stroke-width="3.500" stroke-linejoin="round" stroke-linecap="round"`
const face = (x: number, y: number, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})" fill="${INK}"><circle cx="-8" r="2.800" /><circle cx="8" r="2.800" /><path d="M-5 5q5 5 10 0" fill="none" ${line} stroke-width="3" /></g>`

const ART = {
  flip: `<g ${line}><rect x="29" y="8" width="42" height="42" rx="9" fill="${PINK}" /><rect x="37" y="16" width="26" height="22" rx="3" fill="#d9f3ff" /><rect x="29" y="50" width="42" height="43" rx="9" fill="${PINK}" /><path d="M33 50h34" /><path d="M66 8V1" /></g>${face(50, 25, .75)}<g fill="#fff">${[0, 1, 2].map(r => [0, 1, 2].map(c => `<rect x="${37 + c * 9.500}" y="${59 + r * 9.500}" width="7" height="6" rx="2" />`).join('')).join('')}</g>`,
  floppy: `<g ${line}><path d="M14 14h60l12 12v60H14z" fill="${BLUE}" /><path d="M30 14h36v24H30z" fill="#e9edf0" /><path d="M54 19h6v14h-6z" fill="${INK}" stroke="none" /><path d="M24 50h52v36H24z" fill="#fff" /></g><text x="50" y="74" text-anchor="middle" font-size="16" font-weight="800" fill="${INK}">pics!!</text>`,
  tape: `<g ${line}><rect x="6" y="22" width="88" height="58" rx="8" fill="${LEMON}" /><rect x="16" y="30" width="68" height="26" rx="13" fill="#fff" /><circle cx="33" cy="43" r="8" fill="${PINK}" /><circle cx="67" cy="43" r="8" fill="${PINK}" /><path d="M26 80l5-14h38l5 14" fill="${PINK}" /></g>${face(50, 43, .7)}`,
  cd: `<circle cx="50" cy="50" r="42" fill="#dfe9f2" ${line} /><g opacity=".85"><path d="M50 50 23 18A42 42 0 0 1 50 8z" fill="${PINK}" /><path d="M50 50 8 50A42 42 0 0 1 23 18z" fill="${LEMON}" /><path d="M50 50 77 82A42 42 0 0 1 50 92z" fill="${BLUE}" /><path d="M50 50 92 50A42 42 0 0 1 77 82z" fill="${MINT}" /></g><circle cx="50" cy="50" r="42" fill="none" ${line} /><circle cx="50" cy="50" r="13" fill="#fff" ${line} /><circle cx="50" cy="50" r="4" fill="${INK}" />`,
  battery: `<g ${line}><rect x="6" y="28" width="78" height="46" rx="9" fill="#fff" /><path d="M84 42h7v18h-7" fill="#fff" /><rect x="14" y="36" width="14" height="30" rx="4" fill="${PINK}" stroke="none" /></g><g fill="${INK}"><path d="M42 44l8 4-8 4M68 44l-8 4 8 4" fill="none" ${line} stroke-width="3" /><path d="M50 61q5-5 10 0" fill="none" ${line} stroke-width="3" /></g>`,
  card: `<g ${line}><path d="M22 8h40l16 16v68H22z" fill="${MINT}" /><path d="M32 8v14M42 8v14M52 8v14" /><rect x="30" y="44" width="40" height="36" rx="4" fill="#fff" /></g><text x="50" y="60" text-anchor="middle" font-size="15" font-weight="800" fill="${INK}">16</text><text x="50" y="74" text-anchor="middle" font-size="11" font-weight="800" fill="${INK}">MB lol</text>`,
  flower: `<g ${line}>${[0, 72, 144, 216, 288].map(a => `<circle cx="50" cy="26" r="17" fill="${LILAC}" transform="rotate(${a} 50 50)" />`).join('')}<circle cx="50" cy="50" r="17" fill="${LEMON}" /></g>${face(50, 48, .85)}`,
  heart: `<path d="M20 20h20v10h20V20h20v10h10v25H80v10H70v10H60v10H40V75H30V65H20V55H10V30h10z" fill="${PINK}" ${line} /><path d="M24 34h10v10H24z" fill="#fff" />`,
  bubble: `<path d="M16 14h68a10 10 0 0 1 10 10v34a10 10 0 0 1-10 10H48L30 86V68H16A10 10 0 0 1 6 58V24a10 10 0 0 1 10-10z" fill="${LEMON}" ${line} /><text x="50" y="50" text-anchor="middle" font-size="25" font-weight="800" fill="${INK}">hawt</text>`,
  cam: `<g ${line}><path d="M20 28 26 18h16l5 10" fill="#fff" /><rect x="6" y="28" width="88" height="54" rx="12" fill="${BLUE}" /><circle cx="52" cy="55" r="20" fill="#fff" /><circle cx="52" cy="55" r="12" fill="${INK}" /><rect x="74" y="35" width="13" height="9" rx="3" fill="${LEMON}" /></g><circle cx="48" cy="51" r="3.500" fill="#fff" />`,
  cherry: `<g ${line}><path d="M34 62C36 38 46 22 66 12 62 32 64 46 68 58" fill="none" /><path d="M66 12c12-4 20 0 24 8-12 6-20 2-24-8z" fill="${MINT}" /><circle cx="32" cy="74" r="17" fill="${PINK}" /><circle cx="69" cy="70" r="17" fill="${PINK}" /></g>${face(32, 73, .75)}${face(69, 69, .75)}`,
}
type Spot = { art: keyof typeof ART; in: string; x: number; y: string; size: number; turn: number; wide?: true }
// x is a share of the section's width, y is from its top (or its bottom, when negative)
const SPOTS: Spot[] = [
  { art: 'flip', in: '.hero', x: .43, y: '88px', size: 92, turn: 12, wide: true },
  { art: 'heart', in: '.hero', x: .72, y: '18px', size: 54, turn: -14, wide: true },
  { art: 'tape', in: '.hero', x: .55, y: '-226px', size: 112, turn: -9, wide: true },
  { art: 'bubble', in: '.hero', x: .715, y: '-176px', size: 96, turn: 8, wide: true },
  { art: 'cam', in: '.films', x: .86, y: '70px', size: 108, turn: 10 },
  { art: 'cherry', in: '.films', x: .765, y: '104px', size: 78, turn: -10, wide: true },
  { art: 'flower', in: '.films', x: .485, y: '-84px', size: 76, turn: 14, wide: true },
  { art: 'battery', in: '.parts', x: .83, y: '78px', size: 104, turn: -8, wide: true },
  { art: 'cd', in: '.parts', x: .71, y: '64px', size: 92, turn: 16, wide: true },
  { art: 'flower', in: '.parts', x: .84, y: '-66px', size: 62, turn: -12 },
  { art: 'floppy', in: '.install', x: .37, y: '-150px', size: 98, turn: 11, wide: true },
  { art: 'card', in: '.install', x: .88, y: '40px', size: 82, turn: 9 },
  { art: 'heart', in: '.install', x: .52, y: '-70px', size: 46, turn: -16, wide: true },
  { art: 'flip', in: 'footer', x: .9, y: '-96px', size: 74, turn: -13, wide: true },
]

export function stickers(calm: boolean) {
  document.body.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="cut" x="-15%" y="-15%" width="130%" height="130%"><feMorphology in="SourceAlpha" operator="dilate" radius="4.500" result="fat" /><feGaussianBlur in="fat" stdDeviation="1.200" result="soft" /><feComponentTransfer in="soft" result="edge"><feFuncA type="linear" slope="6" intercept="-2.500" /></feComponentTransfer><feFlood flood-color="#fffdfb" /><feComposite in2="edge" operator="in" result="white" /><feMerge><feMergeNode in="white" /><feMergeNode in="SourceGraphic" /></feMerge></filter></svg>`)
  const stick = new IntersectionObserver(list => list.forEach(({ isIntersecting, target }) => {
    if (!isIntersecting) return
    stick.unobserve(target)
    target.classList.add('on')
    // slapped down: arrives big, lands, and gives a little
    if (!calm) target.firstElementChild!.animate([{ transform: 'scale(1.500) rotate(-14deg)', opacity: 0 }, { transform: 'scale(.93) rotate(3deg)', opacity: 1, offset: .55 }, { transform: 'scale(1.030) rotate(-1deg)', offset: .78 }, { transform: 'none' }], { duration: 380, delay: Math.random() * 260, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'backwards' })
  }), { rootMargin: '0px 0px -12% 0px' })

  for (const s of SPOTS) {
    const el = document.createElement('div')
    el.className = `sticker${s.wide ? ' wide' : ''}`
    el.ariaHidden = 'true'
    el.style.cssText = `left:${s.x * 100}%;${s.y.startsWith('-') ? `bottom:${s.y.slice(1)}` : `top:${s.y}`};--size:${s.size}px;rotate:${s.turn}deg`
    el.innerHTML = `<svg viewBox="-8 -8 116 116"><g filter="url(#cut)">${ART[s.art]}</g></svg>`
    document.querySelector(s.in)!.append(el)
    stick.observe(el)
    peel(el, calm)
  }
}

/** Pick one up with the mouse, drop or throw it anywhere. On a phone a tap makes it jump, so it never fights scrolling. */
function peel(el: HTMLElement, calm: boolean) {
  const art = el.firstElementChild as SVGElement
  let x = 0, y = 0, vx = 0, vy = 0, last = 0, held = false, run = 0
  const place = () => { el.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px` }
  el.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') {
      if (!calm) art.animate([{ transform: 'none' }, { transform: 'scale(1.180) rotate(9deg)' }, { transform: 'scale(.960) rotate(-5deg)' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3,.7,.3,1)' })
      return
    }
    e.preventDefault()
    cancelAnimationFrame(run)
    el.setPointerCapture(e.pointerId)
    held = true; vx = vy = 0; last = e.timeStamp
    el.classList.add('up')
  })
  el.addEventListener('pointermove', e => {
    if (!held) return
    const dt = Math.max(4, e.timeStamp - last)
    last = e.timeStamp
    x += e.movementX; y += e.movementY
    vx += (e.movementX / dt - vx) * .4; vy += (e.movementY / dt - vy) * .4
    place()
  })
  const drop = (e: PointerEvent) => {
    if (!held) return
    held = false
    el.classList.remove('up')
    if (calm || e.timeStamp - last > 80) return
    let t = performance.now()
    const slide = (now: number) => { // keeps the speed it was thrown at, then friction wins
      const dt = Math.min(32, now - t)
      t = now
      x += vx * dt; y += vy * dt
      const f = Math.exp(-dt / 130)
      vx *= f; vy *= f
      place()
      if (Math.hypot(vx, vy) > .02) run = requestAnimationFrame(slide)
    }
    run = requestAnimationFrame(slide)
  }
  el.addEventListener('pointerup', drop)
  el.addEventListener('pointercancel', drop)
}
