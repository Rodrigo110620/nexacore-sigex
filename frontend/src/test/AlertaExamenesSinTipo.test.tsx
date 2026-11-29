import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import AlertaExamenesSinTipo from '../components/inicio/AlertaExamenesSinTipo'
import type { ExamenDto } from '../services/examenService'

// Fechas lejanas y estados guardados: la prueba no depende de la hora en que corre.
const base: ExamenDto = {
  idExamen: 1, idParalelo: 4, asignatura: 'Cálculo II', grupo: 'G1', docente: 'Ana Rojas', fecha: '2099-03-10',
  horaInicio: '09:00:00', duracionMinutos: 90, idAmbiente: 3, ambienteNombre: '608', estado: 'programado',
  normasGenerales: [], normasParticulares: [],
}
const montar = (examenes: ExamenDto[]) =>
  render(<MemoryRouter><AlertaExamenesSinTipo examenes={examenes} ahora={Date.now()} offset={0} /></MemoryRouter>)

describe('Aviso de exámenes sin tipo en el inicio del docente', () => {
  it('cuenta solo los que aún se pueden editar y lleva a editar cada uno', () => {
    montar([
      base,
      { ...base, idExamen: 2, idParalelo: 5, fecha: '2099-04-01', asignatura: 'Física I', grupo: 'G2' },
      { ...base, idExamen: 3, tipo: 'PRIMER_PARCIAL' },          // ya tiene tipo
      { ...base, idExamen: 4, estado: 'finalizado' },           // ya no se puede editar
      { ...base, idExamen: 5, estado: 'cancelado' },            // cancelado
    ])
    const aviso = screen.getByRole('status')
    expect(aviso).toHaveTextContent('Tienes 2 exámenes sin tipo')
    const enlaces = within(aviso).getAllByRole('link')
    expect(enlaces.map((a) => a.getAttribute('href'))).toEqual([
      '/dashboard/examenes/1/4?editar=1',
      '/dashboard/examenes/2/5?editar=1',
    ])
    expect(enlaces[1]).toHaveTextContent('Física I · G2')
  })

  it('con más de cinco, muestra los cinco más próximos y cuántos faltan', () => {
    montar(Array.from({ length: 7 }, (_, i) => ({ ...base, idExamen: 10 + i, fecha: `2099-05-${String(20 - i).padStart(2, '0')}` })))
    expect(screen.getAllByRole('link')).toHaveLength(5)
    expect(screen.getAllByRole('link')[0]).toHaveAttribute('href', '/dashboard/examenes/16/4?editar=1')
    expect(screen.getByText('Y 2 más en Exámenes.')).toBeInTheDocument()
  })

  it('si todos tienen tipo, no muestra nada', () => {
    const { container } = montar([{ ...base, tipo: 'FINAL' }])
    expect(container).toBeEmptyDOMElement()
  })
})
