import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import usePantallaVisible from '../hooks/usePantallaVisible'

let estado: DocumentVisibilityState = 'visible'
const cambiar = (nuevo: DocumentVisibilityState) => act(() => {
  estado = nuevo
  document.dispatchEvent(new Event('visibilitychange'))
})

describe('usePantallaVisible', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    estado = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => estado)
  })
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

  it('sin espera, deja de estar visible apenas se oculta y vuelve al mostrarse', () => {
    const { result } = renderHook(() => usePantallaVisible())
    expect(result.current).toBe(true)
    cambiar('hidden')
    expect(result.current).toBe(false)
    cambiar('visible')
    expect(result.current).toBe(true)
  })

  it('con espera, un cambio corto de pestaña no cuenta como oculta', () => {
    const { result } = renderHook(() => usePantallaVisible(5 * 60 * 1000))
    cambiar('hidden')
    act(() => { vi.advanceTimersByTime(4 * 60 * 1000) })
    cambiar('visible')
    act(() => { vi.advanceTimersByTime(10 * 60 * 1000) })
    expect(result.current).toBe(true)
  })

  it('con espera, oculta más tiempo deja de estar visible', () => {
    const { result } = renderHook(() => usePantallaVisible(5 * 60 * 1000))
    cambiar('hidden')
    act(() => { vi.advanceTimersByTime(5 * 60 * 1000 + 1) })
    expect(result.current).toBe(false)
    cambiar('visible')
    expect(result.current).toBe(true)
  })
})
