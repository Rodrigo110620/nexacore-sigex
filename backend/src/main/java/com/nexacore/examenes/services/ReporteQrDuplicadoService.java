package com.nexacore.examenes.services;

import com.nexacore.examenes.models.Notificacion;

import com.nexacore.examenes.exceptions.ControlIngresoException;
import com.nexacore.examenes.models.ReporteQrDuplicado;
import com.nexacore.examenes.models.ReporteQrDuplicado.MetodoIdentificacion;
import com.nexacore.examenes.models.ReporteQrDuplicado.IdentidadPresente;
import com.nexacore.examenes.models.AsistenciaExamen;
import com.nexacore.examenes.dto.ReporteQrDuplicadoResponse.IngresoOriginal;
import com.nexacore.examenes.repositories.RegistroControlIngresoRepository;
import com.nexacore.examenes.repositories.AsistenciaExamenRepository;
import com.nexacore.examenes.repositories.ReporteQrDuplicadoRepository;
import com.nexacore.examenes.repositories.UsuarioRepository;
import com.nexacore.examenes.repositories.EstudianteRepository;
import com.nexacore.examenes.dto.ReporteQrDuplicadoResponse;
import com.nexacore.examenes.dto.ReglasEstudiante;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import java.io.IOException;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;

/** Evidencia privada para revisar un posible uso indebido; no declara culpabilidad. */
@Service
public class ReporteQrDuplicadoService {
    private final SesionExamenService sesionExamenService;
    private final ReporteQrDuplicadoRepository repository;
    private final AsistenciaExamenRepository asistenciaRepository;
    private final UsuarioRepository usuarioRepository;
    private final EstudianteRepository estudianteRepository;
    private final NotificacionService notificacionService;
    private final RegistroControlIngresoRepository registros;
    public ReporteQrDuplicadoService(ReporteQrDuplicadoRepository repository, AsistenciaExamenRepository asistenciaRepository,
                                     UsuarioRepository usuarioRepository, EstudianteRepository estudianteRepository,
                                     NotificacionService notificacionService, SesionExamenService sesionExamenService,
                                     RegistroControlIngresoRepository registros) {
        this.sesionExamenService = sesionExamenService;
        this.repository = repository; this.asistenciaRepository = asistenciaRepository; this.usuarioRepository = usuarioRepository; this.estudianteRepository = estudianteRepository;
        this.notificacionService = notificacionService;
        this.registros = registros;
    }
    @Transactional(readOnly = true)
    public java.util.List<ReporteQrDuplicadoResponse> listar(Integer idExamen) {
        java.time.LocalDateTime cierre = sesionExamenService.ultimoCierre(idExamen);
        return repository.findByIdExamenOrderByFechaHoraServidorDesc(idExamen).stream()
                .filter(r -> cierre == null || r.getFechaHoraServidor() == null || r.getFechaHoraServidor().isAfter(cierre))
                .map(this::respuesta).toList();
    }
    /** Los reportes sin revisar de todos los exámenes, del más reciente al más antiguo. */
    @Transactional(readOnly = true)
    public java.util.List<com.nexacore.examenes.dto.ReporteQrPendienteResponse> pendientes() {
        return repository.findByEstadoOrderByFechaHoraServidorDesc("PENDIENTE").stream()
                .map(r -> new com.nexacore.examenes.dto.ReporteQrPendienteResponse(r.getIdExamen(),
                        notificacionService == null ? null : notificacionService.materia(r.getIdExamen()), respuesta(r)))
                .toList();
    }

    /** Lo da por revisado: deja de contar en «Incidencias por revisar». Revisar dos veces no cambia nada. */
    @Transactional
    public ReporteQrDuplicado marcarRevisado(Integer idReporte, String email) {
        ReporteQrDuplicado reporte = repository.findById(idReporte).orElseThrow(() ->
                new ControlIngresoException(HttpStatus.NOT_FOUND, "No se encontró el reporte de incidencia."));
        if ("PENDIENTE".equals(reporte.getEstado())) {
            reporte.setEstado("REVISADO");
            reporte.setRevisadoEn(java.time.LocalDateTime.now());
            reporte.setIdUsuarioRevisa(usuarioRepository.findByEmail(email).map(com.nexacore.examenes.models.Usuario::getId).orElse(null));
            repository.save(reporte);
        }
        return reporte;
    }

