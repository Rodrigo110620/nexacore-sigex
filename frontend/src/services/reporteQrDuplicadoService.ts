import api from './api'

export type MetodoIdentificacionReporte = 'QR' | 'CI' | 'CODIGO_SIS'

export const ETIQUETA_METODO_IDENTIFICACION: Record<MetodoIdentificacionReporte, string> = {
  QR: 'QR',
  CI: 'CI',
  CODIGO_SIS: 'código SIS',
}

export async function registrarReporteQrDuplicado(datos: {
  idExamen: number; idEstudianteQr: number; nombresPresentado: string; ciPresentado: string; presentoCarnet: boolean
  codigoSisPresentado: string; detalle: string; fechaHoraDispositivo: string; foto: Blob
  qrVencido?: string
  metodoIdentificacion: MetodoIdentificacionReporte
}): Promise<number> {
  const form = new FormData()
  form.append('idExamen', String(datos.idExamen))
  form.append('idEstudianteQr', String(datos.idEstudianteQr))
  form.append('metodoIdentificacion', datos.metodoIdentificacion)
  if (datos.qrVencido) form.append('qrVencido', datos.qrVencido)
  form.append('nombresPresentado', datos.nombresPresentado)
  form.append('ciPresentado', datos.ciPresentado)
  form.append('presentoCarnet', String(datos.presentoCarnet))
  form.append('codigoSisPresentado', datos.codigoSisPresentado)
  form.append('detalle', datos.detalle)
  form.append('fechaHoraDispositivo', datos.fechaHoraDispositivo)
  form.append('foto', datos.foto, 'evidencia.jpg')
  const { data } = await api.post<number>('/reportes-qr-duplicado', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data
}
