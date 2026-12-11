import { useContext, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Camera,
  Eye,
  FileText,
  ShieldCheck,
  TriangleAlert,
  X,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import PanelLayout from "../../components/layout/PanelLayout";
import MobileBottomNav from "../../components/navigation/MobileBottomNav";
import useExamen from "../../hooks/useExamen";
import {
  listarIntentosIngreso,
  type IntentoIngreso,
} from "../../services/intentoIngresoService";
import {
  listarRegistrosControlExamen,
  type RegistroControlIngresoExamen,
} from "../../services/controlIngresoService";
import {
  listarReportesQrDuplicado,
  obtenerFotoReporteQr,
  type ReporteQrDuplicado,
} from "../../services/reporteQrDuplicadoConsultaService";
import useEnVivo from "../../hooks/useEnVivo";
import ExpulsionesReporte from "../../components/control/ExpulsionesReporte";
import { ETIQUETA_METODO_IDENTIFICACION, IDENTIDAD_PRESENTE } from "../../services/reporteQrDuplicadoService";
import IngresoOriginalResumen from "../../components/control/IngresoOriginalResumen";
import ExcepcionesNoHabilitadoReporte from "../../components/control/ExcepcionesNoHabilitadoReporte";
import TablePagination from "../../components/users/TablePagination";
import { fechaHoraNumerica, formatFecha } from "../../utils/examenFormat";
import { AuthContext } from "../../context/authContextObjeto";
import { tienePermiso } from "../../utils/permisos";

type PestañaIngreso = "intentos" | "autorizados" | "excepciones";

const fechaHora = (valor: string) => fechaHoraNumerica(valor);
const PESTAÑAS: PestañaIngreso[] = ["autorizados", "excepciones", "intentos"];
const POR_PAGINA = 10;
/** Clases de la fila a la que se llega desde «Incidencias de hoy» (inicio del ADMIN). */
const RESALTADO = " ring-2 ring-[#F59E0B]";

export default function InformacionIngresoPage() {
  const auth = useContext(AuthContext);
  const puedeExpulsar = auth !== null && tienePermiso(auth, "EXPULSAR_TODOS", "EXPULSAR_PROPIOS");
  const idExamen = Number(useParams().idExamen);
  const idValido = Number.isInteger(idExamen) && idExamen > 0;
  const examen = useExamen(idExamen);
  const ubicacion =
    examen &&
    [examen.ambienteUbicacion, examen.ambienteNombre]
      .filter(Boolean)
      .join(" · ");
  const [intentos, setIntentos] = useState<IntentoIngreso[] | null>(null);
  const [registros, setRegistros] = useState<
    RegistroControlIngresoExamen[] | null
  >(null);
  const [reportes, setReportes] = useState<ReporteQrDuplicado[] | null>(null);
  const [reporteAbierto, setReporteAbierto] =
    useState<ReporteQrDuplicado | null>(null);
  const [fotoReporte, setFotoReporte] = useState<string | null>();
  const [resultadoCarga, setResultadoCarga] = useState<{
    idExamen: number;
    estado: "error" | "listo";
  }>();
  const [reintentosCarga, setReintentosCarga] = useState(0);
  // Desde «Incidencias → Revisar»: ?pestana=intentos&estudiante=12&hora=2026-11-07T19:18 abre la pestaña y resalta la fila.
  const [parametros] = useSearchParams();
  const estudianteFoco = Number(parametros.get("estudiante")) || null;
  const horaFoco = parametros.get("hora")?.slice(0, 16) ?? null;
  const esFoco = (idEstudiante: number | null | undefined, fecha?: string | null) =>
    (estudianteFoco != null && idEstudiante === estudianteFoco) || (horaFoco != null && idEstudiante == null && fecha?.slice(0, 16) === horaFoco);
  const deParametro = (p: string | null): PestañaIngreso => (p && PESTAÑAS.includes(p as PestañaIngreso) ? (p as PestañaIngreso) : "autorizados");
  const [pestaña, setPestaña] = useState<PestañaIngreso>(() => deParametro(parametros.get("pestana")));
  // Una notificación con la página ya abierta cambia ?pestana=: se abre esa pestaña.
  const pestanaPedida = parametros.get("pestana");
  const [pestanaVista, setPestanaVista] = useState(pestanaPedida);
  if (pestanaPedida !== pestanaVista) {
    setPestanaVista(pestanaPedida);
    if (pestanaPedida) setPestaña(deParametro(pestanaPedida));
  }
  const [registroExpandido, setRegistroExpandido] = useState<number | null>(null);

  // Estado para saber qué fila está expandida
  const [expandido, setExpandido] = useState<number | null>(null);

  useEffect(() => {
    if (!idValido) return;
    let vigente = true;
    Promise.all([
      listarIntentosIngreso(idExamen),
      listarRegistrosControlExamen(idExamen),
      listarReportesQrDuplicado(idExamen),
    ])
      .then(([intentosCargados, registrosCargados, reportesCargados]) => {
        if (!vigente) return;
        setIntentos(intentosCargados);
        setRegistros(registrosCargados);
        setReportes(reportesCargados);
        setResultadoCarga({ idExamen, estado: "listo" });
      })
      .catch(() => {
        if (vigente) setResultadoCarga({ idExamen, estado: "error" });
      });
    return () => {
      vigente = false;
    };
  }, [idExamen, idValido, reintentosCarga]);

  // Al cargar, lleva la fila resaltada a la vista (solo el contenido, no la ventana).
  const listo = resultadoCarga?.idExamen === idExamen && resultadoCarga.estado === "listo";
  useEffect(() => {
    if (!listo || (estudianteFoco == null && horaFoco == null)) return;
    requestAnimationFrame(() => {
      const fila = [...document.querySelectorAll<HTMLElement>('[data-foco="true"]')].find((el) => el.offsetParent !== null);
      const main = fila?.closest("main");
      if (fila && main?.scrollTo) main.scrollTo({ top: main.scrollTop + fila.getBoundingClientRect().top - main.getBoundingClientRect().top - 96, behavior: "smooth" });
    });
  }, [listo, pestaña, estudianteFoco, horaFoco]);

  useEnVivo(
    (c) => c.idExamen === idExamen,
    () => setReintentosCarga((v) => v + 1),
  );

  useEffect(() => {
    if (!reporteAbierto || reporteAbierto.tieneFoto === false) return;
    let vigente = true,
      url: string | null = null;
    obtenerFotoReporteQr(idExamen, reporteAbierto.idReporte).then((valor) => {
      if (!vigente) { URL.revokeObjectURL(valor); return; }
      url = valor;
      setFotoReporte(valor);
    }).catch(() => {
      if (vigente) setFotoReporte(null);
    });
    return () => {
      vigente = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [idExamen, reporteAbierto]);

  const estadoCarga = !idValido
    ? "error"
    : resultadoCarga?.idExamen !== idExamen
      ? "cargando"
      : resultadoCarga.estado;
  const error = !idValido
    ? "El examen indicado no es válido."
    : estadoCarga === "error"
      ? "No se pudo cargar la información de ingreso. Comprueba la conexión e inténtalo de nuevo."
      : "";
  const cargando = estadoCarga === "cargando";

  const totalIntentos =
    intentos === null || reportes === null
      ? null
      : intentos.length + reportes.length;
  const ingresosAutorizados =
    registros?.filter((registro) => registro.resultado === "AUTORIZADO") ?? [];
  const totalAutorizados =
    registros === null ? null : ingresosAutorizados.length;
  const ingresosManuales = ingresosAutorizados.filter((registro) => registro.tipoIngreso === 'MANUAL');
  const lista = pestaña === "intentos" ? intentos : pestaña === "excepciones" ? ingresosManuales : ingresosAutorizados;

  // De 10 en 10 (un examen grande tiene cientos de registros). Mientras no se elija una página, se abre la de la
  // fila resaltada (si se llegó desde una notificación) o la primera; al cambiar de pestaña vuelve a empezar.
  const [paginas, setPaginas] = useState<{ pestaña: PestañaIngreso; lista: number | null; reportes: number | null }>({ pestaña, lista: null, reportes: null });
  const elegidas = paginas.pestaña === pestaña ? paginas : { pestaña, lista: null, reportes: null };
  const focoEn = <T,>(items: T[] | null | undefined, enFoco: (x: T) => boolean) => {
    const i = items?.findIndex(enFoco) ?? -1;
    return i >= 0 ? Math.floor(i / POR_PAGINA) : 0;
  };
  const paginaLista = elegidas.lista ?? focoEn(lista as (IntentoIngreso | RegistroControlIngresoExamen)[] | null,
    (x) => esFoco(x.idEstudiante, "fechaHora" in x ? x.fechaHora : null));
  const paginaReportes = elegidas.reportes ?? focoEn(reportes, (x) => horaFoco != null && x.fechaHora?.slice(0, 16) === horaFoco);
  const cambiarPagina = (cual: "lista" | "reportes") => (n: number) => setPaginas({ ...elegidas, [cual]: n });
  const visibles = <T,>(items: T[] | null | undefined, pagina: number) => (items ?? []).slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA);
  const detalleReporte = reporteAbierto?.detalle ?? "";
  const extraerDetalle = (etiqueta: string) =>
    detalleReporte
      .split("\n")
      .find((linea) => linea.startsWith(etiqueta))
      ?.slice(etiqueta.length)
      .trim();
  const documentoPresentado = extraerDetalle("Documento presentado:");
  const motivoObservado = extraerDetalle("Qué no coincide:");
  const verificacionRealizada = extraerDetalle("Verificación realizada:");
  const marcadorObservacion = "\nObservación adicional:";
  const inicioObservacion = detalleReporte.indexOf(marcadorObservacion);
  const observacionAdicional = inicioObservacion < 0
    ? ""
    : detalleReporte.slice(inicioObservacion + marcadorObservacion.length).trim();
  const sinCarnet = reporteAbierto ? !reporteAbierto.presentoCarnet : false;
  const idTitular = reporteAbierto?.idEstudianteQr;
  const enlaceExpulsion = puedeExpulsar && reporteAbierto && idTitular
    && reporteAbierto.estado !== "PRUEBA" && (reporteAbierto.metodoIdentificacion ?? "QR") === "QR"
    && (!reporteAbierto.qrVencido || ingresosAutorizados.some((registro) => registro.idEstudiante === idTitular))
    ? `/dashboard/control/${idExamen}?estudiante=${idTitular}` : null;
  const resultadoPrincipal = sinCarnet
    ? "La persona no presentó su carnet."
    : motivoObservado === "Foto no coincide."
      ? "La fotografía del documento no coincide con la persona presente."
      : motivoObservado === "Datos del carnet."
        ? "Los datos del carnet requieren una revisión adicional."
        : motivoObservado === "Documento alterado."
          ? "El documento presentado requiere una revisión adicional."
          : "Se registró una observación durante la verificación de identidad.";

  return (
    <PanelLayout
      compactDesktop
      topBarVariant="controlMinimal"
      locationLabel={ubicacion}
    >
      <div className="w-full p-3 pb-[calc(5rem+env(safe-area-inset-bottom))] sm:px-5 sm:py-4 md:py-6 min-[960px]:pb-6">
        <Link
          to={`/dashboard/control/${idExamen}`}
          className="inline-flex items-center gap-1 text-sm font-semibold text-[#0439D9]"
        >
          <ArrowLeft size={16} />
          Volver al control
        </Link>
        <section className="mt-4 rounded-2xl border border-[#D8E3F5] bg-white p-4 shadow-sm md:min-h-[calc(100dvh-170px)] md:rounded-xl md:border-[#E2E6EC] md:p-5">
          <header className="flex flex-col gap-3 border-b border-[#E6EAF0] pb-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h1 className="text-base font-extrabold uppercase text-[#171C27]">
                Información de ingreso tiempo real
              </h1>
              <p className="mt-1 text-xs text-[#627A9B]">
                {examen
                  ? `${formatFecha(examen.fecha)} · ${examen.horaInicio.slice(0, 5)} · ${examen.asignatura} · ${examen.ambienteNombre}${examen.docente ? ` · Docente: ${examen.docente}` : ""}`
                  : "Registros de control e intentos de ingreso del examen."}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-[#E6ECFF] px-3 py-2 text-center text-[10px] font-bold uppercase text-[#0439D9]">
                Registros válidos
                <br />
                <span>
                  {totalAutorizados ?? "…"} ingreso
                  {totalAutorizados === 1 ? "" : "s"} autorizado
                  {totalAutorizados === 1 ? "" : "s"}
                </span>
              </div>
              <div className="rounded-lg bg-[#FDECEC] px-3 py-2 text-center text-[10px] font-bold uppercase text-[#B91C1C]">
                Incidencias
                <br />
                <span>
                  {totalIntentos ?? "…"} intento{totalIntentos === 1 ? "" : "s"}{" "}
                  observado{totalIntentos === 1 ? "" : "s"}
                </span>
              </div>
            </div>
          </header>

          <div
            className="mt-3 grid grid-cols-3 gap-1 border-b border-[#E6EAF0] lg:flex lg:gap-2 lg:overflow-x-auto [&>button]:flex [&>button]:min-w-0 [&>button]:flex-col [&>button]:items-center [&>button]:justify-center [&>button]:gap-0.5 lg:[&>button]:inline-flex lg:[&>button]:flex-row lg:[&>button]:gap-2 [&>button]:px-1.5 [&>button]:text-[13px] [&>button]:leading-tight lg:[&>button]:px-3 lg:[&>button]:text-sm"
            role="tablist"
            aria-label="Información de ingreso"
          >
            <button
              type="button"
              role="tab"
              aria-selected={pestaña === "autorizados"}
              onClick={() => setPestaña("autorizados")}
              className={`min-h-11 shrink-0 rounded-t-lg border-b-2 px-3 py-2 text-sm font-semibold ${pestaña === "autorizados" ? "border-[#0439D9] text-[#0439D9]" : "border-transparent text-[#627A9B]"}`}
            >
              {/* En celular las tres pestañas caben en una fila con el nombre corto. */}
              <span><span className="hidden lg:inline">Ingresos </span>Autorizados<span className="hidden lg:inline"> en Tiempo Real</span></span>
              <span className="rounded-full bg-blue-50 px-1.5 py-0.5 text-xs text-[#0439D9]">
                {totalAutorizados ?? "…"}
              </span>
            </button>
            <button type="button" role="tab" aria-selected={pestaña === "excepciones"} onClick={() => setPestaña("excepciones")}
              className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-t-lg border-b-2 px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0439D9]/40 ${pestaña === "excepciones" ? "border-[#0439D9] bg-[#F1F6FF] text-[#0439D9]" : "border-transparent text-[#627A9B] hover:bg-slate-50"}`}>
              <FileText size={16} aria-hidden="true" className="hidden shrink-0 lg:block" /> Excepciones
              <span className="rounded-full bg-[#E6ECFF] px-1.5 py-0.5 text-xs text-[#0439D9] lg:px-2">{ingresosManuales.length}<span className="hidden lg:inline"> manual{ingresosManuales.length === 1 ? '' : 'es'}</span></span>
            </button>
            <button type="button" role="tab" aria-selected={pestaña === "intentos"} onClick={() => setPestaña("intentos")}
              className={`min-h-11 shrink-0 rounded-t-lg border-b-2 px-3 py-2 text-sm font-semibold ${pestaña === "intentos" ? "border-[#0439D9] text-[#0439D9]" : "border-transparent text-[#627A9B]"}`}>
              <TriangleAlert className="hidden shrink-0 lg:block" size={16} aria-hidden="true" />
              <span className="lg:hidden">No autorizados</span><span className="hidden lg:inline">Ingresos no autorizados</span><span className="rounded-full bg-red-50 px-1.5 py-0.5 text-xs text-red-700">{totalIntentos ?? "…"}</span>
            </button>
          </div>

          <div role="tabpanel" className="pt-3">
            <h2 className="border-b border-[#E6EAF0] pb-2 text-base font-bold text-[#20242A]">
              {pestaña === "intentos"
                ? "Ingresos no autorizados"
                : pestaña === "excepciones" ? "Excepciones del examen" : "Ingresos autorizados"}
            </h2>
            {pestaña === "excepciones" && <>
              {idValido && <ExpulsionesReporte idExamen={idExamen} controles={registros ?? []}
                examen={examen?.idExamen === idExamen ? examen.asignatura : undefined} />}
              {idValido && <ExcepcionesNoHabilitadoReporte idExamen={idExamen} resaltar={estudianteFoco} />}
              <h3 className="mt-4 font-semibold text-[#011140]">Ingresos manuales autorizados</h3>
              <p className="mt-2 text-sm text-[#627A9B]">Ingresos realizados sin QR, con justificación del personal de control. También se incluyen en la lista de ingresos autorizados.</p>
            </>}
            {error ? (
              <div
                className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
                role="alert"
              >
                <p>{error}</p>
                <button
                  type="button"
                  onClick={() => {
                    setResultadoCarga(undefined);
                    setReintentosCarga((valor) => valor + 1);
                  }}
                  className="mt-2 rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-semibold text-red-700"
                >
                  Reintentar
                </button>
              </div>
            ) : cargando ? (
              <p
                role="status"
                className="py-8 text-center text-sm text-gray-500"
              >
                Cargando información de ingreso…
              </p>
            ) : lista === null ||
              (lista.length === 0 && (pestaña !== "intentos" || (reportes?.length ?? 0) === 0)) ? (
              <p className="py-8 text-center text-sm text-gray-500">
                {pestaña === "intentos"
                  ? "No hay incidencias registradas para este examen."
                  : pestaña === "excepciones" ? "No hay ingresos manuales registrados para este examen." : "No hay ingresos autorizados registrados para este examen."}
              </p>
            ) : pestaña === "intentos" ? (
              <>
                <div className="mt-3 space-y-2">
                  {visibles(reportes, paginaReportes).map((reporte) => (
                    <article
                      key={reporte.idReporte}
                      data-foco={horaFoco != null && reporte.fechaHora?.slice(0, 16) === horaFoco ? "true" : undefined}
                      className={`rounded-xl border border-[#F1C4C9] bg-[#FFF8F8] p-4 text-sm${horaFoco != null && reporte.fechaHora?.slice(0, 16) === horaFoco ? RESALTADO : ""}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-semibold text-[#20242A]">
                            {reporte.qrVencido ? "QR vencido reportado" : "Incidencia reportada"}
                          </p>
                          <p className="mt-0.5 text-xs text-red-700">
                            Presentado por {reporte.nombresPresentado}
                          </p>
                          <p className="mt-1 text-xs text-[#627A9B]">
                            Identificación por {ETIQUETA_METODO_IDENTIFICACION[reporte.metodoIdentificacion ?? "QR"]}
                          </p>
                          <p className="mt-1 text-xs text-[#627A9B]">
                            {fechaHora(reporte.fechaHora)} ·{" "}
                            {reporte.personalControl} ·{" "}
                            <span className="font-semibold">
                              {reporte.estado === "PRUEBA"
                                ? "Dato de prueba / no válido"
                                : "Pendiente de revisión"}
                            </span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setFotoReporte(undefined);
                            setReporteAbierto(reporte);
                          }}
                          className="inline-flex shrink-0 items-center gap-1 rounded-md border-2 border-[#0439D9] bg-white px-3 py-1.5 text-xs font-semibold text-[#0439D9]"
                        >
                          <Eye size={14} />
                          Ver detalles
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
                <TablePagination page={paginaReportes} pageSize={POR_PAGINA} totalRecords={reportes?.length ?? 0}
                  totalPages={Math.ceil((reportes?.length ?? 0) / POR_PAGINA)} onPageChange={cambiarPagina("reportes")} itemLabel="reportes de identificación" />
                <ul
                  aria-label="Intentos no autorizados"
                  className="mt-3 space-y-3"
                >
                  {visibles(lista as IntentoIngreso[], paginaLista).map((intento) => {
                    const [textoPrincipal, textoDetalles] = (intento.motivo || "").split(" ### ");
                    const estaExpandido = expandido === intento.idIntento;

                    return (
                      <li
                        key={intento.idIntento}
                        data-foco={esFoco(intento.idEstudiante, intento.fechaHora) ? "true" : undefined}
                        className={`rounded-xl border border-[#E1E7F0] bg-slate-50 p-4 shadow-[0_2px_8px_rgba(1,17,64,.05)]${esFoco(intento.idEstudiante, intento.fechaHora) ? RESALTADO : ""}`}
                      >
                        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
                          <div className="min-w-0">
                            <p className="font-bold text-[#011140] text-sm md:text-base">
                              {intento.estudiante || intento.identificador}
                            </p>
                            <p className="mt-1 break-words leading-5 text-red-700 text-xs md:text-sm font-semibold">
                              {textoPrincipal}
                            </p>
                            <p className="mt-1 text-[11px] md:text-xs font-medium text-[#627A9B]">
                              {intento.codigoSis || intento.identificador} · {fechaHora(intento.fechaHora)} · Personal: {intento.personalControl}
                            </p>
                          </div>
                          
                          {(
                            <button
                              type="button"
                              aria-expanded={estaExpandido}
                              onClick={() => setExpandido(estaExpandido ? null : intento.idIntento)}
                              className="shrink-0 self-start sm:self-center inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-[#0439D9] border border-[#D8E3F5] shadow-sm hover:bg-[#F4F7FB] transition-colors"
                            >
                              {estaExpandido ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                              {estaExpandido ? "Ocultar" : "Ver detalles"}
                            </button>
                          )}
                        </div>

                        {/* Panel de detalles optimizado */}
                        {estaExpandido && (
                          <div className="mt-4 rounded-r-xl rounded-bl-xl border border-[#E2E8F0] border-l-4 border-l-[#1d40a9] bg-[#F8FAFC] p-3.5 shadow-sm sm:p-4">
                            <div className="flex flex-col gap-2.5">
                              {(textoDetalles || `Motivo: ${textoPrincipal} | Identificador: ${intento.codigoSis || intento.identificador} | Fecha y hora: ${fechaHora(intento.fechaHora)} | Registrado por: ${intento.personalControl}`).split(" | ").map((detalle, idx) => {
                                const [label, ...rest] = detalle.split(": ");
                                const value = rest.join(": ");
                                
                                if (!value) {
                                  return <p key={idx} className="text-xs md:text-sm font-medium text-[#475569]">{detalle}</p>;
                                }
                                
                                return (
                                  <div key={idx} className="flex flex-col sm:flex-row sm:items-baseline gap-0.5 sm:gap-2 border-b border-[#E2E8F0]/60 pb-2 last:border-0 last:pb-0">
                                    <span className="text-[10px] md:text-[11px] font-bold uppercase tracking-wider text-[#4c678e] shrink-0">
                                      {label}:
                                    </span>
                                    <span className="text-xs md:text-xs font-medium text-[#0F172A] leading-snug">
                                      {value}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <TablePagination page={paginaLista} pageSize={POR_PAGINA} totalRecords={lista?.length ?? 0}
                  totalPages={Math.ceil((lista?.length ?? 0) / POR_PAGINA)} onPageChange={cambiarPagina("lista")} itemLabel="intentos" />
              </>
            ) : (
              <>
              <ul
                aria-label="Ingresos autorizados"
                className="mt-3 space-y-3"
              >
                {visibles(lista as RegistroControlIngresoExamen[], paginaLista).map((registro) => (
                  <li
                    key={registro.idRegistro}
                    data-foco={esFoco(registro.idEstudiante) ? "true" : undefined}
                    className={`rounded-xl border border-[#E1E7F0] bg-white p-4 shadow-[0_2px_8px_rgba(1,17,64,.05)]${esFoco(registro.idEstudiante) ? RESALTADO : ""}`}
                  >
                    <p className="font-bold text-[#011140] text-sm md:text-base">
                      {registro.estudiante}
                    </p>
                    <p className="mt-1 text-xs md:text-sm leading-5 text-[#0439D9]">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${registro.tipoIngreso === 'MANUAL' ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800'}`}><ShieldCheck size={13} aria-hidden="true" />{registro.tipoIngreso === 'MANUAL' ? 'Autorizado · Ingreso manual' : 'Autorizado · Ingreso normal'}</span>
                      {registro.reemplazo && <span className="ml-1.5 inline-flex items-center rounded-full bg-[#FEF3C7] px-2.5 py-1 text-xs font-semibold text-[#B45309]" title="Lo registró un control no asignado a este examen">Reemplazo</span>}
                    </p>
                    <p className="mt-1 break-words text-[11px] md:text-xs leading-5 text-[#627A9B]">
                      {registro.codigoSis ??
                        `Estudiante ${registro.idEstudiante}`}{" "}
                      · Fecha y hora: {fechaHora(registro.fechaHora)}
                      {registro.usuarioControl
                        ? ` · Autorizado por: ${registro.usuarioControl}${registro.dispositivo ? ` (${registro.dispositivo})` : ''}`
                        : ""}
                    </p>
                    <button type="button" aria-expanded={registroExpandido === registro.idRegistro} onClick={() => setRegistroExpandido(registroExpandido === registro.idRegistro ? null : registro.idRegistro)} className="mt-3 inline-flex items-center gap-1 rounded-lg border border-[#D8E3F5] bg-white px-3 py-1.5 text-xs font-bold text-[#0439D9] shadow-sm hover:bg-[#F4F7FB]">
                      {registroExpandido === registro.idRegistro ? <ChevronUp size={16} /> : <Eye size={16} />}
                      {registroExpandido === registro.idRegistro ? 'Ocultar detalles' : 'Ver detalles'}
                    </button>
                    {registroExpandido === registro.idRegistro && <div className="mt-3 space-y-2 rounded-lg border border-[#E6EAF0] bg-[#F8FAFC] px-4 py-3 text-sm text-[#344158]">
                      <p><strong>Estudiante:</strong> {registro.estudiante}</p>
                      <p><strong>Código SIS:</strong> {registro.codigoSis ?? 'No registrado'}</p>
                      <p><strong>Tipo de ingreso:</strong> {registro.tipoIngreso === 'MANUAL' ? 'Manual por CI/SIS' : 'Normal'}</p>
                      {registro.tipoIngreso === 'MANUAL' && <p className="whitespace-pre-wrap break-words"><strong>Justificación:</strong> {registro.justificacionManual}</p>}
                      <p><strong>Fecha y hora:</strong> {fechaHora(registro.fechaHora)}</p>
                      <p><strong>Autorizado por:</strong> {registro.usuarioControl || 'No registrado'}</p>
                      {registro.dispositivo && <p><strong>Desde:</strong> {registro.dispositivo}</p>}
                      {registro.observaciones && <p className="whitespace-pre-wrap break-words"><strong>Observaciones:</strong> {registro.observaciones}</p>}
                      {registro.verificacionesAdicionales.length > 0 && <p><strong>Verificaciones:</strong> {registro.verificacionesAdicionales.join(' · ')}</p>}
                      {!!registro.incidencias?.length && <div><strong>Incidencias:</strong><ul className="mt-1 list-disc space-y-1 pl-5">{registro.incidencias.map((incidencia, i) => <li key={i} className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{incidencia.tipo.replace(/_/g, ' ')}{incidencia.descripcion && incidencia.descripcion !== incidencia.tipo ? `: ${incidencia.descripcion}` : ''}</li>)}</ul></div>}
                      {registro.ambienteIngreso && <p><strong>Aula:</strong> {registro.ambienteIngreso}{registro.reasignado ? (registro.trasladadoDesde ? ` · trasladado desde ${registro.trasladadoDesde}` : ' (Reasignado)') : ''}</p>}
                      {registro.motivoTraslado && <p className="whitespace-pre-wrap break-words"><strong>Motivo del traslado:</strong> {registro.motivoTraslado}</p>}
                      {registro.observacionTraslado && <p className="whitespace-pre-wrap break-words"><strong>Observación del traslado:</strong> {registro.observacionTraslado}</p>}
                    </div>}
                  </li>
                ))}
              </ul>
              <TablePagination page={paginaLista} pageSize={POR_PAGINA} totalRecords={lista?.length ?? 0}
                totalPages={Math.ceil((lista?.length ?? 0) / POR_PAGINA)} onPageChange={cambiarPagina("lista")} itemLabel={pestaña === "excepciones" ? "ingresos manuales" : "ingresos autorizados"} />
              </>
            )}
          </div>
        </section>
      </div>
      {reporteAbierto && (
        <div
          className="control-overlay fixed inset-0 z-[70] grid place-items-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Detalles de incidencia"
        >
          <section className="grid max-h-[calc(100dvh-2rem)] w-full max-w-lg grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden rounded-xl bg-white shadow-xl">
            <header className="flex items-center justify-between gap-2 border-b border-[#EDF0F4] px-4 py-2.5">
              <h2 className="text-base font-bold text-[#172235]">
                {reporteAbierto.qrVencido ? "Incidencia de QR vencido" : "Detalle de incidencia"}
              </h2>
              <button
                type="button"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[#718096] hover:bg-[#F2F5FA]"
                aria-label="Cerrar detalles"
                onClick={() => setReporteAbierto(null)}
              >
                <X size={18} />
              </button>
            </header>
            <div className="space-y-3 overflow-y-auto px-4 py-3 text-sm">
              {reporteAbierto.ingresoOriginal && <IngresoOriginalResumen ingreso={reporteAbierto.ingresoOriginal} />}
              <dl className="grid grid-cols-2 gap-x-3 gap-y-2 break-words text-xs text-[#44546D]">
                <div><dt>Estudiante identificado</dt><dd className="font-bold">{reporteAbierto.estudianteQr}</dd></div>
                <div><dt>Identificación por</dt><dd className="font-bold">{ETIQUETA_METODO_IDENTIFICACION[reporteAbierto.metodoIdentificacion ?? "QR"]}</dd></div>
                <div><dt>Persona que lo presentó</dt><dd className="font-bold">{reporteAbierto.nombresPresentado}</dd></div>
                <div><dt>Identidad de la persona presente</dt><dd className="font-bold">
                  {IDENTIDAD_PRESENTE[reporteAbierto.identidadPresente ?? "NO_SE_SABE"]}
                </dd></div>
                <div><dt>Documento</dt><dd className="font-bold">
                  {sinCarnet ? "No presentó carnet" : reporteAbierto.ciPresentado?.trim() || "CI no registrado"}
                </dd></div>
                {reporteAbierto.codigoSisPresentado && (
                  <div><dt>Código SIS dictado</dt><dd className="font-bold">{reporteAbierto.codigoSisPresentado}</dd></div>
                )}
              </dl>

              <section className="space-y-1 rounded-lg border border-[#DDE6F2] p-2.5 text-xs text-[#44546D]">
                <p className="font-bold text-[#B61F35]">{resultadoPrincipal}</p>
                {documentoPresentado && !sinCarnet && <p><b>Documento revisado</b> {documentoPresentado}</p>}
                {motivoObservado && <p><b>Observación detectada</b> {motivoObservado}</p>}
                {verificacionRealizada && <p><b>Verificación realizada</b> {verificacionRealizada}</p>}
                {observacionAdicional && (
                  <p className="whitespace-pre-wrap break-words"><b>Observación adicional</b><br />{observacionAdicional}</p>
                )}
              </section>

              <section>
                <p className="mb-1 flex items-center gap-1.5 text-xs font-bold text-[#172235]">
                  <Camera size={15} className="text-[#315BD5]" />
                  Fotografía de evidencia
                </p>
                {fotoReporte ? (
                  <img src={fotoReporte} alt="Evidencia del reporte"
                    className="max-h-44 w-full rounded-lg border border-[#DDE6F2] bg-[#F7F9FC] object-contain" />
                ) : (
                  <p className="rounded-lg border border-dashed border-[#D3DDEA] p-3 text-center text-xs text-[#627A9B]">
                    {reporteAbierto.tieneFoto === false ? "No se adjuntó una fotografía."
                      : fotoReporte === null ? "No se pudo cargar la fotografía." : "Cargando fotografía."}
                  </p>
                )}
              </section>
              <p className="text-xs text-[#627A9B]">
                {fechaHora(reporteAbierto.fechaHora)} · Registrado por {reporteAbierto.personalControl}
              </p>
            </div>
            <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF0F4] px-4 py-2.5">
              <span className="text-xs font-semibold text-[#44546D]">
                {reporteAbierto.estado === "PRUEBA" ? "Dato de prueba / no válido"
                  : reporteAbierto.estado === "REVISADO" ? "Revisado" : "Pendiente de revisión"}
              </span>
              {enlaceExpulsion && (
                <Link to={enlaceExpulsion}
                  className="inline-flex min-h-10 items-center rounded-lg border border-[#B91C34] bg-white px-3 text-xs font-semibold text-[#B91C34] hover:bg-red-50">
                  Ir a expulsar
                </Link>
              )}
            </footer>
          </section>
        </div>
      )}
      <MobileBottomNav variant="controlDetail" />
    </PanelLayout>
  );
}
