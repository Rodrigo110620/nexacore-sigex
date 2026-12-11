import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../context/AuthContext'
import IdentificacionPage from '../pages/Control/IdentificacionPage'
import { identificarEstudiante, identificarQr } from '../services/identificacionService'
import { MENSAJE_SIN_CAMARA, MENSAJE_SIN_HTTPS, MENSAJE_SIN_PERMISO } from '../hooks/useEscanerQr'
import { extraerCodigoSis } from '../utils/extraerCodigoSis'
import { SIN_CONEXION_QR_DESCONOCIDO, SIN_CONEXION_QR_TEMPORAL } from '../hooks/useIdentificacion'
import { guardarEstudianteControl, guardarExamenSinConexion, guardarQrsSinConexion } from '../services/controlOfflineService'
import { sha256Hex } from '../utils/sha256'

const qr = vi.hoisted(() => ({
  hasCamera: vi.fn(),
  start: vi.fn(),
  stop: vi.fn(),
  destroy: vi.fn(),
  leer: (_resultado: { data: string }) => {},
}))

vi.mock('qr-scanner', () => ({
  default: class {
    static hasCamera = qr.hasCamera
    start = qr.start
    stop = qr.stop
    destroy = qr.destroy
    constructor(_video: HTMLVideoElement, leer: (resultado: { data: string }) => void) {
      qr.leer = leer
    }
  },
}))
vi.mock('../services/identificacionService')
vi.mock('../services/examenService', () => ({ listarExamenes: vi.fn().mockResolvedValue([]) }))

const ID_EXAMEN_QR = 7

function renderPage() {
  const view = render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/dashboard/control/7/identificar']}>
        <Routes>
          <Route path="/dashboard/control/:idExamen/identificar" element={<IdentificacionPage />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'QR' }))
  return view
}

const permitirCamara = (seguro: boolean) => {
  Object.defineProperty(window, 'isSecureContext', { value: seguro, configurable: true })
  Object.defineProperty(navigator, 'mediaDevices', { value: seguro ? {} : undefined, configurable: true })
}

