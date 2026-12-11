import { useContext, useEffect, useState } from 'react'
import { AuthContext } from '../../context/authContextObjeto'
import { tienePermiso } from '../../utils/permisos'
import useEnVivo from '../../hooks/useEnVivo'
import useFilasNuevas, { CLASE_FILA_NUEVA } from '../../hooks/useFilasNuevas'
import EtiquetaNuevo from '../reportes/EtiquetaNuevo'
import TablePagination from '../users/TablePagination'
import { habilitarPorExcepcion, listarExcepcionesNoHabilitado, listarExcepcionesTodas, SOLICITUD_HABILITACION, type ExcepcionNoHabilitado } from '../../services/excepcionNoHabilitadoService'
import { coincide } from '../../utils/buscar'
import { fechaHoraNumerica } from '../../utils/examenFormat'

/**
 * INCI-04: reporte de excepciones de estudiantes no habilitados que intentaron ingresar (sesión
 * actual del examen): estudiante, motivo, acción tomada, observaciones, aula, quién y cuándo. Se
 * actualiza en vivo cuando el control registra una nueva.
 */
const TAMANO_PAGINA = 10

export default function ExcepcionesNoHabilitadoReporte({ idExamen, nombresExamen, buscar = '', resaltar = null, desde }: {
  /** null: las de todos los exámenes que puede ver (BUG-G03). */
  idExamen: number | null
  nombresExamen?: Map<number, string>
  /** Por nombre o código SIS (BUG-G04). */
  buscar?: string
  /** Estudiante al que lleva una notificación o «Incidencias → Revisar»: su fila se resalta (y se abre su página). */
  resaltar?: number | null
  /** Período de Reportes: solo desde esta fecha y hora. */
  desde?: string
}) {
  const [recarga, setRecarga] = useState(0)
  const auth = useContext(AuthContext)
  const puedeHabilitar = auth !== null && tienePermiso(auth, 'HABILITACION_GESTIONAR', 'HABILITACION_GESTIONAR_PROPIOS')
  const [confirmacion, setConfirmacion] = useState<number | null>(null)
  const [procesando, setProcesando] = useState<number | null>(null)
  const [errorSolicitud, setErrorSolicitud] = useState<{ id: number; mensaje: string } | null>(null)
  const aprobar = async (id: number) => {
    if (idExamen == null || procesando != null) return
    setProcesando(id)
    setErrorSolicitud(null)
    try {
      await habilitarPorExcepcion(idExamen, id)
      setConfirmacion(null)
      setRecarga((n) => n + 1)
    } catch (error) {
      const mensaje = (error as { response?: { data?: { mensaje?: string } } }).response?.data?.mensaje
      setErrorSolicitud({ id, mensaje: mensaje ?? 'No se pudo habilitar al estudiante. Intenta nuevamente.' })
    } finally {
      setProcesando(null)
    }
  }
  const [pagina, setPagina] = useState(0)
  const [resultado, setResultado] = useState<{ clave: string; registros?: ExcepcionNoHabilitado[]; error?: string }>()
  // Si el examen cambió (p. ej. se reprogramó), lo anterior es de otra sesión: se oculta mientras consulta.
  // Con otros cambios en vivo se sigue viendo la lista hasta tener la nueva (sin parpadeo).
  const [sesion, setSesion] = useState(0)
  const clave = `${idExamen ?? 'todos'}|${sesion}|${recarga}`
  useEnVivo((cambio) => {
    const afecta = idExamen == null ? cambio.idExamen != null : cambio.idExamen === idExamen
    if (afecta && cambio.tipo === 'EXAMEN') setSesion((n) => n + 1)
    return afecta
  }, () => setRecarga((n) => n + 1))

  useEffect(() => {
    let vigente = true
    ;(idExamen == null ? listarExcepcionesTodas() : listarExcepcionesNoHabilitado(idExamen))
      .then((registros) => {
        if (!vigente) return
        setResultado({ clave, registros })
        const i = resaltar == null ? -1 : registros.findIndex((x) => x.idEstudiante === resaltar)
        if (i >= 0) setPagina(Math.floor(i / TAMANO_PAGINA))
      })
      .catch(() => { if (vigente) setResultado({ clave, error: 'No se pudieron cargar las excepciones de no habilitados.' }) })
    return () => { vigente = false }
  }, [idExamen, clave, resaltar])

  // Una recarga en vivo del mismo examen no vuelve a «Consultando…»: se ve la lista hasta tener la nueva.
  const actual = resultado?.clave === clave || (resultado?.registros && resultado.clave.startsWith(`${idExamen ?? 'todos'}|${sesion}|`)) ? resultado : undefined
  const nuevas = useFilasNuevas(actual?.registros?.map((x) => x.idExcepcion), `${idExamen ?? 'todos'}`)
  const filtrados = actual?.registros?.filter((x) => coincide(buscar, x.estudiante, x.codigoSis) && (!desde || x.fechaHora >= desde))
  const total = filtrados?.length ?? 0
  const totalPaginas = Math.ceil(total / TAMANO_PAGINA)
  const paginaActual = Math.min(pagina, Math.max(totalPaginas - 1, 0))
  const visibles = filtrados?.slice(paginaActual * TAMANO_PAGINA, (paginaActual + 1) * TAMANO_PAGINA) ?? []
  return (
    <section aria-label="Excepciones de no habilitados" className="my-4 rounded-xl border border-[#D8E3F5] bg-white p-3 sm:p-4">
      <h3 className="font-semibold text-[#92400E]">
        No habilitados que intentaron ingresar{idExamen == null ? ' · todos los exámenes' : ''} ({filtrados?.length ?? '…'})
      </h3>
      {!actual && <p role="status" className="mt-2 text-sm text-[#627A9B]">Consultando excepciones…</p>}
      {actual?.error && (
        <div role="alert" className="mt-2 text-sm text-[#B91C1C]">
          <p>{actual.error}</p>
          <button type="button" onClick={() => setRecarga((n) => n + 1)} className="mt-2 rounded-lg border px-3 py-2">
            Reintentar excepciones
          </button>
        </div>
      )}
      {filtrados?.length === 0 && (
        <p className="mt-2 text-sm text-[#627A9B]">
          {buscar.trim() ? 'Ninguna excepción coincide con la búsqueda.' : idExamen == null ? 'No hay excepciones de no habilitados registradas.' : 'No hay excepciones de no habilitados en la sesión actual.'}
        </p>
      )}
      {filtrados && filtrados.length > 0 && (
        <>
        <ul className="mt-3 grid list-none grid-cols-1 gap-3 p-0">
          {visibles.map((x) => (
            <li key={x.idExcepcion} data-foco={resaltar != null && x.idEstudiante === resaltar ? 'true' : undefined}
              className={`m-0 w-full min-w-0 break-words rounded-lg border p-3 ${resaltar != null && x.idEstudiante === resaltar
                ? 'border-[#F59E0B] bg-[#FFFBEB] outline outline-2 -outline-offset-2 outline-[#F59E0B]' : 'border-[#FDE68A] bg-[#FFFBEB]'} ${nuevas.has(x.idExcepcion) ? CLASE_FILA_NUEVA : ''}`}>
              <h4 className="text-sm font-semibold text-[#011140]">
                {x.estudiante ?? `Estudiante #${x.idEstudiante}`}{x.codigoSis ? ` · SIS ${x.codigoSis}` : ''}{nuevas.has(x.idExcepcion) && <EtiquetaNuevo />}
              </h4>
              {idExamen == null && x.idExamen != null && (
                <p className="mt-0.5 text-xs text-[#627A9B]">{nombresExamen?.get(x.idExamen) ?? `Examen #${x.idExamen}`}</p>
              )}
              <dl className="mt-1 grid gap-x-3 gap-y-0.5 text-xs text-[#45628D] sm:grid-cols-[auto_1fr]">
                <dt className="font-semibold">Motivo</dt><dd>{x.motivoInhabilitacion}</dd>
                <dt className="font-semibold">Acción tomada</dt><dd>{x.accionTomada}</dd>
                {x.observaciones && <><dt className="font-semibold">Observaciones</dt><dd>{x.observaciones}</dd></>}
                {x.ambiente && <><dt className="font-semibold">Aula</dt><dd>{x.ambiente}</dd></>}
                <dt className="font-semibold">Registró</dt><dd>{x.registradoPor ?? '—'}</dd>
                <dt className="font-semibold">Fecha y hora (Bolivia)</dt><dd>{fechaHoraNumerica(x.fechaHora)}</dd>
              </dl>
              {x.accionTomada === SOLICITUD_HABILITACION && (
                <div className="mt-3 text-sm">
                  {x.habilitadaEn ? (
                    <p className="font-semibold text-green-800">Habilitación excepcional aprobada</p>
                  ) : (
                    <>
                      <p className="font-semibold text-amber-800">Solicitud de habilitación pendiente</p>
                      {idExamen != null && puedeHabilitar && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button type="button" disabled={procesando != null}
                            className="rounded-md border border-[#0439D9] bg-white px-3 py-2 font-semibold text-[#0439D9] disabled:opacity-50"
                            onClick={() => confirmacion === x.idExcepcion ? void aprobar(x.idExcepcion) : setConfirmacion(x.idExcepcion)}>
                            {procesando === x.idExcepcion ? 'Habilitando…' : confirmacion === x.idExcepcion ? 'Confirmar habilitación' : 'Habilitar estudiante'}
                          </button>
                          {confirmacion === x.idExcepcion && procesando == null && (
                            <button type="button" className="px-3 py-2" onClick={() => setConfirmacion(null)}>Cancelar</button>
                          )}
                        </div>
                      )}
                    </>
                  )}
                  {errorSolicitud?.id === x.idExcepcion && <p role="alert" className="mt-2 text-red-700">{errorSolicitud.mensaje}</p>}
                </div>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-3">
          <TablePagination page={paginaActual} pageSize={TAMANO_PAGINA} totalRecords={total} totalPages={totalPaginas}
            onPageChange={setPagina} itemLabel="excepciones" />
        </div>
        </>
      )}
    </section>
  )
}
