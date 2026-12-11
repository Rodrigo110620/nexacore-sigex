import type { ReactNode } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import InformacionIngresoPage from '../pages/Control/InformacionIngresoPage'
import * as intentos from '../services/intentoIngresoService'
import * as controles from '../services/controlIngresoService'
import * as reportes from '../services/reporteQrDuplicadoConsultaService'
import { AuthContext, type AuthContextType } from '../context/authContextObjeto'

vi.mock('../components/layout/PanelLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ roles: ['CONTROL'] }) }))
vi.mock('../services/intentoIngresoService')
vi.mock('../services/controlIngresoService', () => ({ listarRegistrosControlExamen: vi.fn() }))
vi.mock('../services/reporteQrDuplicadoConsultaService', () => ({ listarReportesQrDuplicado: vi.fn(), obtenerFotoReporteQr: vi.fn().mockResolvedValue(null) }))
vi.mock('../services/examenService', () => ({ listarExamenes: vi.fn().mockResolvedValue([]) }))
vi.mock('../services/expulsionService', () => ({ listarExpulsionesExamen: vi.fn().mockResolvedValue([]) }))

describe('InformacionIngresoPage (ACCS-02 / ACCS-05)', () => {
  it('INCI-02 muestra el responsable y el motivo del ingreso manual en Excepciones', async () => {
    vi.mocked(intentos.listarIntentosIngreso).mockResolvedValue([])
    vi.mocked(controles.listarRegistrosControlExamen).mockResolvedValue([{
      idRegistro: 91, idEstudiante: 24, idExamen: 7, estudiante: 'Luis Flores', codigoSis: '202600002',
      resultado: 'AUTORIZADO', causa: null, observaciones: null, verificacionesAdicionales: [],
      incidencias: [{ tipo: 'OTRA_INCIDENCIA', descripcion: 'Documento deteriorado en el control' }],
      usuarioControl: 'Diego Control', fechaHora: '2026-10-24T13:30:00', tipoIngreso: 'MANUAL', justificacionManual: 'Celular apagado, no presenta QR',
    }])
    renderPage()
    await screen.findByText('1 ingreso autorizado')
    fireEvent.click(screen.getByRole('tab', { name: /Excepciones/ }))
    expect(screen.getByText('Luis Flores')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ver detalles' }))
    expect(screen.getByText(/Celular apagado, no presenta QR/)).toBeInTheDocument()
    expect(screen.getByText(/Documento deteriorado en el control/)).toBeInTheDocument()
    expect(screen.getAllByText(/Diego Control/).length).toBeGreaterThan(0)
  })
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(reportes.listarReportesQrDuplicado).mockResolvedValue([])
  })

  function renderPage() {
    return render(
      <MemoryRouter initialEntries={['/dashboard/control/7/informacion']}>
        <Routes>
          <Route path="/dashboard/control/:idExamen/informacion" element={<InformacionIngresoPage />} />
        </Routes>
      </MemoryRouter>,
    )
  }

  it('presenta contadores derivados y permite alternar entre intentos y autorizaciones reales', async () => {
    vi.mocked(intentos.listarIntentosIngreso).mockResolvedValue([{
      idIntento: 2, idExamen: 7, idEstudiante: 23, estudiante: 'Ana Pérez', codigoSis: '202600001',
      identificador: '202600001', motivo: 'Intentó ingresar a un examen ajeno', personalControl: 'Carla Control',
      fechaHora: '2026-10-08T14:00:00',
    }])
    vi.mocked(controles.listarRegistrosControlExamen).mockResolvedValue([{
      idRegistro: 91, idEstudiante: 24, idExamen: 7, estudiante: 'Luis Flores', codigoSis: '202600002',
      resultado: 'AUTORIZADO', causa: null, observaciones: null, verificacionesAdicionales: [],
      usuarioControl: 'Diego Control', fechaHora: '2026-10-08T13:30:00',
    }])

    renderPage()

    expect(await screen.findByRole('heading', { name: 'Información de ingreso tiempo real' })).toBeInTheDocument()
    expect(intentos.listarIntentosIngreso).toHaveBeenCalledWith(7)
    expect(controles.listarRegistrosControlExamen).toHaveBeenCalledWith(7)
    expect(screen.getByText('1 intento observado')).toBeInTheDocument()
    expect(screen.getByText('1 ingreso autorizado')).toBeInTheDocument()
    const navigation = screen.getByRole('navigation', { name: 'Navegación principal móvil' })
    expect(within(navigation).getByRole('link', { name: 'Inicio' })).toBeInTheDocument()
    expect(within(navigation).getByRole('link', { name: 'Control' })).toBeInTheDocument()
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual([
      expect.stringContaining('Ingresos Autorizados en Tiempo Real'),
      expect.stringContaining('Excepciones'),
      expect.stringContaining('Ingresos no autorizados'),
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Ver detalles' }))
    expect(screen.getByText('Tipo de ingreso:')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /Ingresos no autorizados/ }))
    const intentosList = await screen.findByRole('list', { name: 'Intentos no autorizados' })
    expect(within(intentosList).getByText('Ana Pérez')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ver detalles' }))
    expect(screen.getByText('Motivo:')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /Ingresos Autorizados en Tiempo Real/ }))
    expect(screen.getByRole('tab', { name: /Ingresos Autorizados en Tiempo Real/ })).toHaveAttribute('aria-selected', 'true')
    expect(within(await screen.findByRole('list', { name: 'Ingresos autorizados' })).getAllByText('Luis Flores').length).toBeGreaterThan(0)
  })

  it('muestra listas vacías y contadores cero a partir de respuestas vacías', async () => {
    vi.mocked(intentos.listarIntentosIngreso).mockResolvedValue([])
    vi.mocked(controles.listarRegistrosControlExamen).mockResolvedValue([])
    renderPage()

    expect(await screen.findByText('No hay ingresos autorizados registrados para este examen.')).toBeInTheDocument()
    expect(screen.getByText('0 intentos observados')).toBeInTheDocument()
    expect(screen.getByText('0 ingresos autorizados')).toBeInTheDocument()
  })

  it('muestra error y permite reintentar la consulta de las dos listas', async () => {
    vi.mocked(intentos.listarIntentosIngreso).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([])
    vi.mocked(controles.listarRegistrosControlExamen).mockResolvedValue([])
    renderPage()

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar la información de ingreso')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('No hay ingresos autorizados registrados para este examen.')).toBeInTheDocument()
    expect(intentos.listarIntentosIngreso).toHaveBeenCalledTimes(2)
  })
  it('los autorizados van de 10 en 10 y desde una notificación se abre la página del estudiante', async () => {
    vi.mocked(intentos.listarIntentosIngreso).mockResolvedValue([])
    vi.mocked(controles.listarRegistrosControlExamen).mockResolvedValue(Array.from({ length: 25 }, (_, n) => ({
      idRegistro: 100 + n, idEstudiante: 500 + n, idExamen: 7, estudiante: `Estudiante ${n + 1}`, codigoSis: String(202600100 + n),
      resultado: 'AUTORIZADO', causa: null, observaciones: null, verificacionesAdicionales: [],
      usuarioControl: 'Diego Control', fechaHora: '2026-10-08T13:30:00',
    })))
    const { unmount } = renderPage()
    await screen.findByText('Estudiante 1')
    expect(screen.queryByText('Estudiante 11')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Página anterior' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }))
    expect(screen.getByText('Estudiante 11')).toBeInTheDocument()
    unmount()

    // Desde una notificación del estudiante 23: abre la tercera página con su fila.
    render(
      <MemoryRouter initialEntries={['/dashboard/control/7/informacion?pestana=autorizados&estudiante=522']}>
        <Routes>
          <Route path="/dashboard/control/:idExamen/informacion" element={<InformacionIngresoPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByText('Estudiante 23')).toBeInTheDocument()
    expect(screen.queryByText('Estudiante 1')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Página siguiente' })).not.toBeInTheDocument()
  })
})

it.each([
  [true, '74839201', '74839201', 'CI', 'CI'],
  [false, null, 'No presentó carnet', 'CODIGO_SIS', 'código SIS'],
  [true, null, 'CI no registrado', undefined, 'QR'],
] as const)('el detalle presenta el documento y el método de identificación: %s / %s', async (presentoCarnet, ciPresentado, esperado, metodoIdentificacion, metodoVisible) => {
  vi.mocked(intentos.listarIntentosIngreso).mockResolvedValue([])
  vi.mocked(controles.listarRegistrosControlExamen).mockResolvedValue([])
  vi.mocked(reportes.listarReportesQrDuplicado).mockResolvedValue([{
    idReporte: 991, estudianteQr: 'Ana Prueba', codigoSisQr: '202104010', nombresPresentado: 'Persona Observada',
    ciPresentado, presentoCarnet, codigoSisPresentado: null, detalle: 'Documento presentado: Carnet de identidad.',
    personalControl: 'Carla Control', estado: 'PENDIENTE', fechaHora: '2026-10-29T10:00:00', metodoIdentificacion,
  }])
  render(<MemoryRouter initialEntries={['/dashboard/control/7/informacion']}><Routes><Route path="/dashboard/control/:idExamen/informacion" element={<InformacionIngresoPage />} /></Routes></MemoryRouter>)
  await screen.findByText('1 intento observado')
  fireEvent.click(screen.getByRole('tab', { name: /Ingresos no autorizados/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Ver detalles' }))
  const dialogo = await screen.findByRole('dialog', { name: 'Detalles de incidencia' })
  expect(within(dialogo).getAllByText(esperado).length).toBeGreaterThan(0)
  expect(within(dialogo).getByText('Identificación por').nextElementSibling).toHaveTextContent(metodoVisible)

})

it.each([
  ['DOCENTE', 'PENDIENTE', false, true],
  ['CONTROL', 'PENDIENTE', false, false],
  ['DOCENTE', 'PRUEBA', false, false],
  ['DOCENTE', 'PENDIENTE', true, false],
] as const)('expone el acceso a expulsión según rol y vigencia del reporte (%s, %s, %s)', async (rol, estado, qrVencido, mostrar) => {
  vi.mocked(intentos.listarIntentosIngreso).mockResolvedValue([])
  vi.mocked(controles.listarRegistrosControlExamen).mockResolvedValue([])
  vi.mocked(reportes.listarReportesQrDuplicado).mockResolvedValue([{
    idReporte: 20, idEstudianteQr: 45, estudianteQr: 'Titular de Prueba', codigoSisQr: '202104010',
    nombresPresentado: 'Otra Persona', ciPresentado: null, presentoCarnet: false, codigoSisPresentado: null,
    detalle: '', personalControl: 'Carla Control', estado, fechaHora: '2026-12-09T10:00:00', qrVencido,
  }])
  const auth: AuthContextType = {
    token: 'sesion', nombre: 'Usuario', roles: [rol], permisos: null, isAuthenticated: true, isAdmin: false,
    login: vi.fn(), logout: vi.fn(),
  }
  render(<AuthContext.Provider value={auth}>
    <MemoryRouter initialEntries={['/dashboard/control/7/informacion?pestana=intentos']}>
      <Routes><Route path="/dashboard/control/:idExamen/informacion" element={<InformacionIngresoPage />} /></Routes>
    </MemoryRouter>
  </AuthContext.Provider>)

  fireEvent.click(await screen.findByRole('button', { name: 'Ver detalles' }))
  const dialogo = screen.getByRole('dialog', { name: 'Detalles de incidencia' })
  const enlace = within(dialogo).queryByRole('link', { name: 'Ir a expulsar' })
  if (mostrar) expect(enlace).toHaveAttribute('href', '/dashboard/control/7?estudiante=45')
  else expect(enlace).not.toBeInTheDocument()
})
