import type { IngresoOriginal } from '../../services/reporteQrDuplicadoService'
import { fechaHoraNumerica } from '../../utils/examenFormat'

export default function IngresoOriginalResumen({ ingreso }: { ingreso: IngresoOriginal }) {
  const metodo = ingreso.tipoIngreso === 'MANUAL' ? 'Manual'
    : ingreso.tipoIngreso === 'NORMAL' ? 'Ingreso normal' : 'Sin registro del método'
  return (
    <section className="rounded-lg border border-[#DDE6F2] bg-[#F7F9FC] p-3 text-xs text-[#44546D]">
      <h3 className="mb-1 font-bold">Ingreso original{ingreso.idRegistro != null ? ` · #${ingreso.idRegistro}` : ''}</h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1">
        <dt>Fecha y hora</dt><dd>{fechaHoraNumerica(ingreso.fechaHora)}</dd>
        <dt>Método</dt><dd>{metodo}</dd>
        <dt>Registró</dt><dd>{ingreso.registradoPor ?? 'Sin registro del responsable'}</dd>
      </dl>
    </section>
  )
}
