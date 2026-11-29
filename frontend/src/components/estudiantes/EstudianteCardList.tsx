import MateriasDocente from './MateriasDocente'
import { claseFilaViva, useFilasVivasActuales } from '../../hooks/useFilaViva'
import { MarcaFilaViva } from '../ui/FilaViva'
import { Eye, Pencil } from 'lucide-react'
import type { EstudianteListItem } from '../../types/estudiante'
import { getAvatarColorById, getInitials } from './avatarColors'
import FotoEstudiante from './FotoEstudiante'
import EstadoCuentaBadge from './EstadoCuentaBadge'

interface EstudianteCardListProps {
  estudiantes: EstudianteListItem[]
  /** El docente eligió un grupo: sus materias sobran (son todas esa) y se muestra la carrera. */
  ocultarMaterias?: boolean
  onViewClick?: (estudiante: EstudianteListItem) => void
  onEditClick?: (estudiante: EstudianteListItem) => void
  puedeEditar?: boolean
}

function formatCarreras(carreras: EstudianteListItem['carreras']): string {
  if (!carreras || carreras.length === 0) return 'Sin carrera'
  return carreras.map((c) => c.nombreCarrera).join(', ')
}

function formatFacultad(carreras: EstudianteListItem['carreras']): string {
  if (!carreras || carreras.length === 0) return ''
  return carreras.map((c) => c.nombreFacultad).join(', ')
}

export default function EstudianteCardList({
  estudiantes,
  onViewClick,
  onEditClick,
  puedeEditar = true,
  ocultarMaterias = false,
}: EstudianteCardListProps) {
  const vivas = useFilasVivasActuales()
  return (
    <ul className="grid grid-cols-1 gap-3 sm:gap-4">
      {estudiantes.map((e) => (
        <li
          key={e.id}
          className={`rounded-xl border border-[#D8E3F5] bg-white p-3 shadow-sm transition-shadow hover:shadow-md ${claseFilaViva(vivas.get(e.id))}`}
        >
          <div className="flex items-start gap-3">
            <FotoEstudiante
              fotoUrl={e.fotoUrl}
              nombre={`${e.nombre} ${e.apellidos}`}
              iniciales={getInitials(e.nombre, e.apellidos)}
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold ${getAvatarColorById(e.id)}`}
            />
            <div className="min-w-0 flex-1">
               <div className="flex items-center justify-between gap-2">
                <p className="flex min-w-0 items-center text-sm font-bold text-[#011140]">
                  <span className="truncate">{e.nombre} {e.apellidos}</span><MarcaFilaViva estado={vivas.get(e.id)} />
                </p>
                <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
                  e.estadoMatricula === 'NO_MATRICULADO' 
                    ? 'bg-red-100 text-red-800' 
                    : 'bg-emerald-100 text-emerald-900 '
                }`}>
                  {e.estadoMatricula === 'NO_MATRICULADO' ? 'No matriculado' : 'Matriculado'}
                </span>
              </div>
              
              {/* Código, documento y estado de la cuenta en una línea; si no entran, el estado baja. */}
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                <p className="truncate text-[11px] text-[#627A9B]">Cód: {e.codigoSis} · DNI: {e.ci || '—'}</p>
                <EstadoCuentaBadge tieneCuenta={e.tieneCuenta} compacto />
              </div>
            </div>
          </div>

          {/* Abajo, a la altura del texto (sin línea divisoria): sus materias con el docente o su carrera, y «Ver». */}
          <div className="mt-2 flex items-start justify-between gap-3 sm:pl-[52px]">
            <div className="min-w-0 flex-1">
              {(!ocultarMaterias && e.materiasDocente != null)
                ? <MateriasDocente materias={e.materiasDocente!} compacto />
                : <p className="truncate text-xs font-semibold text-[#011140]">{formatCarreras(e.carreras)}</p>}
              {(ocultarMaterias || e.materiasDocente == null) && e.carreras?.[0]?.nombreFacultad && (
                <p className="truncate text-[11px] text-[#627A9B]">
                  {formatFacultad(e.carreras)}
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => onViewClick?.(e)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#E1ECFF] px-3 py-1.5 text-xs font-semibold text-[#0439D9] hover:bg-[#D0E2FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0439D9] focus-visible:ring-offset-2"
              >
                <Eye size={14} aria-hidden="true" />
                Ver
              </button>

              {/* Sin permiso (DOCENTE y CONTROL) no se muestra: ese rol nunca puede editar. */}
              {puedeEditar && (
                <button
                  type="button"
                  onClick={() => onEditClick?.(e)}
                  aria-label={`Editar ${e.nombre} ${e.apellidos}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#627A9B] transition-colors hover:bg-[#F1F6FF] hover:text-[#0439D9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0439D9] focus-visible:ring-offset-2"
                >
                  <Pencil size={16} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </li>
      ))}
    </ul>
  )
}