    @Transactional(readOnly = true)
    public ReporteQrDuplicado obtener(Integer idExamen, Integer idReporte) {
        return repository.findByIdAndIdExamen(idReporte, idExamen).orElseThrow(() ->
                new ControlIngresoException(HttpStatus.NOT_FOUND, "No se encontró el reporte de incidencia."));
    }
    private ReporteQrDuplicadoResponse respuesta(ReporteQrDuplicado reporte) {
        var estudiante = estudianteRepository.findById(reporte.getIdEstudianteQr()).orElse(null);
        var control = usuarioRepository.findById(reporte.getIdUsuarioControl()).orElse(null);
        String nombreQr = estudiante == null ? "Estudiante no disponible" : estudiante.getNombre() + " " + estudiante.getApellidos();
        return new ReporteQrDuplicadoResponse(reporte.getId(), nombreQr, estudiante == null ? null : estudiante.getCodigoSis(),
                reporte.getNombresPresentado(), reporte.getCiPresentado(), reporte.isPresentoCarnet(), reporte.getCodigoSisPresentado(), reporte.getDetalle(),
                control == null ? "Personal de control no disponible" : control.getNombre() + " " + control.getApellidos(),
                reporte.getEstado(), reporte.getFechaHoraDispositivo(), reporte.isQrVencido(),
                reporte.getMetodoIdentificacion(), reporte.getIdEstudianteQr(), reporte.getIdentidadPresente(),
                reporte.getFotoContenido() != null,
                reporte.getHoraIngresoOriginal() == null ? null : new IngresoOriginal(reporte.getIdControlOriginal(),
                        reporte.getHoraIngresoOriginal(), reporte.getTipoIngresoOriginal(), reporte.getAutorIngresoOriginal()));
    }

    @Transactional(readOnly = true)
    public IngresoOriginal consultarIngresoOriginal(Integer idExamen, Integer idEstudiante) {
        return asistenciaRepository.buscarContexto(idEstudiante, idExamen)
                .map(asistencia -> ingresoOriginal(idExamen, idEstudiante, asistencia))
                .orElse(null);
    }

    private IngresoOriginal ingresoOriginal(Integer idExamen, Integer idEstudiante, AsistenciaExamen asistencia) {
        var hora = asistencia.getFechaHoraIngreso();
        if (hora == null) return null;
        var autorizados = registros.findByIdIdEstudianteAndIdIdExamenOrderByFechaHoraDesc(idEstudiante, idExamen)
                .stream().filter(r -> "AUTORIZADO".equals(r.getResultadoAutorizacion())).toList();
        var registro = autorizados.stream().filter(r -> hora.equals(r.getFechaHora())).findFirst().orElseGet(() -> {
            // En ingresos anteriores, el historial podía usar el inicio de la transacción en vez de la hora del ingreso.
            var cierre = sesionExamenService.ultimoCierre(idExamen);
            Integer responsable = asistencia.getIdUsuarioControl();
            if (responsable == null) return null;
            return autorizados.stream()
                    .filter(r -> responsable.equals(r.getIdUsuarioControl()) && r.getFechaHora() != null
                            && (cierre == null || r.getFechaHora().isAfter(cierre))
                            && java.time.Duration.between(r.getFechaHora(), hora).abs().compareTo(java.time.Duration.ofMinutes(1)) < 0)
                    .min(java.util.Comparator.comparing(r -> java.time.Duration.between(r.getFechaHora(), hora).abs()))
                    .orElse(null);
        });
        Integer idAutor = registro == null ? asistencia.getIdUsuarioControl() : registro.getIdUsuarioControl();
        String autor = idAutor == null ? null : usuarioRepository.findById(idAutor)
                .map(u -> u.getNombre() + " " + u.getApellidos()).orElse(null);
        return new IngresoOriginal(registro == null ? null : registro.getId().getIdControl(), hora,
                registro == null ? null : registro.getTipoIngreso(), autor);
    }
    @Transactional
    public Integer registrar(Integer idExamen, Integer idEstudianteQr, String nombres, String ci, boolean presentoCarnet, String codigoSis,
                             String detalle, String fechaHoraDispositivo, MultipartFile foto, String emailControl) {
        return registrar(idExamen, idEstudianteQr, nombres, ci, presentoCarnet, codigoSis,
                detalle, fechaHoraDispositivo, foto, emailControl, null, MetodoIdentificacion.QR);
    }

