package com.nexacore.examenes.services;

import com.nexacore.examenes.utils.TipoExamen;
import java.time.LocalDateTime;
import com.nexacore.examenes.dto.EstudianteListResponse;
import com.nexacore.examenes.dto.MiExamenResponse;
import com.nexacore.examenes.dto.MiPerfilResponse;
import com.nexacore.examenes.dto.MiQrResponse;
import com.nexacore.examenes.models.Ambiente;
import com.nexacore.examenes.models.AsistenciaExamen;
import com.nexacore.examenes.models.Estudiante;
import com.nexacore.examenes.models.EstudianteFoto;
import com.nexacore.examenes.models.EstudianteFotoSolicitud;
import com.nexacore.examenes.models.Examen;
import com.nexacore.examenes.models.RegistroControlIngreso;
import com.nexacore.examenes.models.Usuario;
import com.nexacore.examenes.repositories.AmbienteRepository;
import com.nexacore.examenes.repositories.AsistenciaExamenRepository;
import com.nexacore.examenes.repositories.EstudianteCarreraRepository;
import com.nexacore.examenes.repositories.EstudianteRepository;
import com.nexacore.examenes.repositories.ExpulsionRepository;
import com.nexacore.examenes.repositories.RegistroControlIngresoRepository;
import com.nexacore.examenes.repositories.TrasladoAmbienteRepository;
import com.nexacore.examenes.repositories.UsuarioRepository;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.util.Base64;
import java.util.List;
import java.util.Optional;

/**
 * Panel del estudiante con cuenta (rol ESTUDIANTE). Todo se resuelve a partir de la sesión: el
 * estudiante solo ve y cambia lo suyo, nunca recibe un id de otro estudiante.
 */
@Service
public class PanelEstudianteService {

    public static final String RUTA_FOTO = "/mi/foto";

    private final UsuarioRepository usuarioRepository;
    private final EstudianteRepository estudianteRepository;
    private final EstudianteCarreraRepository estudianteCarreraRepository;
    private final AsistenciaExamenRepository asistenciaRepository;
    private final RegistroControlIngresoRepository registroRepository;
    private final RepartoAulasService repartoAulasService;
    private final EstudianteFotoService fotoService;
    private final QrEstudianteService qrService;
    private final PasswordEncoder passwordEncoder;
    private final SesionExamenService sesionExamenService;
    private final NormasExamenService normasExamenService;
    private final ExpulsionRepository expulsionRepository;
    private final TrasladoAmbienteRepository trasladoRepository;
    private final AmbienteRepository ambienteRepository;

    public PanelEstudianteService(UsuarioRepository usuarioRepository,
                                  EstudianteRepository estudianteRepository,
                                  EstudianteCarreraRepository estudianteCarreraRepository,
                                  AsistenciaExamenRepository asistenciaRepository,
                                  RegistroControlIngresoRepository registroRepository,
                                  RepartoAulasService repartoAulasService,
                                  EstudianteFotoService fotoService,
                                  QrEstudianteService qrService,
                                  PasswordEncoder passwordEncoder,
                                  SesionExamenService sesionExamenService,
                                  NormasExamenService normasExamenService,
                                  ExpulsionRepository expulsionRepository,
                                  TrasladoAmbienteRepository trasladoRepository,
                                  AmbienteRepository ambienteRepository) {
        this.trasladoRepository = trasladoRepository;
        this.ambienteRepository = ambienteRepository;
        this.sesionExamenService = sesionExamenService;
        this.normasExamenService = normasExamenService;
        this.expulsionRepository = expulsionRepository;
        this.usuarioRepository = usuarioRepository;
        this.estudianteRepository = estudianteRepository;
        this.estudianteCarreraRepository = estudianteCarreraRepository;
        this.asistenciaRepository = asistenciaRepository;
        this.registroRepository = registroRepository;
        this.repartoAulasService = repartoAulasService;
        this.fotoService = fotoService;
        this.qrService = qrService;
        this.passwordEncoder = passwordEncoder;
    }

