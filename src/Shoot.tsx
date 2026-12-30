import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Camera, type Facing } from './camera/camera'
import { Recorder } from './camera/recorder'
import { TapeRecorder } from './camera/tape'
import type { Pen, Sheet } from './engine/canvas'
import { combine, Ghost, type First } from './engine/double'
import { addShot, develop, SHOTS, stampLayer, thumbnail, toOriginal, type Look } from './engine/develop'
import { toJpeg } from './engine/encode'
import { getEngine } from './engine/engine'
import { freezeInto, smear } from './engine/slow'
import { camcorderLayer, CAMCORDER, FRAMES } from './engine/frames'
import { FILMS_MAX, fromCode, KNOBS, mix, recipeOf, toCode, type Film } from './engine/films'
import { QUALITY, qualityOf, RECIPES, tuned } from './engine/recipes'
import { feel } from './haptics'
import { ios, lcdWidth } from './ios'
import { catchBack, openLink, paste, REPO, heldTurn, onBattery, onVolumeKey, saveToGallery, screenLight, shareText } from './native'
import { newId, putShot } from './roll/store'
import { clockText, fromInput, GRIDS, nextOf, openPicker, stampText, toInput, type Settings } from './settings'
import { beep, irisSound, notchSound, shutterSound } from './sound'
import { NEWS, shouldTell } from './update'
import { Body, type Key, type Mode, type Pad } from './ui/Body'
import { FilmPanel, NameKeys } from './ui/FilmMaker'
import { Icon } from './ui/icons'
import { Roller } from './ui/Roller'
import { Iris } from './ui/Iris'

/** The selfie camera sees the room the other way round, so an upright phone needs the opposite quarter turn. */
const photoTurn = (facing: Facing): Look['turn'] => { const t = heldTurn(); return facing === 'user' && t ? (t === 90 ? -90 : 90) : t }
const third = (ev: number) => Math.round(ev * 3) / 3 // cameras count brightness in thirds
const evText = (ev: number) => `${ev > 0 ? '+' : ''}${ev.toFixed(1)}`
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
/** The first picture of a double. Kept out here, so it is still there after a look at the roll. */
let held: First | null = null

