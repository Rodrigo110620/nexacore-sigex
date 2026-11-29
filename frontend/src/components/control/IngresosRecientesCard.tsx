import { useEffect, useState } from 'react'
import { ChevronDown, CircleCheck, Info } from 'lucide-react'
import FotoEstudiante from '../estudiantes/FotoEstudiante'
import ErrorCarga from '../ui/ErrorCarga'
import TablePagination from '../users/TablePagination'
import useEnVivo from '../../hooks/useEnVivo'
import { ingresosRecientes, type IngresoReciente } from '../../services/ingresosRecientesService'
import { listarEstudiantesExamen, type EstudianteAsignado } from '../../services/controlExamenService'
import silueta from '../../assets/silueta-estudiante.svg'

// Los mockups muestran seis ingresos tanto en escritorio como en celular.
const CANTIDAD = 6
type Vista = 'todos' | 'ausentes'
type Solicitud = { vista: Vista; pagina: number }
type Resultado = { solicitud: Solicitud } & ({ filas: Fila[]; total: number } | { error: true })

interface Fila {
  clave: string
  nombre: string
  codigo: string
  fotoUrl: string | null
  ingreso: string | null
  salida: string | null
  alCierre: boolean
  estado: { texto: string; clase: string }
  /** Traslado o motivo de la expulsión, bajo el nombre. */
  detalle: string | null
}

const hora = (f?: string | null) => (f ? f.slice(11, 19) : null)
const ESTADOS = {
  enExamen: { texto: 'En el examen', clase: 'bg-[#ECFDF3] text-[#15803D]' },
  salio: { texto: 'Salió', clase: 'bg-[#EEF2F7] text-[#334155]' },
  alCierre: { texto: 'Terminó al cierre', clase: 'bg-[#EEF2F7] text-[#334155]' },
  expulsado: { texto: 'Expulsado', clase: 'bg-[#FEF2F2] text-[#B91C1C]' },
  ausente: { texto: 'No ingresó', clase: 'bg-[#FFFBEB] text-[#B45309]' },
  pendiente: { texto: 'Sin enviar', clase: 'bg-[#FFF7E6] text-[#92400E]' },
}

const desdeIngreso = (f: IngresoReciente): Fila => {
  const expulsado = !!f.fechaHoraExpulsion && !f.expulsionAnulada
  const base = expulsado ? { ...ESTADOS.expulsado, texto: `Expulsado ${hora(f.fechaHoraExpulsion)!.slice(0, 5)}` }
    : f.salidaAlCierre ? ESTADOS.alCierre : f.fechaHoraSalida ? ESTADOS.salio : ESTADOS.enExamen
  // Marcado sin conexión: el estado real, avisando que aún no llegó al servidor.
  const estado = f.pendienteSincronizacion ? { texto: `${base.texto} · sin enviar`, clase: ESTADOS.pendiente.clase } : base
  const detalles = [
    f.traslado && `Trasladado ${f.traslado} · ${hora(f.fechaHoraTraslado)!.slice(0, 5)}`,
    expulsado && f.motivoExpulsion,
    f.fechaHoraExpulsion && f.expulsionAnulada && 'Expulsión anulada',
  ].filter(Boolean)
  return {
    clave: `I-${f.idEstudiante}`, nombre: `${f.apellidos}, ${f.nombre}`, codigo: f.codigoSis, fotoUrl: f.fotoUrl,
    ingreso: hora(f.fechaHoraIngreso), salida: hora(f.fechaHoraSalida), alCierre: f.salidaAlCierre, estado,
    detalle: detalles.length ? detalles.join(' · ') : null,
  }
}
const desdeAusente = (e: EstudianteAsignado): Fila => ({
  clave: `A-${e.idEstudiante}`, nombre: `${e.apellidos}, ${e.nombre}`, codigo: e.codigoSis, fotoUrl: e.fotoUrl ?? null,
  ingreso: null, salida: null, alCierre: false, estado: ESTADOS.ausente, detalle: null,
})

