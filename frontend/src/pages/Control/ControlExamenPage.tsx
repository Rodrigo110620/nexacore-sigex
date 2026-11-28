import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowRight, Building2, DoorOpen, ScanLine, TriangleAlert, Download, CalendarDays, Clock, User, Lock, CloudDownload, CloudOff, CheckCircle2 } from 'lucide-react'
import PanelLayout from '../../components/layout/PanelLayout'
import MobileBottomNav from '../../components/navigation/MobileBottomNav'
import ResumenExamenCards from '../../components/control/ResumenExamenCards'
import EstudiantesExamenSeccion from '../../components/control/EstudiantesExamenSeccion'
import useExamen from '../../hooks/useExamen'
import useEstudiantesExamen from '../../hooks/useEstudiantesExamen'
import CronometroExamen from '../../components/examenes/CronometroExamen'
import ResultadoModal, { type Resultado } from '../../components/ui/ResultadoModal'
import { useAuth } from '../../context/AuthContext'
import { registraControl, tienePermiso } from '../../utils/permisos'
import VistaPreviaExamen from '../../components/examenes/VistaPreviaExamen'
import IngresosRecientesCard from '../../components/control/IngresosRecientesCard'
import { listarEstudiantesExamen, type OcupacionAula } from '../../services/controlExamenService'
import { addMinutes, formatFecha, horaCorta, materiaYGrupo } from '../../utils/examenFormat'
import { marcarPreparado, preparadoEn, prepararExamenSinConexion, prepararSiHaceFalta } from '../../services/controlOfflinePreparationService'
import { miAsignacion } from '../../services/personalControlService'
import { AlmacenLlenoError } from '../../services/controlOfflineService'

const PREPARAR_CADA_MS = 5 * 60 * 1000

/** «hace un momento», «hace 3 min», «a las 08:40». */
function haceCuanto(ms: number, ahoraMs: number): string {
  const minutos = Math.floor(Math.max(0, ahoraMs - ms) / 60_000)
  if (minutos < 1) return 'hace un momento'
  if (minutos < 60) return `hace ${minutos} min`
  return `a las ${new Date(ms).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false })}`
}

/** Con su propio reloj (hora del dispositivo, como la de la preparación): así no re-renderiza toda la página. */
function HaceCuanto({ ms }: { ms: number }) {
  const [ahoraMs, setAhoraMs] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setAhoraMs(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])
  return <>{haceCuanto(ms, ahoraMs)}</>
}

