import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../context/AuthContext'
import AvisoSinConexion from '../components/ui/AvisoSinConexion'
import { marcarServidor } from '../services/estadoConexion'

vi.mock('../services/api', () => ({ default: { get: vi.fn(async () => ({ data: {} })) } }))

function renderAviso(roles: string[], permisos: string[]) {
  localStorage.setItem('token', 'token-de-prueba')
  localStorage.setItem('roles', JSON.stringify(roles))
  localStorage.setItem('permisos', JSON.stringify(permisos))
  return render(<AuthProvider><AvisoSinConexion /></AuthProvider>)
}

describe('aviso global sin conexión', () => {
  beforeEach(() => { localStorage.clear(); marcarServidor(true) })
  afterEach(() => marcarServidor(true))

  it('aparece cuando el servidor deja de responder y se va cuando vuelve', () => {
    renderAviso(['CONTROL'], ['CONTROL_INGRESO_TODOS'])
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    act(() => marcarServidor(false))
    expect(screen.getByRole('status')).toHaveTextContent('sigues trabajando con lo guardado')
    act(() => marcarServidor(true))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('a quien no registra el control le avisa que los datos pueden no estar al día', () => {
    renderAviso(['ADMIN'], ['REPORTES_VER'])
    act(() => marcarServidor(false))
    expect(screen.getByRole('status')).toHaveTextContent('puede no estar actualizado')
  })

  it('sin sesión no se muestra', () => {
    render(<AuthProvider><AvisoSinConexion /></AuthProvider>)
    act(() => marcarServidor(false))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
