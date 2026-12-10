import type { ReactNode } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import ResetPasswordPage from '../pages/Login/ResetPasswordPage'
import { estadoEnlaceReset, resetPassword } from '../services/authService'
import { faltaEnPassword } from '../utils/passwordPolicy'

vi.mock('../components/layout/AuthLayout', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }))
vi.mock('../hooks/useIsMobileDevice', () => ({ useIsMobileDevice: () => false }))
vi.mock('../services/authService', () => ({ estadoEnlaceReset: vi.fn(), resetPassword: vi.fn() }))

const abrir = (ruta: string) => render(<MemoryRouter initialEntries={[ruta]}><ResetPasswordPage /></MemoryRouter>)

describe('Restablecer contraseña · enlace no válido (sección 3 del diseño)', () => {
  it('con un enlace vigente muestra el formulario', async () => {
    vi.mocked(estadoEnlaceReset).mockResolvedValue(true)
    abrir('/reset-password?token=abc')
    expect(await screen.findByRole('heading', { name: 'Restablecer contraseña' })).toBeInTheDocument()
    expect(estadoEnlaceReset).toHaveBeenCalledWith('abc')
  })

  it('el enlace de una cuenta nueva (?nuevo=1) invita a crear la contraseña y, si venció, dice que valía 72 horas', async () => {
    vi.mocked(estadoEnlaceReset).mockResolvedValue(true)
    const { unmount } = abrir('/reset-password?token=abc&nuevo=1')
    expect(await screen.findByRole('heading', { name: 'Crea tu contraseña' })).toBeInTheDocument()
    unmount()
    vi.mocked(estadoEnlaceReset).mockResolvedValue(false)
    abrir('/reset-password?token=viejo&nuevo=1')
    expect(await screen.findByText(/es válido 72 horas/)).toBeInTheDocument()
    expect(screen.getByText(/reenvíe el acceso/)).toBeInTheDocument()
  })

  it('con un enlace vencido o usado avisa apenas se abre y ofrece pedir uno nuevo', async () => {
    vi.mocked(estadoEnlaceReset).mockResolvedValue(false)
    abrir('/reset-password?token=usado')
    expect(await screen.findByRole('heading', { name: 'Este enlace ya no es válido' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Solicitar nuevo enlace/ })).toHaveAttribute('href', '/forgot-password')
    expect(screen.getByRole('link', { name: /Volver al inicio de sesión/ })).toHaveAttribute('href', '/login')
    expect(screen.queryByRole('heading', { name: 'Restablecer contraseña' })).not.toBeInTheDocument()
  })

  it('sin token también es un enlace no válido; si no se pudo consultar, no se bloquea el formulario', async () => {
    const { unmount } = abrir('/reset-password')
    expect(screen.getByRole('heading', { name: 'Este enlace ya no es válido' })).toBeInTheDocument()
    unmount()
    vi.mocked(estadoEnlaceReset).mockResolvedValue(null)
    abrir('/reset-password?token=abc')
    expect(await screen.findByRole('heading', { name: 'Restablecer contraseña' })).toBeInTheDocument()
  })
})

describe('Crear contraseña · errores, éxito y uso en el celular', () => {
  it('dice todo lo que le falta a la contraseña de una vez', async () => {
    vi.mocked(estadoEnlaceReset).mockResolvedValue(true)
    abrir('/reset-password?token=abc&nuevo=1')
    fireEvent.change(await screen.findByLabelText('NUEVA CONTRASEÑA'), { target: { value: 'abc' } })
    fireEvent.change(screen.getByLabelText('CONFIRMAR CONTRASEÑA'), { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('button', { name: 'GUARDAR CONTRASEÑA' }))
    expect(await screen.findByText('Le falta: 5 caracteres más, una mayúscula, un número y un símbolo.')).toBeInTheDocument()
    expect(resetPassword).not.toHaveBeenCalled()
  })

  it('al crearla deja solo el «¡Listo!» con un botón grande para iniciar sesión, y dice «creada»', async () => {
    vi.mocked(estadoEnlaceReset).mockResolvedValue(true)
    vi.mocked(resetPassword).mockResolvedValue('Contraseña actualizada correctamente. Ya puedes iniciar sesión.')
    abrir('/reset-password?token=abc&nuevo=1')
    fireEvent.change(await screen.findByLabelText('NUEVA CONTRASEÑA'), { target: { value: 'Docente#2026a' } })
    fireEvent.change(screen.getByLabelText('CONFIRMAR CONTRASEÑA'), { target: { value: 'Docente#2026a' } })
    fireEvent.click(screen.getByRole('button', { name: 'GUARDAR CONTRASEÑA' }))
    expect(await screen.findByRole('heading', { name: '¡Listo!' })).toBeInTheDocument()
    expect(screen.getByText(/Tu contraseña quedó creada/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Iniciar sesión/ })).toHaveAttribute('href', '/login')
    expect(screen.queryByLabelText('NUEVA CONTRASEÑA')).not.toBeInTheDocument()
  })

  it('el botón de mostrar la contraseña tiene un área táctil de 40 px', async () => {
    vi.mocked(estadoEnlaceReset).mockResolvedValue(true)
    abrir('/reset-password?token=abc')
    const ojos = await screen.findAllByRole('button', { name: 'Mostrar contraseña' })
    for (const ojo of ojos) expect(ojo).toHaveClass('size-10')
  })
})

describe('faltaEnPassword', () => {
  it('junta lo que falta y no pide nada si ya cumple', () => {
    expect(faltaEnPassword('')).toBe('La nueva contraseña es obligatoria')
    expect(faltaEnPassword('Abcdefg1')).toBe('Le falta: un símbolo.')
    expect(faltaEnPassword('Abcdef1*')).toBe('')
    expect(faltaEnPassword('ABCDEFG#1')).toBe('Le falta: una minúscula.')
    expect(faltaEnPassword('a')).toBe('Le falta: 7 caracteres más, una mayúscula, un número y un símbolo.')
    expect(faltaEnPassword('Abcdef1')).toBe('Le falta: 1 carácter más y un símbolo.')
  })
})
