import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import ImportarMateriasModal from '../components/configuracion/ImportarMateriasModal'
import { obtenerArchivo } from '../services/descargas'
import { importarMaterias } from '../services/materiaCarreraService'

vi.mock('../services/materiaCarreraService', () => ({ importarMaterias: vi.fn() }))
vi.mock('../services/descargas', () => ({ obtenerArchivo: vi.fn(), guardarArchivo: vi.fn() }))

it('descarga la plantilla vacía y el catálogo desde sus rutas respectivas', async () => {
  render(<ImportarMateriasModal onClose={vi.fn()} onImportado={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Plantilla Excel' }))
  expect(obtenerArchivo).toHaveBeenCalledWith('/materias/plantilla.xlsx', undefined, 'plantilla_materias.xlsx')
  const catalogo = screen.getByRole('button', { name: 'Catálogo CSV' })
  await waitFor(() => expect(catalogo).toBeEnabled())
  fireEvent.click(catalogo)
  expect(obtenerArchivo).toHaveBeenCalledWith('/materias/catalogo.csv', undefined, 'catalogo_materias.csv')
  await waitFor(() => expect(catalogo).toBeEnabled())
})

it('muestra el error de nombre por fila junto con las filas que se importaron', async () => {
  const mensaje = 'Fila 2: Ya existe una materia con el nombre «Cálculo I». Edite la materia existente para asociarla a otras carreras.'
  vi.mocked(importarMaterias).mockResolvedValueOnce({ creadas: 1, actualizadas: [], sinCambios: [], errores: [mensaje] })
  const onImportado = vi.fn()
  render(<ImportarMateriasModal onClose={vi.fn()} onImportado={onImportado} />)
  const archivo = new File(['sigla;nombre\nMAT-101;Cálculo I'], 'materias.csv', { type: 'text/csv' })
  fireEvent.change(screen.getByLabelText(/Elegir archivo CSV o Excel/), { target: { files: [archivo] } })
  fireEvent.click(screen.getByRole('button', { name: 'Importar' }))

  expect(await screen.findByText(mensaje)).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent(/1\s*creadas/)
  expect(importarMaterias).toHaveBeenCalledWith(archivo)
  expect(onImportado).toHaveBeenCalledOnce()
})
