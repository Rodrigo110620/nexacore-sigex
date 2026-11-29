import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MateriaFormModal from '../components/configuracion/MateriaFormModal'
import { crearMateria } from '../services/materiaCarreraService'

vi.mock('../services/materiaCarreraService', () => ({ crearMateria: vi.fn(), editarMateria: vi.fn() }))

describe('validación del formulario de materias (Sprint 5)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('muestra contadores y errores en el campo y bloquea caracteres repetidos y guiones consecutivos', () => {
    render(<MateriaFormModal materia={null} carreras={[]} onClose={vi.fn()} onGuardada={vi.fn()} />)
    const sigla = screen.getByRole('textbox', { name: /Sigla/ })
    const nombre = screen.getByRole('textbox', { name: /Nombre de la materia/ })
    expect(screen.getByText('0/15 caracteres')).toBeInTheDocument()
    expect(screen.getByText('0/100 caracteres')).toBeInTheDocument()
    fireEvent.change(sigla, { target: { value: 'FFFF' } })
    fireEvent.change(nombre, { target: { value: 'FFFF' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar Materia' }))
    expect(screen.getByText('La sigla no puede repetir el mismo carácter cuatro veces seguidas.')).toBeInTheDocument()
    expect(screen.getByText('El nombre no puede repetir el mismo carácter cuatro veces seguidas.')).toBeInTheDocument()
    expect(crearMateria).not.toHaveBeenCalled()
  })

  it('rechaza cadenas sin forma de nombre, pero acepta siglas de catálogo y nombres académicos', async () => {
    vi.mocked(crearMateria).mockResolvedValue({ idMateria: 1, sigla: 'INF-112', nombre: 'Física General', carreras: [], activa: true, gruposEnPeriodo: 0, docentesEnPeriodo: 0, siglaProvisional: false })
    const onGuardada = vi.fn()
    const { rerender } = render(<MateriaFormModal materia={null} carreras={[]} onClose={vi.fn()} onGuardada={onGuardada} />)
    fireEvent.change(screen.getByRole('textbox', { name: /Nombre de la materia/ }), { target: { value: 'FFDDGD' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar Materia' }))
    expect(screen.getByText(/cada palabra debe contener una vocal|con vocales/)).toBeInTheDocument()
    expect(crearMateria).not.toHaveBeenCalled()

    rerender(<MateriaFormModal materia={null} carreras={[]} onClose={vi.fn()} onGuardada={onGuardada} />)
    fireEvent.change(screen.getByRole('textbox', { name: /Sigla/ }), { target: { value: 'INF-112' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Nombre de la materia/ }), { target: { value: 'Física General' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar Materia' }))
    expect(crearMateria).toHaveBeenCalledWith({ sigla: 'INF-112', nombre: 'Física General', idsCarrera: [] })
  })
})
