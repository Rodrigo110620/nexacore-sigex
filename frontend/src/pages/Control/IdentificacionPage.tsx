import { useEffect, useRef, useState } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import { activarSonido, sonar, sonidoActivo } from '../../utils/sonido'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Building2 } from 'lucide-react'
import PanelLayout from '../../components/layout/PanelLayout'
import ControlIngresoHeader from '../../components/control/ControlIngresoHeader'
import MecanismoSelector, { type Mecanismo } from '../../components/control/MecanismoSelector'
import BusquedaEstudianteForm from '../../components/control/BusquedaEstudianteForm'
import EscanerQr from '../../components/control/EscanerQr'
import { DURACION_MINIMA_VERIFICACION_MS } from '../../hooks/useEscanerQr'
import ResultadoEstudianteCard from '../../components/control/ResultadoEstudianteCard'
import EstudianteNoVinculadoModal from '../../components/control/EstudianteNoVinculadoModal'
import VerificacionHabilitacionModal from '../../components/control/VerificacionHabilitacionModal'
import QrInvalidoModal from '../../components/control/QrInvalidoModal'
import ReporteQrDuplicadoModal from '../../components/control/ReporteQrDuplicadoModal'
import useIdentificacion from '../../hooks/useIdentificacion'
import useExamen from '../../hooks/useExamen'
import useResumenesExamenes from '../../hooks/useResumenesExamenes'
import useEnVivo from '../../hooks/useEnVivo'
import { useAuth } from '../../context/AuthContext'
import { identificarEstudiante, type EstudianteIdentificado } from '../../services/identificacionService'
import { obtenerContextoControl } from '../../services/controlIngresoService'
import { isNetworkError, isOffline } from '../../utils/examFormUtils'
import { tienePermiso } from '../../utils/permisos'
import { contextoControlGuardado } from '../../services/controlOfflineService'
import { ETIQUETA_METODO_IDENTIFICACION, type MetodoIdentificacionReporte } from '../../services/reporteQrDuplicadoService'

const SIN_CONEXION_VERIFICAR =
  'Sin conexión a Internet: no se pudo verificar la habilitación del estudiante. No se confirma ningún estado; vuelve a presionar Continuar cuando recuperes la conexión.'
