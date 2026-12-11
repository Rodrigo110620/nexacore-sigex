import { ConfirmDiscardDialog } from "../examenes/ExamFormDialogs";
import { useEffect, useRef, useState } from "react";
import {
  AlertOctagon,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Info,
  LockKeyhole,
  Shield,
  X,
} from "lucide-react";
import { prepararFoto, validarArchivoFoto } from "../../utils/fotoEstudiante";
import { consultarIngresoOriginal, ETIQUETA_METODO_IDENTIFICACION, IDENTIDAD_PRESENTE, registrarReporteQrDuplicado, type IdentidadPresente, type IngresoOriginal, type MetodoIdentificacionReporte } from "../../services/reporteQrDuplicadoService";
import IngresoOriginalResumen from "./IngresoOriginalResumen";
import { motivoIdentificadorFicticio } from "../../utils/identificacionValidators";
import { sanitizeNombreInput, validateDocumento } from "../../utils/validators";
import "./ReporteQrDuplicadoModal.css";
import "./ReporteQrDuplicadoCamera.css";

const motivos = [
  "Foto no coincide",
  "Datos del carnet",
  "Documento alterado",
  "Ingreso ya registrado por otra persona",
  "Otro motivo",
] as const;
type Motivo = (typeof motivos)[number];
const horaLocal = () => {
  const d = new Date(),
    m = -d.getTimezoneOffset(),
    a = Math.abs(m);
  return `${new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19)}${m >= 0 ? "+" : "-"}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
};

export default function ReporteQrDuplicadoModal({
  idExamen,
  idEstudianteQr,
  titularQr,
  qrVencido,
  metodoIdentificacion = "QR",
  onClose,
}: {
  idExamen: number;
  idEstudianteQr: number;
  titularQr: string;
  qrVencido?: string;
  metodoIdentificacion?: MetodoIdentificacionReporte;
  onClose: () => void;
}) {
  const [nombres, setNombres] = useState(""),
    [ci, setCi] = useState(""),
    [sis, setSis] = useState(""),
    [sisAbierto, setSisAbierto] = useState(false);
  const [motivo, setMotivo] = useState<Motivo | null>(null),
    [detalle, setDetalle] = useState(""),
    [revisado, setRevisado] = useState(false),
    [sinCarnet, setSinCarnet] = useState(false),
    [foto, setFoto] = useState<Blob | null>(null),
    [fotoNombre, setFotoNombre] = useState("");
  const [identidadPresente, setIdentidadPresente] = useState<IdentidadPresente | "">("");
  const [original, setOriginal] = useState<IngresoOriginal | null | "error">();
  useEffect(() => {
    const consulta = new AbortController();
    consultarIngresoOriginal(idExamen, idEstudianteQr, consulta.signal)
      .then((ingreso) => { if (!consulta.signal.aborted) setOriginal(ingreso); })
      .catch(() => { if (!consulta.signal.aborted) setOriginal("error"); });
    return () => consulta.abort();
  }, [idExamen, idEstudianteQr]);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState(""),
    [enviando, setEnviando] = useState(false),
    [idReporte, setIdReporte] = useState<number | null>(null);
  const [descartar, setDescartar] = useState(false);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const limpiarError = (campo: string) => setErrores(prev => ({...prev, [campo]: ""}));
  const cerrar = () => {
    if (enviando) return;
    if (!idReporte && (nombres || ci || sis || motivo || detalle || revisado || sinCarnet || foto || identidadPresente)) setDescartar(true);
    else { detenerCamara(); onClose(); }
  };
  const errorCampo = (campo: string) => errores[campo] ? <p className="report-incidence-error" role="alert" id={`error-${campo}`}>{errores[campo]}</p> : null;
  const videoRef = useRef<HTMLVideoElement>(null);
  const vigente = useRef(true);
  const solicitandoCamara = useRef(false);
  const [camaraPendiente, setCamaraPendiente] = useState(false);
  useEffect(() => {
    vigente.current = true;
    return () => { vigente.current = false; };
  }, []);
  const detenerCamara = () => {
    stream?.getTracks().forEach((t) => t.stop());
    setStream(null);
  };
  useEffect(() => {
    if (videoRef.current && stream) videoRef.current.srcObject = stream;
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, [stream]);
  const abrirCamara = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrores(prev => ({...prev, foto: "Este dispositivo no permite usar la cámara."}));
      return;
    }
    if (solicitandoCamara.current) return;
    solicitandoCamara.current = true;
    setCamaraPendiente(true);
    try {
      const nueva = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      if (!vigente.current) {
        nueva.getTracks().forEach(t => t.stop());
        return;
      }
      setStream(nueva);
      setError("");
    } catch {
      if (vigente.current) setErrores(prev => ({...prev, foto: "No se pudo acceder a la cámara. Revisa el permiso del navegador."}));
    } finally {
      solicitandoCamara.current = false;
      if (vigente.current) setCamaraPendiente(false);
    }
  };

  const capturarFoto = async () => {
    const video = videoRef.current;
    if (!video?.videoWidth) {
      setErrores(prev => ({...prev, foto: "Espera a que se active la cámara."}));
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    const blob = await new Promise<Blob | null>((r) =>
      canvas.toBlob(r, "image/jpeg", 0.9),
    );
    if (!blob) return;
    const archivo = new File([blob], "evidencia-incidencia.jpg", {
        type: "image/jpeg",
      }),
      invalido = validarArchivoFoto(archivo);
    if (invalido) {
      setErrores(prev => ({...prev, foto: invalido}));
      return;
    }
    try {
      setFoto(await prepararFoto(archivo));
      setFotoNombre("Fotografía capturada");
      setErrores(prev => ({...prev, foto: ""}));
      detenerCamara();
    } catch {
      setErrores(prev => ({...prev, foto: "No se pudo preparar la fotografía."}));
    }
  };
  const enviar = async () => {
    const campos: Record<string, string> = {};
    if (nombres.trim().length < 3 || nombres.trim().length > 75) campos.nombres = "Los nombres y apellidos deben tener entre 3 y 75 caracteres.";
    else if (!/^[A-ZÁÉÍÓÚÜÑ][a-záéíóúüñ]+(?:[ '-][A-ZÁÉÍÓÚÜÑ][a-záéíóúüñ]+)*$/.test(nombres.trim())) campos.nombres = "Escribe nombres y apellidos válidos.";
    else if (/(\p{L})\1\1/iu.test(nombres.trim())) campos.nombres = "Los nombres no pueden repetir una letra 3 veces seguidas.";
    const ciError = sinCarnet ? "" : validateDocumento(ci);
    if (ciError) campos.ci = ciError;
    if (sis && !/^\d{9}$/.test(sis)) campos.sis = "El código SIS debe tener 9 dígitos.";
    else if (sis) { const invalido = motivoIdentificadorFicticio('codigo', sis); if (invalido) campos.sis = invalido; }
    if (!motivo) campos.motivo = "Selecciona qué no coincide.";
    if (!revisado && !sinCarnet) campos.carnet = "Indica si revisaste el carnet o no fue presentado.";
    if (!identidadPresente) campos.identidad = "Indica si la persona presente es la titular.";
    setErrores(campos);
    if (Object.keys(campos).length || !identidadPresente) { setError(""); return; }
    const compuesto = `Documento presentado: ${sinCarnet ? "No presentó carnet." : "Carnet de identidad."}\nQué no coincide: ${motivo}.\nVerificación realizada: ${sinCarnet ? "La persona indicó no contar con su carnet." : "Carnet comparado con la persona presente."}${detalle.trim() ? `\nObservación adicional: ${detalle.trim()}` : ""}`;
    setEnviando(true);
    setError("");
    try {
      setIdReporte(
        await registrarReporteQrDuplicado({
          idExamen,
          idEstudianteQr,
          qrVencido,
          metodoIdentificacion,
          nombresPresentado: nombres.trim(),
          ciPresentado: ci,
          presentoCarnet: !sinCarnet,
          codigoSisPresentado: sis,
          detalle: compuesto,
          fechaHoraDispositivo: horaLocal(),
          foto,
          identidadPresente,
        }),
      );
    } catch (e: unknown) {
      const mensaje = (e as { response?: { data?: { mensaje?: string } } }).response?.data?.mensaje ?? "No se pudo registrar la incidencia.";
      const campo = /nombre/i.test(mensaje) ? 'nombres' : /código|SIS/i.test(mensaje) ? 'sis' : /\bCI\b|carnet/i.test(mensaje) ? 'ci' : /foto|imagen/i.test(mensaje) ? 'foto' : null;
      if (campo) setErrores({ [campo]: mensaje });
      else setError(mensaje);
    } finally {
      setEnviando(false);
    }
  };
  return (
    <div
      className="report-incidence-stage"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-title"
    >
      <section className="report-incidence-dialog">
        <header className="report-incidence-header">
          <span className="report-incidence-icon">
            <AlertOctagon size={23} />
          </span>
          <div className="report-incidence-head-main">
            <p>{qrVencido ? "QR VENCIDO" : `IDENTIFICACIÓN POR ${ETIQUETA_METODO_IDENTIFICACION[metodoIdentificacion].toUpperCase()}`}</p>
            <h2 id="report-title">Reportar incidencia</h2>
          </div>
          <button
            aria-label="Cerrar formulario"
            onClick={() => {
              cerrar();
            }}
          >
            <X size={21} />
          </button>
        </header>
        <div className="report-incidence-divider" />
        {idReporte ? (
          <div className="report-incidence-success" role="status">
            <span className="report-incidence-success-icon"><CheckCircle2 size={28} aria-hidden="true" /></span>
            <p>Incidencia #{idReporte} registrada y pendiente de revisión.</p>
            <button type="button" onClick={onClose}>Volver a escanear</button>
          </div>
        ) : (
          <>
            <main className="report-incidence-form">
              {original && original !== "error"
                ? <IngresoOriginalResumen ingreso={original} />
                : <p className="mb-3 text-xs text-[#44546D]" role="status">{original === undefined
                    ? "Consultando el ingreso original…"
                    : original === "error" ? "No se pudo consultar el ingreso original." : "No hay un ingreso previo registrado."}</p>}
              <div className="report-incidence-notice">
                <Info size={17} />
                <span>
                  Registra lo que observaste.{" "}
                  <strong>Este reporte no confirma una suplantación ni bloquea automáticamente al estudiante. La decisión final corresponde al docente después de revisar el caso.</strong>
                </span>
              </div>
              <section className="report-incidence-section">
                <p className="mb-3 text-sm">{metodoIdentificacion === "QR" ? "Titular del QR" : "Estudiante identificado"} <strong className="block">{titularQr}</strong></p>
                <label className="report-incidence-detail mb-3">
                  La persona presente es <b>*</b>
                  <select className="mt-1 block w-full rounded-md border border-[#DDE6F2] bg-white p-2"
                    value={identidadPresente} aria-invalid={Boolean(errores.identidad)}
                    onChange={(e) => { setIdentidadPresente(e.target.value as IdentidadPresente | ""); limpiarError("identidad"); }}>
                    <option value="">Selecciona una opción</option>
                    {Object.entries(IDENTIDAD_PRESENTE).map(([valor, etiqueta]) =>
                      <option key={valor} value={valor}>{etiqueta}</option>)}
                  </select>
                  {errorCampo("identidad")}
                </label>
                <div className="report-incidence-section-head">
                  <h3>{metodoIdentificacion === "QR" ? "Datos de la persona que presentó el QR" : "Datos de la persona que presentó el identificador"}</h3>
                  <span>* Obligatorio</span>
                </div>
                <div className="report-incidence-fields">
                  <label>
                    Nombres y apellidos <b>*</b>
                    <input
                      aria-label="Nombres y apellidos"
                      minLength={3} maxLength={75} aria-invalid={!!errores.nombres} aria-describedby="error-nombres"
                      value={nombres}
                      onChange={(e) =>
                        { setNombres(sanitizeNombreInput(e.target.value).slice(0, 75)); limpiarError("nombres"); }
                      }
                      placeholder="Como figuran en el carnet"
                    />
                    {errorCampo("nombres")}
                  </label>
                  <label>
                    CI / N.º de carnet <b>*</b>
                    <input
                      aria-label="CI / N.º de carnet" aria-invalid={!!errores.ci} aria-describedby="error-ci"
                      value={ci}
                      disabled={sinCarnet}
                      inputMode="numeric"
                      onChange={(e) =>
                        { setCi(e.target.value.replace(/\D/g, "").slice(0, 8)); limpiarError("ci"); }
                      }
                      placeholder={sinCarnet ? "No presentó carnet" : "7 u 8 dígitos"}
                    />
                    {errorCampo("ci")}
                  </label>
                </div>
                <button
                  className="report-incidence-text-action"
                  type="button"
                  onClick={() => {
                    setSisAbierto(!sisAbierto);
                    if (sisAbierto) setSis("");
                  }}
                >
                  {sisAbierto
                    ? "− Ocultar código SIS"
                    : "+ Añadir código SIS (opcional)"}
                </button>
                {sisAbierto && (
                  <label className="report-incidence-sis">
                    Código SIS
                    <input
                      aria-label="Código SIS" aria-invalid={!!errores.sis} aria-describedby="error-sis"
                      value={sis}
                      inputMode="numeric"
                      onChange={(e) =>
                        { setSis(e.target.value.replace(/\D/g, "").slice(0, 9)); limpiarError("sis"); }
                      }
                      placeholder="Código del estudiante"
                    />
                    {errorCampo("sis")}
                  </label>
                )}
              </section>
              <section className="report-incidence-section">
                <div className="report-incidence-section-head">
                  <h3>
                    ¿Qué no coincide? <b>*</b>
                  </h3>
                  <span>Selecciona una opción</span>
                </div>
                <div className="report-incidence-reasons">
                  {motivos.map((x) => (
                    <button
                      key={x}
                      type="button"
                      onClick={() => {setMotivo(x); limpiarError("motivo");}}
                      className={motivo === x ? "active" : ""}
                    >
                      <i />
                      {x}
                    </button>
                  ))}
                </div>
                {errorCampo("motivo")}
                <label className="report-incidence-detail">
                  Observación adicional (opcional)
                  <textarea
                    value={detalle}
                    maxLength={800}
                    onChange={(e) => setDetalle(e.target.value)}
                    placeholder="¿Qué ocurrió?"
                  />
                </label>
              </section>
              <section
                className="report-incidence-verification"
              >
                <div>
                  <h3>Verificación del carnet</h3>
                  <p>Compara el documento con la persona presente.</p>
                </div>
                <div className="report-incidence-verification-actions">
                  <button type="button" className={revisado ? "reviewed-active" : ""} onClick={() => { setRevisado(!revisado); setSinCarnet(false); limpiarError("carnet") }}>
                    <CheckCircle2 size={16} />
                    {revisado ? "Carnet revisado" : "Marcar como revisado"}
                  </button>
                  <button type="button" className={sinCarnet ? "absence-active" : ""} onClick={() => { setSinCarnet(!sinCarnet); setRevisado(false); limpiarError("carnet"); limpiarError("ci"); if (!sinCarnet) setCi("") }}>
                    No presentó carnet
                  </button>
                </div>
              </section>
              {errorCampo("carnet")}
              <section className="report-incidence-photo">
                <div className="report-incidence-section-head">
                  <h3>
                    Evidencia fotográfica (opcional)
                  </h3>
                  <span>Uso interno</span>
                </div>
                {stream ? (
                  <div className="report-incidence-camera">
                    <video ref={videoRef} autoPlay playsInline />
                    <div>
                      <button type="button" onClick={() => void capturarFoto()}>
                        <Camera size={16} />
                        Capturar fotografía
                      </button>
                      <button type="button" onClick={detenerCamara}>
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={camaraPendiente}
                    onClick={() => void abrirCamara()}
                    className={`report-incidence-upload ${foto ? "has-photo" : ""}`}
                  >
                    <span className="upload-icon">
                      <Camera size={21} />
                    </span>
                    {foto && <span className="photo-preview"><Check size={20} aria-hidden="true" /></span>}
                    <span>
                      <strong>
                        {foto ? "Tomar otra fotografía" : "Tomar fotografía"}
                      </strong>
                      <small>
                        {foto
                          ? fotoNombre
                          : "Incluye a la persona presente y su carnet."}
                      </small>
                    </span>
                    <ChevronRight size={19} />
                  </button>
                )}
                {errorCampo("foto")}
                <p className="report-incidence-privacy">
                  <LockKeyhole size={12} />
                  La imagen se guarda como evidencia privada del reporte.
                </p>
              </section>
              {error && (
                <p className="report-incidence-error" role="alert">
                  {error}
                </p>
              )}
            </main>
            <footer className="report-incidence-footer">
              <p>
                <Shield size={15} />
                Reporte confidencial, sujeto a revisión.
              </p>
              <div>
                <button
                  onClick={() => {
                    cerrar();
                  }}
                >
                  Cancelar
                </button>
                <button disabled={enviando} onClick={() => void enviar()}>
                  {enviando ? "Registrando…" : "Registrar incidencia"}
                </button>
              </div>
            </footer>
          </>
        )}
      </section>
      <ConfirmDiscardDialog open={descartar} onStay={() => setDescartar(false)} onLeave={() => {detenerCamara();onClose();}}/>
    </div>
  );
}
