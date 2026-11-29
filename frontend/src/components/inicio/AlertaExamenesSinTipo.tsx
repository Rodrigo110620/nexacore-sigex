import { Link } from 'react-router-dom'
import { ChevronRight, Tags } from 'lucide-react'
import type { ExamenDto } from '../../services/examenService'
import { formatFecha, horaCorta } from '../../utils/examenFormat'
import { tiempoExamen } from '../../utils/tiempoExamen'

/**
 * Inicio del docente: sus exámenes que todavía no tienen tipo (primer parcial, final…), registrados antes de que el
 * tipo existiera (V69). Solo los que aún se pueden editar: ni cancelados ni finalizados. Cada uno abre «Editar examen».
 * Sin ninguno, no muestra nada.
 */
export default function AlertaExamenesSinTipo({ examenes, ahora, offset }: {
  examenes: ExamenDto[]
  ahora: number
  offset: number
}) {
  const sinTipo = examenes
    .filter((e) => !e.tipo && e.estado?.toLowerCase() !== 'cancelado' && tiempoExamen(e, ahora, offset).fase !== 'finalizado')
    .sort((a, b) => `${a.fecha} ${a.horaInicio}`.localeCompare(`${b.fecha} ${b.horaInicio}`))
  if (sinTipo.length === 0) return null
  const visibles = sinTipo.slice(0, 5)
  return (
    <section role="status" aria-labelledby="examenes-sin-tipo" className="rounded-xl border border-[#B8CBEF] bg-[#EFF5FF] p-4 text-[#011140]">
      <h2 id="examenes-sin-tipo" className="flex items-center gap-2 text-sm font-bold">
        <Tags size={17} className="text-[#0439D9]" aria-hidden="true" />
        {sinTipo.length === 1 ? 'Tienes 1 examen sin tipo' : `Tienes ${sinTipo.length} exámenes sin tipo`}
      </h2>
      <p className="mt-0.5 text-xs text-[#42618e]">
        Se registraron antes de que existiera el tipo de examen. Indica si es primer, segundo o tercer parcial, examen final,
        segunda instancia o examen de mesa: así se distingue en las listas, el portal del estudiante y los reportes.
      </p>
      <ul className="mt-2 divide-y divide-[#D8E3F5] overflow-hidden rounded-lg border border-[#D8E3F5] bg-white">
        {visibles.map((e) => (
          <li key={`${e.idExamen}-${e.idParalelo}`}>
            <Link to={`/dashboard/examenes/${e.idExamen}/${e.idParalelo}?editar=1`}
              className="flex items-center gap-3 px-3 py-2 text-xs text-[#011140] hover:bg-[#F8FAFF]">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{e.grupo ? `${e.asignatura} · ${e.grupo}` : e.asignatura}</span>
                <span className="text-[#627A9B]">{formatFecha(e.fecha)} · {horaCorta(e.horaInicio)}</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-[#0439D9]">Poner el tipo <ChevronRight size={14} aria-hidden="true" /></span>
            </Link>
          </li>
        ))}
      </ul>
      {sinTipo.length > visibles.length && (
        <p className="mt-1.5 text-[11px] text-[#42618e]">Y {sinTipo.length - visibles.length} más en Exámenes.</p>
      )}
    </section>
  )
}
