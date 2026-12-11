import api from './api'

export type MetodoIdentificacionReporte = 'QR' | 'CI' | 'CODIGO_SIS'
export type IdentidadPresente = 'TITULAR' | 'NO_TITULAR' | 'NO_SE_SABE'
export type IngresoOriginal = {
  idRegistro: number | null
  fechaHora: string
  tipoIngreso: string | null
  registradoPor: string | null
}

export const IDENTIDAD_PRESENTE: Record<IdentidadPresente, string> = {
  TITULAR: 'Es la persona titular',
  NO_TITULAR: 'Es otra persona',
  NO_SE_SABE: 'No se pudo determinar',
}

export async function consultarIngresoOriginal(idExamen: number, idEstudiante: number, signal: AbortSignal) {
  const { data } = await api.get<IngresoOriginal | ''>(
    `/reportes-qr-duplicado/examen/${idExamen}/estudiante/${idEstudiante}/ingreso-original`, { signal },
  )
  return data || null
}

export const ETIQUETA_METODO_IDENTIFICACION: Record<MetodoIdentificacionReporte, string> = {
  QR: 'QR',
  CI: 'CI',
  CODIGO_SIS: 'código SIS',
}

export async function registrarReporteQrDuplicado(datos: {
  idExamen: number; idEstudianteQr: number; nombresPresentado: string; ciPresentado: string; presentoCarnet: boolean
  codigoSisPresentado: string; detalle: string; fechaHoraDispositivo: string; foto?: Blob | null
  identidadPresente: IdentidadPresente
  qrVencido?: string
  metodoIdentificacion: MetodoIdentificacionReporte
}): Promise<number> {
  const form = new FormData()
  form.append('idExamen', String(datos.idExamen))
  form.append('idEstudianteQr', String(datos.idEstudianteQr))
  form.append('metodoIdentificacion', datos.metodoIdentificacion)
  form.append('identidadPresente', datos.identidadPresente)
  if (datos.qrVencido) form.append('qrVencido', datos.qrVencido)
  form.append('nombresPresentado', datos.nombresPresentado)
  form.append('ciPresentado', datos.ciPresentado)
  form.append('presentoCarnet', String(datos.presentoCarnet))
  form.append('codigoSisPresentado', datos.codigoSisPresentado)
  form.append('detalle', datos.detalle)
  form.append('fechaHoraDispositivo', datos.fechaHoraDispositivo)
  if (datos.foto) form.append('foto', datos.foto, 'evidencia.jpg')
  const { data } = await api.post<number>('/reportes-qr-duplicado', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data
}
