import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { develop, thumbnail, toOriginal, type Look } from '../engine/develop'
import { FILMS_MAX, fromCode, KNOBS, recipeOf, toCode, type Film } from '../engine/films'
import { FRAMES } from '../engine/frames'
import { qualityOf, QUALITY, RECIPES } from '../engine/recipes'
import { feel } from '../haptics'
import { ios } from '../ios'
import { catchBack, playable, removeFromGallery, saveToGallery, share } from '../native'
import { clockText, fromInput, openPicker, stampText, toInput } from '../settings'
import { Body, type Key, type Mode, type Pad } from '../ui/Body'
import { FilmPanel, NameKeys } from '../ui/FilmMaker'
import { Icon } from '../ui/icons'
import { dropShot, listShots, newId, putShot, readFile, type Photo, type Shot } from './store'

export function Roll({ onMode, films, onFilms }: { onMode: (m: Mode) => void; films: string[]; onFilms: (f: string[]) => void }) {
  const [shots, setShots] = useState<Shot[] | null>(null)
  const [at, setAt] = useState(0)
  const [grid, setGrid] = useState(false)
  const [draft, setDraft] = useState<Look | null>(null)
  const [binned, setBinned] = useState<Shot[]>([]) // hidden now, really deleted a few seconds later
  const [picked, setPicked] = useState<Set<string> | null>(null) // choosing several in the grid
  const [making, setMaking] = useState<{ film: Film; before: string } | null>(null) // a film being made on this photo
  const [naming, setNaming] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [playing, setPlaying] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const film = useRef<HTMLVideoElement>(null)

  const say = (text: string, ms = 2500) => { setNote(text); setTimeout(() => setNote(n => (n === text ? '' : n)), ms) }
  const reload = useCallback(async () => { const list = await listShots(); setShots(list); return list }, [])
  useEffect(() => { reload().catch(e => { console.error(e); setShots([]); setNote('ROLL COULD NOT OPEN') }) }, [reload])

  const list = useMemo(() => (shots ?? []).filter(s => !binned.some(b => b.id === s.id)), [shots, binned])
  const index = Math.min(at, Math.max(0, list.length - 1))
  const shot: Shot | undefined = list[index]

  // ---- the picture on screen
  const [picture, setPicture] = useState<{ id: string; url: string } | null>(null)
  const show = useCallback((id: string, b: Blob) => setPicture({ id, url: URL.createObjectURL(b) }), [])
  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture.url) }, [picture])
  useEffect(() => {
    setPlaying(false)
    if (!shot || shot.kind !== 'photo' || draft) return
    let stale = false
    void readFile(shot.id, 'photo').then(b => { if (b && !stale) show(shot.id, b) })
    return () => { stale = true }
  }, [shot, draft, show])

  const lastDate = useRef<number | null>(null)
  if (draft && draft.date !== null) lastDate.current = draft.date
  // ---- editing: always redo it from the untouched original, newest change wins
  const original = useRef<ImageBitmap | null>(null)
  const wanted = useRef<Look | null>(null)
  const rendering = useRef(false)
  const result = useRef<{ look: Look; blob: Blob } | null>(null)
  const render = useCallback(async (id: string) => {
    if (rendering.current) return
    rendering.current = true
    try {
      while (wanted.current && original.current) {
        const look = wanted.current, src = original.current
        wanted.current = null
        const blob = await develop(src, src.width, src.height, look)
        result.current = { look, blob }
        show(id, blob)
      }
    } catch (e) { console.error(e); say('COULD NOT SHOW THAT') }
    finally { rendering.current = false }
  }, [show])

  const change = (patch: Partial<Look>) => {
    if (!draft || !shot) return
    const next = { ...draft, ...patch }
    setDraft(next); wanted.current = next; void render(shot.id)
  }
  // A frame has the date written in it, so it brings one along, and takes it away again.
  const lent = useRef(false)
  const anyDate = () => lastDate.current ?? shot?.at ?? Date.now()
  const changeFrame = () => {
    if (!draft) return
    const frame = ((draft.frame ?? 0) + 1) % FRAMES.length, patch: Partial<Look> = { frame }
    if (frame === 1 && draft.date === null) { patch.date = anyDate(); lent.current = true }
    if (!frame && lent.current) { patch.date = null; lent.current = false }
    change(patch)
  }
  const edit = async (s: Photo) => {
    lent.current = false
    const b = await readFile(s.id, 'original')
    if (!b) return say('ORIGINAL IS MISSING')
    original.current = await createImageBitmap(b)
    result.current = null
    lastDate.current = s.look.date
    setGrid(false); setDraft(s.look)
  }
  const closeEdit = useCallback(() => { wanted.current = null; original.current = null; setDraft(null); setMaking(null); setNaming(false) }, [])

  // ---- making a film, with this photo to try it on
  const makeFilm = () => {
    if (!draft) return
    if (films.length >= FILMS_MAX) return say('NO ROOM. BIN A FILM FIRST')
    const from = fromCode(draft.camera), film = from ? { ...from, name: 'MY FILM' } : { name: 'MY FILM', base: recipeOf(draft.camera).id, knobs: KNOBS.map(() => 0) }
    setMaking({ film, before: draft.camera })
  }
  const tryFilm = (patch: Partial<Film>) => {
    if (!making) return
    const film = { ...making.film, ...patch }
    setMaking({ ...making, film }); change({ camera: toCode(film) })
  }
  const stopMaking = useCallback(() => { setMaking(null); setNaming(false) }, [])
  const keepFilm = () => {
    if (!making) return
    const code = toCode(making.film)
    change({ camera: code }); onFilms([...new Set([...films, code])])
    stopMaking(); feel('saved'); say('FILM SAVED', 1500)
  }
  const dropFilm = () => { if (making) { change({ camera: making.before }); stopMaking() } }

  const store = async (s: Photo, look: Look, blob: Blob) => {
    const uri = await saveToGallery(blob, s.uri), b = await createImageBitmap(blob)
    const saved: Photo = { ...s, uri, look, thumb: await thumbnail(b) }
    b.close()
    await putShot(saved, { photo: blob })
    await reload()
    return saved
  }
  const save = async () => {
    if (!draft || shot?.kind !== 'photo' || !original.current) return
    setBusy(true)
    try {
      const src = original.current, done = result.current?.look === draft ? result.current.blob : await develop(src, src.width, src.height, draft)
      await store(shot, draft, done)
      closeEdit(); feel('saved'); say('SAVED', 1500)
    } catch (e) { console.error(e); feel('error'); say('NOT SAVED. TRY AGAIN') }
    finally { setBusy(false) }
  }

  // ---- other actions
  const send = async () => {
    if (!shot) return
    setBusy(true)
    try {
      if (shot.kind === 'video') await share(shot.uri, shot.uri.includes('webm') ? 'video/webm' : 'video/mp4')
      else await share(shot.uri, 'image/jpeg', () => readFile(shot.id, 'photo')).catch(async () => {
        // Not in the gallery yet, or deleted there. Put it back, then share.
        const b = await readFile(shot.id, 'photo')
        if (b) await share((await store(shot, shot.look, b)).uri, 'image/jpeg')
      })
    } catch (e) { console.error(e); say('COULD NOT SHARE') }
    finally { setBusy(false) }
  }

  const bin = useRef<Shot[]>([])
  const emptyBin = useCallback(async () => {
    const these = bin.current
    bin.current = []
    if (!these.length) return
    const { kept, locked } = await removeFromGallery(these).catch(e => { console.error(e); return { kept: [] as string[], locked: true } })
    for (const s of these) if (!s.uri || !kept.includes(s.uri)) await dropShot(s.id)
    await reload()
    setBinned(b => b.filter(s => !these.includes(s)))
    if (locked) say(ios ? 'STILL IN PHOTOS. ALLOW ALL PHOTOS IN SETTINGS' : 'STILL IN THE GALLERY. DELETE IT THERE', 5000)
    else if (kept.length) say('KEPT', 1500)
  }, [reload])
  const throwAway = (these: Shot[]) => {
    feel('bin')
    // an iPhone asks before it deletes anything, so there is no need to wait for second thoughts
    if (ios) { bin.current = these; setBinned(these); setPicked(null); return void emptyBin() }
    bin.current = [...bin.current, ...these]
    setBinned(bin.current); setPicked(null)
  }
  const undo = () => {
    const back = new Set(bin.current.map(s => s.id))
    bin.current = []; setBinned([])
    setAt(Math.max(0, (shots ?? []).findIndex(s => back.has(s.id))))
  }
  // Each new one restarts the 5 seconds, and UNDO brings all of them back.
  useEffect(() => {
    if (!binned.length) return
    const id = setTimeout(emptyBin, 5000)
    // leaving the app means it too: timers stop there, and the photo would still be in the gallery
    const left = () => { if (document.hidden) void emptyBin() }
    document.addEventListener('visibilitychange', left)
    return () => { clearTimeout(id); document.removeEventListener('visibilitychange', left) }
  }, [binned, emptyBin])
  useEffect(() => () => void emptyBin(), [emptyBin]) // leaving the roll means it

  const bring = async (picked: FileList | null) => {
    const files = [...(picked ?? [])] // a copy, because clearing the picker empties the original
    if (!files.length) return
    setBusy(true); setNote('ADDING')
    let failed = 0
    for (const f of files) {
      try {
        const src = await createImageBitmap(f), blob = await toOriginal(src)
        src.close()
        const o = await createImageBitmap(blob), look: Look = { camera: 'silver', strength: 1, quality: 3, date: null, turn: 0 }
        const photo = await develop(o, o.width, o.height, look), b = await createImageBitmap(photo)
        await putShot({ id: newId(), at: Date.now(), kind: 'photo', uri: '', look, thumb: await thumbnail(b) }, { original: blob, photo })
        o.close(); b.close()
      } catch (e) { console.error(e); failed++ }
    }
    if (picker.current) picker.current.value = ''
    const all = await reload()
    setBusy(false); setNote(''); setAt(0)
    if (failed) say(`${failed} COULD NOT BE ADDED`)
    const first = all[0]
    if (files.length === 1 && !failed && first?.kind === 'photo') void edit(first)
    else setGrid(true)
  }

  const inside = !!draft || grid
  useEffect(() => (inside ? catchBack(() => (naming ? setNaming(false) : making ? dropFilm() : draft ? closeEdit() : picked ? setPicked(null) : setGrid(false))) : undefined), [inside, draft, picked, closeEdit, making, naming])

  const step = (by: number) => { if (list.length) setAt((index + by + list.length) % list.length) }
  const pick = (id: string) => setPicked(p => {
    const next = new Set(p)
    if (!next.delete(id)) next.add(id)
    return next
  })
  const open = () => {
    if (!shot) return picker.current?.click()
    if (picked) return pick(shot.id)
    if (grid) return setGrid(false)
    if (shot.kind === 'photo') return void edit(shot)
    const v = film.current
    if (v) void (v.paused ? v.play().catch(() => say('VIDEO WAS DELETED')) : v.pause())
  }

  const add: Key = { label: 'ADD', icon: 'add', off: busy, act: () => picker.current?.click() }
  const all: Key = { label: 'ALL', icon: 'index', on: grid, off: !shot, act: () => setGrid(g => !g) }
  const undoKey: Key | null = binned.length && !ios ? { label: 'UNDO', icon: 'undo', act: undo } : null
  let keys: Key[] = [all, add], corners: (Key | null)[] = [null, null, null, undoKey]
  if (making) keys = [
    { label: 'SAVE', icon: 'check', act: keepFilm },
    { label: 'CANCEL', icon: 'cross', act: dropFilm },
    { label: 'RESET', icon: 'undo', off: making.film.knobs.every(v => !v), act: () => tryFilm({ knobs: KNOBS.map(() => 0) }) },
  ]
  else if (draft) keys = [
    { label: 'SAVE', icon: 'check', off: busy, act: () => void save() },
    { label: 'CANCEL', icon: 'cross', off: busy, act: closeEdit },
    { label: 'DATE', icon: 'date', on: draft.date !== null, act: () => { lent.current = false; change({ date: draft.date === null ? anyDate() : null }) } },
    { label: (draft.ratio ?? 4 / 3) > 1.5 ? '16:9' : '4:3', icon: 'ratio', act: () => change({ ratio: (draft.ratio ?? 4 / 3) > 1.5 ? 4 / 3 : 16 / 9 }) },
  ]
  else if (picked) {
    keys = [
      { label: 'ALL', icon: 'index', on: picked.size === list.length, act: () => setPicked(picked.size === list.length ? new Set() : new Set(list.map(s => s.id))) },
      { label: 'CANCEL', icon: 'cross', act: () => setPicked(null) },
    ]
    corners = [null, null, { label: picked.size ? `BIN ${picked.size}` : 'BIN', icon: 'bin', off: !picked.size, act: () => throwAway(list.filter(s => picked.has(s.id))) }, null]
  } else if (shot) {
    keys = [all, { label: 'SELECT', icon: 'select', act: () => { setGrid(true); setPicked(new Set()) } }, add]
    corners = grid ? [null, null, null, undoKey] : [
      shot.kind === 'photo' ? { label: 'EDIT', icon: 'edit', off: busy, act: open } : { label: playing ? 'PAUSE' : 'PLAY', icon: playing ? 'pause' : 'play', act: open },
      { label: 'SHARE', icon: 'share', off: busy, act: () => void send() },
      { label: 'BIN', icon: 'bin', off: busy, act: () => throwAway([shot]) },
      undoKey,
    ]
  }
  const pad: Pad = {
    left: { label: 'Previous', off: list.length < 2, act: () => step(-1) },
    right: { label: 'Next', off: list.length < 2, act: () => step(1) },
    up: grid ? { label: 'Up', act: () => setAt(Math.max(0, index - 5)) } : { label: 'Show all', icon: 'index', off: !shot, act: () => setGrid(true) },
    down: grid ? { label: 'Down', act: () => setAt(Math.min(list.length - 1, index + 5)) } : undefined,
    set: { label: picked ? 'Select' : grid ? 'Open' : shot?.kind === 'video' ? 'Play' : shot ? 'Edit' : 'Add a photo', off: busy, act: open },
  }

  const date = shot && (shot.kind === 'photo' ? shot.look.date : null)
  // a framed picture has its own writing in the corners
  const plain = shot && !draft && !(shot.kind === 'photo' ? shot.look.frame : shot.frame)
  const lcd = (
    <>
      {shots && !shot && <div className="page problem"><p>No photos yet. Take one, or tap ADD to use one from your gallery.</p></div>}
      {shot && !grid && (shot.kind === 'photo'
        ? <Still key={shot.id} strip={shot.look.strip} thumb={shot.thumb} url={picture?.id === shot.id ? picture.url : null} />
        : <video key={shot.id} ref={film} className="still" src={playable(shot.uri)} playsInline preload="auto" onClick={open}
            onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => say('VIDEO IS NOT IN THE GALLERY')} />)}
      {grid && (
        <div className="page index">
          {list.map((s, i) => <Tile key={s.id} shot={s} on={i === index} picked={picked?.has(s.id)} act={() => { setAt(i); if (picked) pick(s.id); else setGrid(false) }} hold={() => { setAt(i); setPicked(p => new Set(p).add(s.id)) }} />)}
        </div>
      )}
      {!grid && (
        <div className="osd">
          <div>
            <span>{plain && <><Icon name={shot.kind} />{shot.kind === 'video' ? clockText(shot.seconds) : qualityOf(shot.look.quality).name}</>}</span>
            <span>{plain && `${index + 1}/${list.length}`}</span>
          </div>
          {shot?.kind === 'video' && !playing && <button className="big" aria-label="Play" onClick={open}><Icon name="play" /></button>}
          <div>
            <span role="status">{note || (busy && draft ? 'SAVING' : binned.length ? `${binned.length} IN THE BIN` : plain && !date && shot.kind === 'photo' ? recipeOf(shot.look.camera).name : '')}</span>
          </div>
        </div>
      )}
      {making && naming && <NameKeys name={making.film.name} set={name => tryFilm({ name })} done={() => setNaming(false)} />}
      <input ref={picker} type="file" accept={ios ? 'image/jpeg,image/png' : 'image/*'} multiple hidden onChange={e => void bring(e.target.files)} />
    </>
  )

  return (
    <Body mode="play" onMode={m => { if (m !== 'play') onMode(m) }} locked={busy || !!draft} lcd={lcd} keys={keys} corners={corners} pad={pad}
      shutter={{ label: 'Back to the camera', act: () => onMode('photo'), off: busy, look: 'photo' }}
      panel={making ? <FilmPanel film={making.film} change={tryFilm} onName={() => { if (!naming && making.film.name === 'MY FILM') tryFilm({ name: '' }); setNaming(!naming) }} /> : draft && <Editor films={films} make={makeFilm} look={draft} change={change} frame={changeFrame} date={draft.date ?? lastDate.current ?? shot?.at ?? Date.now()} />} />
  )
}

