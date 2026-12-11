import type { IngresoOriginal } from '../../services/reporteQrDuplicadoService'
import { fechaHoraNumerica } from '../../utils/examenFormat'

export default function IngresoOriginalResumen({ ingreso }: { ingreso: IngresoOriginal }) {
  const metodo = ingreso.tipoIngreso === 'MANUAL' ? 'Manual por CI / código SIS'
    : ingreso.tipoIngreso === 'NORMAL' ? 'Ingreso normal' : 'Sin registro del método'
  return (
    <section className="rounded-lg border border-[#DDE6F2] bg-[#F7F9FC] p-3 text-xs text-[#44546D]">
      <h3 className="mb-1 font-bold">Ingreso original{ingreso.idRegistro != null ? ` · #${ingreso.idRegistro}` : ''}</h3>
      <dl className="grid grid-cols-1 gap-x-2 gap-y-1 break-words sm:grid-cols-[auto_minmax(0,1fr)]">
        <dt>Fecha y hora (Bolivia)</dt><dd>{fechaHoraNumerica(ingreso.fechaHora)}</dd>
        <dt>Método</dt><dd>{metodo}</dd>
        <dt>Registró</dt><dd>{ingreso.registradoPor ?? 'Sin registro del responsable'}</dd>
      </dl>
    </section>
  )
}
