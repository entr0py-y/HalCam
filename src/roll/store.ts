import type { Look } from '../engine/develop'

/** `uri` is the copy in the phone's gallery, empty until it has been saved there. */
export type Shot = { id: string; at: number; uri: string; thumb: Blob } & ({ kind: 'photo'; look: Look } | { kind: 'video'; frame?: number; seconds: number })
export type Photo = Extract<Shot, { kind: 'photo' }>

let opening: Promise<IDBDatabase> | undefined
const db = () => (opening ??= new Promise((ok, no) => {
  const r = indexedDB.open('halcam', 1)
  r.onupgradeneeded = () => { r.result.createObjectStore('shots', { keyPath: 'id' }); r.result.createObjectStore('files') }
  r.onsuccess = () => ok(r.result)
  r.onerror = () => { opening = undefined; no(r.error) }
}))

async function run<T>(mode: IDBTransactionMode, work: (shots: IDBObjectStore, files: IDBObjectStore) => IDBRequest<T> | void) {
  const t = (await db()).transaction(['shots', 'files'], mode)
  const req = work(t.objectStore('shots'), t.objectStore('files'))
  await new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onabort = t.onerror = () => no(t.error) })
  return req?.result as T
}

/** Newest first. */
export const listShots = async () => (await run<Shot[]>('readonly', s => s.getAll())).sort((a, b) => b.at - a.at)

export const putShot = (shot: Shot, files: { original?: Blob; photo?: Blob } = {}) =>
  run('readwrite', (s, f) => {
    s.put(shot)
    if (files.original) f.put(files.original, `${shot.id}:original`)
    if (files.photo) f.put(files.photo, `${shot.id}:photo`)
  })

export const readFile = (id: string, which: 'original' | 'photo') => run<Blob | undefined>('readonly', (_, f) => f.get(`${id}:${which}`))

export const dropShot = (id: string) => run('readwrite', (s, f) => { s.delete(id); f.delete(`${id}:original`); f.delete(`${id}:photo`) })

export const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