export function Shoot({ mode, onMode, settings, set, newer }: { mode: 'photo' | 'video'; onMode: (m: Mode) => void; settings: Settings; set: (p: Partial<Settings>) => void; /** A newer version of the app, if there is one */ newer: string | null }) {
  const [panel, setPanel] = useState<'looks' | 'menu' | null>(null)
  const [row, setRow] = useState(0)
  const [problem, setProblem] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [note, setNote] = useState('')
  const [count, setCount] = useState(0)
  const [busy, setBusy] = useState(false)
  const [facing, setFacing] = useState<Facing>('environment')
  const [white, setWhite] = useState(false)
  const [lensNames, setLensNames] = useState<string[]>([])
  const [recording, setRecording] = useState<number | null>(null)
  const [review, setReview] = useState<string | null>(null)
  const [iris, setIris] = useState(false) // opens when the camera starts, shuts when the app is left
  const irisOpen = useRef(false)
  const [blink, setBlink] = useState<'shut' | 'open' | null>(null) // the same blades, for each photo
  const [zoom, setZoom] = useState(1)
  const [maxZoom, setMaxZoom] = useState(4)
  const [ev, setEv] = useState(0)
  const [spot, setSpot] = useState<{ x: number; y: number; id: number; set: boolean } | null>(null) // where the last tap was, in percent
  const [making, setMaking] = useState<{ film: Film; was: string | null } | null>(null) // a home-made film being worked on
  const [naming, setNaming] = useState(false)
  const [thrown, setThrown] = useState<{ code: string; at: number } | null>(null)
  const [first, setFirst] = useState(held)
  const [telling, setTelling] = useState(false) // about a newer version
  const battery = useBattery()
  const [lcd] = useState(lcdWidth)

  const view = useRef<HTMLCanvasElement>(null)
  const thumbs = useRef(new Map<string, HTMLCanvasElement>())
  const clockInput = useRef<HTMLInputElement>(null)
  const [camera] = useState(() => new Camera())
  const [recorder] = useState(() => (ios ? new TapeRecorder() : new Recorder()))
  const [film] = useState(() => document.createElement('canvas')) // what a video records
  const working = useRef(false)
  const cancelTimer = useRef(false)
  const clip = useRef<{ stamp: Sheet | null; thumb: Blob | null; /** Draws the camcorder's writing for this second */ writing: ((seconds: number) => Sheet) | null } | null>(null)

  const films = useMemo(() => [...RECIPES, ...settings.films.map(recipeOf)], [settings.films])
  const own = settings.films.includes(settings.camera)
  const recipe = useMemo(() => (making ? mix(making.film) : recipeOf(settings.camera)), [making, settings.camera]), ratio = settings.wide ? 16 / 9 : 4 / 3
  const cameraTime = () => Date.now() + settings.clock
  const live = recording !== null
  const say = (text: string, ms = 2500) => { setNote(text); setTimeout(() => setNote(n => (n === text ? '' : n)), ms) }

  const hold = (f: First | null) => { held?.frame.close(); held = f; setFirst(f) }

  // The draw loop reads the latest values from here instead of restarting.
  const digital = useRef(0) // the part of the brightness the camera could not do itself
  const now = useRef({ mode, settings, panel, recipe, films })
  now.current = { mode, settings, panel, recipe, films }

  const startCamera = useCallback(async (face?: Facing, lens?: number) => {
    setReady(false)
    try {
      await camera.open(face, lens)
      setFacing(camera.facing); setLensNames(camera.lenses.map(l => l.name)); setProblem(null); setReady(true)
      setZoom(1); setMaxZoom(camera.maxZoom)
      setEv(0); digital.current = 0; setSpot(null)
      // the camera reports its real zoom range a little after it opens
      for (const ms of [400, 1000, 2500]) setTimeout(() => setMaxZoom(camera.maxZoom), ms)
      setTimeout(() => {
        if (!camera.live || irisOpen.current) return
        irisOpen.current = true; setIris(true)
        if (now.current.settings.sound) irisSound()
        feel('iris')
      }, 120) // let the first picture arrive behind it
    } catch (e) {
      console.error('camera', e)
      const blocked = (e as Error).name === 'NotAllowedError'
      setProblem(blocked ? 'HalCam needs your camera. Allow it, or turn it on in Settings > ' + (ios ? 'HalCam.' : 'Apps > HalCam.') : 'The camera did not open. Close other camera apps and try again.')
    }
  }, [camera])

  const stopClip = useCallback(async () => {
    const c = clip.current
    if (!c) return
    clip.current = null
    setRecording(null); setBusy(true); setNote('SAVING')
    void camera.light(false)
    try {
      const { uri, seconds } = await recorder.stop()
      await putShot({ id: newId(), at: Date.now(), kind: 'video', uri, seconds, thumb: c.thumb ?? new Blob(), frame: c.writing ? CAMCORDER : 0 })
      setNote('')
      feel('stop')
      if (recorder.silent) say('NO SOUND. ALLOW THE MIC', 4000)
      else say('SAVED', 1200)
    } catch (e) { console.error(e); feel('error'); say('VIDEO NOT SAVED') }
    finally { setBusy(false); working.current = false }
  }, [camera, recorder])

  // Hold the camera only while the app is on screen.
  useEffect(() => {
    const sync = async () => {
      if (!document.hidden) return void startCamera(camera.facing, now.current.settings.lens)
      cancelTimer.current = true
      await stopClip()
      if (document.hidden) { camera.stop(); setReady(false); setIris(false); setBlink(null); irisOpen.current = false }
    }
    void sync()
    document.addEventListener('visibilitychange', sync)
    return () => { document.removeEventListener('visibilitychange', sync); camera.stop() }
  }, [camera, startCamera, stopClip])

  useEffect(() => {
    const ghost = new Ghost()
    let id = 0, turn = 0, fresh = false, frameId = 0, heard = 0, odd = false
    // The screen runs faster than the camera, so only draw when a new frame has arrived.
    const arrived = () => { fresh = true; heard = performance.now(); frameId = camera.video.requestVideoFrameCallback(arrived) }
    arrived()
    const tick = () => {
      id = requestAnimationFrame(tick)
      // if an iPhone never says so, draw on every other screen refresh instead
      const guess = ios && performance.now() - heard > 500 && (odd = !odd)
      if (!camera.live || !(fresh || guess)) return
      fresh = false
      const { mode, settings, panel, recipe, films } = now.current, { video } = camera, w = video.videoWidth, h = video.videoHeight
      const mirror = camera.facing === 'user', screen = view.current?.getContext('2d')
      try {
        const engine = getEngine(), ratio = settings.wide ? 16 / 9 : 4 / 3
        if (panel === 'looks') {
          engine.load(video)
          for (let i = 0; i < 4; i++) { // half of them per frame
            const r = films[turn++ % films.length], ctx = thumbs.current.get(r.id)?.getContext('2d')
            if (ctx) engine.draw(ctx, r, w, h, { mirror, maxWidth: 180, ratio, zoom: camera.cropZoom, ev: digital.current })
          }
          return
        }
        if (!screen || panel) return
        const r = tuned(recipe, settings.quality), ev = digital.current
        engine.load(video)
        if (mode === 'photo') {
          engine.draw(screen, r, w, h, { mirror, maxWidth: Math.min(960, screen.canvas.width * 0.75), ratio, zoom: camera.cropZoom, ev })
          if (held) ghost.over(screen, held, { r: recipe, w, h, ratio, mirror, turn: photoTurn(camera.facing) })
          return
        }
        // Video: draw once for the recording, then copy it to the screen, flipped for selfies.
        const W = settings.quality > 3 ? 1440 : 960, H = Math.round(W / ratio / 2) * 2
        if ((film.width !== W || film.height !== H) && !clip.current) { film.width = W; film.height = H }
        const f = film.getContext('2d', { alpha: false })!
        engine.draw(f, r, w, h, { maxWidth: film.width * 0.75, ratio, zoom: camera.cropZoom, ev, stamp: clip.current?.stamp })
        screen.save()
        if (mirror) { screen.translate(screen.canvas.width, 0); screen.scale(-1, 1) }
        screen.drawImage(film, 0, 0, screen.canvas.width, screen.canvas.height)
        screen.restore()
        // the screen has its own writing in the same corners, so this only goes in the video
        if (clip.current?.writing) f.drawImage(clip.current.writing(recorder.seconds), 0, 0, film.width, film.height)
        recorder.frame(film)
      } catch (e) { setProblem((e as Error).message); cancelAnimationFrame(id) }
    }
    tick()
    return () => { cancelAnimationFrame(id); camera.video.cancelVideoFrameCallback(frameId) }
  }, [camera, film, recorder])

  // Wake the video encoder as soon as video mode is on, so recording starts the instant it is asked to.
  const clipWidth = settings.quality > 3 ? 1440 : 960
  const clipSize = { width: clipWidth, height: Math.round(clipWidth / ratio / 2) * 2, bitrate: qualityOf(settings.quality).video }
  useEffect(() => { if (mode === 'video' && ready) recorder.prepare(clipSize).catch(console.error) }, [mode, ready, recorder, clipSize.width, clipSize.height, clipSize.bitrate])
  useEffect(() => () => recorder.close(), [recorder])

  useEffect(() => (panel || making ? catchBack(() => (naming ? setNaming(false) : making ? setMaking(null) : setPanel(null))) : undefined), [panel, making, naming])
  useEffect(() => { if (panel !== 'looks') setThrown(null) }, [panel])
  useEffect(() => {
    if (!newer || !iris || !shouldTell(newer)) return
    setTelling(true)
    setTimeout(() => setTelling(false), 10000)
  }, [newer, iris])

  useEffect(() => {
    if (recording === null) return
    const id = setInterval(() => setRecording(r => (r === null ? r : recorder.seconds)), 250)
    return () => clearInterval(id)
  }, [recording === null, recorder])

  /** Runs the self-timer. False if it was cancelled. */
  const countdown = async (from: number = settings.timer) => {
    for (let n = from; n > 0; n--) {
      setCount(n); feel('click'); if (settings.sound) beep()
      for (let i = 0; i < 10 && !cancelTimer.current; i++) await wait(100)
      if (cancelTimer.current) { setCount(0); return false }
    }
    setCount(0)
    return true
  }

  /** One untouched picture, with the flash if it is on. */
  const flashed = async () => {
    if (settings.flash && camera.facing === 'environment' && camera.hasLight) return camera.withLight(() => camera.freeze())
    if (!settings.flash || camera.facing !== 'user') return camera.freeze()
    setWhite(true); await screenLight(true); await wait(550)
    try { return await camera.freeze() } finally { setWhite(false); await screenLight(false) }
  }

  /** The same, or a slow flash: first the room smears for a moment, then the flash freezes who is close. */
  const grab = async () => {
    if (!settings.flash || !settings.slow) return flashed()
    if (settings.sound) notchSound()
    setNote('WIGGLE THE PHONE')
    const trail = await smear(camera.video, camera.cropZoom)
    if (document.hidden) throw new Error('Left the app with the shutter open') // or the light would go on in a pocket
    setNote('HOLD STILL')
    return freezeInto(trail, await flashed())
  }

  const takePhoto = async () => {
    working.current = true; cancelTimer.current = false
    const { sound, printDate, strip, double, quality, frame: around } = settings
    let sheet: Pen | null = null // an original made of more than one shot
    try {
      const look: Look = { camera: settings.camera, strength: 1, quality, date: printDate || strip || around ? cameraTime() : null, turn: 0, ratio, ev: digital.current, strip, frame: around }
      let frame: ImageBitmap | undefined
      for (let i = 0; i < (strip ? SHOTS : 1); i++) {
        if (strip) setNote(`SHOT ${i + 1} OF ${SHOTS}`)
        // between the shots of a strip there is always a moment to pull another face
        if (!(await countdown(strip && i ? settings.timer || 2 : settings.timer))) { if (strip) say('STRIP STOPPED', 1500); return }
        setBusy(true)
        if (!i) look.turn = photoTurn(camera.facing)
        frame = await grab()
        if (sound) shutterSound()
        feel('capture')
        setBlink('shut')
        await wait(110) // let them close before the hard work starts, or they would stutter
        if (!strip) break
        sheet = addShot(sheet, i, frame)
        frame.close(); frame = undefined
        if (i < SHOTS - 1) { await wait(60); setBlink('open'); await wait(290); setBusy(false) }
      }
      if (double) {
        const half = { frame: frame!, turn: look.turn, ev: digital.current }
        if (!held) {
          frame = undefined // stays open until the second one is in
          hold(half)
          await wait(60)
          return say('NOW SHOT 2')
        }
        sheet = combine(held, half)
        look.ev = 0
      }
      setNote(strip ? 'PRINTING' : 'SAVING')
      setTimeout(() => setBlink(b => b && 'open'), 700) // a slow phone gets its view back before the photo is done
      const photo = sheet ? await develop(sheet.canvas, sheet.canvas.width, sheet.canvas.height, look) : await develop(frame!, frame!.width, frame!.height, look)
      // Show the result for a moment, like a digicam does: the blades open on it. The next shot can interrupt it.
      const url = URL.createObjectURL(photo)
      setReview(url); setBlink('open')
      if (double) hold(null)
      setTimeout(() => { setReview(r => (r === url ? null : r)); URL.revokeObjectURL(url) }, strip ? 2800 : around ? 2100 : 1300)
      const [uri, original, small] = await Promise.all([saveToGallery(photo), strip ? toJpeg(sheet!.canvas, 0.93) : toOriginal(sheet?.canvas ?? frame!), createImageBitmap(photo)])
      frame?.close()
      await putShot({ id: newId(), at: Date.now(), kind: 'photo', uri, look, thumb: await thumbnail(small) }, { original, photo })
      small.close()
      if (uri) setNote('')
      else say('NOT IN PHOTOS. ALLOW IT IN SETTINGS', 4000)
    } catch (e) { console.error(e); feel('error'); say('NOT SAVED. TRY AGAIN') }
    finally { setBlink(b => b && 'open'); setCount(0); setBusy(false); working.current = false; if (sheet) sheet.canvas.width = 0 }
  }

  const startClip = async () => {
    working.current = true; cancelTimer.current = false
    let going = false
    try {
      if (!(await countdown())) return
      setBusy(true)
      feel('record')
      if (settings.sound) beep()
      await wait(120) // let both finish before the microphone opens
      if (settings.flash) await camera.light(true)
      setNote('STARTING')
      const turn = photoTurn(camera.facing)
      const taped = settings.frame & CAMCORDER, began = cameraTime()
      const stamp = settings.printDate && !taped ? stampLayer(true, ratio, turn, new Date(cameraTime()), Math.min(film.width * 0.75, tuned(recipe, settings.quality).width)) : null
      const still = await createImageBitmap(film), thumb = await thumbnail(still, turn)
      still.close()
      await recorder.start(clipSize, turn)
      clip.current = { stamp, thumb, writing: taped ? camcorderLayer(film.width, film.height, turn, { film: recipe.name, quality: qualityOf(settings.quality).name, date: began }) : null }
      going = true
      setNote('')
      setRecording(0)
      if (document.hidden) void stopClip() // left the app while it was starting
    } catch (e) { console.error(e); void camera.light(false); feel('error'); say((e as Error).name === 'PhoneOnly' ? 'VIDEO WORKS ON THE PHONE' : 'COULD NOT RECORD') }
    finally { setCount(0); setBusy(false); if (!going) working.current = false }
  }

  const press = () => {
    if (clip.current) return void stopClip()
    if (working.current) { cancelTimer.current = true; return }
    if (making) return
    if (panel) return setPanel(null)
    if (!camera.live) return
    void (mode === 'photo' ? takePhoto() : startClip())
  }
  const latestPress = useRef(press)
  latestPress.current = press
  useEffect(() => onVolumeKey(() => latestPress.current()), [])

  // ---- focus and brightness: tap the picture to aim, slide up or down on it to go brighter or darker
  const brighten = (to: number) => { setEv(to); digital.current = camera.expose(to) }
  const aims = useRef(0)
  const aim = async (x: number, y: number) => {
    const id = ++aims.current, crop = frameCrop(camera.video, ratio, camera.cropZoom)
    setSpot({ x: x * 100, y: y * 100, id, set: false })
    if (!live) feel('tick')
    brighten(0)
    const across = 0.5 + (x - 0.5) * crop.x, to = third(await camera.aim(facing === 'user' ? 1 - across : across, 0.5 + (y - 0.5) * crop.y).catch(() => 0))
    if (id !== aims.current) return
    brighten(to)
    setSpot(s => s && { ...s, set: true })
    if (!live) { feel('level'); if (settings.sound) beep() }
    setTimeout(() => setSpot(s => (s?.id === id ? null : s)), 1500)
  }
  const slide = useRef<{ y: number; from: number; moved: boolean } | null>(null)
  const finder = {
    onPointerDown: (e: React.PointerEvent) => { if (!ready || busy) return; e.currentTarget.setPointerCapture(e.pointerId); slide.current = { y: e.clientY, from: ev, moved: false } },
    onPointerMove: (e: React.PointerEvent) => {
      const d = slide.current
      if (!d) return
      const by = (d.y - e.clientY) / e.currentTarget.getBoundingClientRect().height
      if (!d.moved && Math.abs(by) < 0.06) return
      d.moved = true
      const to = Math.min(2, Math.max(-2, third(d.from + by * 4)))
      if (to === ev) return
      aims.current++ // a tap that is still measuring no longer matters
      brighten(to)
      if (!live) { feel('notch'); if (settings.sound) notchSound() }
    },
    onPointerUp: (e: React.PointerEvent) => {
      const d = slide.current, r = e.currentTarget.getBoundingClientRect()
      slide.current = null
      if (d && !d.moved) void aim((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
    },
    onPointerCancel: () => { slide.current = null },
  }

  // ---- home-made films
  const full = settings.films.length >= FILMS_MAX
  const newFilm = () => {
    if (full) return say('NO ROOM. BIN A FILM FIRST')
    const from = fromCode(settings.camera)
    setPanel(null); setMaking({ film: from ? { ...from, name: 'MY FILM' } : { name: 'MY FILM', base: recipe.id, knobs: KNOBS.map(() => 0) }, was: null })
  }
  const keepFilm = () => {
    if (!making) return
    const code = toCode(making.film), list = making.was ? settings.films.map(c => (c === making.was ? code : c)) : [...settings.films, code]
    set({ films: [...new Set(list)], camera: code })
    setMaking(null); setNaming(false); feel('saved'); say('FILM SAVED', 1500)
  }
  const pasteFilm = async () => {
    const film = fromCode(await paste().catch(() => ''))
    if (!film) { feel('error'); return say('COPY A FILM CODE FIRST') }
    const code = toCode(film)
    if (!settings.films.includes(code)) {
      if (full) return say('NO ROOM. BIN A FILM FIRST')
      set({ films: [...settings.films, code] })
    }
    set({ camera: code }); feel('saved'); say(`GOT ${film.name}`)
  }
  const sendFilm = async () => {
    const copied = await shareText(`${recipe.name}, a film I made in HalCam: ${settings.camera}\nCopy this message, then in HalCam press FILM and PASTE.`).catch(e => { console.error(e); return null })
    if (copied === null) say('COULD NOT SHARE')
    else if (copied) say('CODE COPIED')
  }
  const binFilm = () => {
    const at = settings.films.indexOf(settings.camera)
    setThrown({ code: settings.camera, at })
    set({ films: settings.films.filter(c => c !== settings.camera), camera: films[RECIPES.length + at - 1].id })
  }
  const unbinFilm = () => { if (thrown) { const back = [...settings.films]; back.splice(thrown.at, 0, thrown.code); set({ films: back, camera: thrown.code }); setThrown(null) } }

  const changeQuality = () => set({ quality: (settings.quality % QUALITY.length) + 1 })
  const changeGrid = () => set({ grid: (settings.grid + 1) % GRIDS.length })
  // a border would change the shape of a video, so there it is only the camcorder, on or off
  const framed = mode === 'video' ? settings.frame & CAMCORDER : settings.frame
  const changeFrame = () => {
    const to = mode === 'video' ? settings.frame ^ CAMCORDER : (settings.frame + 1) % FRAMES.length
    set({ frame: to })
    if (!panel) say(`FRAME: ${FRAMES[mode === 'video' ? to & CAMCORDER : to]}`, 1500)
  }
  // one photo, then a strip of four, then two in one
  const changeShots = () => {
    set({ strip: !settings.strip && !settings.double, double: settings.strip })
    say(settings.strip ? '2 SHOTS IN 1 PHOTO' : settings.double ? '1 SHOT' : `${SHOTS} SHOTS ON 1 STRIP`, 1800)
  }
  // off, flash, slow flash. A video only has a light that is on or off
  const changeFlash = () => {
    if (mode === 'video') return set({ flash: !settings.flash })
    const slow = settings.flash && !settings.slow
    set({ flash: !settings.flash || slow, slow })
    say(slow ? 'SLOW FLASH. MOVE IT' : settings.flash ? 'FLASH OFF' : 'FLASH ON', 1800)
  }
  const slow = settings.flash && settings.slow && mode === 'photo'
  const changeTimer = () => set({ timer: nextOf([0, 3, 10] as const, settings.timer) })
  const changeLens = () => { const lens = (settings.lens + 1) % lensNames.length; set({ lens }); void startCamera('environment', lens) }
  const rows: { name: string; value: string; act: () => void }[] = [
    ...(newer ? [{ name: `VERSION ${newer} IS OUT`, value: 'GET IT', act: () => openLink(NEWS) }] : []),
    { name: 'QUALITY', value: qualityOf(settings.quality).name, act: changeQuality },
    { name: 'BRIGHTNESS', value: evText(ev), act: () => brighten(ev >= 2 ? -2 : Math.min(2, third(ev + 2 / 3))) },
    { name: 'GRID', value: GRIDS[settings.grid].name, act: () => changeGrid() },
    { name: 'PICTURE SHAPE', value: settings.wide ? '16:9' : '4:3', act: () => set({ wide: !settings.wide }) },
    { name: 'FRAME', value: FRAMES[framed], act: () => changeFrame() },
    { name: 'TIMER', value: settings.timer ? `${settings.timer} SEC` : 'OFF', act: () => changeTimer() },
    { name: 'DATE STAMP', value: settings.printDate ? 'ON' : 'OFF', act: () => set({ printDate: !settings.printDate }) },
    { name: 'CLOCK', value: stampText(cameraTime()), act: () => openPicker(clockInput.current) },
    { name: 'SOUND', value: settings.sound ? 'ON' : 'OFF', act: () => set({ sound: !settings.sound }) },
    { name: 'VIBRATION', value: settings.haptics ? 'ON' : 'OFF', act: () => set({ haptics: !settings.haptics }) },
    ...(lensNames.length > 1 && facing === 'environment'
      ? [{ name: 'LENS', value: lensNames[settings.lens] ?? lensNames[0], act: () => changeLens() }]
      : []),
    { name: 'STAR HALCAM', value: 'GITHUB', act: () => openLink(REPO) },
  ]

  const still = live || busy || count > 0
  const look = (by: number) => set({ camera: nextOf(films, films.find(f => f.id === settings.camera) ?? films[0], by).id })
  const openLooks = () => setPanel('looks')

  let pad: Pad
  if (panel === 'looks') {
    pad = { up: { label: 'Up', act: () => look(-4) }, down: { label: 'Down', act: () => look(4) }, left: { label: 'Left', act: () => look(-1) }, right: { label: 'Right', act: () => look(1) }, set: { label: 'Use this camera', act: () => setPanel(null) } }
  } else if (panel === 'menu') {
    const at = Math.min(row, rows.length - 1), move = (by: number) => setRow((at + by + rows.length) % rows.length)
    pad = { up: { label: 'Up', act: () => move(-1) }, down: { label: 'Down', act: () => move(1) }, left: { label: 'Change', act: rows[at].act }, right: { label: 'Change', act: rows[at].act }, set: { label: 'Change', act: rows[at].act } }
  } else {
    pad = {
      up: { label: slow ? 'Slow flash' : 'Flash', icon: slow ? 'slow' : 'flash', on: settings.flash, off: still, act: changeFlash },
      down: { label: 'Self-timer', icon: 'timer', on: settings.timer > 0, off: still, act: changeTimer },
      left: { label: 'Previous camera', off: busy, act: () => look(-1) },
      right: { label: 'Next camera', off: busy, act: () => look(1) },
      set: { label: 'All cameras', off: still, act: openLooks },
    }
  }
  const toggle = (p: 'menu' | 'looks') => () => setPanel(panel === p ? null : p)
  // top row, above the viewfinder
  const keys: Key[] = making ? [
    { label: 'SAVE', icon: 'check', act: keepFilm },
    { label: 'CANCEL', icon: 'cross', act: () => { setMaking(null); setNaming(false) } },
    { label: 'RESET', icon: 'undo', off: making.film.knobs.every(v => !v), act: () => setMaking({ ...making, film: { ...making.film, knobs: KNOBS.map(() => 0) } }) },
  ] : panel === 'looks' ? [
    ...(thrown ? [{ label: 'UNDO', icon: 'undo', act: unbinFilm } as Key] : []),
    { label: 'MAKE', icon: 'add', act: newFilm },
    { label: 'PASTE', icon: 'paste', act: () => void pasteFilm() },
  ] : [
    { label: 'QUALITY', icon: 'quality', off: still, act: changeQuality },
    { label: settings.wide ? '16:9' : '4:3', icon: 'ratio', off: still, act: () => set({ wide: !settings.wide }) },
    { label: 'FRAME', icon: 'frame', on: framed > 0, off: still, act: changeFrame },
    { label: 'MENU', icon: 'menu', on: panel === 'menu', off: still, act: toggle('menu') },
  ]
  // round the pad: GRID above the zoom wheel, FLIP below it, FILM at the bottom right
  const filmKey: Key = { label: 'FILM', icon: 'looks', on: panel === 'looks', off: still, act: toggle('looks') }
  const corners: (Key | null)[] = panel === 'looks' && own ? [
    { label: 'EDIT', icon: 'edit', act: () => { setPanel(null); setMaking({ film: fromCode(settings.camera)!, was: settings.camera }) } },
    { label: 'SEND', icon: 'send', act: () => void sendFilm() },
    { label: 'BIN', icon: 'bin', act: binFilm },
    filmKey,
  ] : [
    { label: 'GRID', icon: 'grid', on: settings.grid > 0, off: busy, act: changeGrid },
    mode !== 'photo' ? null
      : first ? { label: 'UNDO', icon: 'undo', off: still, act: () => { hold(null); say('SHOT 1 IS GONE', 1500) } }
      : { label: settings.strip ? 'STRIP' : settings.double ? 'DOUBLE' : 'SINGLE', icon: settings.strip ? 'strip' : settings.double ? 'double' : 'single', on: settings.strip || settings.double, off: still, act: changeShots },
    { label: 'FLIP', icon: 'flip', on: facing === 'user', off: still || !ready, act: () => void startCamera(facing === 'user' ? 'environment' : 'user', settings.lens) },
    filmKey,
  ]

  const screen = (
    <>
      <canvas ref={view} width={lcd} height={Math.round(lcd / ratio)} aria-label={`Viewfinder, ${recipe.name}`} />
      {!panel && settings.grid > 0 && (
        <div className="guides" style={{ aspectRatio: ratio }}>
          {GRIDS[settings.grid].lines.map(at => <Fragment key={at}><i className="across" style={{ left: `${at}%` }} /><i className="down" style={{ top: `${at}%` }} /></Fragment>)}
        </div>
      )}
      {!panel && !making && !problem && (
        <div className="finder" style={{ aspectRatio: ratio }} {...finder}>
          {spot && <i key={spot.id} className="spot" data-set={spot.set} style={{ left: `${spot.x}%`, top: `${spot.y}%` }} />}
        </div>
      )}
      {review && !panel && <img className="review" src={review} alt="Photo just taken" />}
      <Iris open={iris && blink !== 'shut'} quick={blink !== null} />
      {!panel && !problem && !(review && framed > 0) && (
        <div className="osd">
          <div>
            <span>{live ? <span className="rec">REC {clockText(recording)}</span> : <><Icon name={mode} />{qualityOf(settings.quality).name}</>}</span>
            <span>
              {zoom > 1.01 && `${zoom.toFixed(1)}X`}
              {Math.abs(ev) > 0.1 && <><Icon name="sun" />{evText(ev)}</>}
              {settings.strip && mode === 'photo' && <Icon name="strip" />}
              {settings.double && mode === 'photo' && <><Icon name="double" />{first ? 2 : 1}/2</>}
              {framed > 0 && <Icon name="frame" />}
              {settings.timer > 0 && !live && <><Icon name="timer" />{settings.timer}</>}
              {settings.flash && <Icon name={slow ? 'slow' : 'flash'} />}
              {battery !== null && <i className="battery" aria-label={`Battery ${Math.round(battery * 100)}%`}><b style={{ width: `${Math.max(8, battery * 100)}%` }} /></i>}
            </span>
          </div>
          {count > 0 && <strong>{count}</strong>}
          <div>
            {note || !ready
              ? <span role="status">{note || camera.waiting}</span>
              : !review && <button className="name" disabled={still || !!making} onClick={openLooks}>{recipe.name}</button>}
            {(settings.printDate || framed > 0) && !review && <span className="date">{stampText(cameraTime())}</span>}
          </div>
        </div>
      )}
      {telling && ready && !panel && !making && !problem && !still && !review && !note && <button className="newer" onClick={() => { setTelling(false); void openLink(NEWS) }}>VERSION {newer} IS OUT. GET IT</button>}
      {problem && <div className="page problem"><p>{problem}</p><button className="pill" onClick={() => void startCamera()}>TRY AGAIN</button></div>}
      {panel === 'looks' && (
        <div className="page looks" data-more={films.length > 8}>
          {films.map(r => (
            <button key={r.id} aria-pressed={r.id === recipe.id} ref={el => { if (r.id === recipe.id) el?.scrollIntoView({ block: 'nearest' }) }} onClick={() => { set({ camera: r.id }); setPanel(null) }}>
              <canvas width={240} height={Math.round(240 / ratio)} ref={el => { if (el) thumbs.current.set(r.id, el); else thumbs.current.delete(r.id) }} />
              {r.name}
            </button>
          ))}
          <button onClick={newFilm}><span className="blank"><Icon name="add" /></span>MAKE ONE</button>
        </div>
      )}
      {panel === 'looks' && note && <div className="flag" role="status">{note}</div>}
      {making && naming && <NameKeys name={making.film.name} set={name => setMaking({ ...making, film: { ...making.film, name } })} done={() => setNaming(false)} />}
      {panel === 'menu' && (
        <div className="page menu">
          {rows.map((r, i) => <button key={r.name} ref={el => { if (i === Math.min(row, rows.length - 1)) el?.scrollIntoView({ block: 'nearest' }) }} data-at={i === Math.min(row, rows.length - 1)} onClick={() => { setRow(i); r.act() }}>{r.name}<b>{r.value}</b></button>)}
          <input ref={clockInput} className="ghost" type="date" tabIndex={-1} aria-label="Camera clock" value={toInput(cameraTime())}
            onChange={e => set({ clock: e.target.value ? fromInput(e.target.value, Date.now()) - Date.now() : 0 })} />
          <p>CLOCK sets the day on the stamp. Clear it to go back to today.</p>
        </div>
      )}
      {white && createPortal(<div className="white" />, document.body)}
    </>
  )

  return (
    <Body mode={mode} roller={<Roller value={zoom} max={maxZoom} off={!ready || busy || !!panel} onTick={() => { if (settings.sound && !live) notchSound() }} onChange={z => { setZoom(z); void camera.zoom(z) }} />} onMode={m => { setPanel(null); onMode(m) }} locked={still} lcd={screen} panel={making && <FilmPanel film={making.film} change={p => setMaking({ ...making, film: { ...making.film, ...p } })} onName={() => { if (!naming && making.film.name === 'MY FILM') setMaking({ ...making, film: { ...making.film, name: '' } }); setNaming(!naming) }} />} keys={keys} corners={corners} pad={pad}
      shutter={{
        label: live ? 'Stop recording' : count ? 'Cancel timer' : mode === 'photo' ? 'Take photo' : 'Start recording',
        act: press, off: busy || !ready, look: live ? 'recording' : mode,
      }} />
  )
}

/** How much of the camera's frame ends up in a picture of this shape, across and down. The engine crops the same way. */
function frameCrop({ videoWidth: w, videoHeight: h }: HTMLVideoElement, ratio: number, zoom: number) {
  const have = w / h, want = w > h ? ratio : 1 / ratio
  return { x: Math.min(1, want / have) / zoom, y: Math.min(1, have / want) / zoom }
}

function useBattery() {
  const [level, setLevel] = useState<number | null>(null)
  useEffect(() => onBattery(setLevel), [])
  return level
}