    @Transactional(readOnly = true)
    public MiPerfilResponse perfil(String email) {
        Estudiante e = estudianteDe(email);
        List<EstudianteListResponse.CarreraInfo> carreras = estudianteCarreraRepository.findByEstudianteId(e.getId())
                .stream()
                .map(ec -> new EstudianteListResponse.CarreraInfo(
                        ec.getCarrera().getId().getIdCarrera(),
                        ec.getCarrera().getNombre(),
                        ec.getCarrera().getId().getIdFacultad(),
                        ec.getCarrera().getFacultad().getNombre()))
                .toList();
        MiPerfilResponse.SolicitudFoto solicitud = fotoService.obtenerSolicitud(e.getId())
                .map(s -> new MiPerfilResponse.SolicitudFoto(s.getEstado(), s.getMotivoRechazo(), s.getEnviadaEn()))
                .orElse(null);
        return new MiPerfilResponse(
                e.getId(), e.getCodigoSis(), e.getNombre(), e.getApellidos(), enmascarar(e.getCi()), e.getEmail(),
                e.getTelefono(), e.getEstadoMatricula(), e.getCondicion(), carreras,
                fotoService.obtener(e.getId()).isPresent() ? RUTA_FOTO : null, solicitud,
                fotoService.reporteAbierto(e.getId()).isPresent()
                        && (solicitud == null || !EstudianteFotoSolicitud.PENDIENTE.equals(solicitud.estado())));
    }

    @Transactional(readOnly = true)
    public Optional<EstudianteFoto> foto(String email) {
        return fotoService.obtener(estudianteDe(email).getId());
    }

    /**
     * Pide confirmar la contraseña antes de enviar la foto, por si alguien usa la sesión abierta.
     *
     * @return true si la foto quedó aprobada (primera foto); false si queda pendiente (cambio).
     */
    @Transactional
    public boolean enviarFoto(String email, String password, MultipartFile archivo) {
        Usuario usuario = usuarioRepository.findByEmail(email)
                .orElseThrow(() -> new AccessDeniedException("Sesión no válida"));
        if (password == null || !passwordEncoder.matches(password, usuario.getPassword())) {
            throw new IllegalArgumentException("La contraseña no es correcta.");
        }
        return fotoService.enviarDelEstudiante(estudianteDe(email).getId(), archivo);
    }

    @Transactional(readOnly = true)
    public List<MiExamenResponse> examenes(String email) {
        Estudiante e = estudianteDe(email);
        String nombreCompleto = (e.getNombre() + " " + e.getApellidos()).trim();
        List<AsistenciaExamen> asistencias = asistenciaRepository.listarDelEstudiante(e.getId());
        return asistencias.stream()
                .map(a -> aExamen(e.getId(), nombreCompleto, a).conCruce(cruces(a, asistencias)))
                .toList();
    }

    /**
     * Sus otros exámenes (no cancelados) del mismo día que se cruzan con este, para avisarle con tiempo: elige a cuál
     * entra o reclama por la mesa de ayuda para que se reprograme. null si no hay cruces.
     */
    private static String cruces(AsistenciaExamen a, List<AsistenciaExamen> todas) {
        Examen ex = a.getExamen();
        if (ex == null || ex.getFecha() == null || ex.getHoraInicio() == null || ex.getDuracionMinutos() == null
                || "cancelado".equalsIgnoreCase(ex.getEstado())) {
            return null;
        }
        java.time.LocalTime fin = ex.getHoraInicio().plusMinutes(ex.getDuracionMinutos());
        List<String> otros = new java.util.ArrayList<>();
        for (AsistenciaExamen b : todas) {
            Examen o = b.getExamen();
            if (o == null || b.getId().getIdExamen().equals(a.getId().getIdExamen()) || !ex.getFecha().equals(o.getFecha())
                    || o.getHoraInicio() == null || o.getDuracionMinutos() == null || "cancelado".equalsIgnoreCase(o.getEstado())) {
                continue;
            }
            java.time.LocalTime oFin = o.getHoraInicio().plusMinutes(o.getDuracionMinutos());
            if (ex.getHoraInicio().isBefore(oFin) && o.getHoraInicio().isBefore(fin)) {
                otros.add(o.getParalelo().getMateria().getNombre() + ", " + o.getHoraInicio().toString().substring(0, 5)
                        + "–" + oFin.toString().substring(0, 5));
            }
        }
        return otros.isEmpty() ? null : String.join("; ", otros);
    }

