import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { CheckCircle2, Copy, X } from 'lucide-react'
import { listarQrPendientes, marcarQrRevisado, type ReporteQrPendiente } from '../../services/reporteQrDuplicadoConsultaService'
import { fechaHoraNumerica } from '../../utils/examenFormat'
import ErrorCarga from '../ui/ErrorCarga'
import { ETIQUETA_METODO_IDENTIFICACION } from '../../services/reporteQrDuplicadoService'

/**
 * «QR duplicados reportados» del inicio del ADMIN: los que faltan revisar, de todos los exámenes. Cada uno lleva a su
 * examen (Información de ingreso → Intentos, con el reporte resaltado) y se puede dar por revisado (V68).
 */
export default function QrPendientesModal({ onClose, onRevisado }: { onClose: () => void; onRevisado: () => void }) {
  const [lista, setLista] = useState<ReporteQrPendiente[] | null>(null)
  const [error, setError] = useState(false)
  const [intento, setIntento] = useState(0)
  const [revisando, setRevisando] = useState<number | null>(null)
  const [errorRevision, setErrorRevision] = useState('')

  useEffect(() => {
    let vigente = true
    listarQrPendientes().then((r) => { if (vigente) { setLista(r); setError(false) } }).catch(() => { if (vigente) setError(true) })
    return () => { vigente = false }
  }, [intento])

  useEffect(() => {
    const alPresionar = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', alPresionar)
    return () => window.removeEventListener('keydown', alPresionar)
  }, [onClose])

  const revisar = async (id: number) => {
    setRevisando(id)
    setErrorRevision('')
    try {
      await marcarQrRevisado(id)
      setLista((l) => l?.filter((p) => p.reporte.idReporte !== id) ?? null)
      onRevisado()
    } catch {
      setErrorRevision('No se pudo marcar como revisado. Intenta de nuevo.')
    } finally {
      setRevisando(null)
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-[#011140]/50 backdrop-blur-sm sm:items-center sm:p-6"
      role="dialog" aria-modal="true" aria-labelledby="qr-pendientes-titulo" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-2xl">
        <div className="flex items-start gap-3 border-b border-[#EEF2F7] px-4 py-3 sm:px-5">
          <div className="min-w-0 flex-1">
            <h2 id="qr-pendientes-titulo" className="text-base font-bold text-[#011140]">Incidencias de identificación por revisar</h2>
            <p className="text-xs text-[#627A9B]">{lista ? `${lista.length} ${lista.length === 1 ? 'reporte' : 'reportes'} · del más reciente al más antiguo` : 'Reportes del personal de control que faltan revisar.'}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#45628D] hover:bg-[#F1F5F9]">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {errorRevision && <p role="alert" className="mx-4 mt-3 rounded-lg bg-red-50 p-2.5 text-xs font-semibold text-red-700 sm:mx-5">{errorRevision}</p>}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-2 sm:px-5">
          {error ? (
            <div className="py-4"><ErrorCarga mensaje="No se pudieron cargar los reportes." onReintentar={() => setIntento((i) => i + 1)} /></div>
          ) : !lista ? (
            <p role="status" className="py-8 text-center text-sm text-[#627A9B]">Cargando reportes…</p>
          ) : lista.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#627A9B]">No quedan incidencias de identificación por revisar.</p>
          ) : (
            <ul className="divide-y divide-[#EEF2F7]" aria-label="Incidencias de identificación por revisar">
              {lista.map(({ idExamen, examen, reporte }) => {
                const enlace = `/dashboard/control/${idExamen}/informacion?pestana=intentos&hora=${encodeURIComponent(reporte.fechaHora.slice(0, 16))}`
                return (
                  <li key={reporte.idReporte} className="flex items-start gap-3 py-3">
                    <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FFF7ED] text-[#C2410C]"><Copy size={15} aria-hidden="true" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#011140]">{reporte.qrVencido ? 'QR vencido' : `Identificación duplicada por ${ETIQUETA_METODO_IDENTIFICACION[reporte.metodoIdentificacion ?? 'QR']}`} · {reporte.estudianteQr}</p>
                      <p className="text-xs text-[#627A9B]">Lo presentó {reporte.nombresPresentado}{examen ? ` · ${examen}` : ''}</p>
                      <p className="text-xs text-[#627A9B]">{reporte.detalle} · {reporte.personalControl}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-3">
                        <Link to={enlace} onClick={onClose} className="text-xs font-semibold text-[#0439D9] hover:underline">Ver en el examen →</Link>
                        <button type="button" disabled={revisando === reporte.idReporte} onClick={() => void revisar(reporte.idReporte)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-1 text-xs font-semibold text-[#15803D] hover:bg-[#DCFCE7] disabled:opacity-60">
                          <CheckCircle2 size={13} aria-hidden="true" />{revisando === reporte.idReporte ? 'Marcando…' : 'Marcar revisado'}
                        </button>
                      </div>
                    </div>
                    <span className="shrink-0 text-xs tabular-nums text-[#627A9B]">{fechaHoraNumerica(reporte.fechaHora).slice(0, 16)}</span>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
