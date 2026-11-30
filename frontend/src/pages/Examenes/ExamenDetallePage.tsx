import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  ClipboardCheck,
  CalendarClock,
  CalendarDays,
  Check,
  Clock,
  Download,
  FileSpreadsheet, 
  FileText,
  Hourglass,
  LoaderCircle,
  MapPin,
  Monitor,
  Pencil,
  ShieldCheck,
  Trash2,
  UserRoundCheck,
  Users,
  Lock,
} from 'lucide-react'
import PanelLayout from '../../components/layout/PanelLayout'
import MobileBottomNav from '../../components/navigation/MobileBottomNav'
import EditExamenModal from '../../components/examenes/EditExamenModal'
import EstudiantesHabilitadosTab from '../../components/examenes/EstudiantesHabilitadosTab'
import { useAuth } from '../../context/AuthContext'
import { getEstudianteById } from '../../services/estudianteService'
import { cancelarExamen, listarExamenes, type ExamenDto } from '../../services/examenService'
import { TODOS_LOS_PERIODOS } from '../../services/periodoService'
import VistaPreviaExamen from '../../components/examenes/VistaPreviaExamen'
import {
  addMinutes,
  codigoExamen,
  fechaLocal,
  formatFecha,
  horaCorta,
  initialsOfName,
  semanaDelAnio,
  materiaYGrupo,
} from '../../utils/examenFormat'
import useEnVivo from '../../hooks/useEnVivo'
import EstadoExamenBadge from '../../components/examenes/EstadoExamenBadge'
import CronometroExamen from '../../components/examenes/CronometroExamen'
import useTiempoExamen from '../../hooks/useTiempoExamen'
import ReprogramarExamenModal from '../../components/examenes/ReprogramarExamenModal'
import HistorialSesiones from '../../components/examenes/HistorialSesiones'
import { registraControl, tienePermiso, veControl } from '../../utils/permisos'
import { ahoraServidorMs } from '../../services/tiempoService'
import ResultadoModal, { type Resultado } from '../../components/ui/ResultadoModal'
import ErrorCarga from '../../components/ui/ErrorCarga'
import PersonalControlSeccion from '../../components/examenes/PersonalControlSeccion'
import PonerTipoExamen from '../../components/examenes/PonerTipoExamen'

const PARTICULAR_PALETTES = [
  'border-[#BFDBFE] bg-[#EAF2FF] text-[#2563EB]',
  'border-[#E9D5FF] bg-[#F5F3FF] text-[#7C3AED]',
  'border-[#99F6E4] bg-[#ECFDF5] text-[#0F766E]',
] as const
const ADAPTACION_PALETTES = [
  'bg-[#EAF2FF] text-[#2563EB]',
  'bg-[#F5F3FF] text-[#7C3AED]',
  'bg-[#ECFDF5] text-[#0F766E]',
] as const

