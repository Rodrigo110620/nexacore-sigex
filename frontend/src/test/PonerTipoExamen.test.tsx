import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PonerTipoExamen from '../components/examenes/PonerTipoExamen'
import { cambiarTipoExamen, type ExamenDto } from '../services/examenService'

vi.mock('../services/examenService', () => ({ cambiarTipoExamen: vi.fn() }))

const examen = {
  idExamen: 7, idParalelo: 3, asignatura: 'Cálculo II', grupo: 'G1', docente: 'Ana Rojas', fecha: '2026-10-10', horaInicio: '09:00:00',
  duracionMinutos: 90, idAmbiente: 1, ambienteNombre: '608', estado: 'finalizado', normasGenerales: [], normasParticulares: [],
} as ExamenDto

describe('Poner el tipo a un examen que no lo tiene', () => {
  beforeEach(() => vi.clearAllMocks())

  it('guarda solo el tipo, también en un examen finalizado', async () => {
    vi.mocked(cambiarTipoExamen).mockResolvedValue({ ...examen, tipo: 'FINAL' })
    const onActualizado = vi.fn()
    render(<PonerTipoExamen examen={examen} onActualizado={onActualizado} />)
    expect(screen.getByRole('button', { name: 'Guardar tipo' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Tipo de examen'), { target: { value: 'FINAL' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar tipo' }))
    await waitFor(() => expect(onActualizado).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'FINAL' })))
    expect(cambiarTipoExamen).toHaveBeenCalledWith(7, 3, 'FINAL')
  })

  it('si la regla del grupo lo impide, muestra el motivo', async () => {
    vi.mocked(cambiarTipoExamen).mockRejectedValue({ response: { data: { mensaje: 'Este grupo ya tiene un examen final (12/10/2026).' } } })
    render(<PonerTipoExamen examen={examen} onActualizado={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Tipo de examen'), { target: { value: 'FINAL' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar tipo' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Este grupo ya tiene un examen final')
  })
})