function Editor({ films, make, look, change, frame, date }: { films: string[]; make: () => void; look: Look; change: (p: Partial<Look>) => void; frame: () => void; date: number }) {
  const day = useRef<HTMLInputElement>(null)
  const [first] = useState(look.camera) // may be a home-made film that is gone from the list since
  const all = [...RECIPES, ...[...new Set([...films, first])].filter(id => !RECIPES.some(r => r.id === id)).map(recipeOf)]
  return (
    <div className="editor">
      <span className="title">FILM</span>
      <div className="choices">
        <button className="pill make" aria-label="Make your own film" onClick={make}><Icon name="add" />MAKE</button>
        {all.map(r => <button key={r.id} className="pill" aria-pressed={r.id === look.camera} onClick={() => change({ camera: r.id })}>{r.name}</button>)}
      </div>
      <label className="slide"><span>STRENGTH</span><output>{Math.round(look.strength * 100)}</output><input type="range" min={0} max={100} value={Math.round(look.strength * 100)} onChange={e => change({ strength: +e.target.value / 100 })} /></label>
      <label className="slide"><span>QUALITY</span><output>{qualityOf(look.quality).name}</output><input type="range" min={1} max={QUALITY.length} value={look.quality} onChange={e => change({ quality: +e.target.value })} /></label>
      <div className="two">
        <button className="pill lcdtext" aria-label={`Frame: ${FRAMES[look.frame ?? 0]}. Change it`} onClick={frame}><small>FRAME</small> {FRAMES[look.frame ?? 0]}</button>
        {look.date !== null && <button className="pill lcdtext" aria-label="Change the date" onClick={() => openPicker(day.current)}>{stampText(date)}</button>}
      </div>
      <input ref={day} className="ghost" type="date" tabIndex={-1} aria-label="Date on the photo" value={toInput(date)} onChange={e => e.target.value && change({ date: fromInput(e.target.value, date) })} />
    </div>
  )
}