function InfoChip({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex min-w-0 items-center gap-2 rounded-lg border border-[#EDF1F7] bg-[#F8FAFC] px-3 py-2.5 text-sm text-[#011140] min-[960px]:py-2">
      <span className="shrink-0 text-[#627A9B]">{icon}</span>
      <span className="truncate">{children}</span>
    </li>
  )
}

function DatoTile({ label, value, hint, hintClass = 'text-gray-500', className = '' }: {
  label: string
  value: string
  hint?: ReactNode
  hintClass?: string
  className?: string
}) {
  return (
    <div className={`rounded-lg border border-[#EDF1F7] bg-[#F8FAFC] px-3.5 py-3 min-[960px]:px-2.5 min-[960px]:py-2 ${className}`}>
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-[#94A3B8]">{label}</dt>
      <dd className="mt-0.5 truncate text-base font-bold text-[#011140]">{value}</dd>
      {hint && <dd className={`truncate text-xs min-[960px]:text-[11px] ${hintClass}`}>{hint}</dd>}
    </div>
  )
}

export default function ExamenDetallePage() {
  const auth = useAuth()
  const puedeCancelar = tienePermiso(auth, 'EXAMENES_CANCELAR', 'EXAMENES_GESTIONAR_PROPIOS')
  const gestionaHabilitacion = tienePermiso(auth, 'HABILITACION_GESTIONAR', 'HABILITACION_GESTIONAR_PROPIOS')
  const gestionaExamenes = tienePermiso(auth, 'EXAMENES_GESTIONAR_TODOS', 'EXAMENES_GESTIONAR_PROPIOS')
  const navigate = useNavigate()
  const idExamen = Number(useParams().idExamen)
  const idParalelo = Number(useParams().idParalelo)
  const [examen, setExamen] = useState<ExamenDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<'normas' | 'habilitados'>('normas')
  const [editOpen, setEditOpen] = useState(false)
  const [reprogramarOpen, setReprogramarOpen] = useState(false)
  const [recargaSesiones, setRecargaSesiones] = useState(0)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [habilitadosCount, setHabilitadosCount] = useState<number | null>(null)
  const [datosNormas, setDatosNormas] = useState<Map<number, { codigoSis: string; ci: string }>>(new Map())

  const load = useCallback(async (opciones?: { silencioso?: boolean }) => {
    if (!opciones?.silencioso) setLoading(true)
    setError('')
    try {
      const lista = await listarExamenes(TODOS_LOS_PERIODOS)
      const found = lista.find((e) => e.idExamen === idExamen && e.idParalelo === idParalelo) ?? null
      setExamen(found)
      if (!found) setError('No se encontró el examen.')
    } catch {
      setError('No se pudo cargar el examen.')
    } finally {
      setLoading(false)
    }
  }, [idExamen, idParalelo])

  useEffect(() => {
    const handle = window.setTimeout(() => {
      void load()
    }, 0)
    return () => window.clearTimeout(handle)
  }, [load])

  useEnVivo((c) => c.tipo === 'EXAMEN' && c.idExamen === idExamen, () => void load({ silencioso: true }))

  useEffect(() => {
    const ids = [...new Set(
      (examen?.normasParticulares ?? [])
        .map((n) => n.idEstudiante)
        .filter((id): id is number => typeof id === 'number'),
    )]
    if (ids.length === 0) return
    const controller = new AbortController()
    void Promise.allSettled(ids.map((id) => getEstudianteById(id, controller.signal))).then((respuestas) => {
      if (controller.signal.aborted) return
      const datos = new Map<number, { codigoSis: string; ci: string }>()
      respuestas.forEach((r) => {
        if (r.status === 'fulfilled') datos.set(r.value.id, { codigoSis: r.value.codigoSis, ci: r.value.ci ?? "" })
      })
      setDatosNormas(datos)
    })
    return () => controller.abort()
  }, [examen])

  const horaFin = examen ? addMinutes(examen.horaInicio, examen.duracionMinutos) : '—'
  const semana = examen ? semanaDelAnio(examen.fecha) : null
  const cancelado = examen?.estado === 'cancelado'
  const faseExamen = useTiempoExamen(examen, 15_000)?.fase
  const finalizado = faseExamen === 'finalizado'
  const puedeReprogramar = finalizado && gestionaExamenes
  const puedeEditar = gestionaExamenes
  // ?editar=1 (desde el aviso «exámenes sin tipo» del inicio) abre «Editar examen» una vez cargado, si se puede editar.
  const [searchParams, setSearchParams] = useSearchParams()
  const pideEditar = searchParams.get('editar') === '1'
  useEffect(() => {
    if (!pideEditar || !examen || !faseExamen) return
    queueMicrotask(() => {
      if (puedeEditar && !finalizado && !cancelado) setEditOpen(true)
      setSearchParams((p) => { p.delete('editar'); return p }, { replace: true })
    })
  }, [pideEditar, examen, faseExamen, puedeEditar, finalizado, cancelado, setSearchParams])
  const puedeExportarActa = tienePermiso(auth, 'REPORTES_EXPORTAR')
  const [resultadoActa, setResultadoActa] = useState<Resultado | null>(null)
  const iniciado = examen ? ['en_curso', 'finalizado'].includes(examen.estado?.toLowerCase() ?? '') : false
  const [previaActa, setPreviaActa] = useState<'pdf' | 'xlsx' | null>(null)
  
  const descargarActa = (formato: 'pdf' | 'xlsx') => {
    if (!idExamen || !iniciado) return
    setPreviaActa(formato)
  }
  
  const soloLecturaHabilitacion = faseExamen === 'finalizado'
    ? 'El examen finalizó: ya no se pueden asociar, quitar ni cambiar la habilitación de estudiantes.'
    : faseExamen === 'cancelado' || cancelado
      ? 'El examen fue cancelado: la lista de estudiantes es de solo lectura.'
      // Regla de negocio (2.º test run): la lista y la habilitación se definen antes del inicio.
      : faseExamen === 'en_curso'
        ? 'El examen ya empezó: la lista y la habilitación se definen antes del inicio. Si llega alguien no habilitado, regístralo como excepción en el control de ingreso.'
        : undefined

  return (
    <PanelLayout compactDesktop>
      <div
        className="min-h-full pb-[calc(4.5rem+env(safe-area-inset-bottom))] min-[960px]:pb-0"
        style={{
          background:
            'linear-gradient(to bottom, #FFFFFF 0%, #F8FBFF 28%, #E9F1FF 65%, #DCE9FF 100%)',
        }}
      >
        <div className="w-full px-3 py-4 sm:px-5 sm:py-6">
          <Link
            to="/dashboard/examenes"
            className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0439D9] hover:text-[#032db0]"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Volver a Exámenes
          </Link>

          {loading ? (
            <div role="status" aria-live="polite" className="rounded-lg border border-[#B8CBEF] bg-[#E9F1FF] px-6 py-12 text-center text-[#011140]">
              <LoaderCircle className="mx-auto animate-spin text-[#0439D9]" size={30} aria-hidden="true" />
              <p className="mt-3 text-sm font-semibold">Cargando examen...</p>
            </div>
          ) : error || !examen ? (
            <ErrorCarga mensaje={error || 'No se encontró el examen.'} onReintentar={() => void load()} />
          ) : (
            <div className="flex flex-col gap-4">
              <section className="rounded-2xl border border-[#D8E3F5] bg-white p-4 shadow-sm sm:px-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-xl font-bold text-[#011140] sm:text-2xl">{materiaYGrupo(examen)}</h1>
                      <span className="rounded-md border border-[#BFD2F8] bg-[#EAF2FF] px-2 py-0.5 text-[11px] font-semibold text-[#0439D9] min-[960px]:border-[#D8E3F5] min-[960px]:bg-[#F8FAFC] min-[960px]:text-[#627A9B]">
                        {codigoExamen(examen)}
                      </span>
                      <span className="hidden min-[960px]:inline-flex">
                        <EstadoExamenBadge examen={examen} variante="pastilla" />
                      </span>
                    </div>
                    <div className="mt-2 min-[960px]:hidden">
                      <EstadoExamenBadge examen={examen} variante="pastilla" />
                    </div>
                  </div>
                  
                  {(puedeEditar || puedeReprogramar) && (
                    <div className="hidden shrink-0 items-center gap-2 min-[960px]:flex">
                      {puedeReprogramar ? (
                        <button
                          type="button"
                          onClick={() => setReprogramarOpen(true)}
                          className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0439D9] px-4 text-sm font-semibold text-white hover:bg-[#0027a2]"
                        >
                          <CalendarClock size={14} aria-hidden="true" />
                          Reprogramar
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setEditOpen(true)}
                          className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D8E3F5] bg-white px-4 text-sm font-semibold text-[#011140] hover:bg-[#EEF3FB]"
                        >
                          <Pencil size={14} aria-hidden="true" />
                          Editar Examen
                        </button>
                      )}
                      {puedeCancelar && !cancelado && (
                        <button
                          type="button"
                          onClick={() => setCancelOpen(true)}
                          className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-red-100 bg-red-50 px-4 text-sm font-semibold text-red-600 hover:bg-red-100"
                        >
                          <Trash2 size={15} aria-hidden="true" />
                          Eliminar
                        </button>
                      )}
                      
                      {puedeExportarActa && (
                        <>
                          <button
                            type="button"
                            onClick={() => void descargarActa('pdf')}
                            disabled={!iniciado}
                            title={iniciado ? undefined : 'El examen aún no ha iniciado'}
                            className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0439D9] px-4 text-sm font-semibold text-white hover:bg-[#0027a2] disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                          >
                            {iniciado ? <Download size={14} aria-hidden="true" /> : <Lock size={14} aria-hidden="true" />}
                            Descargar PDF
                          </button>

                          <button
                            type="button"
                            onClick={() => void descargarActa('xlsx')}
                            disabled={!iniciado}
                            title={iniciado ? undefined : 'El examen aún no ha iniciado'}
                            className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#B8CBEF] bg-white px-4 text-sm font-semibold text-[#0439D9] hover:bg-[#F1F6FF] disabled:cursor-not-allowed disabled:border-none disabled:bg-slate-100 disabled:text-slate-400"
                          >
                            {iniciado ? <FileSpreadsheet size={14} aria-hidden="true" /> : <Lock size={14} aria-hidden="true" />}
                            Descargar Excel
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
                
                <ul className="mt-3 grid grid-cols-2 gap-2 border-t border-[#EDF1F7] pt-3 min-[960px]:flex min-[960px]:flex-wrap min-[960px]:border-t-0 min-[960px]:pt-0">
                  <InfoChip icon={<CalendarDays size={15} aria-hidden="true" />}>{formatFecha(examen.fecha)}</InfoChip>
                  <InfoChip icon={<Clock size={15} aria-hidden="true" />}>{horaCorta(examen.horaInicio)} hrs</InfoChip>
                  <InfoChip icon={<MapPin size={15} className="text-red-500" aria-hidden="true" />}>{examen.ambienteNombre}</InfoChip>
                  <InfoChip icon={<Hourglass size={15} aria-hidden="true" />}>{examen.duracionMinutos} min</InfoChip>
                </ul>
                
                {(puedeEditar || puedeReprogramar) && (
                  <div className="mt-3 min-[960px]:hidden">
                  <div className="flex flex-wrap gap-2 [&>*]:flex-1 [&>*]:min-w-[120px]">
                    {puedeReprogramar ? (
                      <button
                        type="button"
                        onClick={() => setReprogramarOpen(true)}
                        className={`inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#0439D9] text-sm font-semibold text-white hover:bg-[#0027a2]`}
                      >
                        <CalendarClock size={15} aria-hidden="true" />
                        Reprogramar
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditOpen(true)}
                        className={`inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-[#C9D7EC] bg-white text-sm font-semibold text-[#011140] hover:bg-[#EEF3FB]`}
                      >
                        <Pencil size={15} aria-hidden="true" />
                        Editar
                      </button>
                    )}
                    
                    {puedeExportarActa && (
                      <>
                        <button
                          type="button"
                          onClick={() => void descargarActa('pdf')}
                          disabled={!iniciado}
                          className="inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0439D9] px-4 text-sm font-semibold text-white hover:bg-[#0027a2] disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                        >
                          {iniciado ? <Download size={15} aria-hidden="true" /> : <Lock size={15} aria-hidden="true" />}
                          PDF
                        </button>

                        <button
                          type="button"
                          onClick={() => void descargarActa('xlsx')}
                          disabled={!iniciado}
                          className="inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#B8CBEF] bg-white px-4 text-sm font-semibold text-[#0439D9] hover:bg-[#F1F6FF] disabled:cursor-not-allowed disabled:border-none disabled:bg-slate-100 disabled:text-slate-400"
                        >
                          {iniciado ? <FileSpreadsheet size={15} aria-hidden="true" /> : <Lock size={15} aria-hidden="true" />}
                          Excel
                        </button>
                      </>
                    )}
                  </div>
                  {puedeCancelar && !cancelado && (
                    <div className="mt-2 flex justify-end">
                      <button type="button" onClick={() => setCancelOpen(true)}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-red-600 hover:bg-red-50">
                        <Trash2 size={14} aria-hidden="true" />
                        Eliminar examen
                      </button>
                    </div>
                  )}
                  </div>
                )}
                <CronometroExamen examen={examen} className="mt-3" />
                {!cancelado && veControl(auth) && examen.fecha === fechaLocal(new Date(ahoraServidorMs())) && (
                  <Link to={`/dashboard/control/${examen.idExamen}`}
                    className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-[#0439D9] bg-white px-4 text-sm font-bold text-[#0439D9] hover:bg-[#F1F6FF] sm:w-auto">
                    <ClipboardCheck size={15} aria-hidden="true" />
                    {registraControl(auth) ? 'Iniciar control' : 'Ver control'} de este examen
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                )}
              </section>
              
              <HistorialSesiones idExamen={examen.idExamen} idParalelo={examen.idParalelo} recarga={recargaSesiones} />

              <div className="-mx-3 overflow-x-auto px-3 sm:mx-0 sm:px-0">
                <div role="tablist" className="flex min-w-max gap-6 border-b border-[#EDF1F7] px-1">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'normas'}
                    onClick={() => setTab('normas')}
                    className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-semibold ${
                      tab === 'normas' ? 'border-[#0439D9] text-[#0439D9]' : 'border-transparent text-[#627A9B] hover:text-[#011140]'
                    }`}
                  >
                    <FileText size={16} aria-hidden="true" />
                    Configuración y Normas
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'habilitados'}
                    onClick={() => setTab('habilitados')}
                    className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-semibold ${
                      tab === 'habilitados' ? 'border-[#0439D9] text-[#0439D9]' : 'border-transparent text-[#627A9B] hover:text-[#011140]'
                    }`}
                  >
                    <Users size={16} aria-hidden="true" />
                    Estudiantes Habilitados
                    {habilitadosCount !== null && (
                      <span className="rounded-full bg-[#E9F1FF] px-2 py-0.5 text-[11px] font-bold text-[#0439D9]">
                        {habilitadosCount}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {/* Exámenes de antes del tipo (V69): se les pone aunque hayan finalizado. */}
              {puedeEditar && !cancelado && !examen.tipo && <PonerTipoExamen examen={examen} onActualizado={setExamen} />}

              {tab === 'normas' ? (
                <div className="flex flex-col gap-4">
                  <section className="rounded-2xl border border-[#D8E3F5] bg-white p-4 shadow-sm sm:px-5">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#E9F1FF] text-[#0439D9]">
                          <Monitor size={15} aria-hidden="true" />
                        </span>
                        <h2 className="text-xs font-bold uppercase tracking-wide text-[#011140] sm:text-sm">
                          Datos generales del examen
                        </h2>
                      </div>
                      <span className="shrink-0 rounded-md border border-[#D8E3F5] bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-semibold text-[#627A9B]">
                        CONF-{codigoExamen(examen)}
                      </span>
                    </div>
                    <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      <DatoTile
                        className="sm:col-span-2 lg:col-span-1"
                        label="Asignatura"
                        value={examen.asignatura}
                        hint={`Código: ${examen.sigla || '—'}${examen.docente ? ` · ${examen.docente}` : ''}`}
                      />
                      <DatoTile
                        label="Fecha programada"
                        value={formatFecha(examen.fecha)}
                        hint={semana ? `Semana ${semana}` : undefined}
                        hintClass="font-medium text-[#15803D]"
                      />
                      <DatoTile
                        label="Horario y duración"
                        value={`${horaCorta(examen.horaInicio)} – ${horaFin}`}
                        hint={`${examen.duracionMinutos} minutos continuos`}
                      />
                      <DatoTile
                        className="sm:col-span-2 lg:col-span-1"
                        label="Ambiente asignado"
                        value={examen.ambienteNombre}
                        hint={
                          <span className="inline-flex items-center gap-1">
                            <Check size={12} aria-hidden="true" /> Sin conflictos
                          </span>
                        }
                        hintClass="font-medium text-[#15803D]"
                      />
                    </dl>
                  </section>

                  <PersonalControlSeccion idExamen={examen.idExamen} puedeAsignar={gestionaExamenes && !finalizado && !cancelado}
                    aulas={(examen.aulas?.length ? examen.aulas : [{ idAmbiente: examen.idAmbiente, nombre: examen.ambienteNombre }])} />

                  <section className="rounded-2xl border border-[#D8E3F5] bg-white p-4 shadow-sm sm:px-5">
                    <div className="mb-1 flex items-center gap-2.5">
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#E9F1FF] text-[#0439D9]">
                        <ShieldCheck size={15} aria-hidden="true" />
                      </span>
                      <h2 className="text-sm font-bold uppercase tracking-wide text-[#011140]">
                        Normas generales del examen
                      </h2>
                    </div>
                    <p className="mb-3 text-xs text-[#627A9B]">
                      Reglamento y directivas obligatorias para todos los postulantes habilitados.
                    </p>
                    {examen.normasGenerales?.length ? (
                      <ul className="flex flex-col gap-2">
                        {examen.normasGenerales.map((norma, index) => (
                          <li key={`${index}-${norma}`} className="flex items-start gap-3 rounded-lg border border-[#EDF1F7] bg-[#F8FAFC] px-3 py-3 text-sm text-[#011140] min-[960px]:bg-white min-[960px]:py-2.5">
                            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[#FDE68A] bg-[#FEF3C7] text-[11px] font-bold text-[#B45309]">
                              {index + 1}
                            </span>
                            <span className="leading-relaxed">{norma}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm text-gray-500">Sin normas generales registradas.</p>
                    )}
                  </section>

                  <section className="rounded-2xl border border-[#D8E3F5] bg-white p-4 shadow-sm sm:px-5">
                    <div className="mb-1 flex items-center gap-2.5">
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#E9F1FF] text-[#0439D9]">
                        <UserRoundCheck size={15} aria-hidden="true" />
                      </span>
                      <h2 className="text-sm font-bold uppercase tracking-wide text-[#011140]">
                        Normas particulares por estudiante
                      </h2>
                    </div>
                    <p className="mb-3 text-xs text-[#627A9B]">
                      Excepciones y adaptaciones curriculares o de accesibilidad asignadas a postulantes específicos.
                    </p>
                    {examen.normasParticulares?.length ? (
                      <ul className="flex flex-col gap-2">
                        {examen.normasParticulares.map((norma, index) => {
                          const datos = norma.idEstudiante != null ? datosNormas.get(norma.idEstudiante) : undefined
                          return (
                            <li key={`${norma.estudiante}-${index}`} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 rounded-lg border border-[#EDF1F7] bg-[#F8FAFC] px-3 py-3 min-[960px]:bg-white">
                              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-xs font-bold min-[960px]:row-span-2 ${PARTICULAR_PALETTES[index % PARTICULAR_PALETTES.length]}`}>
                                {initialsOfName(norma.estudiante)}
                              </span>
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[#011140]">{norma.estudiante}</p>
                                {datos && (
                                  <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#627A9B]">
                                    <span className="rounded bg-[#EEF2F7] px-1.5 py-0.5 font-mono text-[#344054]">Cód: {datos.codigoSis}</span>
                                    <span aria-hidden="true">•</span>
                                    <span>CI: {datos.ci || "—"}</span>
                                  </p>
                                )}
                              </div>
                              <div className="col-span-2 mt-2 flex items-start gap-2 min-[960px]:col-span-1 min-[960px]:col-start-2 min-[960px]:mt-1.5">
                                <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide min-[960px]:text-[9px] ${ADAPTACION_PALETTES[index % ADAPTACION_PALETTES.length]}`}>
                                  Adaptación
                                </span>
                                <p className="text-xs leading-relaxed text-[#011140]">{norma.texto}</p>
                              </div>
                            </li>
                          )
                        })}
                      </ul>
                    ) : (
                      <p className="text-sm text-gray-500">Sin normas particulares.</p>
                    )}
                  </section>
                </div>
              ) : (
                <EstudiantesHabilitadosTab
                  idExamen={examen.idExamen}
                  idParalelo={examen.idParalelo}
                  isAdmin={gestionaHabilitacion}
                  soloLectura={soloLecturaHabilitacion}
                  examenResumen={`${examen.asignatura} · ${formatFecha(examen.fecha)} · ${examen.ambienteNombre}`}
                  onCountChange={setHabilitadosCount}
                />
              )}
            </div>
          )}
        </div>
        
        <ResultadoModal resultado={resultadoActa} onClose={() => setResultadoActa(null)} />
        <VistaPreviaExamen idExamen={idExamen ?? null} formato={previaActa} onClose={() => setPreviaActa(null)} />
        <MobileBottomNav />
        
        {reprogramarOpen && examen && (
          <ReprogramarExamenModal
            examen={examen}
            onClose={() => setReprogramarOpen(false)}
            onReprogramado={() => {
              setReprogramarOpen(false)
              setRecargaSesiones((n) => n + 1)
              void load()
            }}
          />
        )}
        
        <EditExamenModal
          isOpen={editOpen}
          examen={examen}
          onClose={() => setEditOpen(false)}
          onSuccess={(actualizado) => {
            setEditOpen(false)
            if (actualizado.idParalelo !== idParalelo) {
              navigate(`/dashboard/examenes/${actualizado.idExamen}/${actualizado.idParalelo}`, { replace: true })
            } else {
              void load()
            }
          }}
        />
        
        {cancelOpen && examen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-sm rounded-2xl border border-[#D8E3F5] bg-white p-6 shadow-xl">
              <h3 className="text-base font-bold text-[#011140]">¿Eliminar examen?</h3>
              <p className="mt-2 text-sm text-gray-600">
                Se marcará como <span className="font-semibold text-red-600">cancelado</span> el examen de{' '}
                <span className="font-semibold">{examen.asignatura}</span> ({formatFecha(examen.fecha)}).
              </p>
              <div className="mt-5 flex gap-3">
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => setCancelOpen(false)}
                  className="flex-1 rounded-lg border border-gray-200 bg-white py-2.5 text-sm font-medium text-[#011140] hover:bg-gray-50 disabled:opacity-50"
                >
                  Volver
                </button>
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={async () => {
                    setCancelling(true)
                    try {
                      await cancelarExamen(examen.idExamen, examen.idParalelo)
                      navigate('/dashboard/examenes', { replace: true })
                    } catch {
                      setError('No se pudo cancelar el examen.')
                      setCancelOpen(false)
                    } finally {
                      setCancelling(false)
                    }
                  }}
                  className="flex-1 rounded-lg bg-red-600 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {cancelling ? 'Eliminando…' : 'Sí, eliminar'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </PanelLayout>
  )
}