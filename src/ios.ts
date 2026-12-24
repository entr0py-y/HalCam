// The Swift side is ios/HalCam/Hal.swift. It answers messages, and sends its own as `hal:...` events.
type Port = { postMessage(m: { name: string; args: unknown }): Promise<unknown> }
const port = (window as { webkit?: { messageHandlers?: { hal?: Port } } }).webkit?.messageHandlers?.hal
export const ios = !!port

/** Every method call becomes a message to Swift. */
export const iosPlugin = () => new Proxy({}, {
  get: (_, name) => name === 'addListener'
    ? async (e: string, f: (data: unknown) => void) => {
        const hear = (m: Event) => f((m as CustomEvent).detail)
        addEventListener(`hal:${e}`, hear)
        return { remove: async () => removeEventListener(`hal:${e}`, hear) }
      }
    : (args: unknown = {}) => port!.postMessage({ name: String(name), args }),
})

/** iPhones draw the viewfinder at the size it is shown, which is a quarter of the work on a small one. */
export const lcdWidth = () => {
  const fit = Number(document.documentElement.style.getPropertyValue('--fit')) || 1
  return ios ? Math.min(1280, Math.round((446 * fit * devicePixelRatio) / 2) * 2) : 1280
}

/** 90 when the notch is on the left, -90 when it is on the right. Old iPhones know it only by this name. */
export const notchSide = () => ((window as { orientation?: number }).orientation === -90 ? 'right' : 'left')

// Problems go to the phone's own log, which can be read over the cable.
if (port) {
  const log = (...what: unknown[]) => void port.postMessage({ name: 'log', args: { text: what.map(x => (x instanceof Error ? `${x.name}: ${x.message} ${x.stack ?? ''}` : String(x))).join(' ') } }).catch(() => {})
  for (const k of ['warn', 'error'] as const) { const say = console[k]; console[k] = (...a: unknown[]) => { say(...a); log(k, ...a) } }
  addEventListener('error', e => log('uncaught', e.message, e.filename, e.lineno))
  addEventListener('unhandledrejection', e => log('unhandled', e.reason))
}