function useUrl(b: Blob) {
  const [url, setUrl] = useState<string>()
  useEffect(() => { const u = URL.createObjectURL(b); setUrl(u); return () => URL.revokeObjectURL(u) }, [b])
  return url
}
/** Shows the small picture at once, then the real one. */
function Still({ thumb, url, strip }: { thumb: Blob; url: string | null; strip?: boolean }) {
  const small = useUrl(thumb)
  // a strip is far taller than the screen, so it is pulled through it by finger
  if (strip && url) return <div className="page pull"><img src={url} alt="" draggable={false} /></div>
  return url || small ? <img className={url ? 'still' : 'still soft'} src={url ?? small} alt="" /> : null
}
/** `picked` is undefined unless choosing several. Holding a tile starts choosing. */
function Tile({ shot, on, picked, act, hold }: { shot: Shot; on: boolean; picked?: boolean; act: () => void; hold: () => void }) {
  const url = useUrl(shot.thumb), me = useRef<HTMLButtonElement>(null), timer = useRef(0), held = useRef(false)
  useEffect(() => { if (on) me.current?.scrollIntoView({ block: 'nearest' }) }, [on])
  const cancel = () => clearTimeout(timer.current)
  return (
    <button ref={me} data-at={on} data-picked={picked} aria-pressed={picked} aria-label={`${shot.kind} from ${new Date(shot.at).toLocaleString()}`}
      onPointerDown={() => { held.current = false; timer.current = window.setTimeout(() => { held.current = true; feel('set'); hold() }, 400) }}
      onPointerUp={cancel} onPointerCancel={cancel} onPointerLeave={cancel} onContextMenu={e => e.preventDefault()}
      onClick={() => { if (!held.current) act(); held.current = false }}>
      {url && <img src={url} alt="" loading="lazy" draggable={false} />}
      {shot.kind === 'video' ? <Icon name="video" /> : shot.look.strip && <Icon name="strip" />}
      {picked && <span className="tick"><Icon name="check" /></span>}
    </button>
  )
}
