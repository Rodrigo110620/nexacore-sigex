import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ExcepcionesNoHabilitadoReporte from '../components/control/ExcepcionesNoHabilitadoReporte'
import * as servicio from '../services/excepcionNoHabilitadoService'
import { AuthContext, type AuthContextType } from '../context/authContextObjeto'

vi.mock('../services/excepcionNoHabilitadoService', async (importOriginal) => ({
  ...await importOriginal<typeof servicio>(),
  listarExcepcionesNoHabilitado: vi.fn(),
  habilitarPorExcepcion: vi.fn(),
}))

describe('reporte de excepciones de no habilitados (INCI-04)', () => {
  beforeEach(() => { vi.mocked(servicio.listarExcepcionesNoHabilitado).mockReset() })

  it('permite al docente confirmar la solicitud desde el reporte y muestra el resultado', async () => {
    const solicitud = {
      idExcepcion: 1, idEstudiante: 10, estudiante: 'Carla Prueba', codigoSis: '202000093',
      motivoInhabilitacion: 'Pendiente', accionTomada: servicio.SOLICITUD_HABILITACION,
      observaciones: null, ambiente: null, registradoPor: 'Luis Paz', fechaHora: '2026-12-09T10:05:00',
    }
    const docente: AuthContextType = {
      token: 'docente', nombre: 'Docente', roles: ['DOCENTE'], permisos: null,
      isAuthenticated: true, isAdmin: false, login: vi.fn(), logout: vi.fn(),
    }
    vi.mocked(servicio.listarExcepcionesNoHabilitado)
      .mockResolvedValueOnce([solicitud])
      .mockResolvedValue([{ ...solicitud, habilitadaEn: '2026-12-09T10:06:00' }])
    vi.mocked(servicio.habilitarPorExcepcion).mockResolvedValue(undefined)
    render(<AuthContext.Provider value={docente}><ExcepcionesNoHabilitadoReporte idExamen={20} /></AuthContext.Provider>)

    expect(await screen.findByText('Solicitud de habilitación pendiente')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Habilitar estudiante' }))
    expect(servicio.habilitarPorExcepcion).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar habilitación' }))
    expect(await screen.findByText('Habilitación excepcional aprobada')).toBeInTheDocument()
    expect(servicio.habilitarPorExcepcion).toHaveBeenCalledWith(20, 1)
  })

  it('muestra cada excepción con su motivo, acción, aula, responsable y hora', async () => {
    vi.mocked(servicio.listarExcepcionesNoHabilitado).mockResolvedValue([{
      idExcepcion: 1, idEstudiante: 10, estudiante: 'Carla Prueba', codigoSis: '202000093',
      motivoInhabilitacion: 'Deuda en biblioteca', accionTomada: 'Se le indicó acudir a administración',
      observaciones: 'Insistió en ingresar', ambiente: 'Aula 691A', registradoPor: 'Luis Paz', fechaHora: '2026-10-27T08:05:00',
    }])
    render(<ExcepcionesNoHabilitadoReporte idExamen={20} />)

    const reporte = await screen.findByRole('region', { name: 'Excepciones de no habilitados' })
    expect(await within(reporte).findByText('Carla Prueba · SIS 202000093')).toBeInTheDocument()
    expect(within(reporte).getByText('Deuda en biblioteca')).toBeInTheDocument()
    expect(within(reporte).getByText('Se le indicó acudir a administración')).toBeInTheDocument()
    expect(within(reporte).getByText('Aula 691A')).toBeInTheDocument()
    expect(within(reporte).getByText('Luis Paz')).toBeInTheDocument()
    expect(within(reporte).getByText('27/10/2026 08:05')).toBeInTheDocument()
    expect(servicio.listarExcepcionesNoHabilitado).toHaveBeenCalledWith(20)
  })

  it('pagina las excepciones de 10 en 10', async () => {
    vi.mocked(servicio.listarExcepcionesNoHabilitado).mockResolvedValue(Array.from({ length: 12 }, (_, i) => ({
      idExcepcion: i + 1, idEstudiante: i + 1, estudiante: `Estudiante ${i + 1}`, codigoSis: null,
      motivoInhabilitacion: 'Deuda', accionTomada: 'Se le indicó acudir a administración',
      observaciones: null, ambiente: null, registradoPor: 'Luis Paz', fechaHora: '2026-10-27T08:05:00',
    })))
    render(<ExcepcionesNoHabilitadoReporte idExamen={20} />)

    expect(await screen.findByText('Estudiante 10')).toBeInTheDocument()
    expect(screen.queryByText('Estudiante 11')).not.toBeInTheDocument()
    const paginacion = screen.getByRole('navigation', { name: 'Paginación de excepciones' })
    expect(paginacion).toHaveTextContent('Mostrando 1–10 de 12 excepciones')
    fireEvent.click(within(paginacion).getByRole('button', { name: 'Página siguiente' }))
    expect(screen.getByText('Estudiante 11')).toBeInTheDocument()
    expect(screen.queryByText('Estudiante 1')).not.toBeInTheDocument()
  })

  it('sin excepciones lo indica', async () => {
    vi.mocked(servicio.listarExcepcionesNoHabilitado).mockResolvedValue([])
    render(<ExcepcionesNoHabilitadoReporte idExamen={20} />)
    expect(await screen.findByText('No hay excepciones de no habilitados en la sesión actual.')).toBeInTheDocument()
  })
})
