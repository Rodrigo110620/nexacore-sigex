import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import type { ReactElement } from 'react'
import EditUserModal from '../components/users/EditUserModal'
import { reenviarAcceso } from '../services/userService'

vi.mock('../services/userService', async (original) => ({ ...(await original<typeof import('../services/userService')>()), reenviarAcceso: vi.fn() }))
vi.mock('../services/api', () => ({ default: { get: vi.fn().mockResolvedValue({ data: [] }), put: vi.fn(), post: vi.fn() } }))

const montar = (ui: ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>)
const usuario = (estado: string) => ({ id: 3, nombre: 'Carla', apellidos: 'Méndez', ci: '7489210', email: 'carla@umss.edu', rol: 'CONTROL', estado })

describe('Reenviar acceso desde «Editar usuario»', () => {
  beforeEach(() => vi.clearAllMocks())

  it('envía un enlace nuevo y muestra lo que respondió el servidor', async () => {
    vi.mocked(reenviarAcceso).mockResolvedValue('Le enviamos a carla@umss.edu un enlace nuevo para crear su contraseña (vence en 72 horas).')
    montar(<EditUserModal isOpen onClose={vi.fn()} user={usuario('activo')} onSaveSuccess={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /Reenviar acceso/ }))
    expect(await screen.findByRole('status')).toHaveTextContent('vence en 72 horas')
    expect(reenviarAcceso).toHaveBeenCalledWith(3)
  })

  it('si falla, avisa con el mensaje del servidor', async () => {
    vi.mocked(reenviarAcceso).mockRejectedValue({ response: { data: { mensaje: 'La cuenta está inactiva: actívala antes de reenviar el acceso.' } } })
    montar(<EditUserModal isOpen onClose={vi.fn()} user={usuario('activo')} onSaveSuccess={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /Reenviar acceso/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('La cuenta está inactiva')
  })

  it('a una cuenta inactiva no se le ofrece reenviar el acceso', () => {
    montar(<EditUserModal isOpen onClose={vi.fn()} user={usuario('inactivo')} onSaveSuccess={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /Reenviar acceso/ })).not.toBeInTheDocument()
  })
})
