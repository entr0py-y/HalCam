// Everything on the page that has weight. One loop moves it all: things are pushed (by scrolling, a photo,
// a breath of wind) and settle by themselves. Text is the exception: it moves in at a nearly even speed.

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const smooth = (t: number) => t * t * (3 - 2 * t)
/** Text moves at an almost even speed: a straight line with only a little softness at both ends. */
const nearlyStraight = (t: number) => t * .7 + smooth(t) * .3
const SECONDS: Partial<Record<Kind, number>> = { word: .8, row: .4, plain: .4 }
/** The same "random" number every visit, -1 to 1. */
const luck = (i: number, k: number) => { const s = Math.sin(i * 91.7 + k * 37.3) * 4375.5; return (s - Math.floor(s)) * 2 - 1 }
const all = <T extends Element = HTMLElement>(q: string, from: ParentNode = document) => [...from.querySelectorAll<T & Element>(q)] as T[]

type Kind = 'word' | 'print' | 'diagram' | 'dot' | 'row' | 'plain'
type Thing = { el: HTMLElement; kind: Kind; i: number; top: number; reach: number; wait: number; held: number; at: number; drawn: string; v: number; sway: number; sv: number }

const [R, BEAD, PITCH] = [16, 18, 32]

/** Wraps each word so it can land on its own. Screen readers still get one plain sentence. */
function words(h: HTMLElement) {
  const text = h.innerText.replace(/\s+/g, ' ').trim()
  const wrap = (n: Node) => {
    if (n.nodeType === 3) {
      const f = document.createDocumentFragment()
      for (const part of n.textContent!.split(/([ \n]+)/)) {
        if (!part.trim()) { f.append(part); continue }
        const s = document.createElement('span'); s.className = 'word'; s.textContent = part; f.append(s)
      }
      n.parentNode!.replaceChild(f, n)
    } else [...n.childNodes].forEach(wrap)
  }
  const inner = document.createElement('span'); inner.ariaHidden = 'true'; inner.append(...h.childNodes); wrap(inner)
  const plain = document.createElement('span'); plain.className = 'heard'; plain.textContent = text
  h.append(plain, inner)
}

