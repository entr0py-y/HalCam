import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Camera, type Facing } from './camera/camera'
import { Recorder } from './camera/recorder'
import { TapeRecorder } from './camera/tape'
import type { Sheet } from './engine/canvas'
import { develop, stampLayer, thumbnail, toOriginal, type Look } from './engine/develop'
import { getEngine } from './engine/engine'
import { QUALITY, qualityOf, RECIPES, recipeOf, tuned } from './engine/recipes'
import { feel } from './haptics'
import { ios, lcdWidth } from './ios'
import { catchBack, openLink, REPO, heldTurn, onBattery, onVolumeKey, saveToGallery, screenLight } from './native'
import { newId, putShot } from './roll/store'
import { clockText, fromInput, GRIDS, nextOf, openPicker, stampText, toInput, type Settings } from './settings'
import { beep, irisSound, notchSound, shutterSound } from './sound'
import { Body, type Key, type Mode, type Pad } from './ui/Body'
import { Icon } from './ui/icons'
import { Roller } from './ui/Roller'
import { Iris } from './ui/Iris'

/** The selfie camera sees the room the other way round, so an upright phone needs the opposite quarter turn. */
const photoTurn = (facing: Facing): Look['turn'] => { const t = heldTurn(); return facing === 'user' && t ? (t === 90 ? -90 : 90) : t }
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))

