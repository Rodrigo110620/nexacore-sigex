import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RegisterUserModal from '../components/admin/RegisterUserModal'
import api from '../services/api'
import { buscarMaterias, gruposOcupados } from '../services/materiaService'
import { ROLES_OPTIONS } from '../types/usuario.types'

vi.mock('../services/api', () => ({ default: { post: vi.fn(), get: vi.fn() } }))
vi.mock('../services/materiaService', async (original) => ({
  ...(await original<typeof import('../services/materiaService')>()),
  buscarMaterias: vi.fn(),
  gruposOcupados: vi.fn(),
}))
vi.mock('../hooks/useRoles', () => ({ useRoles: () => ({ roles: ROLES_OPTIONS, cargando: false }) }))

const montar = (onSuccess = vi.fn()) => render(<MemoryRouter><RegisterUserModal isOpen onClose={vi.fn()} onSuccess={onSuccess} /></MemoryRouter>)
const siguiente = () => fireEvent.click(screen.getByRole('button', { name: /Siguiente paso/ }))
const escribir = (placeholder: string, valor: string) => fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value: valor } })

function llenarDatos() {
  escribir('Ej. Roberto Carlos', 'Juan')
  escribir('Ej. Méndez Quispe', 'Pérez Quispe')
  escribir('8 dígitos', '5544332')
  escribir('usuario@umss.edu', 'juan.perez@umss.edu')
}

describe('Registrar usuario en 4 pasos (IMP-12)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.mocked(api.post).mockReset().mockResolvedValue({ data: {} })
    vi.mocked(gruposOcupados).mockReset().mockResolvedValue([])
    vi.mocked(buscarMaterias).mockReset().mockResolvedValue([
      { id: 11, sigla: 'SIS-301', nombre: 'Programación Web' },
      { id: 12, sigla: 'SIS-205', nombre: 'Taller de Programación' },
    ])
  })

  it('el DOCENTE no avanza sin materias y se registra con las que eligió', async () => {
    const onSuccess = vi.fn()
    montar(onSuccess)
    expect(screen.getByText('Paso 1 de 4')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Docente/i }))
    siguiente()

    expect(screen.getByText('Paso 2 de 4')).toBeInTheDocument()
    llenarDatos()
    siguiente()

    expect(screen.getByText('Paso 3 de 4')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Materias del docente' })).toBeInTheDocument()
    // Título, especialidad y categoría del docente (opcionales salvo la categoría, que viene en Interino).
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Lic.' } })
    fireEvent.change(screen.getByLabelText('Especialidad'), { target: { value: 'Bases de datos' } })
    fireEvent.change(screen.getByLabelText('Categoría'), { target: { value: 'TITULAR' } })
    siguiente()
    expect(screen.getAllByText('Elige al menos una materia para el docente.').length).toBeGreaterThan(0)
    expect(screen.getByText('Paso 3 de 4')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText(/Busca por nombre o sigla/), { target: { value: 'prog' } })
    await act(() => vi.advanceTimersByTimeAsync(300))
    const encontradas = await screen.findByRole('list', { name: 'Materias encontradas' })
    fireEvent.click(within(encontradas).getByRole('button', { name: /Programación Web/ }))
    expect(within(await screen.findByRole('list', { name: 'Materias elegidas' })).getByText('Programación Web')).toBeInTheDocument()
    // Grupos de la materia: empieza con el G1; el ADMIN marca también el G2 y no puede dejarla sin grupos.
    const grupos = screen.getByRole('group', { name: 'Grupos de Programación Web' })
    expect(within(grupos).getByRole('button', { name: 'G1' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(grupos).getByRole('button', { name: 'G2' }))
    fireEvent.click(within(grupos).getByRole('button', { name: 'G3' }))
    fireEvent.click(within(grupos).getByRole('button', { name: 'G3' }))
    expect(within(grupos).getByRole('button', { name: 'G2' })).toHaveAttribute('aria-pressed', 'true')
    // En el navegador, si «Siguiente» se reutilizara como «Registrar» (submit) durante el mismo clic, el
    // formulario se enviaría solo. Tienen que ser botones distintos.
    const botonSiguiente = screen.getByRole('button', { name: /Siguiente paso/ })
    siguiente()
    expect(screen.getByRole('button', { name: /Registrar docente/ })).not.toBe(botonSiguiente)
    expect(botonSiguiente.isConnected).toBe(false)

    expect(screen.getByText('Paso 4 de 4')).toBeInTheDocument()
    expect(screen.getByText('Programación Web (SIS-301) · G1, G2')).toBeInTheDocument()
    expect(screen.getByText('Lic. · Bases de datos · Titular')).toBeInTheDocument()
    // Llegar al resumen no registra: hay que pulsar «Registrar docente».
    await act(() => vi.advanceTimersByTimeAsync(50))
    expect(api.post).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Registrar docente/ }))

    await waitFor(() => expect(api.post).toHaveBeenCalled())
    const [ruta, cuerpo] = vi.mocked(api.post).mock.calls[0]
    expect(ruta).toBe('/usuarios')
    expect(cuerpo).toMatchObject({ nombre: 'Juan', apellidos: 'Pérez Quispe', ci: '5544332', email: 'juan.perez@umss.edu', rol: 'DOCENTE', idMaterias: [11], grupos: { 11: ['G1', 'G2'] },
      docente: { titulo: 'Lic.', especialidad: 'Bases de datos', categoria: 'TITULAR' } })
    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
  })

  it('al asignar materia solo ofrece los grupos que no tienen docente', async () => {
    vi.mocked(gruposOcupados).mockResolvedValue(['G1', 'G2'])
    montar()
    fireEvent.click(screen.getByRole('button', { name: /Docente/i }))
    siguiente()
    llenarDatos()
    siguiente()
    fireEvent.change(screen.getByPlaceholderText(/Busca por nombre o sigla/), { target: { value: 'prog' } })
    await act(() => vi.advanceTimersByTimeAsync(300))
    const encontradas = await screen.findByRole('list', { name: 'Materias encontradas' })
    fireEvent.click(within(encontradas).getByRole('button', { name: /Programación Web/ }))
    const grupos = await screen.findByRole('group', { name: 'Grupos de Programación Web' })
    expect(vi.mocked(gruposOcupados).mock.calls[0][0]).toBe(11)
    expect(within(grupos).queryByRole('button', { name: 'G1' })).not.toBeInTheDocument()
    expect(within(grupos).queryByRole('button', { name: 'G2' })).not.toBeInTheDocument()
    expect(within(grupos).getByRole('button', { name: 'G3' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/G1, G2 ya tienen docente/)).toBeInTheDocument()
  })

  it('el ADMIN confirma el acceso total y no se envían materias', async () => {
    montar()
    fireEvent.click(screen.getByRole('button', { name: /Administrador/i }))
    siguiente()
    llenarDatos()
    siguiente()

    expect(screen.getByRole('heading', { name: 'Acceso de administrador' })).toBeInTheDocument()
    siguiente()
    expect(screen.getAllByText('Confirma que esta persona debe tener acceso total al sistema.').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('checkbox', { name: /Confirmo que esta persona/ }))
    siguiente()
    expect(screen.getByText('Paso 4 de 4')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(50))
    expect(api.post).not.toHaveBeenCalled()

    // Desde el resumen se puede volver a corregir un dato.
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar correo' }))
    expect(screen.getByText('Paso 2 de 4')).toBeInTheDocument()
    siguiente()
    siguiente()
    fireEvent.click(screen.getByRole('button', { name: /Registrar administrador/ }))
    await waitFor(() => expect(api.post).toHaveBeenCalled())
    expect(vi.mocked(api.post).mock.calls[0][1]).not.toHaveProperty('idMaterias')
  })

  it('un correo repetido que avisa el servidor vuelve al paso de los datos', async () => {
    vi.mocked(api.post).mockRejectedValueOnce({ response: { status: 400, data: { campos: { email: 'Ya existe un usuario con este correo.' } } } })
    montar()
    fireEvent.click(screen.getByRole('button', { name: /Control/i }))
    siguiente()
    llenarDatos()
    siguiente()
    expect(screen.getByRole('heading', { name: 'Control de ingreso' })).toBeInTheDocument()
    siguiente()
    fireEvent.click(screen.getByRole('button', { name: /Registrar control/ }))
    await waitFor(() => expect(screen.getByText('Paso 2 de 4')).toBeInTheDocument())
  })
})

