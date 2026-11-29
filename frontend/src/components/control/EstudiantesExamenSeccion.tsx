import { useRef, useState } from 'react'
import UserPagination from '../users/TablePagination'
import EstudiantesExamenLista from './EstudiantesExamenLista'
import type { EstudianteAsignado, FiltroEstado, ResumenEstudiantes } from '../../services/controlExamenService'
import type { PageResponse } from '../../types/userApi'
import type { ExamenDto } from '../../services/examenService'
import ErrorCarga from '../ui/ErrorCarga'

const PESTANAS: { valor: FiltroEstado; label: string; cuenta: keyof ResumenEstudiantes | 'ausentes' }[] = [
  { valor: 'TODOS', label: 'Todos', cuenta: 'total' },
  { valor: 'HABILITADOS', label: 'Habilitados', cuenta: 'habilitados' },
  { valor: 'NO_HABILITADOS', label: 'No habilitados', cuenta: 'noHabilitados' },
]
// «Solo ausentes» está en la tarjeta «Ingresos recientes» (sección 11 del diseño); el backend sigue aceptando AUSENTES.

interface EstudiantesExamenSeccionProps {
  idExamen: number
  examen?: string
  datosExamen?: ExamenDto
  resumen?: ResumenEstudiantes
  estado: FiltroEstado
  cambiarEstado: (estado: FiltroEstado) => void
  setPage: (page: number) => void
  pagina?: PageResponse<EstudianteAsignado>
  error?: string
  cargando: boolean
  refetch?: () => void
  /** Estudiante a resaltar (desde «Incidencias de hoy»). */
  resaltar?: number | null
}

/** Lista "Estudiantes del examen" con pestañas por estado, carga, vacío, error y paginación. */
export default function EstudiantesExamenSeccion({
  idExamen,
  examen,
  datosExamen,
  resumen,
  estado,
  cambiarEstado,
  setPage,
  pagina,
  error,
  cargando,
  refetch,
  resaltar,
}: EstudiantesExamenSeccionProps) {
  const cuentas = resumen ? { ...resumen, ausentes: Math.max(0, resumen.habilitados - resumen.ingresados) } : undefined
  const vistaPrevia = cargando && Boolean(pagina?.contenido.length)
  const resultados = useRef<HTMLDivElement>(null)
  const [reserva, setReserva] = useState<{ idExamen: number; alto: number; anchoExtra: number }>()

  function elegirFiltro(nuevo: FiltroEstado) {
    if (nuevo !== estado && resultados.current) {
      // Evita que el navegador recorte el scroll mientras llega la lista del nuevo filtro.
      const contenido = resultados.current
      setReserva({
        idExamen,
        alto: contenido.getBoundingClientRect().height,
        anchoExtra: contenido.scrollWidth - contenido.clientWidth,
      })
    }
    cambiarEstado(nuevo)
  }

  const espacio = cargando && !vistaPrevia && reserva?.idExamen === idExamen ? reserva : undefined
  return (
    <section aria-labelledby="estudiantes-examen" className="rounded-xl border border-[#D8E3F5] bg-white p-4 sm:p-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 md:mb-4">
        <h2 id="estudiantes-examen" className="text-base font-bold text-[#011140]">
          Estudiantes del examen
        </h2>
        <span className="shrink-0 text-xs text-[#627A9B] md:hidden">Total: {resumen?.total ?? '—'}</span>
        <div role="group" aria-label="Filtrar por estado" className="hidden max-w-full flex-wrap gap-1 rounded-lg bg-[#F1F6FF] p-1 md:flex md:gap-0">
          {PESTANAS.map(({ valor, label, cuenta }) => (
            <button
              key={valor}
              type="button"
              aria-pressed={estado === valor}
              aria-controls="estudiantes-examen-resultados"
              onClick={() => elegirFiltro(valor)}
              className={`flex-1 rounded-md px-1 py-1.5 text-xs font-semibold sm:whitespace-nowrap sm:px-3 ${
                estado === valor ? 'bg-white text-[#011140] shadow-sm' : 'text-[#627A9B] hover:text-[#011140]'
              }`}
            >
              {label}
              {cuentas ? ` (${cuentas[cuenta]})` : ''}
            </button>
          ))}
        </div>
      </div>
      <div role="group" aria-label="Filtrar por estado en móvil" className="mb-2 grid grid-cols-3 gap-1 rounded-lg bg-[#F1F3F6] p-1 md:hidden">
        {PESTANAS.map(({ valor, label, cuenta }) => (
          <button
            key={valor}
            type="button"
            aria-pressed={estado === valor}
            aria-controls="estudiantes-examen-resultados"
            onClick={() => elegirFiltro(valor)}
            className={`min-w-0 whitespace-nowrap rounded-md px-1 py-1.5 text-[10px] font-semibold ${estado === valor ? 'bg-white text-[#011140] shadow-sm' : 'text-[#627A9B]'}`}
          >
            {label}
            {cuentas ? ` (${cuentas[cuenta]})` : ''}
          </button>
        ))}
      </div>

      <div
        id="estudiantes-examen-resultados"
        ref={resultados}
        style={{ minHeight: espacio?.alto }}
      >
        <p
          aria-live="polite"
          className={cargando && !vistaPrevia ? 'py-10 text-center text-sm text-gray-500' : 'sr-only'}
          style={espacio?.anchoExtra ? { width: `calc(100% + ${espacio.anchoExtra}px)` } : undefined}
        >
          {cargando ? 'Cargando estudiantes…' : ''}
        </p>
        {error ? (
          refetch ? <ErrorCarga mensaje={error} onReintentar={refetch} /> : (
            <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">{error}</p>
          )
        ) : !cargando && pagina && pagina.contenido.length === 0 ? (
          <p className="py-10 text-center text-sm text-gray-500">
            {estado === 'TODOS' ? 'No hay estudiantes asignados a este examen' : 'No hay estudiantes con este estado.'}
          </p>
        ) : pagina && pagina.contenido.length > 0 ? (
          <div
            aria-busy={cargando}
            ref={(elemento) => { elemento?.toggleAttribute('inert', cargando) }}
            className={cargando ? 'opacity-60 transition-opacity pointer-events-none' : 'transition-opacity'}
          >
            <EstudiantesExamenLista idExamen={idExamen} examen={examen} datosExamen={datosExamen} estudiantes={pagina.contenido} onExito={refetch} resaltar={resaltar} accionesVigentes={!cargando} />
            <div className="mt-3">
              <UserPagination
                page={pagina.pagina}
                totalPages={pagina.totalPaginas}
                totalRecords={pagina.totalRegistros}
                pageSize={pagina.tamano}
                onPageChange={setPage}
                itemLabel="estudiantes asignados"
              />
            </div>
          </div>
        ) : null}
      </div>
    </section>
  )
}
