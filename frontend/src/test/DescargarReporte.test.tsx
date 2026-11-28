import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DescargarReporte from '../components/reportes/DescargarReporte'
import { archivoDelReporte, csvDelReporte, tablasDelReporte } from '../services/exportarReporteService'
import { guardarArchivo } from '../services/descargas'

vi.mock('../services/exportarReporteService', () => ({
  tablasDelReporte: vi.fn(), archivoDelReporte: vi.fn(), csvDelReporte: vi.fn(), tituloReporte: (p: string) => p,
}))
vi.mock('../services/descargas', async (original) => ({ ...(await original<typeof import('../services/descargas')>()), guardarArchivo: vi.fn() }))
// El visor de PDF (pdf.js) no corre en jsdom: basta con saber que se muestra.
vi.mock('../components/ui/VisorPdf', () => ({ default: () => <div>Vista del PDF</div> }))

const filtros = { idExamen: 9, examen: 'Cálculo II · G1', periodo: 'Este mes', buscar: 'Ana', nombresExamen: new Map<number, string>() }
const tablas = [{ titulo: 'Expulsiones', columnas: ['Estudiante'], filas: [['Ana Paz']] }]

describe('Descargar reporte', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    URL.createObjectURL = vi.fn(() => 'blob:previa')
    URL.revokeObjectURL = vi.fn()
    vi.mocked(tablasDelReporte).mockResolvedValue(tablas)
    vi.mocked(archivoDelReporte).mockImplementation(async (_t, formato) => ({ blob: new Blob(['x']), nombre: `reporte.${formato}` }))
    // jsdom no implementa Blob.text(); el navegador sí.
    vi.mocked(csvDelReporte).mockReturnValue({ blob: { text: async () => '"Estudiante"\n"Ana Paz"' } as unknown as Blob, nombre: 'reporte.csv' })
  })

  it('el PDF se ve antes de descargarlo, con los filtros de la pantalla', async () => {
    render(<DescargarReporte pestana="expulsiones" filtros={filtros} onError={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /Descargar/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: /PDF/ }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(await screen.findByText('Vista del PDF')).toBeInTheDocument()
    expect(tablasDelReporte).toHaveBeenCalledWith(['expulsiones'], filtros)
    // La vista previa se pide marcada (no queda en el historial); al descargar se pide sin la marca y sí queda.
    expect(archivoDelReporte).toHaveBeenCalledWith(tablas, 'pdf', filtros, undefined, true)
    expect(guardarArchivo).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Descargar PDF/ }))
    await waitFor(() => expect(guardarArchivo).toHaveBeenCalledWith(expect.objectContaining({ nombre: 'reporte.pdf' })))
    expect(archivoDelReporte).toHaveBeenLastCalledWith(tablas, 'pdf', filtros, undefined)
  })

  it('el Excel muestra sus primeras filas y se puede cambiar de formato sin volver a pedir los datos', async () => {
    render(<DescargarReporte pestana="expulsiones" filtros={filtros} onError={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /Descargar/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Excel/ }))
    expect(await screen.findByText('Ana Paz')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /PDF/ }))
    expect(await screen.findByText('Vista del PDF')).toBeInTheDocument()
    expect(tablasDelReporte).toHaveBeenCalledTimes(1)
  })

  it('si falla, avisa sin perder la pantalla', async () => {
    vi.mocked(archivoDelReporte).mockRejectedValue(new Error('sin red'))
    const onError = vi.fn()
    render(<DescargarReporte pestana="intentos" filtros={filtros} onError={onError} />)
    fireEvent.click(screen.getByRole('button', { name: /Descargar/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: /PDF/ }))
    await waitFor(() => expect(onError).toHaveBeenCalledWith(expect.stringContaining('No se pudo descargar')))
    expect(await screen.findByText(/No se pudo preparar el reporte/)).toBeInTheDocument()
  })

  it('con varios tipos en el grupo, previsualiza todo el grupo junto', async () => {
    const grupo = { texto: 'Incidencias', pestanas: ['intentos', 'expulsiones'] as ('intentos' | 'expulsiones')[] }
    render(<DescargarReporte pestana="intentos" filtros={filtros} onError={vi.fn()} grupo={grupo} />)
    fireEvent.click(screen.getByRole('button', { name: /Descargar/ }))
    expect(screen.getAllByRole('menuitem')).toHaveLength(2)
    fireEvent.click(screen.getByRole('checkbox', { name: /Incluir todo «Incidencias»/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: /PDF/ }))
    await waitFor(() => expect(archivoDelReporte).toHaveBeenCalledWith(tablas, 'pdf', filtros, 'Incidencias', true))
    expect(tablasDelReporte).toHaveBeenCalledWith(['intentos', 'expulsiones'], filtros)
    expect(screen.getByRole('dialog')).toHaveTextContent('Reporte: Incidencias')
  })
})
