import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import RegisterExamenModal from '../components/examenes/RegisterExamenModal'
import type { ExamenDto } from '../services/examenService'
import { materiaYGrupo } from '../utils/examenFormat'

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ nombre: 'Ana Rojas', isAdmin: false, roles: ['DOCENTE'], permisos: ['EXAMENES_GESTIONAR_PROPIOS'] }),
}))
vi.mock('../services/examenService', () => ({ listarExamenes: vi.fn(), crearExamen: vi.fn(), crucesDeEstudiantes: vi.fn().mockResolvedValue([]) }))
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
