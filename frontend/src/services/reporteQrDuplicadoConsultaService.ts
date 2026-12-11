import api from './api'
import type { IdentidadPresente, IngresoOriginal, MetodoIdentificacionReporte } from './reporteQrDuplicadoService'

export interface ReporteQrDuplicado {
  idReporte: number; estudianteQr: string; codigoSisQr: string | null
  nombresPresentado: string; ciPresentado: string | null; presentoCarnet: boolean; codigoSisPresentado: string | null
  detalle: string; personalControl: string; estado: 'PENDIENTE' | 'PRUEBA' | 'REVISADO'; fechaHora: string
  qrVencido?: boolean
  metodoIdentificacion?: MetodoIdentificacionReporte
  idEstudianteQr?: number
  identidadPresente?: IdentidadPresente
  tieneFoto?: boolean
  ingresoOriginal?: IngresoOriginal | null
}

/** Un reporte sin revisar de cualquier examen («QR duplicados reportados» del inicio del ADMIN). */
export interface ReporteQrPendiente { idExamen: number; examen: string | null; reporte: ReporteQrDuplicado }
export async function listarQrPendientes() {
  const { data } = await api.get<ReporteQrPendiente[]>('/reportes-qr-duplicado/pendientes')
  return data
}
export async function marcarQrRevisado(idReporte: number) {
  await api.post(`/reportes-qr-duplicado/${idReporte}/revisado`)
}
export async function listarReportesQrDuplicado(idExamen: number) {
  const { data } = await api.get<ReporteQrDuplicado[]>(`/reportes-qr-duplicado/examen/${idExamen}`)
  return data
}
export async function obtenerFotoReporteQr(idExamen: number, idReporte: number) {
  const { data } = await api.get(`/reportes-qr-duplicado/examen/${idExamen}/${idReporte}/foto`, { responseType: 'blob' })
  return URL.createObjectURL(data as Blob)
}