    @Transactional
    public Integer registrar(Integer idExamen, Integer idEstudianteQr, String nombres, String ci, boolean presentoCarnet, String codigoSis,
                             String detalle, String fechaHoraDispositivo, MultipartFile foto, String emailControl,
                             String sisQrVencido, MetodoIdentificacion metodoIdentificacion) {
        return registrar(idExamen, idEstudianteQr, nombres, ci, presentoCarnet, codigoSis, detalle, fechaHoraDispositivo,
                foto, emailControl, sisQrVencido, metodoIdentificacion, IdentidadPresente.NO_SE_SABE);
    }

    @Transactional
    public Integer registrar(Integer idExamen, Integer idEstudianteQr, String nombres, String ci, boolean presentoCarnet, String codigoSis,
                             String detalle, String fechaHoraDispositivo, MultipartFile foto, String emailControl,
                             String sisQrVencido, MetodoIdentificacion metodoIdentificacion, IdentidadPresente identidadPresente) {
        var asistencia = asistenciaRepository.buscarContexto(idEstudianteQr, idExamen).orElseThrow(() ->
                new ControlIngresoException(HttpStatus.NOT_FOUND, "No se encontró el estudiante del QR para este examen"));
        boolean vencido = sisQrVencido != null;
        boolean porQr = metodoIdentificacion == MetodoIdentificacion.QR;
        if (vencido && !porQr)
            throw new ControlIngresoException(HttpStatus.BAD_REQUEST, "Un QR vencido debe reportarse con el método QR.");
        if (vencido && !sisQrVencido.equals(asistencia.getEstudiante().getCodigoSis()))
            throw new ControlIngresoException(HttpStatus.BAD_REQUEST, "El QR vencido no corresponde al estudiante del reporte.");
        if (!vencido && asistencia.getFechaHoraIngreso() == null) throw new ControlIngresoException(HttpStatus.CONFLICT,
                "El estudiante no tiene un ingreso previo para reportar una identificación duplicada.");
        if (nombres == null || nombres.isBlank() || detalle == null || detalle.isBlank())
            throw new ControlIngresoException(HttpStatus.BAD_REQUEST, "Completa nombres y descripción del reporte.");
        if (presentoCarnet && (ci == null || ci.isBlank()))
            throw new ControlIngresoException(HttpStatus.BAD_REQUEST, "Ingresa el CI del carnet presentado.");
        if (nombres.strip().length() < 3 || nombres.strip().length() > 75)
            throw new ControlIngresoException(HttpStatus.BAD_REQUEST, "Los nombres y apellidos deben tener entre 3 y 75 caracteres.");
        if (!nombres.strip().matches(ReglasEstudiante.NOMBRE))
            throw new ControlIngresoException(HttpStatus.BAD_REQUEST, "Los nombres solo pueden contener letras; cada palabra debe tener al menos 2 letras.");
        // Ningún nombre real repite una letra 3 veces seguidas ("Aaaaaaaa" desbordaba las notificaciones).
        if (java.util.regex.Pattern.compile("(?iu)(\\p{L})\\1\\1").matcher(nombres).find())
            throw new ControlIngresoException(HttpStatus.BAD_REQUEST, "Los nombres no pueden repetir una letra 3 veces seguidas.");
        if (presentoCarnet && !ci.strip().matches(ReglasEstudiante.CI))
            throw new ControlIngresoException(HttpStatus.BAD_REQUEST, ReglasEstudiante.MSG_CI);
        if (codigoSis != null && !codigoSis.isBlank() && !codigoSis.strip().matches(ReglasEstudiante.CODIGO_SIS))
            throw new ControlIngresoException(HttpStatus.BAD_REQUEST, ReglasEstudiante.MSG_CODIGO_SIS);
        if (codigoSis != null && !codigoSis.isBlank()) {
            com.nexacore.examenes.utils.ValidacionIdentificador.validarCodigoUniversitario(codigoSis.strip());
        }
        if (detalle.strip().length() > 1000)
            throw new ControlIngresoException(HttpStatus.BAD_REQUEST, "El detalle del reporte no puede superar 1000 caracteres.");
        byte[] imagen = leerImagen(foto);
        LocalDateTime hora;
        try { hora = OffsetDateTime.parse(fechaHoraDispositivo).toLocalDateTime(); }
        catch (Exception e) { throw new ControlIngresoException(HttpStatus.BAD_REQUEST, "La hora del dispositivo no es válida."); }
        var control = usuarioRepository.findByEmail(emailControl).orElseThrow(() ->
                new ControlIngresoException(HttpStatus.UNAUTHORIZED, "No se encontró el usuario autenticado"));
        ReporteQrDuplicado reporte = new ReporteQrDuplicado();
        reporte.setQrVencido(vencido);
        reporte.setMetodoIdentificacion(metodoIdentificacion);
        reporte.setIdentidadPresente(identidadPresente);
        IngresoOriginal original = ingresoOriginal(idExamen, idEstudianteQr, asistencia);
        if (original != null) {
            reporte.setIdControlOriginal(original.idRegistro());
            reporte.setHoraIngresoOriginal(original.fechaHora());
            reporte.setTipoIngresoOriginal(original.tipoIngreso());
            reporte.setAutorIngresoOriginal(original.registradoPor());
        }
        reporte.setIdExamen(idExamen); reporte.setIdEstudianteQr(idEstudianteQr); reporte.setIdUsuarioControl(control.getId());
        reporte.setNombresPresentado(nombres.strip()); reporte.setPresentoCarnet(presentoCarnet); reporte.setCiPresentado(presentoCarnet ? ci.strip() : null);
        reporte.setCodigoSisPresentado(codigoSis == null || codigoSis.isBlank() ? null : codigoSis.strip());
        reporte.setDetalle(detalle.strip()); reporte.setFotoContenido(imagen);
        if (imagen != null) reporte.setFotoTipoContenido(EstudianteFotoService.tipoDeImagen(imagen).orElseThrow());
        reporte.setFechaHoraDispositivo(hora); reporte.setFechaHoraServidor(asistenciaRepository.obtenerFechaHoraServidor());
        Integer id = repository.save(reporte).getId();
        notificacionService.emitirCambio(NotificacionService.CAMBIO_INGRESO, idExamen, idEstudianteQr);
        var estudiante = asistencia.getEstudiante();
        String tipo = porQr ? (vencido ? Notificacion.QR_VENCIDO : Notificacion.QR_DUPLICADO) : Notificacion.IDENTIFICACION_DUPLICADA;
        String titulo = switch (metodoIdentificacion) {
            case QR -> vencido ? "QR vencido" : "QR duplicado";
            case CI -> "Identificación duplicada por CI";
            case CODIGO_SIS -> "Identificación duplicada por código SIS";
        };
        notificacionService.publicar(tipo,
                titulo + ": " + estudiante.getNombre() + " " + estudiante.getApellidos(),
                notificacionService.materia(idExamen) + " · Se presentó " + nombres.strip()
                        + (presentoCarnet ? " con CI " + ci.strip() : " sin carnet")
                        + " · Reportado por " + control.getNombre() + " " + control.getApellidos(),
                idExamen, idEstudianteQr, "/dashboard/control/" + idExamen + "/informacion", emailControl);
        return id;
    }
    private static byte[] leerImagen(MultipartFile foto) {
        if (foto == null || foto.isEmpty()) return null;
        if (foto.getSize() > EstudianteFotoService.TAMANO_MAXIMO) throw new ControlIngresoException(HttpStatus.BAD_REQUEST, "La fotografía no puede superar 150 KB.");
        try { byte[] bytes = foto.getBytes();
            if (EstudianteFotoService.tipoDeImagen(bytes).isEmpty()) throw new ControlIngresoException(HttpStatus.BAD_REQUEST, "La fotografía debe ser JPG, PNG o WEBP.");
            return bytes;
        } catch (IOException e) { throw new ControlIngresoException(HttpStatus.BAD_REQUEST, "No se pudo leer la fotografía."); }
    }
}
