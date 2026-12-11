package com.nexacore.examenes.services;

import com.nexacore.examenes.dto.RegistrarExceptionRequest;
import com.nexacore.examenes.exceptions.ControlIngresoException;
import com.nexacore.examenes.models.Estudiante;
import com.nexacore.examenes.models.Examen;
import com.nexacore.examenes.models.ExcepcionNoHabilitado;
import com.nexacore.examenes.models.Notificacion;
import com.nexacore.examenes.models.Usuario;
import com.nexacore.examenes.repositories.*;
import com.nexacore.examenes.utils.EstadoExamen;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ExcepcionService {

    private final ExcepcionNoHabilitadoRepository excepcionRepo;
    private final EstudianteRepository estudianteRepo;
    private final UsuarioRepository usuarioRepo;
    private final IntentoIngresoRepository intentoIngresoRepo;
    private final ExamenRepository examenRepo;
    private final NotificacionService notificacionService;
    private final AmbienteRepository ambienteRepo;
    private final SesionExamenService sesionExamenService;
    private final AsistenciaExamenRepository asistenciaRepo;
    private final AuditoriaService auditoria;

    public ExcepcionService(
            ExcepcionNoHabilitadoRepository excepcionRepo,
            EstudianteRepository estudianteRepo,
            UsuarioRepository usuarioRepo,
            IntentoIngresoRepository intentoIngresoRepo,
            ExamenRepository examenRepo,
            NotificacionService notificacionService,
            AmbienteRepository ambienteRepo,
            SesionExamenService sesionExamenService,
            AsistenciaExamenRepository asistenciaRepo,
            AuditoriaService auditoria) {
        this.notificacionService = notificacionService;
        this.ambienteRepo = ambienteRepo;
        this.sesionExamenService = sesionExamenService;
        this.excepcionRepo = excepcionRepo;
        this.estudianteRepo = estudianteRepo;
        this.usuarioRepo = usuarioRepo;
        this.intentoIngresoRepo = intentoIngresoRepo;
        this.examenRepo = examenRepo;
        this.asistenciaRepo = asistenciaRepo;
        this.auditoria = auditoria;
    }

    @Transactional
    public void registrarExcepcion(RegistrarExceptionRequest req, String emailUsuarioControl) {

        Estudiante est = estudianteRepo.findById(req.idEstudiante())
                .orElseThrow(() -> new IllegalArgumentException("Estudiante no encontrado"));

        Usuario user = usuarioRepo.findByEmail(emailUsuarioControl)
                .orElseThrow(() -> new IllegalArgumentException("Usuario no encontrado"));

        Examen examen = examenRepo.findFirstByIdIdExamen(req.idExamen())
                .orElseThrow(() -> new IllegalArgumentException("Examen no encontrado"));

        boolean solicitud = ExcepcionNoHabilitado.SOLICITUD_HABILITACION.equals(req.accionTomada());
        if (solicitud) {
            var asistencia = asistenciaRepo.buscarParaAutorizar(est.getId(), req.idExamen()).orElseThrow(() ->
                    new ControlIngresoException(HttpStatus.CONFLICT, "El estudiante debe estar asociado al examen."));
            verificarControlAbierto(asistencia.getExamen(), asistenciaRepo.obtenerFechaHoraServidor());
            if (Boolean.TRUE.equals(asistencia.getHabilitado()) || asistencia.getFechaHoraIngreso() != null) {
                throw new ControlIngresoException(HttpStatus.CONFLICT, "El estudiante ya está habilitado o ingresó al examen.");
            }
            var cierre = sesionExamenService.ultimoCierre(req.idExamen());
            boolean pendiente = excepcionRepo.findByIdEstudianteAndIdExamenOrderByFechaHoraDesc(est.getId(), req.idExamen())
                    .stream().anyMatch(x -> ExcepcionNoHabilitado.SOLICITUD_HABILITACION.equals(x.getAccionTomada())
                            && x.getHabilitadaEn() == null && (cierre == null || x.getFechaHora().isAfter(cierre)));
            if (pendiente) {
                throw new ControlIngresoException(HttpStatus.CONFLICT, "Ya existe una solicitud de habilitación pendiente para este estudiante.");
            }
        }

        Integer idAmbienteFinal = req.idAmbiente();
        if (idAmbienteFinal == null || idAmbienteFinal == 0) {
            idAmbienteFinal = examen.getIdAmbiente();
        }

        // 1. Guardar en la tabla de excepciones
        ExcepcionNoHabilitado excepcion = new ExcepcionNoHabilitado();
        excepcion.setIdEstudiante(est.getId());
        excepcion.setIdExamen(req.idExamen());
        excepcion.setIdAmbiente(idAmbienteFinal);
        excepcion.setIdUsuarioControl(user.getId());
        
        String motivo = req.motivoInhabilitacion();
        if (motivo != null && motivo.length() > 255) motivo = motivo.substring(0, 255);
        excepcion.setMotivoInhabilitacion(motivo);
        
        String accion = req.accionTomada();
        if (accion != null && accion.length() > 100) accion = accion.substring(0, 100);
        excepcion.setAccionTomada(accion);
        
        String obs = req.observaciones();
        if (obs != null && obs.length() > 500) obs = obs.substring(0, 500);
        excepcion.setObservaciones(obs);
        
        excepcionRepo.save(excepcion);

        // 2. Guardar en el Historial de Intentos
        String textoPrincipal = "Intento ingresar no habilitado";
        StringBuilder detalles = new StringBuilder();

        // Agregamos el motivo a los detalles
        if (motivo != null && !motivo.isBlank() && !motivo.equalsIgnoreCase("Pendiente de habilitación")) {
            detalles.append("Motivo: ").append(motivo).append(" | ");
        }
        
        // Agregamos la acción
        detalles.append("Acción tomada: ").append(accion);
        
        // Agregamos las observaciones si hay
        if (obs != null && !obs.isBlank()) {
            detalles.append(" | Observaciones: ").append(obs);
        }

        String textoFinal = textoPrincipal + " ### " + detalles.toString();

        intentoIngresoRepo.registrar(
                req.idExamen(),
                est.getId(),
                user.getId(),
                est.getCodigoSis(),
                textoFinal 
        );

        // 3. Avisar a ADMIN, CONTROL y al DOCENTE del examen (como los demás reportes del control).
        notificacionService.emitirCambio(NotificacionService.CAMBIO_INGRESO, req.idExamen(), req.idEstudiante());
        notificacionService.publicar(Notificacion.EXCEPCION_NO_HABILITADO,
                (solicitud ? "Solicitud de habilitación excepcional: " : "Excepción de no habilitado: ")
                        + est.getNombre() + " " + est.getApellidos(),
                notificacionService.materia(req.idExamen()) + " · " + detalles
                        + " · Registrada por " + user.getNombre() + " " + user.getApellidos(),
                req.idExamen(), est.getId(), "/dashboard/control/" + req.idExamen() + "/informacion",
                emailUsuarioControl);
    }

    @Transactional
    public void habilitarPorExcepcion(Integer idExamen, Integer idExcepcion) {
        var solicitud = excepcionRepo.findByIdAndIdExamen(idExcepcion, idExamen).orElseThrow(() ->
                new ControlIngresoException(HttpStatus.NOT_FOUND, "No se encontró la solicitud de habilitación."));
        if (!ExcepcionNoHabilitado.SOLICITUD_HABILITACION.equals(solicitud.getAccionTomada())) {
            throw new ControlIngresoException(HttpStatus.CONFLICT, "La incidencia no es una solicitud de habilitación.");
        }
        if (solicitud.getHabilitadaEn() != null) return;
        var asistencia = asistenciaRepo.buscarParaAutorizar(solicitud.getIdEstudiante(), idExamen).orElseThrow(() ->
                new ControlIngresoException(HttpStatus.CONFLICT, "El estudiante ya no está asociado al examen."));
        var cierre = sesionExamenService.ultimoCierre(idExamen);
        if (cierre != null && !solicitud.getFechaHora().isAfter(cierre)) {
            throw new ControlIngresoException(HttpStatus.CONFLICT, "La solicitud corresponde a una sesión anterior.");
        }
        var ahora = asistenciaRepo.obtenerFechaHoraServidor();
        verificarControlAbierto(asistencia.getExamen(), ahora);
        if (asistencia.getFechaHoraIngreso() != null && !Boolean.TRUE.equals(asistencia.getHabilitado())) {
            throw new ControlIngresoException(HttpStatus.CONFLICT, "El estudiante ya tiene un ingreso registrado.");
        }
        Boolean habilitadoAntes = asistencia.getHabilitado();
        asistencia.setHabilitado(true);
        asistencia.setMotivoInhabilitacion(null);
        solicitud.setHabilitadaEn(ahora);
        auditoria.registrar("HABILITACION_ACTUALIZADA", AuditoriaService.datos(
                "idExamen", idExamen, "idParalelo", asistencia.getIdParalelo(), "estado", "HABILITADO",
                "idExcepcion", idExcepcion, "estudiantes", java.util.List.of(java.util.Map.of(
                        "idEstudiante", solicitud.getIdEstudiante(),
                        "estadoAnterior", habilitadoAntes == null ? "PENDIENTE" : habilitadoAntes ? "HABILITADO" : "NO_HABILITADO"))));
        notificacionService.emitirCambio(NotificacionService.CAMBIO_HABILITACION, idExamen, solicitud.getIdEstudiante());
    }

    private static void verificarControlAbierto(Examen examen, java.time.LocalDateTime ahora) {
        String estado = EstadoExamen.de(examen, ahora);
        var apertura = EstadoExamen.aperturaControl(examen);
        if (EstadoExamen.CANCELADO.equals(estado) || EstadoExamen.FINALIZADO.equals(estado)
                || apertura == null || ahora.isBefore(apertura)) {
            throw new ControlIngresoException(HttpStatus.CONFLICT, "El control de ingreso de este examen está cerrado.");
        }
    }

    /**
     * INCI-04: reporte de excepciones del examen (sesión actual), de la más reciente a la más antigua,
     * con el nombre del estudiante, del ambiente y de quien la registró (sin consultas por fila).
     */
    @Transactional(readOnly = true)
    public java.util.List<com.nexacore.examenes.dto.ExcepcionNoHabilitadoResponse> listar(Integer idExamen) {
        var registros = excepcionRepo.deSesionActual(idExamen, sesionExamenService.ultimoCierre(idExamen));
        if (registros.isEmpty()) return java.util.List.of();
        var estudiantes = new java.util.HashMap<Integer, Estudiante>();
        estudianteRepo.findAllById(registros.stream().map(ExcepcionNoHabilitado::getIdEstudiante).distinct().toList())
                .forEach(e -> estudiantes.put(e.getId(), e));
        var usuarios = new java.util.HashMap<Integer, Usuario>();
        usuarioRepo.findAllById(registros.stream().map(ExcepcionNoHabilitado::getIdUsuarioControl).distinct().toList())
                .forEach(u -> usuarios.put(u.getId(), u));
        var ambientes = new java.util.HashMap<Integer, String>();
        ambienteRepo.findAllById(registros.stream().map(ExcepcionNoHabilitado::getIdAmbiente).distinct().toList())
                .forEach(a -> ambientes.put(a.getId(), a.getNombre()));
        return registros.stream().map(x -> {
            Estudiante e = estudiantes.get(x.getIdEstudiante());
            Usuario u = usuarios.get(x.getIdUsuarioControl());
            return new com.nexacore.examenes.dto.ExcepcionNoHabilitadoResponse(x.getId(), x.getIdEstudiante(),
                    e == null ? null : (e.getNombre() + " " + e.getApellidos()).trim(), e == null ? null : e.getCodigoSis(),
                    x.getMotivoInhabilitacion(), x.getAccionTomada(), x.getObservaciones(), ambientes.get(x.getIdAmbiente()),
                    u == null ? null : (u.getNombre() + " " + u.getApellidos()).trim(), x.getFechaHora(), x.getIdExamen(), x.getHabilitadaEn());
        }).toList();
    }

    /**
     * BUG-G03: las excepciones de todos los exámenes indicados (cada uno, de su sesión actual), de la más reciente a la
     * más antigua. El controlador pasa solo los exámenes que el usuario puede ver.
     */
    @Transactional(readOnly = true)
    public java.util.List<com.nexacore.examenes.dto.ExcepcionNoHabilitadoResponse> listarDe(java.util.Collection<Integer> idsExamen) {
        return idsExamen.stream().flatMap(id -> listar(id).stream())
                .sorted(java.util.Comparator.comparing(com.nexacore.examenes.dto.ExcepcionNoHabilitadoResponse::fechaHora,
                        java.util.Comparator.nullsLast(java.util.Comparator.reverseOrder())))
                .toList();
    }

    @Transactional(readOnly = true)
    public java.util.List<Integer> examenesConExcepciones() {
        return excepcionRepo.examenesConExcepciones();
    }
}
