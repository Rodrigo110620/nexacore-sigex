import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import useEnVivo from '../hooks/useEnVivo'
import { emitirCambioLocal } from '../services/notificacionService'

describe('useEnVivo', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('recarga una sola vez por varios cambios seguidos que le afectan e ignora los ajenos', () => {
    const recargar = vi.fn()
    renderHook(() => useEnVivo((c) => c.idExamen === 7, recargar))

    act(() => {
      emitirCambioLocal({ tipo: 'INGRESO', idExamen: 8, idEstudiante: 1 })
      vi.advanceTimersByTime(1000)
    })
    expect(recargar).not.toHaveBeenCalled()

    act(() => {
      emitirCambioLocal({ tipo: 'INGRESO', idExamen: 7, idEstudiante: 1 })
      emitirCambioLocal({ tipo: 'HABILITACION', idExamen: 7, idEstudiante: null })
      vi.advanceTimersByTime(1000)
    })
    expect(recargar).toHaveBeenCalledTimes(1)
  })

  it('al reconectar siempre recarga, por si se perdió algún cambio', () => {
    const recargar = vi.fn()
    renderHook(() => useEnVivo(() => false, recargar))

    act(() => {
      emitirCambioLocal({ tipo: 'RECONECTADO', idExamen: null, idEstudiante: null })
      vi.advanceTimersByTime(1000)
    })
    expect(recargar).toHaveBeenCalledTimes(1)
  })

  it('con ingresos casi seguidos recarga como máximo una vez cada 2,5 s y no se posterga sin fin', () => {
    const recargar = vi.fn()
    renderHook(() => useEnVivo((c) => c.idExamen === 7, recargar))
    // Un ingreso cada 300 ms durante 10 s (más rápido que la espera de 400 ms).
    act(() => {
      for (let t = 0; t < 10_000; t += 300) {
        emitirCambioLocal({ tipo: 'INGRESO', idExamen: 7, idEstudiante: t })
        vi.advanceTimersByTime(300)
      }
    })
    expect(recargar.mock.calls.length).toBeGreaterThanOrEqual(3)
    expect(recargar.mock.calls.length).toBeLessThanOrEqual(5)
    // El último cambio también llega a la pantalla.
    const antes = recargar.mock.calls.length
    act(() => { vi.advanceTimersByTime(3000) })
    expect(recargar.mock.calls.length).toBe(antes + 1)
  })
})
