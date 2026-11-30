import type { ReactNode } from 'react'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import InicioGeneral from '../components/inicio/InicioGeneral'
import { useAuth } from '../context/AuthContext'

vi.mock('../context/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('../components/layout/PanelLayout', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }))
vi.mock('../components/navigation/MobileBottomNav', () => ({ default: () => null }))

const sesion = (permisos: string[]) => vi.mocked(useAuth).mockReturnValue({
  nombre: 'Auxiliar Gamma', roles: ['AUXILIAR'], permisos, token: 't', isAuthenticated: true, isAdmin: false, login: vi.fn(), logout: vi.fn(),
} as unknown as ReturnType<typeof useAuth>)

describe('Inicio de un rol extra', () => {
  it('saluda y muestra como tarjetas los módulos que sus permisos le abren', () => {
    sesion(['ESTUDIANTES_VER'])
    render(<MemoryRouter><InicioGeneral /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: '¡Hola, Auxiliar!' })).toBeInTheDocument()
    expect(screen.getByText('AUXILIAR')).toBeInTheDocument()
    const modulos = screen.getByRole('list', { name: 'Tus módulos' })
    expect(within(modulos).getByRole('link', { name: /Estudiantes/ })).toHaveAttribute('href', '/dashboard/estudiantes')
    expect(within(modulos).queryByRole('link', { name: /Exámenes|Usuarios/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/en desarrollo/i)).not.toBeInTheDocument()
  })

  it('sin permisos, le indica que los pida al administrador', () => {
    sesion([])
    render(<MemoryRouter><InicioGeneral /></MemoryRouter>)
    expect(screen.getByText(/Pide al administrador que te los asigne/)).toBeInTheDocument()
  })
})