describe('Identificación por QR', () => {
  let conexion: { mockRestore: () => void } | undefined
  afterEach(() => { conexion?.mockRestore(); conexion = undefined })
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.setItem('token', 'token-control')
    localStorage.setItem('roles', JSON.stringify(['CONTROL']))
    permitirCamara(true)
    qr.hasCamera.mockResolvedValue(true)
    qr.start.mockResolvedValue(undefined)
    vi.mocked(identificarEstudiante).mockResolvedValue({
      idEstudiante: 23,
      nombre: 'María José',
      apellidos: 'González Flores',
      codigoSis: '202104010',
      ci: '7489210',
      carrera: null,
      fotoUrl: null,
      estado: 'HABILITADO',
    })
    vi.mocked(identificarQr).mockResolvedValue({
      idEstudiante: 23, nombre: 'María José', apellidos: 'González Flores', codigoSis: '202104010',
      ci: '7489210', carrera: null, fotoUrl: null, estado: 'HABILITADO',
    })
  })

  it('«Escanear QR» del inicio (?modo=qr) abre directo la cámara, sin tocar la pestaña QR', async () => {
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/dashboard/control/7/identificar?modo=qr']}>
          <Routes>
            <Route path="/dashboard/control/:idExamen/identificar" element={<IdentificacionPage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    )
    expect(await screen.findByText('Apunta la cámara y alinea el código dentro del recuadro.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'QR' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('con el QR habilitado, muestra el marco de lectura y al leerlo detiene la cámara', async () => {
    renderPage()
    await screen.findByText('Apunta la cámara y alinea el código dentro del recuadro.')
    expect(document.querySelector('.qr-scan-beam')).toBeInTheDocument()
    expect(screen.getByText('Cámara activa')).toBeInTheDocument()

    act(() => qr.leer({ data: 'SIGEX1.202104010.credencialSeguraDeEjemplo_12345678901234567890' }))

    expect(qr.stop).toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Verificando identidad y autorización…')
    expect(await screen.findByText('María José González Flores')).toBeInTheDocument()
    expect(identificarQr).toHaveBeenCalledWith(7, 'SIGEX1.202104010.credencialSeguraDeEjemplo_12345678901234567890')
  })

  it('apaga la cámara al cambiar de mecanismo', async () => {
    renderPage()
    await screen.findByText('Apunta la cámara y alinea el código dentro del recuadro.')

    fireEvent.click(screen.getByRole('button', { name: 'Cód. Univ' }))

    expect(qr.destroy).toHaveBeenCalled()
    expect(screen.getByLabelText('Ingresa el Código Universitario:')).toBeInTheDocument()
  })

  it.each(['SIGEX2.qr-del-correo', 'SIGEX3.qr-vigente'])(
    'al reescanear %s muestra al titular y abre el reporte directamente',
    async (contenido) => {
      vi.mocked(identificarQr).mockResolvedValueOnce({
        idEstudiante: 23, nombre: 'María José', apellidos: 'González Flores', codigoSis: '202104010',
        ci: '7489210', carrera: null, fotoUrl: null, estado: 'HABILITADO', ingresoRegistrado: true,
      })
      renderPage()
      await screen.findByText('Apunta la cámara y alinea el código dentro del recuadro.')

      act(() => qr.leer({ data: contenido }))

      const reportar = await screen.findByRole('button', { name: 'Reportar incidencia' })
      expect(screen.getByText(/Este QR pertenece a/)).toHaveTextContent('Este QR pertenece a María José González Flores.')
      expect(screen.getByText(/Su ingreso a este examen ya está registrado/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Ver ingreso registrado' })).toBeEnabled()
      fireEvent.click(reportar)
      expect(screen.getByRole('dialog', { name: 'Reportar incidencia' })).toHaveTextContent('Titular del QR María José González Flores')
      expect(identificarEstudiante).not.toHaveBeenCalled()

      fireEvent.click(screen.getByRole('button', { name: 'Cerrar formulario' }))
      await screen.findByText('Apunta la cámara y alinea el código dentro del recuadro.')
      expect(screen.queryByRole('button', { name: 'Reportar incidencia' })).not.toBeInTheDocument()
    },
  )

  it('bloquea el ingreso con un QR vencido y abre el reporte para el titular', async () => {
    const contenido = 'SIGEX3.credencial-vencida-de-prueba'
    vi.mocked(identificarQr).mockResolvedValueOnce({
      idEstudiante: 23, nombre: 'María José', apellidos: 'González Flores', codigoSis: '202104010',
      ci: '7489210', carrera: null, fotoUrl: null, estado: 'HABILITADO', qrVencido: true, ingresoRegistrado: false,
    })
    renderPage()
    await screen.findByText('Apunta la cámara y alinea el código dentro del recuadro.')
    act(() => qr.leer({ data: contenido }))

    expect(await screen.findByText('Código QR vencido')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Reportar incidencia' }))
    expect(screen.getByRole('dialog', { name: 'Reportar incidencia' })).toHaveTextContent('Titular del QR María José González Flores')
    expect(screen.queryByText(contenido)).not.toBeInTheDocument()
  })

  it('permite volver a escanear un segundo QR válido tras verificar el primero', async () => {
    renderPage()
    await screen.findByText('Apunta la cámara y alinea el código dentro del recuadro.')

    act(() => qr.leer({ data: 'SIGEX1.202104010.credencialSeguraDeEjemplo_12345678901234567890' }))
    await screen.findByRole('button', { name: 'Volver a escanear' }, { timeout: 2000 })
    fireEvent.click(screen.getByRole('button', { name: 'Volver a escanear' }))
    await screen.findByText('Apunta la cámara y alinea el código dentro del recuadro.')

    act(() => qr.leer({ data: 'SIGEX1.202104010.credencialSeguraDeEjemplo_98765432109876543210' }))

    expect(await screen.findByText('María José González Flores')).toBeInTheDocument()
    expect(identificarQr).toHaveBeenLastCalledWith(7, 'SIGEX1.202104010.credencialSeguraDeEjemplo_98765432109876543210')
    expect(identificarQr).toHaveBeenCalledTimes(2)
  })

  it('oculta la credencial y muestra un modal al escanear un QR inválido', async () => {
    vi.mocked(identificarQr).mockRejectedValue({ isAxiosError: true, response: { status: 400, data: { mensaje: 'El código QR es inválido o fue alterado' } } })
    renderPage()
    await screen.findByText('Apunta la cámara y alinea el código dentro del recuadro.')

    act(() => qr.leer({ data: 'SIGEX1.202104010.credencial-alterada' }))

    expect(screen.getByRole('status')).toHaveTextContent('Verificando identidad y autorización…')
    expect(screen.queryByRole('dialog', { name: 'Código QR no válido' })).not.toBeInTheDocument()
    expect(await screen.findByRole('dialog', { name: 'Código QR no válido' }, { timeout: 2000 })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText('Resultado')).not.toBeInTheDocument()
    expect(screen.queryByText(/credencial-alterada/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Escanear otro código' }))
    expect(screen.queryByRole('dialog', { name: 'Código QR no válido' })).not.toBeInTheDocument()
    await screen.findByText('Apunta la cámara y alinea el código dentro del recuadro.')
    expect(qr.start).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['red', { isAxiosError: true, code: 'ERR_NETWORK' }, SIN_CONEXION_QR_DESCONOCIDO],
    ['HTTP 500', { isAxiosError: true, response: { status: 500, data: { mensaje: 'SIGEX2.credencial-privada-de-prueba' } } }, 'No se pudo consultar al estudiante. Intenta de nuevo.'],
  ])('muestra el error de %s y permite reescanear sin revelar credenciales', async (_caso, error, mensaje) => {
    vi.mocked(identificarQr).mockRejectedValueOnce(error)
    renderPage()
    await screen.findByText('Apunta la cámara y alinea el código dentro del recuadro.')
    act(() => qr.leer({ data: 'SIGEX2.credencial-privada-de-prueba' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(mensaje)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText(/credencial-privada-de-prueba/)).not.toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Volver a escanear' }, { timeout: 2000 }))
    await screen.findByText('Apunta la cámara y alinea el código dentro del recuadro.')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    act(() => qr.leer({ data: 'SIGEX2.otro-qr-de-prueba' }))
    expect(await screen.findByText('María José González Flores')).toBeInTheDocument()
    expect(qr.start).toHaveBeenCalledTimes(2)
  })

  it('muestra el error sin conexión antes de llamar al servidor', async () => {
    renderPage()
    await screen.findByText('Apunta la cámara y alinea el código dentro del recuadro.')
    conexion = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    act(() => qr.leer({ data: 'SIGEX2.credencial-privada-de-prueba' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(SIN_CONEXION_QR_DESCONOCIDO)
    expect(identificarQr).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('sin conexión explica que el QR temporal del panel necesita servidor', async () => {
    renderPage()
    await screen.findByText('Apunta la cámara y alinea el código dentro del recuadro.')
    conexion = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    act(() => qr.leer({ data: 'SIGEX3.qr-temporal-de-prueba' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(SIN_CONEXION_QR_TEMPORAL)
    expect(identificarQr).not.toHaveBeenCalled()
  })

  it('sin conexión reconoce el QR fijo del correo con lo preparado en el dispositivo', async () => {
    const contenido = 'SIGEX2.qr-fijo-del-correo-de-prueba'
    guardarExamenSinConexion(ID_EXAMEN_QR, { estudiantes: [{ idEstudiante: 77, nombre: 'Rosa', apellidos: 'Mamani Quispe',
      codigoSis: '202600077', ci: '7000077', carrera: null, estado: 'HABILITADO', motivoInhabilitacion: null, ingresado: false }],
      ingresos: [], resumen: null, guardadoEn: 1 })
    guardarEstudianteControl(ID_EXAMEN_QR, { idEstudiante: 77, nombre: 'Rosa', apellidos: 'Mamani Quispe', codigoSis: '202600077',
      ci: '7000077', carrera: null, fotoUrl: null, estado: 'HABILITADO', motivoInhabilitacion: null })
    guardarQrsSinConexion(ID_EXAMEN_QR, [{ idEstudiante: 77, hash: await sha256Hex(contenido) }])
    renderPage()
    await screen.findByText('Apunta la cámara y alinea el código dentro del recuadro.')
    conexion = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    act(() => qr.leer({ data: contenido }))
    expect(await screen.findByText('Rosa Mamani Quispe')).toBeInTheDocument()
    expect(identificarQr).not.toHaveBeenCalled()
  })

  it('libera la cámara al salir de la página', async () => {
    const view = renderPage()
    await screen.findByText('Apunta la cámara y alinea el código dentro del recuadro.')
    view.unmount()
    expect(qr.destroy).toHaveBeenCalledTimes(1)
  })

  it('no abre un modal tardío si se abandona QR durante la verificación', async () => {
    vi.mocked(identificarQr).mockRejectedValueOnce({ isAxiosError: true, response: { status: 400 } })
    renderPage()
    await screen.findByText('Apunta la cámara y alinea el código dentro del recuadro.')
    await act(async () => qr.leer({ data: 'SIGEX2.credencial-privada-de-prueba' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cód. Univ' }))
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1300)) })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Ingresa el Código Universitario:')).toBeInTheDocument()
    expect(qr.destroy).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['se niega el permiso', () => qr.start.mockRejectedValue('Camera not found.'), MENSAJE_SIN_PERMISO],
    ['no hay cámara', () => qr.hasCamera.mockResolvedValue(false), MENSAJE_SIN_CAMARA],
    ['no hay HTTPS', () => permitirCamara(false), MENSAJE_SIN_HTTPS],
  ])('muestra un mensaje claro si %s', async (_caso, provocarError, mensaje) => {
    provocarError()
    renderPage()

    expect(await screen.findByRole('alert')).toHaveTextContent(mensaje)
    expect(screen.getByRole('button', { name: 'Volver a escanear' })).toBeInTheDocument()
  })

  it('extrae el código SIS de un JSON, de una URL o del texto tal cual', () => {
    expect(extraerCodigoSis('{"codigo_sis": 201904725}')).toBe('201904725')
    expect(extraerCodigoSis('https://sigex.umss.edu.bo/qr?codigoSis=201904725')).toBe('201904725')
    expect(extraerCodigoSis('https://sigex.umss.edu.bo/estudiantes/201904725')).toBe('201904725')
    expect(extraerCodigoSis('  201904725 ')).toBe('201904725')
  })
})
