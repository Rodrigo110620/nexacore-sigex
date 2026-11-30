import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { escucharEventos } from '../services/notificacionService'

vi.mock('../services/api', () => ({ default: { defaults: { baseURL: '/api/v1' } } }))

/** Respuesta de un stream que queda abierto hasta que se aborta su petición. */
function streamAbierto(signal: AbortSignal) {
  const body = new ReadableStream<Uint8Array>({
    start(ctrl) { signal.addEventListener('abort', () => ctrl.error(new DOMException('abortado', 'AbortError'))) },
  })
  return { ok: true, status: 200, body } as unknown as Response
}

const pageshow = (persisted: boolean) => {
  const e = new Event('pageshow') as PageTransitionEvent
  Object.defineProperty(e, 'persisted', { value: persisted })
  window.dispatchEvent(e)
}

describe('Conexión en vivo y la caché de avance y retroceso del navegador', () => {
  let senales: AbortSignal[]
  beforeEach(() => {
    senales = []
    localStorage.setItem('token', 'tkn')
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => {
      senales.push(init.signal as AbortSignal)
      return Promise.resolve(streamAbierto(init.signal as AbortSignal))
    }))
  })
  afterEach(() => { vi.unstubAllGlobals(); localStorage.clear() })

  it('al ocultar la página cierra la conexión, y al volver desde la caché la reabre y recarga lo perdido', async () => {
    const onReconectado = vi.fn()
    const dejar = escucharEventos('/notificaciones/stream', { onReconectado })
    await vi.waitFor(() => expect(senales).toHaveLength(1))

    window.dispatchEvent(new Event('pagehide'))
    expect(senales[0].aborted).toBe(true)

    pageshow(true)
    await vi.waitFor(() => expect(senales).toHaveLength(2))
    expect(senales[1].aborted).toBe(false)
    await vi.waitFor(() => expect(onReconectado).toHaveBeenCalledTimes(1))

    dejar()
    expect(senales[1].aborted).toBe(true)
  })

  it('una carga normal de la página (no desde la caché) no abre otra conexión', async () => {
    const dejar = escucharEventos('/notificaciones/stream', {})
    await vi.waitFor(() => expect(senales).toHaveLength(1))
    pageshow(false)
    await new Promise((r) => setTimeout(r, 20))
    expect(senales).toHaveLength(1)
    dejar()
  })

  it('después de dejar de escuchar, volver a la página no reabre nada', async () => {
    const dejar = escucharEventos('/notificaciones/stream', {})
    await vi.waitFor(() => expect(senales).toHaveLength(1))
    dejar()
    pageshow(true)
    await new Promise((r) => setTimeout(r, 20))
    expect(senales).toHaveLength(1)
  })
})
