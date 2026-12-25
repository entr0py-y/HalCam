import { KNOBS, NAME_MAX, recipeOf, type Film } from '../engine/films'
import { RECIPES } from '../engine/recipes'
import { nextOf } from '../settings'

const signed = (v: number) => (v > 0 ? `+${v}` : String(v))

/** The sliders. The viewfinder next to them shows the film as it changes. */
export function FilmPanel({ film, change, onName }: { film: Film; change: (p: Partial<Film>) => void; onName: () => void }) {
  return (
    <div className="editor maker">
      <div className="two">
        <button className="pill lcdtext" aria-label={`Name: ${film.name}. Change it`} onClick={onName}>{film.name || 'NAME IT'}</button>
        <button className="pill lcdtext" aria-label={`Made from ${film.base}. Change it`} onClick={() => change({ base: nextOf(RECIPES, RECIPES.find(r => r.id === film.base)!).id })}><small>FROM</small> {recipeOf(film.base).name}</button>
      </div>
      {KNOBS.map((name, i) => {
        const off = name === 'COLOUR' && film.base === 'noir' // it has no colour to turn up
        return (
          <label key={name} className="dial" data-off={off}>
            <span>{name}</span>
            <input type="range" min={-10} max={10} value={off ? 0 : film.knobs[i]} disabled={off} onChange={e => change({ knobs: film.knobs.map((v, k) => (k === i ? +e.target.value : v)) })} />
            <output>{off ? '-' : signed(film.knobs[i])}</output>
          </label>
        )
      })}
    </div>
  )
}

const KEYS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789']
/** Typing on the camera's own screen. The phone's keyboard would cover all of it. */
export function NameKeys({ name, set, done }: { name: string; set: (n: string) => void; done: () => void }) {
  const type = (c: string) => { if (name.length < NAME_MAX) set(name + c) }
  return (
    <div className="page typing">
      <output aria-live="polite">{name}<i /></output>
      <div className="letters">{KEYS.map(k => <button key={k} onClick={() => type(k)}>{k}</button>)}</div>
      <div className="wide">
        <button onClick={() => name && type(' ')}>SPACE</button>
        <button disabled={!name} onClick={() => set(name.slice(0, -1))}>DELETE</button>
        <button className="done" onClick={done}>DONE</button>
      </div>
    </div>
  )
}