export function motion(calm: boolean, stage: HTMLElement) {
  const strap = document.querySelector<SVGElement>('.strap')!, phone = stage.querySelector<HTMLElement>('.phone')!
  // phones get the same show with less to redraw: no lifting shadows, and only the photos rock while you scroll
  const light = matchMedia('(max-width: 760px), (pointer: coarse)').matches
  let angle = 0, speed = 0
  const swing = (push: number) => { if (!calm) speed += push }
  const beads = all<SVGElement>('.roll').map((el, i) => ({ el, edge: el.parentElement!, x: 0, v: 0, up: 0, uv: 0, from: [.1, .88, .16][i], to: [.86, .12, .8][i], started: false }))
  all('main h2').forEach(words) // each word is its own scrap of paper, moving or not
  if (calm) {
    for (const b of beads) b.el.style.transform = `translate(${b.to * document.documentElement.clientWidth}px, ${-(R + BEAD)}px)`
    return { swing }
  }

  const kinds: [string, Kind][] = [['.word', 'word'], ['.films li', 'print'], ['.diagram', 'diagram'], ['.diagram span', 'dot'], ['.install tr', 'row'], ['.parts li, .install li, .lead, .qr', 'plain']]
  const things: Thing[] = kinds.flatMap(([q, kind]) => all(q).map((el, i) => ({ el, kind, i, top: 0, reach: 200, wait: 0, held: 0, at: 1, drawn: '', v: 0, sway: 0, sv: 0 })))
  let vh = 0, vw = 0, y = scrollY, lastY = y, rush = 0, gust = 3
  function measure() {
    vh = innerHeight; vw = document.documentElement.clientWidth
    const top = (el: Element) => { let t = 0; for (let e = el as HTMLElement | null; e; e = e.offsetParent as HTMLElement | null) t += e.offsetTop; return t }
    const end = document.documentElement.scrollHeight
    for (const t of things) {
      t.top = top(t.el)
      // near the foot of the page there is less left to scroll, so those settle sooner
      t.reach = Math.max(40, Math.min(vh * .3, end - t.top - 60))
      // neighbours land one after another: seconds, from how far along the line they are
      t.wait = t.kind === 'dot' ? .25 + t.i * .07 : t.kind === 'row' ? t.i * .015 : (t.el.offsetLeft / vw) * (t.kind === 'print' ? .22 : t.kind === 'word' ? .5 : .1)
    }
  }

  /** How much of it has to be on screen before it moves. Small text sets off just before it appears, so nobody waits to read. */
  const due = (t: Thing) => t.kind === 'row' || t.kind === 'plain' ? (t.held > 0 ? -110 : -50) : t.reach * (t.held > 0 ? .1 : .4)

  function show(t: Thing) {
    const off = 1 - (SECONDS[t.kind] ? nearlyStraight(t.at) : t.at), a = luck(t.i, 1), b = luck(t.i, 2), s = light && t.kind !== 'print' ? 0 : t.sway, st = t.el.style
    // nothing to do for something that has landed and is lying still
    const now = `${t.at.toFixed(4)} ${s.toFixed(2)}`
    if (now === t.drawn) return
    t.drawn = now
    // its own layer while it moves, plain sharp text again once it is down
    if (t.kind !== 'print') st.willChange = t.at > .9995 && Math.abs(s) < .05 ? '' : 'transform, opacity'
    if (t.kind === 'word') {
      // loosely scattered: most come up from below, some drop in from above, each in one straight run
      const far = Math.min(1, .35 + vw / 1500), down = (b > .45 ? -1 : 1) * (16 + 18 * Math.abs(luck(t.i, 3)))
      st.transform = `translate(${(off * a * 30 * far).toFixed(2)}px, ${(off * down * far + s * .5).toFixed(2)}px) rotate(${(off * luck(t.i, 4) * 7 + s * a * .12).toFixed(2)}deg) scale(${(1 + off * luck(t.i, 5) * .04).toFixed(3)})`
      st.opacity = clamp(t.at * 2.5).toFixed(2)
    }
    else if (t.kind === 'print') {
      // tossed onto the page: comes in high and turned, flips flat, and its shadow closes up as it lands
      const up = Math.max(0, off)
      st.transform = `perspective(1100px) translate(${(a * 90 * off).toFixed(1)}px, ${((110 + 60 * Math.abs(b)) * off + s * 1.7).toFixed(1)}px) rotateX(${(off * (38 + 14 * b) - s * .5).toFixed(2)}deg) rotateY(${(off * a * -26).toFixed(2)}deg) rotate(${(luck(t.i, 4) * 1.7 + luck(t.i, 3) * 17 * off + s * .17 * (a > 0 ? 1 : -1)).toFixed(2)}deg) scale(${(1 + up * .07).toFixed(3)})`
      if (!light) st.setProperty('--up', up.toFixed(2))
    } else if (t.kind === 'diagram') st.transform = `perspective(1500px) translateY(${(off * 90).toFixed(1)}px) rotateX(${(off * -34 - s * .22).toFixed(2)}deg) scale(${(1 - off * .09).toFixed(3)})`
    else if (t.kind === 'dot') { st.transform = `translateY(${(off * -70).toFixed(1)}px) scale(${clamp(.4 + t.at * .6, 0, 1.3).toFixed(3)})`; st.opacity = clamp(t.at * 2).toFixed(2) }
    else if (t.kind === 'row') st.transform = `translateX(${(off * (70 + t.i * 16) + s * .4).toFixed(1)}px) rotate(${(off * 1.5).toFixed(2)}deg)`
    else st.transform = `translateY(${(off * 44 + s * .7).toFixed(1)}px) rotate(${(off * a * 4).toFixed(2)}deg)`
  }

  function step(dt: number, now: number) {
    // a little wind now and then, never on a beat
    if (now / 1000 > gust) { gust = now / 1000 + 3 + Math.random() * 5; speed += (Math.random() - .5) * 34 }
    const raw = clamp((y - lastY) / Math.max(dt, .008), -4500, 4500)
    lastY = y
    rush += (raw - rush) * Math.min(1, dt * 9)

    speed += (-34 * angle - 1.25 * speed + rush * .032 * Math.cos(now / 700)) * dt
    angle = clamp(angle + speed * dt, -42, 42)

    for (const t of things) {
      const seen = y + vh - t.top
      if (seen < -400 || seen > vh + 1500) continue
      // Once it is far enough in view it goes all the way, even if the scrolling stops. Out of view, it lets go again.
      t.held = seen > due(t) ? t.held + dt : 0
      const to = t.held > t.wait ? 1 : 0, seconds = SECONDS[t.kind]
      if (seconds) t.at = clamp(t.at + (to ? dt : -dt) / seconds)
      else {
        const stiff = t.kind === 'dot' ? 170 : t.kind === 'print' ? 62 + 26 * Math.abs(luck(t.i, 5)) : 80
        t.v += ((to - t.at) * stiff - t.v * (t.kind === 'dot' ? 13 : t.kind === 'print' ? 10.5 : 15)) * dt
        t.at += t.v * dt
      }
      t.sv += (-70 * t.sway - 7.5 * t.sv + rush * (t.kind === 'print' ? .06 : t.kind === 'dot' ? 0 : .032) * (1 + .5 * luck(t.i, 6))) * dt
      t.sway += t.sv * dt
    }
    for (const b of beads) {
      const seen = (y + vh - b.edge.offsetTop) / (vh + 100)
      const x = (b.from + (b.to - b.from) * clamp(seen)) * vw
      if (!b.started) { b.started = true; b.x = x }
      b.v += ((x - b.x) * 26 - b.v * 6.5) * dt
      b.x += b.v * dt
      if (b.up <= 0 && Math.abs(raw) > 1700 && Math.random() < dt * 9) b.uv = 150 + Math.min(260, Math.abs(raw) * .07) // a fast scroll bumps it into the air
      b.uv -= 1500 * dt
      b.up += b.uv * dt
      if (b.up < 0) { b.up = 0; b.uv = b.uv < -90 ? -b.uv * .42 : 0 }
    }
  }

  function draw() {
    const open = stage.classList.contains('open')
    if (y < vh * 1.6) strap.style.transform = `rotate(${angle.toFixed(2)}deg)`
    if (!light && !open && y < vh * 1.4) {
      const away = smooth(clamp(y / (vh * .95)))
      phone.style.transform = away > .001 ? `perspective(1400px) rotateX(${(away * 17).toFixed(2)}deg) rotate(${(away * -.8).toFixed(2)}deg) scale(${(1 - away * .035).toFixed(3)})` : ''
    }
    for (const t of things) if (y + vh - t.top > -500 && y - t.top < 900) show(t)

    for (const b of beads) {
      if (Math.abs(y + vh / 2 - b.edge.offsetTop) > vh) continue
      const dx = ((((b.x % PITCH) + PITCH) % PITCH) - PITCH / 2)
      b.el.style.transform = `translate(${b.x.toFixed(2)}px, ${(-b.up - Math.sqrt((R + BEAD) ** 2 - dx * dx)).toFixed(2)}px) rotate(${((b.x / BEAD) * 57.3).toFixed(1)}deg)`
    }
  }

  let clock = performance.now()
  function tick(now: number) {
    requestAnimationFrame(tick)
    let dt = Math.min(.05, (now - clock) / 1000)
    clock = now
    const target = scrollY, from = y, n = Math.max(1, Math.ceil(dt / .0125)) // small steps keep the springs steady on slow phones
    for (let k = 1; k <= n; k++) { y = from + ((target - from) * k) / n; step(dt / n, now) }
    draw()
  }
  measure()
  // a phone's address bar sliding away is not a new layout
  addEventListener('resize', () => { if (!light || document.documentElement.clientWidth !== vw) measure() }); addEventListener('load', measure)
  new ResizeObserver(measure).observe(document.body)
  // what is further down waits off its mark. What is on screen starts in place.
  for (const t of things) t.at = scrollY + vh - t.top > due(t) ? 1 : 0
  draw()
  requestAnimationFrame(tick)
  return { swing }
}
