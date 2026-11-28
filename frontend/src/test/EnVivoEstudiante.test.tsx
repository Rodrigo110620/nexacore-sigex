import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import EnVivoEstudiante, { ACTUALIZAR_SIN_EXAMEN_MS } from '../components/estudiantes/EnVivoEstudiante'
import { alRecibirCambio, escucharEventos } from '../services/notificacionService'
import { obtenerMisExamenes } from '../services/panelEstudianteService'

vi.mock('../services/panelEstudianteService', () => ({ obtenerMisExamenes: vi.fn() }))
vi.mock('../services/notificacionService', async (original) => ({
  ...(await original<typeof import('../services/notificacionService')>()),
  escucharEventos: vi.fn(() => () => undefined),
}))

const hoy = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
let visibilidad: DocumentVisibilityState = 'visible'

describe('conexión en vivo del estudiante', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    // Al mediodía: cerca de medianoche (el CI corre en UTC) el día cambiaba durante la prueba y fallaba.
    vi.setSystemTime(new Date(2026, 10, 28, 12, 0))
    vi.clearAllMocks()
    visibilidad = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibilidad)
  })
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

  it('el día de su examen abre la conexión en vivo', async () => {
    vi.mocked(obtenerMisExamenes).mockResolvedValue([{ fecha: hoy() }] as never)
    render(<EnVivoEstudiante />)
    // Solo las promesas pendientes: sin adelantar el reloj (la revisión de cada 30 min no hace falta aquí).
    await act(async () => { await Promise.resolve() })
    expect(escucharEventos).toHaveBeenCalledWith('/mi/eventos', expect.any(Object))
  })

  it('sin examen hoy no abre conexión: actualiza cada 2 minutos', async () => {
    vi.mocked(obtenerMisExamenes).mockResolvedValue([{ fecha: '2020-01-01' }] as never)
    const cambios: string[] = []
    const dejar = alRecibirCambio((c) => cambios.push(c.tipo))
    render(<EnVivoEstudiante />)
    await act(async () => { await Promise.resolve() })
    await act(async () => { vi.advanceTimersByTime(ACTUALIZAR_SIN_EXAMEN_MS * 2) })
    expect(escucharEventos).not.toHaveBeenCalled()
    expect(cambios.filter((t) => t === 'RECONECTADO')).toHaveLength(2)
    dejar()
  })

  it('con la pantalla oculta no se conecta, y al volver recarga', async () => {
    vi.mocked(obtenerMisExamenes).mockResolvedValue([{ fecha: hoy() }] as never)
    visibilidad = 'hidden'
    const cambios: string[] = []
    const dejar = alRecibirCambio((c) => cambios.push(c.tipo))
    render(<EnVivoEstudiante />)
    await act(async () => { await Promise.resolve() })
    expect(escucharEventos).not.toHaveBeenCalled()
    visibilidad = 'visible'
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(escucharEventos).toHaveBeenCalledTimes(1)
    expect(cambios).toContain('RECONECTADO')
    dejar()
  })
})