    @Transactional
    public MiQrResponse qr(String email) {
        QrEstudianteService.QrTemporal qr = qrService.generarTemporal(estudianteDe(email));
        return new MiQrResponse(qr.contenido(), Base64.getEncoder().encodeToString(qr.png()), qr.expiraEn(),
                QrEstudianteService.SEGUNDOS_QR_TEMPORAL, java.time.Instant.now());
    }

    private MiExamenResponse aExamen(Integer idEstudiante, String nombreCompleto, AsistenciaExamen a) {
        Examen ex = a.getExamen();
        Integer idExamen = a.getId().getIdExamen();
        // Solo el resultado de la sesión actual: si el examen se reprogramó, lo anterior es historial.
        LocalDateTime cierre = sesionExamenService.ultimoCierre(idExamen);
        Optional<RegistroControlIngreso> registro = registroRepository
                .findByIdIdEstudianteAndIdIdExamenOrderByFechaHoraDesc(idEstudiante, idExamen)
                .stream()
                .filter(r -> cierre == null || r.getFechaHora() == null || r.getFechaHora().isAfter(cierre))
                .findFirst();
        Optional<LocalDateTime> expulsion = expulsionRepository.horaExpulsionEnSesionActual(idEstudiante, idExamen, cierre);
        NormasExamenService.NormasDeEstudiante normas =
                normasExamenService.leerParaEstudiante(idExamen, idEstudiante, nombreCompleto);
        return new MiExamenResponse(
                idExamen,
                ex.getParalelo().getMateria().getNombre(),
                ex.getFecha(),
                ex.getHoraInicio(),
                ex.getDuracionMinutos(),
                aula(idEstudiante, a),
                a.getHabilitado(),
                Boolean.FALSE.equals(a.getHabilitado()) ? a.getMotivoInhabilitacion() : null,
                registro.map(RegistroControlIngreso::getResultadoAutorizacion).orElse(null),
                registro.map(RegistroControlIngreso::getMotivoDenegacion).orElse(null),
                a.getFechaHoraIngreso(),
                expulsion.isPresent(),
                expulsion.orElse(null),
                normas.generales(),
                normas.particulares(),
                aulaDeOrigen(idExamen, idEstudiante, cierre),
                null,
                TipoExamen.etiquetaDe(ex.getTipo()));
    }

    /** INCI-03: aula donde estaba antes del primer traslado de la sesión actual (null si no lo trasladaron). */
    private String aulaDeOrigen(Integer idExamen, Integer idEstudiante, LocalDateTime cierre) {
        return trasladoRepository.delEstudianteEnSesionActual(idExamen, idEstudiante, cierre).stream().findFirst()
                .flatMap(t -> ambienteRepository.findById(t.getIdAmbienteOrigen()))
                .map(Ambiente::getNombre)
                .orElse(null);
    }

    /**
     * Aula del estudiante: donde ingresó; si aún no ingresó, la que le toca por apellidos (o la
     * principal). Si el examen reparte por orden de llegada, null: se asigna en la puerta.
     */
    private String aula(Integer idEstudiante, AsistenciaExamen a) {
        if (a.getAmbienteIngreso() != null) {
            return a.getAmbienteIngreso().getNombre();
        }
        Examen ex = a.getExamen();
        if (ex.repartePorLlegada()) {
            return null;
        }
        RepartoAulasService.Aula aula = repartoAulasService.repartir(ex,
                asistenciaRepository.listarDelExamen(a.getId().getIdExamen(), a.getIdParalelo())).aulaDe(idEstudiante);
        if (aula != null && aula.nombre() != null) {
            return aula.nombre();
        }
        return ex.getAmbiente() != null ? ex.getAmbiente().getNombre() : null;
    }

    /** Estudiante dueño de la sesión. Un usuario sin estudiante ligado no tiene panel. */
    private Estudiante estudianteDe(String email) {
        return usuarioRepository.findByEmail(email)
                .flatMap(u -> estudianteRepository.findByIdUsuario(u.getId()))
                .orElseThrow(() -> new AccessDeniedException("Esta cuenta no pertenece a un estudiante."));
    }

    /** Solo los 3 últimos dígitos: ••••210. */
    static String enmascarar(String ci) {
        if (ci == null || ci.length() <= 3) {
            return "•••";
        }
        return "•".repeat(ci.length() - 3) + ci.substring(ci.length() - 3);
    }
}
