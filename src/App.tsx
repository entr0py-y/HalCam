import { useEffect, useRef, useState } from 'react'
import { Roll } from './roll/Roll'
import { useSettings } from './settings'
import { Shoot } from './Shoot'
import { buttonHaptics, setHaptics } from './haptics'
import { buttonSounds } from './sound'
import type { Mode } from './ui/Body'

export function App() {
  const [settings, set] = useSettings()
  const [mode, setMode] = useState<Mode>('photo')
  const sound = useRef(settings.sound)
  sound.current = settings.sound
  setHaptics(settings.haptics)
  useEffect(() => buttonHaptics(), [])
  useEffect(() => buttonSounds(() => sound.current), [])
  return mode === 'play'
    ? <Roll onMode={setMode} films={settings.films} onFilms={films => set({ films })} />
    : <Shoot mode={mode} onMode={setMode} settings={settings} set={set} />
}