export default function ControlExamenPage() {
  const idExamen = Number(useParams().idExamen)
  const idValido = Number.isInteger(idExamen) && idExamen > 0
  const examen = useExamen(idExamen)
  const datos = useEstudiantesExamen(idExamen)
  const ubicacion = examen && [examen.ambienteUbicacion, examen.ambienteNombre].filter(Boolean).join(' · ')
  const ambienteAcceso = examen?.ambienteNombre
    ? /^aula\b/i.test(examen.ambienteNombre) ? examen.ambienteNombre : `Aula ${examen.ambienteNombre}`
    : 'Aula'

  const auth = useAuth()
  const puedeExportar = tienePermiso(auth, 'REPORTES_EXPORTAR')

  // El estado llega calculado con la hora (programado, en_curso, finalizado, cancelado).
  const estadoExamen = examen?.estado?.toUpperCase() || 'PROGRAMADO'
  const examenIniciado = estadoExamen === 'EN_CURSO' || estadoExamen === 'FINALIZADO'

  // DASH-05: el Excel se descarga con el nombre del servidor; si falla (por ejemplo, 409), aviso del sistema.
  const [resultado, setResultado] = useState<Resultado | null>(null)
  // DASH-04 (acta en PDF) y DASH-05 (asistencia en Excel), como en la sección 12 del diseño.
  // Antes de descargar se ve la vista previa (el PDF tal cual; el Excel, sus primeras filas).
  const [previa, setPrevia] = useState<'pdf' | 'xlsx' | null>(null)
  const [preparandoOffline, setPreparandoOffline] = useState(false)
  // V66: el aula a cargo de este control cuando el examen se reparte en varias.
  const [miAula, setMiAula] = useState<string | null>(null)
  useEffect(() => {
    if (!idValido) return
    let vigente = true
    miAsignacion(idExamen).then((a) => { if (vigente) setMiAula(a?.ambiente ?? null) }).catch(() => undefined)
    return () => { vigente = false }
  }, [idExamen, idValido])
  const [preparacionOffline, setPreparacionOffline] = useState<string | null>(null)
  // Se prepara solo: al entrar y cada 5 minutos se vuelve a descargar si lo guardado tiene más de 10 minutos.
  const [ultimaPreparacion, setUltimaPreparacion] = useState<number | null>(() => (idValido ? preparadoEn(idExamen) : null))
  useEffect(() => {
    if (!idValido) return
    let vigente = true
    const revisar = () => {
      void prepararSiHaceFalta(idExamen).then(() => { if (vigente) setUltimaPreparacion(preparadoEn(idExamen)) })
    }
    revisar()
    const intervalo = window.setInterval(revisar, PREPARAR_CADA_MS)
    window.addEventListener('online', revisar)
    return () => { vigente = false; window.clearInterval(intervalo); window.removeEventListener('online', revisar) }
  }, [idExamen, idValido])
  const sinConexionDesde = datos.pagina?.sinConexionDesde ?? datos.resumen?.sinConexionDesde
  const prepararOffline = async () => {
    if (!idValido || preparandoOffline) return
    setPreparandoOffline(true)
    setPreparacionOffline(null)
    try {
      const resultado = await prepararExamenSinConexion(idExamen)
      marcarPreparado(idExamen)
      setUltimaPreparacion(preparadoEn(idExamen))
      setPreparacionOffline(`Listo para trabajar sin conexión: ${resultado.estudiantes} estudiantes, sus fichas y ${resultado.fotos} ${resultado.fotos === 1 ? 'foto quedaron guardadas' : 'fotos quedaron guardadas'} en este dispositivo.`)
    } catch (err) {
      const r = (err as { response?: { status?: number; data?: { mensaje?: string } } }).response
      setPreparacionOffline(err instanceof AlmacenLlenoError
        ? 'No se pudo guardar el examen sin conexión: el dispositivo no tiene espacio. Libera espacio en el navegador e inténtalo de nuevo.'
        : !r
        ? 'No se pudo completar la preparación: no hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.'
        : r.status === 401 || r.status === 403
          ? 'No se pudo completar la preparación: tu cuenta no tiene acceso al control de este examen.'
          : `No se pudo completar la preparación${r.data?.mensaje ? `: ${r.data.mensaje}` : ' por un error del servidor'}. Inténtalo de nuevo.`)
    } finally {
      setPreparandoOffline(false)
    }
  }
  // La tabla completa va oculta: el panel muestra solo «Ingresos recientes» (sección 11).
  // Desde «Incidencias de hoy» (?estudiante=): la tabla se abre en la página de ese estudiante y lo resalta.
  const estudianteFoco = Number(useSearchParams()[0].get('estudiante')) || null
  const registra = registraControl(auth)
  // Desde «Incidencias de hoy» (?estudiante=) se abre directo la lista con ese estudiante.
  const [vistaPanel, setVistaPanel] = useState<'ingresos' | 'estudiantes'>(estudianteFoco != null ? 'estudiantes' : 'ingresos')
  const { setPage, pagina } = datos
  const [buscado, setBuscado] = useState<number | null>(null)
  useEffect(() => {
    if (estudianteFoco == null || buscado === estudianteFoco) return
    let vigente = true
    // Busca en qué página está (mismo tamaño de página que la tabla); como mucho 20 páginas.
    const tamano = window.innerWidth < 768 ? 3 : 5
    void (async () => {
      for (let p = 0; p < 20 && vigente; p++) {
        const r = await listarEstudiantesExamen(idExamen, 'TODOS', p, tamano).catch(() => null)
        if (!r || !vigente) return
        if (r.contenido.some((e) => e.idEstudiante === estudianteFoco)) { setPage(p); break }
        if (p + 1 >= r.totalPaginas) break
      }
      if (vigente) setBuscado(estudianteFoco)
    })()
    return () => { vigente = false }
  }, [estudianteFoco, buscado, idExamen, setPage])
  // Cuando la fila ya está en pantalla, la lleva a la vista (solo el contenido, no la ventana).
  useEffect(() => {
    if (estudianteFoco == null || buscado !== estudianteFoco || !pagina) return
    requestAnimationFrame(() => {
      // La primera visible: en celular la fila de la tabla de escritorio está oculta.
      const fila = [...document.querySelectorAll<HTMLElement>('[data-foco="true"]')].find((el) => el.offsetParent !== null)
      const main = fila?.closest('main')
      if (fila && main?.scrollTo) main.scrollTo({ top: main.scrollTop + fila.getBoundingClientRect().top - main.getBoundingClientRect().top - 120, behavior: 'smooth' })
    })
  }, [estudianteFoco, buscado, pagina])
  const descargar = (formato: 'pdf' | 'excel') => {
    if (!examenIniciado || !idValido) return
    setPrevia(formato === 'pdf' ? 'pdf' : 'xlsx')
  }

  if (datos.accesoDenegado) {
    return <PanelLayout compactDesktop topBarVariant="controlMinimal" title="CONTROL DE INGRESO" description="Acceso al examen">
      <div className="p-6" role="alert"><p className="text-sm text-[#B91C1C]">No tienes permiso para acceder a este examen.</p><Link to="/dashboard/control" className="mt-3 inline-block text-sm font-semibold text-[#0439D9]">Volver a Control</Link></div>
      <MobileBottomNav variant="controlDetail" />
    </PanelLayout>
  }

  return (
    <PanelLayout compactDesktop topBarVariant="controlMinimal" locationLabel={ubicacion} title="CONTROL DE INGRESO" description="Estudiantes asignados al examen y su habilitación.">
      <div className="flex w-full flex-col gap-3 px-4 py-3 pb-[calc(4.5rem+env(safe-area-inset-bottom))] sm:px-5 sm:pt-4 min-[960px]:pb-6">
        
        {/* Ruta del diseño (secciones 11 y 12): Control / materia · aula */}
        <nav aria-label="Ruta" className="text-xs text-[#64748B]">
          <Link to="/dashboard/control" className="hover:text-[#0439D9] hover:underline">Control</Link>
          {examen && <span>{'  /  '}{[materiaYGrupo(examen), examen.ambienteNombre && `Aula ${examen.ambienteNombre}`].filter(Boolean).join(' · ')}</span>}
        </nav>
        <section className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div className="min-w-0 flex-1">

            {/* Como en el diseño (sección 12): «Panel del examen» con su estado. */}
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <h1 className="text-xl font-bold text-[#011140]">
                Panel del examen
              </h1>
              
              <div className="flex">
                <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${
                  estadoExamen === 'EN_CURSO' 
                    ? 'bg-[#ECFDF3] text-[#15803D]' 
                    : estadoExamen === 'FINALIZADO'
                      ? 'bg-slate-100 text-slate-600'
                      : 'bg-[#EEF2FF] text-[#3730A3]' 
                }`}>
                  {estadoExamen === 'EN_CURSO' ? 'En curso' : estadoExamen === 'FINALIZADO' ? 'Finalizado' : 'Programado'}
                </span>
              </div>
            </div>
            
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#627A9B]">
              {examen && <span className="font-semibold text-[#011140]">{materiaYGrupo(examen)}</span>}
              {examen?.fecha && (
                <span className="flex items-center gap-1.5">
                  <CalendarDays size={14} className="text-[#627A9B]" />
                  {formatFecha(examen.fecha)}
                </span>
              )}
              {examen?.horaInicio && (
                <span className="flex items-center gap-1.5">
                  <Clock size={14} className="text-[#627A9B]" />
                  {horaCorta(examen.horaInicio)} – {addMinutes(examen.horaInicio, examen.duracionMinutos)}
                </span>
              )}
              {examen?.docente && (
                <span className="flex items-center gap-1.5">
                  <User size={14} className="text-[#627A9B]" />
                  Docente: {examen.docente}
                </span>
              )}
              {examen?.ambienteNombre && (
                <span className="flex items-center gap-1.5">
                  <Building2 size={14} className="text-[#627A9B]" />
                  Aula {examen.ambienteNombre}
                </span>
              )}
            </div>
          </div>

          {puedeExportar && (
            <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
              <div className="flex flex-wrap gap-2.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => void descargar('pdf')}
                  disabled={!examenIniciado}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0439D9] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#032db0] disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 disabled:shadow-none"
                >
                  <Download size={16} aria-hidden="true" />
                  Descargar PDF
                </button>
                <button
                  type="button"
                  onClick={() => void descargar('excel')}
                  disabled={!examenIniciado}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#B8CBEF] bg-white px-4 py-2.5 text-sm font-semibold text-[#0439D9] shadow-sm transition-colors hover:bg-[#F1F6FF] disabled:cursor-not-allowed disabled:border-transparent disabled:bg-slate-100 disabled:text-slate-400 disabled:shadow-none"
                >
                  <Download size={16} aria-hidden="true" />
                  Descargar Excel
                </button>
              </div>

              {!examenIniciado && (
                <span className="flex items-center gap-1 text-[11px] font-semibold text-[#B45309] sm:text-xs">
                  <Lock size={12} /> El examen aún no ha iniciado
                </span>
              )}
            </div>
          )}
        </section>

        {miAula && (examen?.aulas?.length ?? 0) > 1 && (
          <p role="status" className="flex items-center gap-2 rounded-xl border border-[#B8CBEF] bg-[#EEF3FF] px-3 py-2 text-sm text-[#011140]">
            <span className="rounded-md bg-[#0439D9] px-2 py-0.5 text-xs font-bold text-white">Tu aula: {miAula}</span>
            <span className="text-xs text-[#45628D]">El examen se reparte en {examen?.aulas?.length} aulas; controlas el ingreso de esta.</span>
          </p>
        )}

        <section className="flex flex-col gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs text-[#23406f] sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="flex items-center gap-1.5 font-semibold">
              {sinConexionDesde != null
                ? <><CloudOff size={14} aria-hidden="true" /> Sin conexión: mostrando lo guardado <HaceCuanto ms={sinConexionDesde} /></>
                : ultimaPreparacion != null
                  ? <><CheckCircle2 size={14} className="text-green-700" aria-hidden="true" /> Listo sin conexión · actualizado <HaceCuanto ms={ultimaPreparacion} /></>
                  : 'Preparando para trabajar sin conexión…'}
            </p>
            <p className="mt-0.5">Los estudiantes, sus fichas, fotos e ingresos se guardan solos en este dispositivo y se actualizan cada pocos minutos. Si se cae el servidor o el internet, sigues registrando y se envía al volver.</p>
          </div>
          <button type="button" onClick={() => void prepararOffline()} disabled={!idValido || preparandoOffline}
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#0439D9] px-4 py-2 font-semibold text-white disabled:opacity-60">
            <CloudDownload size={16} aria-hidden="true" />
            {preparandoOffline ? 'Actualizando…' : 'Actualizar ahora'}
          </button>
        </section>
        {preparacionOffline && <p role="status" className={`flex items-start gap-2 rounded-lg border p-3 text-xs font-semibold ${preparacionOffline.startsWith('Listo') ? 'border-green-300 bg-green-50 text-green-800' : 'border-red-300 bg-red-50 text-red-800'}`}>
          {preparacionOffline.startsWith('Listo') && <CheckCircle2 size={16} className="shrink-0" aria-hidden="true" />}
          {preparacionOffline}
        </p>}

        {examen && <CronometroExamen examen={examen} />}
        
        {idValido ? (
          <>
            <section
              className="flex flex-col gap-3 rounded-xl p-3 text-white shadow-sm sm:p-5 lg:flex-row lg:items-center lg:justify-between lg:gap-4"
              style={{ background: 'linear-gradient(90deg, #011140 0%, #0439D9 100%)' }}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 sm:h-11 sm:w-11">
                  <DoorOpen size={20} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-[9px] font-semibold uppercase tracking-wide text-white/70 sm:text-[10px]">Protocolo de autenticación rápida</p>
                  <p className="text-xs font-bold sm:text-base">Apertura de Acceso al {ambienteAcceso}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2 [&>*]:min-w-0 [&>*]:flex-1 lg:justify-end lg:[&>*]:flex-none">
                <Link
                  to={`/dashboard/control/${idExamen}/informacion`}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/50 min-h-11 px-2 py-2 text-center text-[13px] font-semibold text-white hover:bg-white/10 sm:w-auto sm:px-4 sm:py-2.5 sm:text-sm"
                >
                  <TriangleAlert size={16} aria-hidden="true" className="shrink-0" />
                  <span className="truncate">Información<span className="hidden sm:inline"> de ingreso</span></span>
                </Link>
                {/* Iniciar el control es del CONTROL (y del docente); el ADMIN lo supervisa. */}
                {registra && (
                <Link
                  to={`/dashboard/control/${idExamen}/identificar`}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-white min-h-11 px-2 py-2 text-center text-[13px] font-semibold text-[#0439D9] hover:bg-[#E9F1FF] sm:w-auto sm:px-4 sm:py-2.5 sm:text-sm"
                >
                  <ScanLine size={16} aria-hidden="true" className="hidden shrink-0 min-[400px]:block" />
                  <span className="truncate">Iniciar control<span className="hidden sm:inline"> de ingreso</span></span>
                  <ArrowRight size={16} aria-hidden="true" className="hidden shrink-0 min-[400px]:block" />
                </Link>
                )}
              </div>
            </section>
            <div className="mt-4">
              <AvisoAforo aulas={datos.resumen?.aulas} />
              <ResumenExamenCards resumen={datos.resumen} idExamen={idExamen} />
            </div>
            {/* Dos pestañas al mismo nivel: lo último que pasó en la puerta y la lista completa del examen. */}
            <div role="tablist" aria-label="Ingresos y estudiantes" className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-[#E9EFF8] p-1 sm:inline-grid sm:w-auto">
              {([['ingresos', 'Ingresos recientes', 'Ingresos'], ['estudiantes', 'Estudiantes del examen', 'Estudiantes']] as const).map(([id, texto, corto]) => (
                <button key={id} type="button" role="tab" id={`pestana-${id}`} aria-selected={vistaPanel === id} aria-controls={`panel-${id}`}
                  onClick={() => setVistaPanel(id)}
                  aria-label={texto}
                  className={`min-h-10 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold transition-colors sm:px-5 ${vistaPanel === id ? 'bg-white text-[#0439D9] shadow-sm' : 'text-[#45628D] hover:text-[#011140]'}`}>
                  <span className="sm:hidden">{corto}</span><span className="hidden sm:inline">{texto}</span>
                </button>
              ))}
            </div>
            <div id={`panel-${vistaPanel}`} role="tabpanel" aria-labelledby={`pestana-${vistaPanel}`} className="mt-3">
              {vistaPanel === 'ingresos' ? (
                <IngresosRecientesCard idExamen={idExamen} />
              ) : (
                <div id="estudiantes-examen-tabla">
                  <EstudiantesExamenSeccion idExamen={idExamen} examen={[examen?.asignatura, examen?.ambienteNombre].filter(Boolean).join(' · ')} datosExamen={examen} {...datos} resaltar={estudianteFoco} />
                </div>
              )}
            </div>
          </>
        ) : (
          <p className="text-sm text-[#B91C1C]">El examen indicado no es válido.</p>
        )}
      </div>
      <ResultadoModal resultado={resultado} onClose={() => setResultado(null)} />
      <VistaPreviaExamen idExamen={idValido ? Number(idExamen) : null} formato={previa} onClose={() => setPrevia(null)} />
      <MobileBottomNav variant="controlDetail" />
    </PanelLayout>
  )
}

/**
 * DASH-03 (alerta de aforo): avisa si un aula del examen está llena o casi llena (90 % o más), con su ocupación.
 * Se actualiza con el resumen del examen, que llega en vivo.
 */
function AvisoAforo({ aulas }: { aulas?: OcupacionAula[] }) {
  const alertas = (aulas ?? []).filter((a) => a.estado === 'LLENA' || a.estado === 'CASI_LLENA')
  if (!alertas.length) return null
  return (
    <div role="alert" className="flex flex-col gap-2">
      {alertas.map((a) => {
        const llena = a.estado === 'LLENA'
        return (
          <p key={a.idAmbiente} className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${llena ? 'border-red-200 bg-red-50 text-red-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
            <TriangleAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              <b>Aula {a.nombre} {llena ? 'llena' : 'casi llena'}</b> · {a.ocupados}/{a.capacidad} estudiantes dentro.
              {llena ? ' Envía a los siguientes estudiantes a otra aula del examen o trasládalos.' : ' Prepara otra aula por si llegan más estudiantes.'}
            </span>
          </p>
        )
      })}
    </div>
  )
}

