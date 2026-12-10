import { render, renderHook, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ErrorCarga from '../components/ui/ErrorCarga'
import { AuthContext, type AuthContextType } from '../context/authContextObjeto'
import { marcarServidor } from '../services/estadoConexion'

const datos = vi.hoisted(() => ({ guardados: [] as unknown[] }))
vi.mock('../services/examenService', () => ({ listarMisExamenes: vi.fn(() => Promise.reject(new Error('Network Error'))) }))
vi.mock('../services/controlOfflineService', () => ({ examenesControlGuardados: () => datos.guardados, guardarExamenesControl: vi.fn() }))
vi.mock('../services/controlOfflinePreparationService', () => ({ prepararExamenesDelDia: vi.fn() }))
vi.mock('../services/tiempoService', () => ({ ahoraServidorMs: () => Date.now(), sincronizarReloj: () => Promise.resolve() }))
vi.mock('../hooks/useEnVivo', () => ({ default: () => undefined }))

const sesion = (roles: string[]) => ({ roles, permisos: null, nombre: 'Prueba' }) as unknown as AuthContextType

function montar(roles: string[], ruta = '/dashboard/inicio') {
  return render(
    <AuthContext.Provider value={sesion(roles)}>
      <MemoryRouter initialEntries={[ruta]}>
        <ErrorCarga mensaje="No se pudieron cargar tus materias." onReintentar={vi.fn()} />
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

afterEach(() => {
  marcarServidor(true)
  datos.guardados = []
})

describe('Error de carga sin conexión', () => {
  it('con servidor no es una falla de conexión: queda el error de siempre', () => {
    montar(['DOCENTE'])
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron cargar tus materias.')
    expect(screen.queryByText(/Sin conexión con el servidor/)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Ir a Control/ })).not.toBeInTheDocument()
  })

  it('sin servidor avisa la falta de conexión y ofrece ir a Control a quien registra el ingreso', () => {
    marcarServidor(false)
    montar(['DOCENTE'])
    expect(screen.getByRole('alert')).toHaveTextContent('Sin conexión con el servidor. No se pudieron cargar tus materias. Se cargará cuando vuelva la conexión.')
    expect(screen.getByRole('link', { name: /Ir a Control/ })).toHaveAttribute('href', '/dashboard/control')
    expect(screen.getByRole('button', { name: /Reintentar/ })).toBeInTheDocument()
  })

  it('al ADMIN no se le ofrece Control (no registra ingresos) y en Control no se repite el atajo', () => {
    marcarServidor(false)
    const { unmount } = montar(['ADMIN'])
    expect(screen.queryByRole('link', { name: /Ir a Control/ })).not.toBeInTheDocument()
    unmount()
    montar(['CONTROL'], '/dashboard/control')
    expect(screen.queryByRole('link', { name: /Ir a Control/ })).not.toBeInTheDocument()
  })
})

describe('Control sin conexión y sin exámenes guardados', () => {
  it('no es un error: queda marcado como «sin conexión» para mostrar cómo prepararse', async () => {
    const { default: usePanelControl } = await import('../hooks/usePanelControl')
    marcarServidor(false)
    const { result } = renderHook(() => usePanelControl())
    await waitFor(() => expect(result.current.sinConexion).toBe(true))
    expect(result.current.error).toBeUndefined()
  })

  it('con el servidor respondiendo (otro error) sigue siendo un error', async () => {
    const { default: usePanelControl } = await import('../hooks/usePanelControl')
    const { result } = renderHook(() => usePanelControl())
    await waitFor(() => expect(result.current.error).toBe('No se pudo cargar la lista de exámenes.'))
    expect(result.current.sinConexion).toBe(false)
  })

  it('el aviso explica cómo dejar el examen listo para trabajar sin internet', async () => {
    const { default: SinExamenesGuardados } = await import('../components/control/SinExamenesGuardados')
    render(<SinExamenesGuardados onReintentar={vi.fn()} />)
    expect(screen.getByRole('status')).toHaveTextContent('No hay exámenes de hoy guardados en este dispositivo')
    expect(screen.getByRole('status')).toHaveTextContent('abre Control con conexión antes del examen')
  })
})