describe('Correo del personal al registrar un usuario', () => {
  it('sin @ pide completar el dominio; @umss.edu y un correo UMSS completo se aceptan', async () => {
    const { validateEmail } = await import('../utils/validators')
    expect(validateEmail('juan.perez')).toBe('Completa el dominio del correo (por ejemplo, @umss.edu)')
    expect(validateEmail('juan.perez@umss.edu')).toBe('')
    expect(validateEmail('armandofcyt@est.umss.edu')).toBe('')
  })

  it('el correo se completa solo con el nombre y los apellidos, y no pisa lo que se escribe a mano', async () => {
    vi.mocked(api.get).mockImplementation(async (url: string) => (url === '/usuarios/correo-sugerido'
      ? { data: { email: 'juan.perez2@umss.edu' } } : { data: [] }))
    montar()
    fireEvent.click(screen.getByRole('button', { name: /Control/i }))
    siguiente()
    escribir('Ej. Roberto Carlos', 'Juan')
    escribir('Ej. Méndez Quispe', 'Pérez Quispe')
    await act(async () => { vi.advanceTimersByTime(500) })
    await waitFor(() => expect(screen.getByPlaceholderText('usuario@umss.edu')).toHaveValue('juan.perez2@umss.edu'))
    expect(api.get).toHaveBeenCalledWith('/usuarios/correo-sugerido', { params: { nombre: 'Juan', apellidos: 'Pérez Quispe' } })
    expect(screen.getByText(/Se completa solo con el nombre y los apellidos/)).toBeInTheDocument()

    escribir('usuario@umss.edu', 'jperez@umss.edu')
    escribir('Ej. Roberto Carlos', 'Juan Carlos')
    await act(async () => { vi.advanceTimersByTime(500) })
    expect(screen.getByPlaceholderText('usuario@umss.edu')).toHaveValue('jperez@umss.edu')
  })
})