/** Control de ingreso: identificar al estudiante por código universitario, CI o QR dentro de un examen. */
export default function IdentificacionPage() {
  const auth = useAuth()
  const navigate = useNavigate()
  const puedeContinuar = tienePermiso(auth, 'CONTROL_INGRESO_TODOS', 'CONTROL_INGRESO_PROPIOS')
  const idExamen = Number(useParams().idExamen)
  const idValido = Number.isInteger(idExamen) && idExamen > 0
  const [searchParams] = useSearchParams()
  // ?modo=qr abre directo la cámara («Escanear QR» del inicio); ?modo=ci o codigo, la búsqueda (por defecto, código).
  const [tipo, setTipo] = useState<Mecanismo>(() => {
    const modo = searchParams.get('modo')
    return modo === 'qr' || modo === 'ci' ? modo : 'codigo'
  })
  const [reinicios, setReinicios] = useState(0)
  const examen = useExamen(idExamen)
  // Cómo va el ingreso (ingresados de los habilitados), en vivo: se ve en la cabecera.
  const { resumenes, recargar: recargarAvance } = useResumenesExamenes(idValido ? [idExamen] : [])
  useEnVivo((c) => c.idExamen === idExamen, recargarAvance)
  const resumen = resumenes[idExamen]
  const avance = resumen && resumen !== 'error' ? { ingresados: resumen.ingresados, habilitados: resumen.habilitados } : null
  const { busqueda, buscar, buscarQr, reset } = useIdentificacion(idExamen)
  const [modalVerificacionOpen, setModalVerificacionOpen] = useState(false)
  // Estado de habilitación consultado de nuevo al presionar Continuar (ACCS-03): nunca se asume.
  const [estudianteVerificado, setEstudianteVerificado] = useState<EstudianteIdentificado | null>(null)
  // Aula donde está realmente asignado el estudiante (puede haber cambiado por reasignación).
  const [aulaEstudiante, setAulaEstudiante] = useState<string | null>(null)
  const [verificando, setVerificando] = useState(false)
  // El aviso queda ligado al estudiante con el que se intentó continuar; otra búsqueda lo oculta.
  const [errorVerificacion, setErrorVerificacion] = useState<{ para: EstudianteIdentificado; mensaje: string } | null>(null)
  const [errorContinuar, setErrorContinuar] = useState<string | null>(null)
  const [qrInvalidoOpen, setQrInvalidoOpen] = useState(false)
  const [reporteQrOpen, setReporteQrOpen] = useState(false)
  const lecturaQrActual = useRef(0)
  useEffect(() => () => { lecturaQrActual.current += 1 }, [])

  // El ojo de "Control del examen" llega con ?codigo=: se busca una sola vez por código universitario.
  const codigoUrl = searchParams.get('codigo')?.trim() ?? ''
  const [valorInicial, setValorInicial] = useState(codigoUrl)
  const buscoCodigoUrl = useRef(false)
  useEffect(() => {
    if (buscoCodigoUrl.current || !codigoUrl || !idValido) return
    buscoCodigoUrl.current = true
    void buscar('codigo', codigoUrl)
  }, [codigoUrl, idValido, buscar])

  const limpiarVerificacion = () => {
    lecturaQrActual.current += 1
    setModalVerificacionOpen(false)
    setReporteQrOpen(false)
    setEstudianteVerificado(null)
    setAulaEstudiante(null)
    setErrorVerificacion(null)
    setErrorContinuar(null)
  }

  const cambiarMecanismo = (nuevo: Mecanismo) => {
    setTipo(nuevo)
    setValorInicial('')
    limpiarVerificacion()
    setQrInvalidoOpen(false)
    reset()
  }

  // Cambiar la key remonta el formulario con el input vacío, sin tocar el mecanismo.
  const cambiarEstudiante = () => {
    limpiarVerificacion()
    reset()
    setValorInicial('')
    setQrInvalidoOpen(false)
    setReinicios((n) => n + 1)
  }

  const regresarAControl = () => {
    navigate(`/dashboard/control/${idExamen}`)
  }

  // HABILITADO y DESHABILITADO llegan como "encontrado"; NO_VINCULADO no permite continuar.
  const estudiante = busqueda.status === 'encontrado' ? busqueda.estudiante : null
  const estudianteConIngreso = estudiante?.ingresoRegistrado ? estudiante : null
  const qrVencido = busqueda.status === 'qr_vencido' ? busqueda : null
  const estudianteIncidencia = qrVencido?.estudiante ?? estudianteConIngreso
  const titular = estudianteIncidencia ? `${estudianteIncidencia.nombre} ${estudianteIncidencia.apellidos}` : ''
  const metodoIdentificacion: MetodoIdentificacionReporte = tipo === 'qr' ? 'QR' : tipo === 'ci' ? 'CI' : 'CODIGO_SIS'

  const onContinuar = (estudianteSeleccionado: EstudianteIdentificado) => {
    setErrorContinuar(null)
    const ingreso = tipo === 'qr' ? 'normal' : `manual&identificacion=${metodoIdentificacion}`
    navigate(`/dashboard/control-ingresos/${estudianteSeleccionado.idEstudiante}/${idExamen}?ingreso=${ingreso}`)
  }

  // Continuar siempre pasa por la verificación de habilitación (ACCS-03/04), consultada otra vez al servidor.
  const manejarContinuar = async () => {
    if (!estudiante || verificando) return
    setErrorVerificacion(null)
    // Sin internet, o con el servidor caído: la ficha preparada en el dispositivo.
    const desdeGuardado = () => {
      const contexto = contextoControlGuardado(estudiante.idEstudiante, idExamen)
      if (!contexto) {
        setErrorVerificacion({ para: estudiante, mensaje: 'Sin conexión: la ficha de este estudiante no fue cargada previamente.' })
        return
      }
      setEstudianteVerificado(estudiante)
      setAulaEstudiante(contexto.ambiente ?? null)
      setModalVerificacionOpen(true)
    }
    if (isOffline()) { desdeGuardado(); return }
    setVerificando(true)
    try {
      setEstudianteVerificado(await identificarEstudiante(idExamen, 'codigo', estudiante.codigoSis))
      // Obtener el aula real donde está asignado el estudiante (puede haber cambiado por reasignación).
      try {
        const contexto = await obtenerContextoControl(estudiante.idEstudiante, idExamen)
        setAulaEstudiante(contexto.ambiente ?? null)
      } catch {
        // Si falla la consulta de contexto, se sigue sin el aula del estudiante y el modal usa la del examen.
        setAulaEstudiante(null)
      }
      setErrorContinuar(null)
      setModalVerificacionOpen(true)
    } catch (error) {
      if (isNetworkError(error) && contextoControlGuardado(estudiante.idEstudiante, idExamen)) { desdeGuardado(); return }
      setErrorVerificacion({
        para: estudiante,
        mensaje: isNetworkError(error)
          ? SIN_CONEXION_VERIFICAR
          : 'No se pudo verificar la habilitación del estudiante. Intenta de nuevo.',
      })
    } finally {
      setVerificando(false)
    }
  }

  const manejarQrLeido = async (contenido: string) => {
    const lectura = ++lecturaQrActual.current
    const inicioVerificacion = Date.now()
    const resultado = await buscarQr(contenido)
    const restante = DURACION_MINIMA_VERIFICACION_MS - (Date.now() - inicioVerificacion)
    if (restante > 0) await new Promise<void>((resolver) => setTimeout(resolver, restante))
    if (lectura !== lecturaQrActual.current) return
    if (resultado === 'invalido') { sonar('denegado'); setQrInvalidoOpen(true) }
    if (resultado === 'vencido') sonar('denegado')
  }
  const [conSonido, setConSonido] = useState(sonidoActivo)

  return (
    <PanelLayout topBarVariant="controlMinimal" locationLabel={examen && [examen.ambienteUbicacion, examen.ambienteNombre].filter(Boolean).join(' · ')} title="CONTROL DE INGRESO" description="Identifica al estudiante por código universitario, CI o QR.">
      <div className="w-full px-4 py-5 pb-[calc(4.5rem+env(safe-area-inset-bottom))] sm:px-5 sm:py-7 lg:pb-7">
        <div className="mb-2 flex justify-end">
          <button type="button" aria-pressed={conSonido} onClick={() => { activarSonido(!conSonido); setConSonido(!conSonido); if (!conSonido) sonar('autorizado') }}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#D8E3F5] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#45628D] hover:bg-[#F1F6FF]">
            {conSonido ? <Volume2 size={14} aria-hidden="true" /> : <VolumeX size={14} aria-hidden="true" />}
            {conSonido ? 'Sonido activado' : 'Sonido silenciado'}
          </button>
        </div>
        {examen && (
          <span className="mb-3 inline-flex max-w-full items-center gap-1 rounded-full border border-[#E2E6EC] bg-white px-2 py-1 text-[10px] text-[#344158] lg:hidden">
            <Building2 size={11} className="shrink-0" aria-hidden="true" />
            <span className="truncate">{[examen.ambienteUbicacion, examen.ambienteNombre].filter(Boolean).join(' · ')}</span>
          </span>
        )}
        <section className="overflow-hidden rounded-lg border border-[#E2E6EC] bg-white shadow-sm">
          <ControlIngresoHeader
            materia={examen?.asignatura}
            aula={examen?.ambienteNombre}
            fecha={examen?.fecha}
            hora={examen?.horaInicio}
            docente={examen?.docente}
            duracionMinutos={examen?.duracionMinutos}
            grupo={examen?.grupo}
            avance={avance}
            compact
          />
          {idValido ? (
            <div className="flex flex-col gap-4 p-4 sm:gap-5 sm:p-6">
              <MecanismoSelector value={tipo} onChange={cambiarMecanismo} />
              {tipo === 'qr' ? (
                <EscanerQr
                  key={reinicios}
                  onLeer={manejarQrLeido}
                  onReescanear={cambiarEstudiante}
                />
              ) : (
                <BusquedaEstudianteForm
                  key={`${tipo}-${reinicios}`}
                  tipo={tipo}
                  buscando={busqueda.status === 'loading'}
                  valorInicial={valorInicial}
                  onBuscar={(valor) => void buscar(tipo, valor)}
                />
              )}
              <div aria-live="polite" className="flex flex-col gap-2 text-sm text-[#011140]">
                {busqueda.status !== 'idle' && busqueda.status !== 'no_vinculado' && busqueda.status !== 'qr_invalido' && (
                  <p className="flex items-center gap-2 text-[9px] font-semibold uppercase tracking-wide text-[#627A9B] before:h-px before:flex-1 before:bg-[#E1E6EF] after:h-px after:flex-1 after:bg-[#E1E6EF] sm:text-[10px]">
                    Resultado
                  </p>
                )}
                {busqueda.status === 'loading' && <p>Buscando…</p>}
                {estudiante && <ResultadoEstudianteCard estudiante={estudiante} />}
                {estudianteIncidencia && (
                  <section className="rounded-md border border-red-200 bg-red-50 p-3 text-red-900">
                    {qrVencido && <p className="mb-1 font-semibold">Código QR vencido</p>}
                    <p>{tipo === 'qr' ? 'Este QR' : `El ${ETIQUETA_METODO_IDENTIFICACION[metodoIdentificacion]} consultado`} pertenece a <strong>{titular}</strong>.</p>
                    <p className="mt-1">{qrVencido
                      ? 'Pide al estudiante que actualice su QR.'
                      : 'Su ingreso a este examen ya está registrado.'}</p>
                    {puedeContinuar && estudianteIncidencia.estado !== 'NO_VINCULADO' && (
                      <>
                        <p className="mt-1">Si otra persona presentó el {ETIQUETA_METODO_IDENTIFICACION[metodoIdentificacion]}, reporta la incidencia.</p>
                        <button type="button" onClick={() => setReporteQrOpen(true)}
                          className="mt-3 min-h-9 rounded-md border border-red-700 bg-white px-3 font-semibold text-red-800 hover:bg-red-100">
                          Reportar incidencia
                        </button>
                      </>
                    )}
                  </section>
                )}
                {(busqueda.status === 'no_encontrado' || busqueda.status === 'error') && (
                  <p role="alert" className="text-[#B91C1C]">{busqueda.mensaje}</p>
                )}
                {estudiante && errorVerificacion?.para === estudiante && (
                  <p role="alert" className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">{errorVerificacion.mensaje}</p>
                )}
              </div>
              <div className="flex items-center justify-between border-t border-[#E1E6EF] pt-4 sm:pt-5">
                <button
                  type="button"
                  onClick={regresarAControl}
                  className="inline-flex h-9 items-center gap-2 rounded-md bg-[#F1F3F6] px-3.5 text-sm font-semibold text-[#526684] hover:bg-[#E8ECF2] sm:h-10 sm:px-4"
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  Regresar
                </button>
                <button
                  type="button"
                  disabled={!estudiante || !puedeContinuar || verificando}
                  aria-busy={verificando}
                  onClick={() => estudianteConIngreso ? onContinuar(estudianteConIngreso) : void manejarContinuar()}
                  title={!puedeContinuar ? 'Se requiere el rol ADMIN, CONTROL o DOCENTE para continuar' : undefined}
                  className="inline-flex h-9 items-center gap-2 rounded-md bg-[#0439D9] px-3.5 text-sm font-semibold text-white hover:bg-[#032db0] disabled:cursor-not-allowed disabled:opacity-50 sm:h-10 sm:px-4"
                >
                  {estudianteConIngreso ? 'Ver ingreso registrado' : 'Continuar'}
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              </div>
              {/* Fuera del aria-live: el diálogo se anuncia solo al recibir el foco. */}
              {busqueda.status === 'no_vinculado' && (
                <EstudianteNoVinculadoModal
                  estudiante={busqueda.estudiante}
                  idExamen={idExamen}
                  materia={examen?.asignatura}
                  aula={examen?.ambienteNombre}
                  onCerrar={cambiarEstudiante}
                />
              )}
              
              {modalVerificacionOpen && estudianteVerificado && (
                <VerificacionHabilitacionModal
                  estudiante={estudianteVerificado}
                  idEstudiante={estudianteVerificado.idEstudiante} 
                  idExamen={idExamen}
                  idAmbiente={(examen as any)?.idAmbiente || 0} 
                  materia={examen?.asignatura}
                  aula={examen?.ambienteNombre}
                  aulaEstudiante={aulaEstudiante}
                  fecha={examen?.fecha}
                  hora={examen?.horaInicio}
                  onVolver={() => {
                    setModalVerificacionOpen(false)
                    setErrorContinuar(null)
                  }}
                  onContinuar={() => onContinuar(estudianteVerificado)}
                  errorContinuar={errorContinuar}
                />
              )}
              {qrInvalidoOpen && <QrInvalidoModal onReintentar={cambiarEstudiante} />}
              {reporteQrOpen && estudianteIncidencia && (
                <ReporteQrDuplicadoModal idExamen={idExamen} idEstudianteQr={estudianteIncidencia.idEstudiante}
                  titularQr={titular} qrVencido={qrVencido?.contenido} metodoIdentificacion={metodoIdentificacion} onClose={cambiarEstudiante} />
              )}
            </div>
          ) : (
            <p className="p-6 text-sm text-[#B91C1C]">El examen indicado no es válido.</p>
          )}
        </section>
      </div>
    </PanelLayout>
  )
}
