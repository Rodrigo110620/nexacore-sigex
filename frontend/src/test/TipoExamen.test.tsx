import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import RegisterExamenModal from '../components/examenes/RegisterExamenModal'
import type { ExamenDto } from '../services/examenService'
import { crearExamen, validarHorarioRegistro } from '../services/examenService'
import { materiaYGrupo } from '../utils/examenFormat'
import { listarAmbientes } from '../services/ambienteService'

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ nombre: 'Ana Rojas', isAdmin: false, roles: ['DOCENTE'], permisos: ['EXAMENES_GESTIONAR_PROPIOS'] }),
}))
vi.mock('../services/examenService', () => ({
  listarExamenes: vi.fn(), crearExamen: vi.fn(), crucesDeEstudiantes: vi.fn().mockResolvedValue([]),
  validarHorarioRegistro: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('../services/ambienteService', () => ({
  listarAmbientes: vi.fn().mockResolvedValue([]), listarAmbientesConDisponibilidad: vi.fn().mockResolvedValue([]), crearAmbiente: vi.fn(),
}))
vi.mock('../services/materiaService', async (original) => ({
  ...(await original<typeof import('../services/materiaService')>()),
  gruposDeMateria: vi.fn().mockResolvedValue([{ idParalelo: 5, nombreGrupo: 'G1', inscritos: 30 }]),
}))
vi.mock('../services/api', () => ({ default: { get: vi.fn().mockResolvedValue({ data: [] }), post: vi.fn(), put: vi.fn() } }))

const base: ExamenDto = {
  idExamen: 1, idParalelo: 1, asignatura: 'Cálculo II', sigla: 'MAT-102', grupo: 'G1',
  docente: 'Ana Rojas', fecha: '2099-11-10', horaInicio: '09:00:00', duracionMinutos: 90,
  idAmbiente: 3, ambienteNombre: '608', estado: 'programado', normasGenerales: [], normasParticulares: [],
}

describe('Tipo de examen (parciales, final, segunda instancia, mesa)', () => {
  it('al abrir las aulas desplaza las opciones al área visible y permite seleccionarlas', async () => {
    vi.mocked(listarAmbientes).mockResolvedValueOnce([{ id: 3, nombre: '606', capacidad: 30, ubicacion: 'FCyT' }])
    const desplazar = vi.fn()
    const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView')
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: desplazar })
    try {
      render(<MemoryRouter><RegisterExamenModal isOpen onClose={vi.fn()} materiaInicial={{ id: 2, nombre: 'Cálculo II' }} /></MemoryRouter>)
      fireEvent.change(await screen.findByLabelText(/Tipo de examen/), { target: { value: 'PRIMER_PARCIAL' } })
      fireEvent.click(screen.getByRole('button', { name: /Siguiente paso/ }))
      fireEvent.click(await screen.findByRole('button', { name: 'Abrir lista de ambientes' }))
      const aula = await screen.findByRole('option', { name: /606/ })
      await waitFor(() => expect(desplazar).toHaveBeenCalledWith({ block: 'nearest' }))
      fireEvent.click(aula)
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
      expect(screen.getByLabelText(/Ambiente \/ Aula Asignada/)).toHaveProperty('value', expect.stringContaining('606'))
    } finally {
      if (original) Object.defineProperty(Element.prototype, 'scrollIntoView', original)
      else Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    }
  })
  it('permite abrir y cerrar el mismo modal sin cambiar el orden de sus hooks', async () => {
    const props = { onClose: vi.fn(), materiaInicial: { id: 2, nombre: 'Cálculo II' } }
    const modal = (isOpen: boolean) => <MemoryRouter><RegisterExamenModal {...props} isOpen={isOpen} /></MemoryRouter>
    const { rerender } = render(modal(false))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    rerender(modal(true))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    rerender(modal(false))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('avisa al elegir un horario que se cruza, antes de guardar el examen', async () => {
    const mensaje = 'Este grupo ya tiene un examen entre 09:00 y 10:30.'
    vi.mocked(validarHorarioRegistro).mockRejectedValueOnce({ response: { status: 409, data: { mensaje } } })
    render(<MemoryRouter><RegisterExamenModal isOpen onClose={vi.fn()} materiaInicial={{ id: 2, nombre: 'Cálculo II' }} /></MemoryRouter>)
    fireEvent.change(await screen.findByLabelText(/Tipo de examen/), { target: { value: 'PRIMER_PARCIAL' } })
    fireEvent.click(screen.getByRole('button', { name: /Siguiente paso/ }))
    fireEvent.change(await screen.findByLabelText('Fecha de Evaluación'), { target: { value: '10/11/2099' } })
    fireEvent.change(screen.getByLabelText('Hora de inicio: hora'), { target: { value: '09' } })
    fireEvent.change(screen.getByLabelText('Hora de inicio: minutos'), { target: { value: '00' } })
    fireEvent.change(screen.getByLabelText('Hora de fin: hora'), { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText('Hora de fin: minutos'), { target: { value: '00' } })

    expect(await screen.findByText(mensaje)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Siguiente paso/ })).toBeDisabled()
    expect(crearExamen).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Fecha de Evaluación'), { target: { value: '11/11/2099' } })
    expect(screen.queryByText(mensaje)).not.toBeInTheDocument()
    await screen.findByText('Comprobando si ya hay otro examen en ese horario…')
    await waitFor(() => expect(screen.getByRole('button', { name: /Siguiente paso/ })).toBeEnabled())
  })
  it('el nombre del examen lleva el tipo; los de antes (sin tipo) quedan como estaban', () => {
    expect(materiaYGrupo({ ...base, tipo: 'PRIMER_PARCIAL' })).toBe('Cálculo II · G1 · Primer parcial')
    expect(materiaYGrupo({ ...base, tipo: 'SEGUNDA_INSTANCIA' })).toBe('Cálculo II · G1 · Segunda instancia')
    expect(materiaYGrupo(base)).toBe('Cálculo II · G1')
  })

  it('al registrar, el tipo es obligatorio para pasar del primer paso', async () => {
    render(<MemoryRouter><RegisterExamenModal isOpen onClose={vi.fn()} materiaInicial={{ id: 2, nombre: 'Cálculo II' }} /></MemoryRouter>)
    const tipo = await screen.findByLabelText(/Tipo de examen/)
    expect(within(tipo).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Elige el tipo', 'Primer parcial', 'Segundo parcial', 'Tercer parcial', 'Examen final', 'Segunda instancia', 'Examen de mesa',
    ])

    fireEvent.click(screen.getByRole('button', { name: /Siguiente paso/ }))
    expect(await screen.findByText('Elige el tipo de examen.')).toBeInTheDocument()

    fireEvent.change(tipo, { target: { value: 'SEGUNDA_INSTANCIA' } })
    expect(screen.getByText(/para quienes reprobaron/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Siguiente paso/ }))
    expect(await screen.findByText(/Defina la fecha, el horario y el ambiente/)).toBeInTheDocument()
  })
})
