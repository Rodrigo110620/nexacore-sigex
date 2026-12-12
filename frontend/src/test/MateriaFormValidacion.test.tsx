import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MateriaFormModal from '../components/configuracion/MateriaFormModal'
import { crearMateria, editarMateria, type MateriaConCarreras } from '../services/materiaCarreraService'

vi.mock('../services/materiaCarreraService', () => ({ crearMateria: vi.fn(), editarMateria: vi.fn() }))

describe('validación del formulario de materias (Sprint 5)', () => {
  beforeEach(() => vi.clearAllMocks())

  const existente: MateriaConCarreras = { idMateria: 1, sigla: '2010017', nombre: 'Base de Datos I', carreras: [], activa: false, gruposEnPeriodo: 0, docentesEnPeriodo: 0, siglaProvisional: false }

  it.each(['Base de Datos I', '  BASE   DE DATOS I  '])('impide crear nombre duplicado %s aun con otra sigla', (nombre) => {
    render(<MateriaFormModal materia={null} carreras={[]} catalogo={[existente]} onClose={vi.fn()} onGuardada={vi.fn()} />)
    fireEvent.change(screen.getByRole('textbox', { name: /Sigla/ }), { target: { value: 'BDA-101' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Nombre de la materia/ }), { target: { value: nombre } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar Materia' }))
    expect(screen.getByRole('textbox', { name: /Nombre de la materia/ })).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText(/Ya existe una materia con este nombre/)).toBeInTheDocument()
    expect(crearMateria).not.toHaveBeenCalled()
  })

  it('conserva los acentos al comparar con el catálogo', async () => {
    const onGuardada = vi.fn()
    const nombre = 'Báse de Datos I'
    vi.mocked(crearMateria).mockResolvedValueOnce({ ...existente, idMateria: 2, sigla: 'BDA-101', nombre })
    render(<MateriaFormModal materia={null} carreras={[]} catalogo={[existente]} onClose={vi.fn()} onGuardada={onGuardada} />)
    fireEvent.change(screen.getByRole('textbox', { name: /Sigla/ }), { target: { value: 'BDA-101' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Nombre de la materia/ }), { target: { value: nombre } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar Materia' }))
    await vi.waitFor(() => expect(onGuardada).toHaveBeenCalledOnce())
    expect(crearMateria).toHaveBeenCalledWith({ sigla: 'BDA-101', nombre, idsCarrera: [] })
  })

  it('permite editar la sigla manteniendo el nombre de la misma materia', async () => {
    vi.mocked(editarMateria).mockResolvedValue({ ...existente, sigla: 'BDA-101' })
    const guardada = vi.fn()
    render(<MateriaFormModal materia={existente} carreras={[]} catalogo={[existente]} onClose={vi.fn()} onGuardada={guardada} />)
    fireEvent.change(screen.getByRole('textbox', { name: /Sigla/ }), { target: { value: 'BDA-101' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(editarMateria).toHaveBeenCalledWith(1, { sigla: 'BDA-101', nombre: 'Base de Datos I', idsCarrera: [] })
  })

  it('muestra junto al nombre el duplicado detectado por el servidor aunque el catálogo local esté desactualizado', async () => {
    vi.mocked(crearMateria).mockRejectedValueOnce({ response: { data: { mensaje: 'Ya existe una materia con el nombre «Base de Datos I» (sigla 2010017). Edita o reutiliza la materia existente.' } } })
    render(<MateriaFormModal materia={null} carreras={[]} onClose={vi.fn()} onGuardada={vi.fn()} />)
    fireEvent.change(screen.getByRole('textbox', { name: /Nombre de la materia/ }), { target: { value: existente.nombre } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar Materia' }))
    expect(await screen.findByText(/Ya existe una materia con el nombre/)).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: /Nombre de la materia/ })).toHaveAttribute('aria-invalid', 'true')
  })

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

  it('presenta el 409 y conserva la sigla, el nombre y las carreras seleccionadas', async () => {
    const mensaje = 'Ya existe una materia con el nombre «Algoritmos Avanzados». Edite la materia existente para asociarla a otras carreras.'
    vi.mocked(crearMateria).mockRejectedValueOnce({ response: { status: 409, data: { mensaje } } })
    const onGuardada = vi.fn()
    const carreras = [
      { idCarrera: 1, nombre: 'Ingeniería de Sistemas', idFacultad: 1, nombreFacultad: 'Tecnología' },
      { idCarrera: 2, nombre: 'Ingeniería Informática', idFacultad: 1, nombreFacultad: 'Tecnología' },
    ]
    render(<MateriaFormModal materia={null} carreras={carreras} onClose={vi.fn()} onGuardada={onGuardada} />)
    const sigla = screen.getByRole('textbox', { name: /Sigla/ })
    const nombre = screen.getByRole('textbox', { name: /Nombre de la materia/ })
    fireEvent.change(sigla, { target: { value: 'ALG-102' } })
    fireEvent.change(nombre, { target: { value: 'Algoritmos Avanzados' } })
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Tecnología' } })
    const sistemas = screen.getByRole('checkbox', { name: 'Ingeniería de Sistemas' })
    const informatica = screen.getByRole('checkbox', { name: 'Ingeniería Informática' })
    fireEvent.click(sistemas)
    fireEvent.click(informatica)
    fireEvent.click(screen.getByRole('button', { name: 'Registrar Materia' }))

    expect(await screen.findByText(mensaje)).toBeInTheDocument()
    expect(crearMateria).toHaveBeenCalledWith({ sigla: 'ALG-102', nombre: 'Algoritmos Avanzados', idsCarrera: [1, 2] })
    expect(sigla).toHaveValue('ALG-102')
    expect(nombre).toHaveValue('Algoritmos Avanzados')
    expect(sistemas).toBeChecked()
    expect(informatica).toBeChecked()
    expect(onGuardada).not.toHaveBeenCalled()
  })
})
