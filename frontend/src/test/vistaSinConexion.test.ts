import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from '../services/api'
import { borrarDatosSinConexion, encolarOperacionControl, examenSinConexion, guardarExamenSinConexion, operacionesControlPendientes } from '../services/controlOfflineService'
import { listarEstudiantesExamen, obtenerResumenExamen } from '../services/controlExamenService'
import { ingresosRecientes } from '../services/ingresosRecientesService'
import type { EstudianteAsignado } from '../services/controlExamenService'

vi.mock('../services/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }))

const sinRed = Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' })
const estudiante = (id: number, extra: Partial<EstudianteAsignado> = {}): EstudianteAsignado => ({
  idEstudiante: id, nombre: `N${id}`, apellidos: `A${id}`, codigoSis: `20260000${id}`, ci: `700000${id}`, carrera: null,
  estado: 'HABILITADO', motivoInhabilitacion: null, ingresado: false, fotoUrl: null, ...extra,
})
const ingreso = (id: number, hora: string) => ({
  idEstudiante: id, nombre: `N${id}`, apellidos: `A${id}`, codigoSis: `20260000${id}`, fotoUrl: null,
  fechaHoraIngreso: `2026-11-28T${hora}`, aula: '608', fechaHoraSalida: null, salidaAlCierre: false,
  fechaHoraExpulsion: null, motivoExpulsion: null, expulsionAnulada: false, fechaHoraTraslado: null, traslado: null,
})

describe('el examen se ve sin servidor con lo guardado y lo marcado aquí', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    vi.mocked(api.get).mockRejectedValue(sinRed)
    guardarExamenSinConexion(20, {
      estudiantes: [
        estudiante(1, { ingresado: true }),
        estudiante(2),
        estudiante(3),
        estudiante(4, { estado: 'DESHABILITADO', motivoInhabilitacion: 'Deuda' }),
      ],
      ingresos: [ingreso(1, '09:01:00')],
      resumen: { total: 4, habilitados: 3, noHabilitados: 1, ingresados: 1, incidencias: 2 },
      guardadoEn: 1000,
    })
    encolarOperacionControl('AUTORIZAR', { idExamen: 20, idEstudiante: 2, fechaHoraDispositivo: '2026-11-28T09:07:00-04:00' } as never)
    encolarOperacionControl('DENEGAR', { idExamen: 20, idEstudiante: 3, fechaHoraDispositivo: '2026-11-28T09:08:00-04:00' } as never)
  })

  it('la lista aplica los ingresos y denegaciones pendientes y respeta los filtros', async () => {
    const todos = await listarEstudiantesExamen(20, 'TODOS', 0, 10)
    expect(todos.sinConexionDesde).toBe(1000)
    expect(todos.contenido.find((e) => e.idEstudiante === 2)?.ingresado).toBe(true)
    expect(todos.contenido.find((e) => e.idEstudiante === 3)?.estado).toBe('DESHABILITADO')
    expect((await listarEstudiantesExamen(20, 'AUSENTES', 0, 10)).contenido).toEqual([])
    expect((await listarEstudiantesExamen(20, 'NO_HABILITADOS', 0, 10)).totalRegistros).toBe(2)
    const pagina = await listarEstudiantesExamen(20, 'TODOS', 1, 3)
    expect(pagina.contenido.map((e) => e.idEstudiante)).toEqual([4])
    expect(pagina.totalPaginas).toBe(2)
  })

  it('el resumen se calcula con lo pendiente y conserva lo que solo sabe el servidor', async () => {
    await expect(obtenerResumenExamen(20)).resolves.toMatchObject({ total: 4, habilitados: 2, noHabilitados: 2, ingresados: 2, incidencias: 2 })
  })

  it('los ingresos recientes suman los registrados sin conexión con la hora del dispositivo, primero el más nuevo', async () => {
    const r = await ingresosRecientes(20, 6, 0)
    expect(r.total).toBe(2)
    expect(r.ingresos[0]).toMatchObject({ idEstudiante: 2, fechaHoraIngreso: '2026-11-28T09:07:00-04:00', pendienteSincronizacion: true })
    expect(r.ingresos[1].idEstudiante).toBe(1)
  })

  it('una marcación que el servidor rechazó no se muestra como ingreso', async () => {
    const pendiente = operacionesControlPendientes().find((o) => o.tipo === 'AUTORIZAR')!
    const almacen = Object.keys(localStorage).find((k) => k.startsWith('sigex:control-offline'))!
    const dato = JSON.parse(localStorage.getItem(almacen)!)
    dato.operaciones = dato.operaciones.map((o: { id: string }) => (o.id === pendiente.id ? { ...o, error: 'Rechazada', statusError: 409 } : o))
    localStorage.setItem(almacen, JSON.stringify(dato))
    expect((await ingresosRecientes(20, 6, 0)).total).toBe(1)
  })

  it('la salida y la expulsión marcadas sin conexión se ven en la lista y en los ingresos', async () => {
    encolarOperacionControl('SALIDA', { idExamen: 20, idEstudiante: 1 })
    encolarOperacionControl('EXPULSAR', { idExamen: 20, idEstudiante: 2, motivo: 'Uso de celular durante el examen' })
    const lista = await listarEstudiantesExamen(20, 'TODOS', 0, 10)
    expect(lista.contenido.find((e) => e.idEstudiante === 1)?.fechaHoraSalida).toBeTruthy()
    expect(lista.contenido.find((e) => e.idEstudiante === 2)?.expulsado).toBe(true)
    const { ingresos } = await ingresosRecientes(20, 6, 0)
    expect(ingresos.find((i) => i.idEstudiante === 1)).toMatchObject({ pendienteSincronizacion: true })
    expect(ingresos.find((i) => i.idEstudiante === 1)?.fechaHoraSalida).toBeTruthy()
    expect(ingresos.find((i) => i.idEstudiante === 2)).toMatchObject({ motivoExpulsion: 'Uso de celular durante el examen', expulsionAnulada: false })
  })

  it('sin nada guardado sigue el error de conexión de siempre', async () => {
    await expect(listarEstudiantesExamen(99, 'TODOS', 0, 5)).rejects.toBe(sinRed)
  })

  it('un error que no es de conexión no usa lo guardado', async () => {
    const prohibido = { response: { status: 403, data: { mensaje: 'No' } } }
    vi.mocked(api.get).mockRejectedValue(prohibido)
    await expect(listarEstudiantesExamen(20, 'TODOS', 0, 5)).rejects.toBe(prohibido)
  })

  it('cerrar sesión borra lo guardado pero conserva las marcaciones sin enviar', () => {
    borrarDatosSinConexion()
    expect(examenSinConexion(20)).toBeNull()
    expect(operacionesControlPendientes()).toHaveLength(2)
  })
})