/**
 * Sección 11 del diseño: «Ingresos recientes» del examen. Todos (DASH-02): los últimos ingresos, del más reciente
 * al más antiguo, con foto, nombre, código y hora. Solo ausentes (DASH-03): los habilitados que aún no ingresaron,
 * o «Todos los estudiantes ingresaron». Se actualiza en vivo con cada ingreso.
 */
interface Props {
  idExamen: number
  /** La tabla completa «Estudiantes del examen» va oculta debajo; la tarjeta la abre y la cierra. */
  tablaAbierta?: boolean
  onAlternarTabla?: () => void
}

export default function IngresosRecientesCard(props: Props) {
  return <IngresosRecientesPorExamen key={props.idExamen} {...props} />
}

function IngresosRecientesPorExamen({ idExamen, tablaAbierta = false, onAlternarTabla }: Props) {
  const [solicitud, setSolicitud] = useState<Solicitud>({ vista: 'todos', pagina: 0 })
  const { vista, pagina } = solicitud
  const [resultado, setResultado] = useState<Resultado>()
  const [totalAusentes, setTotalAusentes] = useState<number>()
  const [recarga, setRecarga] = useState(0)

  useEnVivo((c) => c.idExamen == null || c.idExamen === idExamen, () => setRecarga((n) => n + 1))

  useEffect(() => {
    if (vista !== 'todos') return
    let vigente = true
    listarEstudiantesExamen(idExamen, 'AUSENTES', 0, 1)
      .then(({ totalRegistros }) => { if (vigente) setTotalAusentes(totalRegistros) })
      .catch(() => { /* Conservar el último total confirmado por el servidor. */ })
    return () => { vigente = false }
  }, [idExamen, vista, recarga])

  useEffect(() => {
    let vigente = true
    const pedir = vista === 'todos'
      ? ingresosRecientes(idExamen, CANTIDAD, pagina).then((r) => ({ filas: r.ingresos.map(desdeIngreso), total: r.total }))
      : listarEstudiantesExamen(idExamen, 'AUSENTES', pagina, CANTIDAD).then((p) => ({ filas: p.contenido.map(desdeAusente), total: p.totalRegistros }))
    pedir
      .then((r) => {
        if (!vigente) return
        if (vista === 'ausentes') setTotalAusentes(r.total)
        const ultimaPagina = Math.max(0, Math.ceil(r.total / CANTIDAD) - 1)
        if (pagina > ultimaPagina) {
          setSolicitud((actual) => actual === solicitud ? { vista, pagina: ultimaPagina } : actual)
          return
        }
        setResultado({ solicitud, ...r })
      })
      .catch(() => { if (vigente) setResultado({ solicitud, error: true }) })
    return () => { vigente = false }
  }, [idExamen, vista, pagina, solicitud, recarga])

  const actual = resultado?.solicitud === solicitud ? resultado : undefined
  const datos = actual && 'filas' in actual ? actual : undefined
  const total = datos?.total ?? 0

  return (
    <section aria-labelledby="ingresos-recientes-titulo" className="flex flex-col gap-3.5 rounded-xl border border-[#D8E3F5] bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="min-w-0 basis-full sm:basis-auto sm:flex-1">
          <h2 id="ingresos-recientes-titulo" className="text-base font-bold text-[#011140]">{vista === 'todos' ? 'Ingresos recientes' : 'Estudiantes ausentes'}</h2>
          <p className="text-xs text-[#627A9B]">
            {vista === 'todos' ? 'Del más reciente al más antiguo · se actualiza en vivo' : 'Aún no registraron su ingreso'}
          </p>
        </div>
        <div role="group" aria-label="Filtrar ingresos" className="flex gap-0.5 rounded-lg bg-[#EEF2F8] p-[3px]">
          {(['todos', 'ausentes'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={vista === v}
              onClick={() => setSolicitud((s) => s.vista === v && s.pagina === 0 ? s : { vista: v, pagina: 0 })}
              className={`rounded-md px-3 py-1.5 text-[13px] ${vista === v ? 'bg-white font-semibold text-[#011140] shadow-[0_1px_1px_rgba(0,0,0,0.08)]' : 'font-medium text-[#627A9B] hover:text-[#011140]'}`}>
              {v === 'todos' ? 'Todos' : `Solo ausentes${totalAusentes === undefined ? '' : ` (${totalAusentes})`}`}
            </button>
          ))}
        </div>
      </div>

      {vista === 'ausentes' && total > 0 && (
        <p className="flex items-start gap-2 rounded-lg bg-[#FFFBEB] px-3 py-2.5 text-xs text-[#92400E]">
          <Info size={15} className="mt-px shrink-0" aria-hidden="true" />
          {total === 1 ? 'Falta 1 estudiante habilitado por ingresar.' : `Faltan ${total} estudiantes habilitados por ingresar.`} La lista se actualiza sola cuando alguien ingresa.
        </p>
      )}

      {actual && 'error' in actual ? (
        <ErrorCarga mensaje="No se pudo cargar la lista." onReintentar={() => setSolicitud((s) => ({ ...s }))} />
      ) : !datos ? (
        <p role="status" className="py-6 text-center text-sm text-[#627A9B]">Cargando…</p>
      ) : datos.filas.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-8 text-center">
          <span className={`inline-flex h-14 w-14 items-center justify-center rounded-full ${vista === 'ausentes' ? 'bg-[#ECFDF3] text-[#15803D]' : 'bg-[#EEF2F8] text-[#627A9B]'}`}>
            <CircleCheck size={26} aria-hidden="true" />
          </span>
          <p className="text-base font-bold text-[#011140]">{vista === 'ausentes' ? 'Todos los estudiantes ingresaron' : 'Aún no hay ingresos'}</p>
          <p className="text-sm text-[#627A9B]">{vista === 'ausentes' ? 'No queda ningún estudiante habilitado por ingresar.' : 'Aquí aparecerán los estudiantes a medida que ingresen.'}</p>
        </div>
      ) : (
        <div>
          <ul aria-label={vista === 'todos' ? 'Ingresos recientes' : 'Estudiantes ausentes'}>
            {datos.filas.map((f) => (
              <li key={f.clave} className="flex items-center gap-2.5 border-b border-[#EDF1F7] py-2.5 sm:gap-3.5 sm:px-4">
                <span className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3.5">
                  {f.fotoUrl
                    ? <FotoEstudiante fotoUrl={f.fotoUrl} nombre={f.nombre} iniciales={f.nombre.slice(0, 2).toUpperCase()}
                        ampliable detalle={`SIS ${f.codigo}`}
                        className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-[#E4ECFA] object-cover" />
                    : <img src={silueta} alt="" className="h-10 w-10 shrink-0 rounded-full bg-[#E4ECFA]" />}
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-[#011140]">{f.nombre}</span>
                    <span className="block truncate text-xs text-[#627A9B]">SIS {f.codigo}</span>
                  </span>
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-[#011140]">{f.ingreso ?? '—'}</span>
                <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${vista === 'todos' ? 'hidden bg-[#ECFDF3] text-[#15803D] sm:inline-flex' : 'bg-[#FFFBEB] text-[#B45309]'}`}>
                  {vista === 'todos' ? 'Ingresó' : 'Pendiente'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {total > 0 && (
        <TablePagination compact page={pagina} totalPages={Math.ceil(total / CANTIDAD)} totalRecords={total} pageSize={CANTIDAD}
          onPageChange={(nuevaPagina) => setSolicitud({ vista, pagina: nuevaPagina })} itemLabel={vista === 'todos' ? 'estudiantes' : 'ausentes'} />
      )}
      {onAlternarTabla && (
        <button type="button" onClick={onAlternarTabla} aria-expanded={tablaAbierta} aria-controls="estudiantes-examen-tabla"
          className="inline-flex items-center gap-1 self-start text-xs font-semibold text-[#0439D9] hover:underline">
          {tablaAbierta ? 'Ocultar estudiantes' : 'Ver todos los estudiantes'}
          <ChevronDown size={14} aria-hidden="true" className={`transition-transform ${tablaAbierta ? 'rotate-180' : ''}`} />
        </button>
      )}
    </section>
  )
}
