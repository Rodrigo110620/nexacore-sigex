import type { ReactNode } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ReportesPage from '../pages/panel_admin/ReportesPage'
import { guardarArchivo, obtenerArchivo } from '../services/descargas'
import { listarExamenes, listarMisExamenes, type ExamenDto } from '../services/examenService'
import { reporteIntentos, type IntentoReporte } from '../services/intentoIngresoService'
import { descargarActaPDF } from '../services/asistenciaService'

vi.mock('../components/layout/PanelLayout', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }))
vi.mock('../components/navigation/MobileBottomNav', () => ({ default: () => null }))
vi.mock('../hooks/useEnVivo', () => ({ default: () => undefined }))
vi.mock('../services/examenService', () => ({ listarExamenes: vi.fn(), listarMisExamenes: vi.fn() }))
vi.mock('../services/asistenciaService', () => ({
  descargarActaPDF: vi.fn().mockResolvedValue('acta_examen_20.pdf'),
  mensajeDescarga: vi.fn().mockResolvedValue('Error de descarga'),
}))
const sesion = vi.hoisted(() => ({ roles: ['ADMIN'] as string[] }))
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ roles: sesion.roles, isAuthenticated: true, isAdmin: sesion.roles.includes('ADMIN') }),
}))
vi.mock('../services/intentoIngresoService', () => ({ reporteIntentos: vi.fn() }))
vi.mock('../services/descargas', async (original) => ({
  ...(await original<typeof import('../services/descargas')>()),
  obtenerArchivo: vi.fn(),
  guardarArchivo: vi.fn(),
}))
vi.mock('../services/controlIngresoService', () => ({ listarRegistrosControlExamen: vi.fn().mockResolvedValue([]) }))
vi.mock('../components/control/ExpulsionesReporte', () => ({ default: ({ idExamen, buscar }: { idExamen: number | null; buscar?: string }) => <p>Expulsiones del examen {idExamen ?? 'todos'}{buscar ? ` · ${buscar}` : ''}</p> }))
vi.mock('../components/control/ExcepcionesNoHabilitadoReporte', () => ({ default: ({ idExamen }: { idExamen: number | null }) => <p>Excepciones del examen {idExamen ?? 'todos'}</p> }))

const intento = (extra: Partial<IntentoReporte>): IntentoReporte => ({
  idIntento: 1, idExamen: 20, examen: 'Física I', fechaExamen: '2026-10-31', horaExamen: '08:30:00', idEstudiante: 10,
  estudiante: 'Zoe Quispe Luna', codigoSis: '201901234', identificador: '201901234', motivo: 'No está inscrito en la materia',
  tipo: 'NO_CORRESPONDE', personalControl: 'Luis Paz', fechaHora: '2026-10-31T08:47:10', ...extra,
})

