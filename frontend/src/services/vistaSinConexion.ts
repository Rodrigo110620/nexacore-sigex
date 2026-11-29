/**
 * Lo que muestra el panel del examen cuando no hay servidor: lo guardado en la última preparación más las
 * marcaciones hechas en este dispositivo que aún no se enviaron (ingresos autorizados y denegados).
 */
import type { PageResponse } from '../types/userApi'
import type { EstudianteAsignado, FiltroEstado, ResumenEstudiantes } from './controlExamenService'
import type { IngresoReciente } from './ingresosRecientesService'
import type { AutorizarIngresoPayload } from '../types/controlIngreso'
import { examenSinConexion, operacionesControlPendientes, type ExamenSinConexion } from './controlOfflineService'
import { horaLocalDelDispositivo } from '../utils/horaDispositivo'

/** Respuesta armada desde el dispositivo: la pantalla puede avisar de cuándo son los datos. */
export interface DatosSinConexion { sinConexionDesde?: number }

interface Pendiente { idEstudiante: number; tipo: 'AUTORIZAR' | 'DENEGAR' | 'SALIDA' | 'EXPULSAR'; hora: string; motivo?: string }

function pendientes(idExamen: number): Pendiente[] {
  return operacionesControlPendientes()
    .filter((o) => !o.error && o.payload.idExamen === idExamen && o.tipo !== 'REASIGNAR')
    .map((o) => ({
      idEstudiante: o.payload.idEstudiante,
      tipo: o.tipo as Pendiente['tipo'],
      hora: (o.payload as AutorizarIngresoPayload).fechaHoraDispositivo ?? horaLocalDelDispositivo(new Date(o.creadaEn)),
      motivo: (o.payload as { motivo?: string }).motivo,
    }))
}

/** La lista guardada con las marcaciones pendientes aplicadas. */
function estudiantesActuales(idExamen: number, vista: ExamenSinConexion): EstudianteAsignado[] {
  const porEstudiante = new Map<number, Pendiente[]>()
  for (const p of pendientes(idExamen)) porEstudiante.set(p.idEstudiante, [...(porEstudiante.get(p.idEstudiante) ?? []), p])
  return vista.estudiantes.map((e) => {
    let actual = e
    for (const p of porEstudiante.get(e.idEstudiante) ?? []) {
      if (p.tipo === 'AUTORIZAR') actual = { ...actual, ingresado: true }
      else if (p.tipo === 'DENEGAR') actual = { ...actual, estado: 'DESHABILITADO' as const }
      else if (p.tipo === 'SALIDA') actual = { ...actual, fechaHoraSalida: p.hora }
      else if (p.tipo === 'EXPULSAR') actual = { ...actual, expulsado: true }
    }
    return actual
  })
}

function filtrar(lista: EstudianteAsignado[], estado: FiltroEstado) {
  switch (estado) {
    case 'HABILITADOS': return lista.filter((e) => e.estado === 'HABILITADO')
    case 'NO_HABILITADOS': return lista.filter((e) => e.estado !== 'HABILITADO')
    case 'AUSENTES': return lista.filter((e) => e.estado === 'HABILITADO' && !e.ingresado)
    default: return lista
  }
}

export function paginaSinConexion(idExamen: number, estado: FiltroEstado, page: number, size: number):
  (PageResponse<EstudianteAsignado> & DatosSinConexion) | null {
  const vista = examenSinConexion(idExamen)
  if (!vista) return null
  const filtrados = filtrar(estudiantesActuales(idExamen, vista), estado)
  const tamano = Math.max(1, size)
  return {
    contenido: filtrados.slice(page * tamano, page * tamano + tamano),
    pagina: page,
    tamano,
    totalRegistros: filtrados.length,
    totalPaginas: Math.max(1, Math.ceil(filtrados.length / tamano)),
    sinConexionDesde: vista.guardadoEn,
  }
}

export function resumenSinConexion(idExamen: number): (ResumenEstudiantes & DatosSinConexion) | null {
  const vista = examenSinConexion(idExamen)
  if (!vista) return null
  const lista = estudiantesActuales(idExamen, vista)
  const habilitados = lista.filter((e) => e.estado === 'HABILITADO').length
  return {
    ...(vista.resumen ?? {}),
    total: lista.length,
    habilitados,
    noHabilitados: lista.length - habilitados,
    ingresados: lista.filter((e) => e.ingresado).length,
    sinConexionDesde: vista.guardadoEn,
  }
}

/** Ingresos guardados más los registrados sin conexión (con la hora del dispositivo), del más reciente al más antiguo. */
export function ingresosSinConexion(idExamen: number, cantidad: number, pagina: number):
  ({ total: number; ingresos: IngresoReciente[] } & DatosSinConexion) | null {
  const vista = examenSinConexion(idExamen)
  if (!vista) return null
  const porId = new Map(vista.estudiantes.map((e) => [e.idEstudiante, e]))
  const lista = pendientes(idExamen)
  const yaIngresados = new Set(vista.ingresos.map((i) => i.idEstudiante))
  const nuevos: IngresoReciente[] = lista
    .filter((p) => p.tipo === 'AUTORIZAR' && !yaIngresados.has(p.idEstudiante) && porId.has(p.idEstudiante))
    .map((p) => {
      const e = porId.get(p.idEstudiante)!
      return {
        idEstudiante: e.idEstudiante, nombre: e.nombre, apellidos: e.apellidos, codigoSis: e.codigoSis, fotoUrl: e.fotoUrl ?? null,
        fechaHoraIngreso: p.hora, aula: null, fechaHoraSalida: null, salidaAlCierre: false, fechaHoraExpulsion: null,
        motivoExpulsion: null, expulsionAnulada: false, fechaHoraTraslado: null, traslado: null, pendienteSincronizacion: true,
      }
    })
  // Salidas y expulsiones marcadas sin conexión sobre quienes ya ingresaron.
  const conCambios = [...nuevos, ...vista.ingresos].map((i) => {
    let fila = i
    for (const p of lista.filter((x) => x.idEstudiante === i.idEstudiante)) {
      if (p.tipo === 'SALIDA') fila = { ...fila, fechaHoraSalida: p.hora, pendienteSincronizacion: true }
      if (p.tipo === 'EXPULSAR') fila = { ...fila, fechaHoraExpulsion: p.hora, motivoExpulsion: p.motivo ?? null, expulsionAnulada: false, pendienteSincronizacion: true }
    }
    return fila
  })
  // Hora local del registro ("…T09:05:00"): se compara como texto, sin convertir zonas.
  const todos = conCambios.sort((a, b) => b.fechaHoraIngreso.slice(0, 19).localeCompare(a.fechaHoraIngreso.slice(0, 19)))
  return { total: todos.length, ingresos: todos.slice(pagina * cantidad, pagina * cantidad + cantidad), sinConexionDesde: vista.guardadoEn }
}