export function Shoot({ mode, onMode, settings, set }: { mode: 'photo' | 'video'; onMode: (m: Mode) => void; settings: Settings; set: (p: Partial<Settings>) => void }) {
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
  const [zoom, setZoom] = useState(1)
  const [maxZoom, setMaxZoom] = useState(4)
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
  const clip = useRef<{ stamp: Sheet | null; thumb: Blob | null } | null>(null)

  const recipe = recipeOf(settings.camera), ratio = settings.wide ? 16 / 9 : 4 / 3
  const cameraTime = () => Date.now() + settings.clock
  const say = (text: string, ms = 2500) => { setNote(text); setTimeout(() => setNote(n => (n === text ? '' : n)), ms) }

  // The draw loop reads the latest values from here instead of restarting.
  const now = useRef({ mode, settings, panel })
  now.current = { mode, settings, panel }

  const startCamera = useCallback(async (face?: Facing, lens?: number) => {
    setReady(false)
    try {
      await camera.open(face, lens)
      setFacing(camera.facing); setLensNames(camera.lenses.map(l => l.name)); setProblem(null); setReady(true)
      setZoom(1); setMaxZoom(camera.maxZoom)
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
      await putShot({ id: newId(), at: Date.now(), kind: 'video', uri, seconds, thumb: c.thumb ?? new Blob() })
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
      if (document.hidden) { camera.stop(); setReady(false); setIris(false); irisOpen.current = false }
    }
    void sync()
    document.addEventListener('visibilitychange', sync)
    return () => { document.removeEventListener('visibilitychange', sync); camera.stop() }
  }, [camera, startCamera, stopClip])

  useEffect(() => {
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
      const { mode, settings, panel } = now.current, { video } = camera, w = video.videoWidth, h = video.videoHeight
      const mirror = camera.facing === 'user', screen = view.current?.getContext('2d')
      try {
        const engine = getEngine(), ratio = settings.wide ? 16 / 9 : 4 / 3
        if (panel === 'looks') {
          engine.load(video)
          for (let i = 0; i < 4; i++) { // half of them per frame
            const r = RECIPES[turn++ % RECIPES.length], ctx = thumbs.current.get(r.id)?.getContext('2d')
            if (ctx) engine.draw(ctx, r, w, h, { mirror, maxWidth: 180, ratio, zoom: camera.cropZoom })
          }
          return
        }
        if (!screen || panel) return
        const r = tuned(recipeOf(settings.camera), settings.quality)
        engine.load(video)
        if (mode === 'photo') return engine.draw(screen, r, w, h, { mirror, maxWidth: Math.min(960, screen.canvas.width * 0.75), ratio, zoom: camera.cropZoom })
        // Video: draw once for the recording, then copy it to the screen, flipped for selfies.
        const W = settings.quality > 3 ? 1440 : 960, H = Math.round(W / ratio / 2) * 2
        if ((film.width !== W || film.height !== H) && !clip.current) { film.width = W; film.height = H }
        const f = film.getContext('2d', { alpha: false })!
        engine.draw(f, r, w, h, { maxWidth: film.width * 0.75, ratio, zoom: camera.cropZoom, stamp: clip.current?.stamp })
        recorder.frame(film)
        screen.save()
        if (mirror) { screen.translate(screen.canvas.width, 0); screen.scale(-1, 1) }
        screen.drawImage(film, 0, 0, screen.canvas.width, screen.canvas.height)
        screen.restore()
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

  useEffect(() => (panel ? catchBack(() => setPanel(null)) : undefined), [panel])

  useEffect(() => {
    if (recording === null) return
    const id = setInterval(() => setRecording(r => (r === null ? r : recorder.seconds)), 250)
    return () => clearInterval(id)
  }, [recording === null, recorder])

  /** Runs the self-timer. False if it was cancelled. */
  const countdown = async () => {
    for (let n = settings.timer; n > 0; n--) {
      setCount(n); feel('click'); if (settings.sound) beep()
      for (let i = 0; i < 10 && !cancelTimer.current; i++) await wait(100)
      if (cancelTimer.current) { setCount(0); return false }
    }
    setCount(0)
    return true
  }

  const takePhoto = async () => {
    working.current = true; cancelTimer.current = false
    const { sound, flash, printDate, camera: id, quality } = settings
    try {
      if (!(await countdown())) return
      setBusy(true)
      const turn = photoTurn(camera.facing)
      let frame: ImageBitmap
      if (flash && camera.facing === 'environment' && camera.hasLight) frame = await camera.withLight(() => camera.freeze())
      else if (flash && camera.facing === 'user') {
        setWhite(true); await screenLight(true); await wait(550)
        try { frame = await camera.freeze() } finally { setWhite(false); await screenLight(false) }
      } else frame = await camera.freeze()
      if (sound) shutterSound()
      feel('capture')
      setNote('SAVING')
      const look: Look = { camera: id, strength: 1, quality, date: printDate ? cameraTime() : null, turn, ratio }
      const photo = await develop(frame, frame.width, frame.height, look)
      const [uri, original, small] = await Promise.all([saveToGallery(photo), toOriginal(frame), createImageBitmap(photo)])
      frame.close()
      await putShot({ id: newId(), at: Date.now(), kind: 'photo', uri, look, thumb: await thumbnail(small) }, { original, photo })
      small.close()
      if (uri) setNote('')
      else say('NOT IN PHOTOS. ALLOW IT IN SETTINGS', 4000)
      // Show the result for a moment, like a digicam does. The next shot can interrupt it.
      const url = URL.createObjectURL(photo)
      setReview(url)
      setTimeout(() => { setReview(r => (r === url ? null : r)); URL.revokeObjectURL(url) }, 1000)
    } catch (e) { console.error(e); feel('error'); say('NOT SAVED. TRY AGAIN') }
    finally { setCount(0); setBusy(false); working.current = false }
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
      const stamp = settings.printDate ? stampLayer(true, ratio, turn, new Date(cameraTime()), Math.min(film.width * 0.75, tuned(recipe, settings.quality).width)) : null
      const still = await createImageBitmap(film), thumb = await thumbnail(still, turn)
      still.close()
      await recorder.start(clipSize, turn)
      clip.current = { stamp, thumb }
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
    if (panel) return setPanel(null)
    if (!camera.live) return
    void (mode === 'photo' ? takePhoto() : startClip())
  }
  const latestPress = useRef(press)
  latestPress.current = press
  useEffect(() => onVolumeKey(() => latestPress.current()), [])

  const changeQuality = () => set({ quality: (settings.quality % QUALITY.length) + 1 })
  const changeGrid = () => set({ grid: (settings.grid + 1) % GRIDS.length })
  const changeTimer = () => set({ timer: nextOf([0, 3, 10] as const, settings.timer) })
  const changeLens = () => { const lens = (settings.lens + 1) % lensNames.length; set({ lens }); void startCamera('environment', lens) }
  const rows: { name: string; value: string; act: () => void }[] = [
    { name: 'QUALITY', value: qualityOf(settings.quality).name, act: changeQuality },
    { name: 'GRID', value: GRIDS[settings.grid].name, act: () => changeGrid() },
    { name: 'PICTURE SHAPE', value: settings.wide ? '16:9' : '4:3', act: () => set({ wide: !settings.wide }) },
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

  const live = recording !== null, still = live || busy || count > 0
  const look = (by: number) => set({ camera: nextOf(RECIPES, recipe, by).id })
  const openLooks = () => setPanel('looks')

  let pad: Pad
  if (panel === 'looks') {
    pad = { up: { label: 'Up', act: () => look(-4) }, down: { label: 'Down', act: () => look(4) }, left: { label: 'Left', act: () => look(-1) }, right: { label: 'Right', act: () => look(1) }, set: { label: 'Use this camera', act: () => setPanel(null) } }
  } else if (panel === 'menu') {
    const at = Math.min(row, rows.length - 1), move = (by: number) => setRow((at + by + rows.length) % rows.length)
    pad = { up: { label: 'Up', act: () => move(-1) }, down: { label: 'Down', act: () => move(1) }, left: { label: 'Change', act: rows[at].act }, right: { label: 'Change', act: rows[at].act }, set: { label: 'Change', act: rows[at].act } }
  } else {
    pad = {
      up: { label: 'Flash', icon: 'flash', on: settings.flash, off: still, act: () => set({ flash: !settings.flash }) },
      down: { label: 'Self-timer', icon: 'timer', on: settings.timer > 0, off: still, act: changeTimer },
      left: { label: 'Previous camera', off: busy, act: () => look(-1) },
      right: { label: 'Next camera', off: busy, act: () => look(1) },
      set: { label: 'All cameras', off: still, act: openLooks },
    }
  }
  const toggle = (p: 'menu' | 'looks') => () => setPanel(panel === p ? null : p)
  // top row, above the viewfinder
  const keys: Key[] = [
    { label: 'QUALITY', icon: 'quality', off: still, act: changeQuality },
    { label: settings.wide ? '16:9' : '4:3', icon: 'ratio', off: still, act: () => set({ wide: !settings.wide }) },
    { label: 'MENU', icon: 'menu', on: panel === 'menu', off: still, act: toggle('menu') },
  ]
  // round the pad: GRID above the zoom wheel, FLIP below it, FILM at the bottom right
  const corners: (Key | null)[] = [
    { label: 'GRID', icon: 'grid', on: settings.grid > 0, off: busy, act: changeGrid },
    null,
    { label: 'FLIP', icon: 'flip', on: facing === 'user', off: still || !ready, act: () => void startCamera(facing === 'user' ? 'environment' : 'user', settings.lens) },
    { label: 'FILM', icon: 'looks', on: panel === 'looks', off: still, act: toggle('looks') },
  ]

  const screen = (
    <>
      <canvas ref={view} width={lcd} height={Math.round(lcd / ratio)} aria-label={`Viewfinder, ${recipe.name}`} />
      {!panel && settings.grid > 0 && (
        <div className="guides" style={{ aspectRatio: ratio }}>
          {GRIDS[settings.grid].lines.map(at => <Fragment key={at}><i className="across" style={{ left: `${at}%` }} /><i className="down" style={{ top: `${at}%` }} /></Fragment>)}
        </div>
      )}
      <Iris open={iris} />
      {review && !panel && <img className="review" src={review} alt="Photo just taken" />}
      {!panel && !problem && (
        <div className="osd">
          <div>
            <span>{live ? <span className="rec">REC {clockText(recording)}</span> : <><Icon name={mode} />{qualityOf(settings.quality).name}</>}</span>
            <span>
              {zoom > 1.01 && `${zoom.toFixed(1)}X`}
              {settings.timer > 0 && !live && <><Icon name="timer" />{settings.timer}</>}
              {settings.flash && <Icon name="flash" />}
              {battery !== null && <i className="battery" aria-label={`Battery ${Math.round(battery * 100)}%`}><b style={{ width: `${Math.max(8, battery * 100)}%` }} /></i>}
            </span>
          </div>
          {count > 0 && <strong>{count}</strong>}
          <div>
            {note || !ready
              ? <span role="status">{note || camera.waiting}</span>
              : !review && <button className="name" disabled={still} onClick={openLooks}>{recipe.name}</button>}
            {settings.printDate && !review && <span className="date">{stampText(cameraTime())}</span>}
          </div>
        </div>
      )}
      {problem && <div className="page problem"><p>{problem}</p><button className="pill" onClick={() => void startCamera()}>TRY AGAIN</button></div>}
      {panel === 'looks' && (
        <div className="page looks">
          {RECIPES.map(r => (
            <button key={r.id} aria-pressed={r.id === recipe.id} onClick={() => { set({ camera: r.id }); setPanel(null) }}>
              <canvas width={240} height={Math.round(240 / ratio)} ref={el => { if (el) thumbs.current.set(r.id, el); else thumbs.current.delete(r.id) }} />
              {r.name}
            </button>
          ))}
        </div>
      )}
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
    <Body mode={mode} roller={<Roller value={zoom} max={maxZoom} off={!ready || busy || !!panel} onTick={() => { if (settings.sound && !live) notchSound() }} onChange={z => { setZoom(z); void camera.zoom(z) }} />} onMode={m => { setPanel(null); onMode(m) }} locked={still} lcd={screen} keys={keys} corners={corners} pad={pad}
      shutter={{
        label: live ? 'Stop recording' : count ? 'Cancel timer' : mode === 'photo' ? 'Take photo' : 'Start recording',
        act: press, off: busy || !ready, look: live ? 'recording' : mode,
      }} />
  )
}

function useBattery() {
  const [level, setLevel] = useState<number | null>(null)
  useEffect(() => onBattery(setLevel), [])
  return level
}