describe('ReportesPage (DASH-06 / HU#7)', () => {
  beforeEach(() => {
    vi.mocked(listarExamenes).mockResolvedValue([
      { idExamen: 20, idParalelo: 1, asignatura: 'Física I', fecha: '2026-10-31', horaInicio: '08:30:00' },
      { idExamen: 21, idParalelo: 2, asignatura: 'Cálculo I', fecha: '2026-10-30', horaInicio: '10:00:00' },
    ] as ExamenDto[])
    vi.mocked(reporteIntentos).mockReset()
  })

  it('lista los intentos de todos los exámenes con estudiante, examen, hora, motivo y quién controló', async () => {
    vi.mocked(reporteIntentos).mockResolvedValue({ contenido: [
      intento({}),
      intento({ idIntento: 2, idExamen: 21, examen: 'Cálculo I', estudiante: null, identificador: '9999999', codigoSis: null,
        motivo: 'Ambiente incorrecto: se presentó en el aula 691B; aula asignada: 692F', tipo: 'AULA_INCORRECTA', fechaHora: '2026-10-30T10:02:33',
        etiqueta: 'Aula incorrecta: se presentó en 691B · su aula es 692F', detalle: null }),
      intento({ idIntento: 3, motivo: 'Intento ingresar no habilitado ### Motivo: Deuda en biblioteca | Acción tomada: Se retiró', tipo: 'NO_HABILITADO',
        etiqueta: 'No habilitado: Deuda en biblioteca', detalle: 'Acción tomada: Se retiró' }),
    ], pagina: 0, tamano: 10, totalRegistros: 3, totalPaginas: 1 })
    render(<MemoryRouter><ReportesPage /></MemoryRouter>)

    const reporte = await screen.findByRole('region', { name: 'Intentos de ingreso incorrectos' })
    const tabla = within(reporte).getByRole('table')
    expect(await within(tabla).findAllByText('Zoe Quispe Luna')).toHaveLength(2)
    expect(within(tabla).getAllByText('Física I · 31/10/2026 08:30').length).toBeGreaterThan(0)
    expect(within(tabla).getAllByText('31/10/2026 08:47:10').length).toBeGreaterThan(0)
    expect(within(tabla).getAllByText('Luis Paz')).toHaveLength(3)
    expect(within(tabla).getByText('No identificado (9999999)')).toBeInTheDocument()
    // BUG-G01: cada tipo con su insignia; el texto crudo «### Motivo» no se muestra.
    expect(within(tabla).getByText('Aula incorrecta: se presentó en 691B · su aula es 692F')).toBeInTheDocument()
    expect(within(tabla).getByText('No inscrito en la materia')).toBeInTheDocument()
    expect(within(tabla).getByText('No habilitado: Deuda en biblioteca')).toBeInTheDocument()
    expect(within(tabla).getByText('Acción tomada: Se retiró')).toBeInTheDocument()
    expect(tabla).not.toHaveTextContent('###')
    expect(within(reporte).getByText('3 intentos')).toBeInTheDocument()
    expect(reporteIntentos).toHaveBeenCalledWith(null, 0, 10, '')
  })

  it('pagina los intentos con la misma paginación que las demás tablas', async () => {
    vi.mocked(reporteIntentos).mockImplementation(async (_id, pagina = 0) => ({
      contenido: [intento({ idIntento: pagina + 1, estudiante: pagina === 0 ? 'Zoe Quispe Luna' : 'Ana Rojas' })],
      pagina, tamano: 10, totalRegistros: 45, totalPaginas: 5,
    }))
    render(<MemoryRouter><ReportesPage /></MemoryRouter>)

    const paginacion = await screen.findByRole('navigation', { name: 'Paginación de intentos' })
    expect(within(paginacion).getByText(/Mostrando/)).toHaveTextContent('Mostrando 1–10 de 45 intentos')
    fireEvent.click(within(paginacion).getByRole('button', { name: 'Ir a la página 2' }))
    expect(await screen.findAllByText('Ana Rojas')).not.toHaveLength(0)
    expect(reporteIntentos).toHaveBeenLastCalledWith(null, 1, 10, '')
    expect(screen.getByRole('navigation', { name: 'Paginación de intentos' })).toHaveTextContent('Mostrando 11–20 de 45 intentos')
  })

  it('el filtro por examen pide solo los intentos de ese examen', async () => {
    vi.mocked(reporteIntentos).mockResolvedValue({ contenido: [], pagina: 0, tamano: 10, totalRegistros: 0, totalPaginas: 0 })
    render(<MemoryRouter><ReportesPage /></MemoryRouter>)
    await screen.findByRole('option', { name: 'Física I · 31/10/2026 · 08:30' })
    fireEvent.change(screen.getByLabelText('Examen'), { target: { value: '20' } })
    expect(await screen.findByText('No hubo intentos incorrectos en este examen.')).toBeInTheDocument()
    // La última llamada puede ser la del resumen (con «desde»): basta con que se pidió la lista de ese examen.
    expect(reporteIntentos).toHaveBeenCalledWith(20, 0, 10, '')
  })

  it('abre la pestaña y el periodo que pide el enlace (desde el inicio)', async () => {
    vi.mocked(reporteIntentos).mockResolvedValue({ contenido: [], pagina: 0, tamano: 10, totalRegistros: 0, totalPaginas: 0 })
    render(<MemoryRouter initialEntries={['/dashboard/reportes?pestana=expulsiones&periodo=hoy']}><ReportesPage /></MemoryRouter>)
    expect(screen.getByText('Expulsiones del examen todos')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Hoy' })).toHaveAttribute('aria-checked', 'true')
  })

  it('las expulsiones y excepciones se ven de todos los exámenes o de uno (BUG-G02, G03)', async () => {
    vi.mocked(reporteIntentos).mockResolvedValue({ contenido: [], pagina: 0, tamano: 10, totalRegistros: 0, totalPaginas: 0 })
    render(<MemoryRouter><ReportesPage /></MemoryRouter>)
    fireEvent.click(screen.getByRole('radio', { name: /^Expulsiones/ }))
    expect(screen.getByText('Expulsiones del examen todos')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /^Excepciones/ }))
    expect(screen.getByText('Excepciones del examen todos')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /^Expulsiones/ }))
    await screen.findByRole('option', { name: 'Cálculo I · 30/10/2026 · 10:00' })
    fireEvent.change(screen.getByLabelText('Examen'), { target: { value: '21' } })
    expect(screen.getByText('Expulsiones del examen 21')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /^Excepciones/ }))
    expect(screen.getByText('Excepciones del examen 21')).toBeInTheDocument()
  })

  it('el buscador filtra por estudiante o código SIS en todas las pestañas (BUG-G04)', async () => {
    vi.mocked(reporteIntentos).mockResolvedValue({ contenido: [], pagina: 0, tamano: 10, totalRegistros: 0, totalPaginas: 0 })
    render(<MemoryRouter><ReportesPage /></MemoryRouter>)
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar estudiante o código SIS' }), { target: { value: '2019' } })
    await waitFor(() => expect(reporteIntentos).toHaveBeenLastCalledWith(null, 0, 10, '2019'))
    fireEvent.click(screen.getByRole('radio', { name: /^Expulsiones/ }))
    expect(screen.getByText('Expulsiones del examen todos · 2019')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Borrar la búsqueda' }))
    expect(screen.getByText('Expulsiones del examen todos')).toBeInTheDocument()
  })

  // V53: el DOCENTE y el CONTROL ven solo sus exámenes (los suyos o donde están asignados).
  it('el docente y el control eligen solo entre sus exámenes', async () => {
    sesion.roles = ['CONTROL']
    try {
      vi.mocked(listarExamenes).mockClear()
      vi.mocked(listarMisExamenes).mockResolvedValue([])
      vi.mocked(reporteIntentos).mockResolvedValue({ contenido: [], pagina: 0, tamano: 10, totalRegistros: 0, totalPaginas: 0 })
      render(<MemoryRouter><ReportesPage /></MemoryRouter>)
      expect(await screen.findByText(/Aún no tienes exámenes: aquí aparecen los tuyos/)).toBeInTheDocument()
      expect(screen.getByRole('option', { name: 'Todos mis exámenes' })).toBeInTheDocument()
      expect(listarMisExamenes).toHaveBeenCalled()
      expect(listarExamenes).not.toHaveBeenCalled()
    } finally {
      sesion.roles = ['ADMIN']
    }
  })

  // HU#4 / HU#6: solo el ADMIN ve el botón Descargar PDF
  it('el ADMIN ve el botón Descargar PDF', async () => {
    vi.mocked(listarExamenes).mockResolvedValue([
      { idExamen: 20, idParalelo: 1, asignatura: 'Física I', fecha: '2026-10-01', horaInicio: '10:00:00', estado: 'en_curso' },
    ] as ExamenDto[])
    vi.mocked(reporteIntentos).mockResolvedValue({ contenido: [], pagina: 0, tamano: 10, totalRegistros: 0, totalPaginas: 0 })
    vi.mocked(descargarActaPDF).mockResolvedValue('acta_examen_20.pdf')
    render(<MemoryRouter><ReportesPage /></MemoryRouter>)
    await screen.findByRole('option', { name: 'Física I · 01/10/2026 · 10:00' })
    fireEvent.change(screen.getByLabelText('Examen'), { target: { value: '20' } })
    expect(screen.getByRole('button', { name: 'Acta (PDF)' })).toBeInTheDocument()
  })

  it('el CONTROL no ve el botón Descargar PDF', async () => {
    sesion.roles = ['CONTROL']
    try {
      vi.mocked(listarMisExamenes).mockResolvedValue([
        { idExamen: 20, idParalelo: 1, asignatura: 'Física I', fecha: '2026-10-01', horaInicio: '10:00:00', estado: 'en_curso' },
      ] as ExamenDto[])
      vi.mocked(reporteIntentos).mockResolvedValue({ contenido: [], pagina: 0, tamano: 10, totalRegistros: 0, totalPaginas: 0 })
      vi.mocked(descargarActaPDF).mockResolvedValue('acta_examen_20.pdf')
      render(<MemoryRouter><ReportesPage /></MemoryRouter>)
      await screen.findByRole('option', { name: 'Física I · 01/10/2026 · 10:00' })
      fireEvent.change(screen.getByLabelText('Examen'), { target: { value: '20' } })
      expect(screen.queryByRole('button', { name: 'Acta (PDF)' })).not.toBeInTheDocument()
    } finally {
      sesion.roles = ['ADMIN']
    }
  })

  it('al hacer clic en Descargar PDF se llama al servicio de descarga', async () => {
    vi.mocked(listarExamenes).mockResolvedValue([
      { idExamen: 20, idParalelo: 1, asignatura: 'Física I', fecha: '2026-10-01', horaInicio: '10:00:00', estado: 'en_curso' },
    ] as ExamenDto[])
    vi.mocked(reporteIntentos).mockResolvedValue({ contenido: [], pagina: 0, tamano: 10, totalRegistros: 0, totalPaginas: 0 })
    vi.mocked(obtenerArchivo).mockResolvedValue({ blob: new Blob(['%PDF-1.5']), nombre: 'acta_Fisica-I_G1_2026-10-01.pdf' })
    URL.createObjectURL = vi.fn(() => 'blob:acta')
    URL.revokeObjectURL = vi.fn()
    render(<MemoryRouter><ReportesPage /></MemoryRouter>)
    await screen.findByRole('option', { name: 'Física I · 01/10/2026 · 10:00' })
    fireEvent.change(screen.getByLabelText('Examen'), { target: { value: '20' } })
    fireEvent.click(screen.getByRole('button', { name: 'Acta (PDF)' }))
    // Antes de descargar se ve la vista previa del acta; «Descargar PDF» en ella guarda el archivo.
    const previa = await screen.findByRole('dialog', { name: /Vista previa · Acta y asistencia del examen/ })
    expect(obtenerArchivo).toHaveBeenCalledWith('/reportes/examenes/20/acta.pdf', undefined, 'acta_examen_20.pdf')
    // El PDF se dibuja con pdf.js (se ve también en navegadores sin visor de PDF propio).
    expect(await within(previa).findByTestId('visor-pdf')).toBeInTheDocument()
    fireEvent.click(within(previa).getByRole('button', { name: 'Descargar PDF' }))
    expect(guardarArchivo).toHaveBeenCalledWith(expect.objectContaining({ nombre: 'acta_Fisica-I_G1_2026-10-01.pdf' }))
  })
})
