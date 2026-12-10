package com.nexacore.examenes.services;

import org.springframework.http.HttpStatus;
import com.nexacore.examenes.exceptions.ControlIngresoException;
import com.nexacore.examenes.dto.ReprogramarExamenRequest;
import java.time.LocalDateTime;
import com.nexacore.examenes.utils.MotivoReprogramacion;
import com.nexacore.examenes.utils.EstadoExamen;
import com.nexacore.examenes.utils.TipoExamen;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nexacore.examenes.dto.ActualizarExamenRequest;
import com.nexacore.examenes.dto.AulaExamenResponse;
import com.nexacore.examenes.dto.CrearExamenRequest;
import com.nexacore.examenes.dto.ExamenResponse;
import com.nexacore.examenes.dto.NormaParticularRequest;
import com.nexacore.examenes.exceptions.ConflictoExamenException;
import com.nexacore.examenes.exceptions.ExamenNoEncontradoException;
import com.nexacore.examenes.models.Ambiente;
import com.nexacore.examenes.models.AsistenciaExamen;
import com.nexacore.examenes.models.Docente;
import com.nexacore.examenes.models.Examen;
import com.nexacore.examenes.models.ExamenAula;
import com.nexacore.examenes.models.ExamenAulaId;
import com.nexacore.examenes.models.ExamenId;
import com.nexacore.examenes.models.Materia;
import com.nexacore.examenes.models.Paralelo;
import com.nexacore.examenes.models.ParaleloId;
import com.nexacore.examenes.models.Usuario;
import com.nexacore.examenes.repositories.AmbienteRepository;
import com.nexacore.examenes.repositories.AsistenciaExamenRepository;
import com.nexacore.examenes.repositories.DocenteRepository;
import com.nexacore.examenes.repositories.ExamenAulaRepository;
import com.nexacore.examenes.repositories.EstudianteRepository;
import com.nexacore.examenes.repositories.ExamenRepository;
import com.nexacore.examenes.repositories.MateriaRepository;
import com.nexacore.examenes.repositories.ParaleloRepository;
import com.nexacore.examenes.repositories.UsuarioRepository;
import com.nexacore.examenes.security.SesionActual;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.nexacore.examenes.utils.ValidacionPalabras;
import java.text.Normalizer;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Comparator;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

@Service
public class ExamenService {

    private final NotificacionService notificacionService;

    private final ExamenRepository examenRepository;
    private final AmbienteRepository ambienteRepository;
    private final MateriaRepository materiaRepository;
    private final DocenteRepository docenteRepository;
    private final ParaleloRepository paraleloRepository;
    private final DocenteMateriaService docenteMateriaService;
    private final UsuarioRepository usuarioRepository;
    private final AuditoriaService auditoriaService;
    private final SesionExamenService sesionExamenService;
    private final NormasExamenService normasExamenService;
    private final EstudianteRepository estudianteRepository;
    private final AsistenciaExamenRepository asistenciaExamenRepository;
    private final ObjectMapper objectMapper;
    private final ExamenAulaRepository examenAulaRepository;
    /** Para asignar el personal de control al registrar (por setter: no cambia el constructor que usan las pruebas). */
    private ExamenControlService examenControlService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    void setExamenControlService(ExamenControlService examenControlService) {
        this.examenControlService = examenControlService;
    }

    private static final Set<String> PALABRAS_VACIAS = Set.of(
            "DE", "DEL", "LA", "LAS", "LOS", "EL", "Y", "E", "EN", "AL", "PARA", "POR", "CON");

    @PersistenceContext
    private EntityManager entityManager;

    /** Personal de control asignado (V53), solo para listarMios; por campo para no cambiar el constructor. */
    @org.springframework.beans.factory.annotation.Autowired
    private com.nexacore.examenes.repositories.ExamenControlRepository examenControlRepository;

    /** Periodo académico activo (V61); por campo para no cambiar el constructor. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private PeriodoService periodoService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.nexacore.examenes.repositories.InscripcionParaleloRepository inscripcionParaleloRepository;

    /**
     * Estudiantes del grupo (inscritos y, al editar, los ya asociados al examen) que tienen otro examen ese día que se
     * cruza con el horario elegido. Solo avisa: el docente decide si cambia el horario.
     */
    @Transactional(readOnly = true)
    public List<com.nexacore.examenes.dto.CruceEstudianteResponse> crucesDeEstudiantes(
            Integer idParalelo, java.time.LocalDate fecha, LocalTime inicio, int duracionMinutos, Integer idExamen) {
        if (fecha == null || inicio == null || duracionMinutos <= 0) return List.of();
        // Un docente solo consulta sus propios grupos y exámenes: los nombres de otros grupos no son suyos.
        if (SesionActual.gestionaSoloPropios()) {
            Integer yo = usuarioRepository.findByEmail(SesionActual.email()).map(Usuario::getId).orElse(-1);
            boolean grupoAjeno = idParalelo != null && paraleloRepository.findAllByIdParalelos(List.of(idParalelo)).stream()
                    .noneMatch(p -> yo.equals(p.getId().getIdDocente()));
            boolean examenAjeno = idExamen != null && !examenRepository.perteneceADocente(idExamen, yo);
            if (grupoAjeno || examenAjeno) {
                throw new org.springframework.security.access.AccessDeniedException("Solo puedes consultar tus propios grupos.");
            }
        }
        Set<Integer> ids = new java.util.LinkedHashSet<>();
        if (idParalelo != null && inscripcionParaleloRepository != null) {
            ids.addAll(inscripcionParaleloRepository.idsInscritosDelGrupo(idParalelo));
        }
        if (idExamen != null) {
            ids.addAll(asistenciaExamenRepository.idsEstudiantesDelExamen(idExamen));
        }
        if (ids.isEmpty()) return List.of();
        LocalTime fin = inicio.plusMinutes(duracionMinutos);
        java.util.Map<Integer, List<String>> porEstudiante = new java.util.LinkedHashMap<>();
        for (AsistenciaExamenRepository.OtroExamen otro : asistenciaExamenRepository.otrosExamenesDelDia(
                ids, fecha, idExamen == null ? -1 : idExamen)) {
            if ("cancelado".equalsIgnoreCase(otro.estado()) || otro.horaInicio() == null || otro.duracionMinutos() == null) {
                continue;
            }
            LocalTime otroFin = otro.horaInicio().plusMinutes(otro.duracionMinutos());
            if (inicio.isBefore(otroFin) && otro.horaInicio().isBefore(fin)) {
                porEstudiante.computeIfAbsent(otro.idEstudiante(), k -> new ArrayList<>())
                        .add(otro.materia() + " (" + otro.horaInicio() + "–" + otroFin + ")");
            }
        }
        if (porEstudiante.isEmpty()) return List.of();
        java.util.Map<Integer, com.nexacore.examenes.models.Estudiante> estudiantes = new java.util.HashMap<>();
        estudianteRepository.findAllById(porEstudiante.keySet()).forEach(e -> estudiantes.put(e.getId(), e));
        return porEstudiante.entrySet().stream().map(e -> {
            var est = estudiantes.get(e.getKey());
            String nombre = est == null ? "" : (java.util.Objects.toString(est.getNombre(), "") + " "
                    + java.util.Objects.toString(est.getApellidos(), "")).trim();
            return new com.nexacore.examenes.dto.CruceEstudianteResponse(e.getKey(), est == null ? null : est.getCodigoSis(),
                    nombre, String.join("; ", e.getValue()));
        }).sorted(java.util.Comparator.comparing(com.nexacore.examenes.dto.CruceEstudianteResponse::nombre)).toList();
    }

    private Integer periodoActivo() {
        return periodoService == null ? null : periodoService.idActivo();
    }

    /** true si el grupo es del periodo (sin periodo, en una base sin periodos, no se filtra). */
    private static boolean delPeriodo(Paralelo p, Integer idPeriodo) {
        return idPeriodo == null || p == null || p.getIdPeriodo() == null || idPeriodo.equals(p.getIdPeriodo());
    }

    public ExamenService(
            ExamenRepository examenRepository,
            AmbienteRepository ambienteRepository,
            MateriaRepository materiaRepository,
            DocenteRepository docenteRepository,
            ParaleloRepository paraleloRepository,
            UsuarioRepository usuarioRepository,
            EstudianteRepository estudianteRepository,
            AsistenciaExamenRepository asistenciaExamenRepository,
            ObjectMapper objectMapper,
            ExamenAulaRepository examenAulaRepository,
            AuditoriaService auditoriaService,
            NormasExamenService normasExamenService,
            NotificacionService notificacionService,
            SesionExamenService sesionExamenService,
            DocenteMateriaService docenteMateriaService) {
        this.docenteMateriaService = docenteMateriaService;
        this.sesionExamenService = sesionExamenService;
        this.notificacionService = notificacionService;
        this.examenRepository = examenRepository;
        this.ambienteRepository = ambienteRepository;
        this.materiaRepository = materiaRepository;
        this.docenteRepository = docenteRepository;
        this.paraleloRepository = paraleloRepository;
        this.usuarioRepository = usuarioRepository;
        this.estudianteRepository = estudianteRepository;
        this.asistenciaExamenRepository = asistenciaExamenRepository;
        this.objectMapper = objectMapper;
        this.auditoriaService = auditoriaService;
        this.normasExamenService = normasExamenService;
        this.examenAulaRepository = examenAulaRepository;
    }

    @Transactional(readOnly = true)
    public List<ExamenResponse> listar() {
        return listar(null);
    }

    /** Los exámenes del periodo pedido (por defecto, el activo). */
    @Transactional(readOnly = true)
    public List<ExamenResponse> listar(Integer idPeriodo) {
        Integer periodo = periodoService == null ? null : periodoService.resolver(idPeriodo);
        List<Examen> examenes = examenesVisibles().stream().filter(e -> delPeriodo(e.getParalelo(), periodo)).toList();
        Catalogos catalogos = catalogosDe(examenes);
        return examenes.stream()
                .map(examen -> toResponse(examen, catalogos))
                .toList();
    }

    /**
     * Los exámenes para Reportes: con REPORTES_VER (ADMIN), todos; si no, solo "los suyos": los que tiene
     * como docente y aquellos en los que está asignado como personal de control (V53).
     */
    @Transactional(readOnly = true)
    public List<ExamenResponse> listarMios() {
        return listarMios(null);
    }

    @Transactional(readOnly = true)
    public List<ExamenResponse> listarMios(Integer idPeriodo) {
        if (com.nexacore.examenes.security.Permisos.tiene(
                org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication(),
                com.nexacore.examenes.security.Permiso.REPORTES_VER)) {
            return listar(idPeriodo);
        }
        Integer periodo = periodoService == null ? null : periodoService.resolver(idPeriodo);
        Integer yo = usuarioRepository.findByEmail(SesionActual.email()).map(Usuario::getId).orElse(-1);
        java.util.Set<Integer> asignados = new java.util.HashSet<>(examenControlRepository.examenesDe(yo));
        List<Examen> examenes = examenRepository.findAllByOrderByFechaDescHoraInicioDesc().stream()
                .filter(e -> yo.equals(e.getIdDocente()) || asignados.contains(e.getId().getIdExamen()))
                .filter(e -> delPeriodo(e.getParalelo(), periodo))
                .toList();
        Catalogos catalogos = catalogosDe(examenes);
        return examenes.stream().map(examen -> toResponse(examen, catalogos)).toList();
    }

    private List<Examen> examenesVisibles() {
        if (SesionActual.esSoloDocente()) {
            Integer idDocente = usuarioRepository.findByEmail(SesionActual.email())
                    .map(Usuario::getId)
                    .orElse(-1);
            return examenRepository.findByIdDocenteOrderByFechaDescHoraInicioDesc(idDocente);
        }
        return examenRepository.findAllByOrderByFechaDescHoraInicioDesc();
    }

    /** Un DOCENTE no puede crear un examen en representación de otro docente. */
    private Docente resolverDocenteParaRegistro(CrearExamenRequest request) {
        if (SesionActual.gestionaSoloPropios()) {
            return docenteAutenticado();
        }
        return resolverDocente(request.idDocente(), request.docente().trim());
    }

    private Docente docenteAutenticado() {
        Integer idDocente = usuarioRepository.findByEmail(SesionActual.email())
                .map(Usuario::getId)
                .orElseThrow(() -> new IllegalArgumentException("No se encontró el docente autenticado."));
        return docenteRepository.findById(idDocente)
                .orElseThrow(() -> new IllegalArgumentException("El usuario autenticado no está registrado como DOCENTE."));
    }

    @Transactional(readOnly = true)
    public void validarHorarioRegistro(Integer idMateria, Integer idDocente, Integer idParalelo, java.time.LocalDate fecha,
                                       LocalTime inicio, int duracion) {
        if (duracion < 1 || duracion > 24 * 60) {
            throw new IllegalArgumentException("La duración del examen no es válida.");
        }
        validarJornada(inicio, duracion);
        Materia materia = resolverMateria(idMateria, "");
        Docente docente = SesionActual.gestionaSoloPropios() ? docenteAutenticado() : resolverDocente(idDocente, "");
        docenteMateriaService.exigirQueSeaSuya(docente.getIdUsuario(), materia.getId());
        var paralelo = buscarParaleloExistente(materia, docente, idParalelo, periodoActivo());
        validarDocenteSinCruce(new Conjunto(materia.getId(), docente.getIdUsuario()), fecha, inicio, duracion, null);
        paralelo.ifPresent(p -> validarGrupoSinCruce(p.getId().getIdParalelo(), fecha, inicio, duracion, null));
    }
    @Transactional
    public ExamenResponse crear(CrearExamenRequest request) {
        notificacionService.emitirCambio(NotificacionService.CAMBIO_EXAMEN, null, null);
        // Bloqueo del ambiente hasta el commit: dos registros simultáneos no pueden pasar a la vez
        // la validación de horario. Un mismo docente sí puede tener exámenes a la misma hora en
        // aulas distintas (varias materias o paralelos); lo que no se repite es el aula.
        Ambiente ambiente = ambienteRepository.bloquear(request.idAmbiente())
                .orElseThrow(() -> new IllegalArgumentException("El ambiente indicado no existe"));

        validarNoPasado(request.fecha(), request.horaInicio());
        validarJornada(request.horaInicio(), request.duracionMinutos());
        Materia materia = resolverMateria(request.idMateria(), request.asignatura().trim());
        Docente docente = resolverDocenteParaRegistro(request);
        // IMP-12: el docente solo programa exámenes de sus materias.
        docenteMateriaService.exigirQueSeaSuya(docente.getIdUsuario(), materia.getId());
        Conjunto conjunto = new Conjunto(materia.getId(), docente.getIdUsuario());
        validarSinConflicto(request.idAmbiente(), request.fecha(), request.horaInicio(), request.duracionMinutos(),
                null, conjunto);
        validarDocenteSinCruce(conjunto, request.fecha(), request.horaInicio(), request.duracionMinutos(), null);
        List<Ambiente> adicionales = validarAulasAdicionales(ambiente, request.idAmbientesAdicionales(),
                request.fecha(), request.horaInicio(), request.duracionMinutos(), null, conjunto);
        // Con varias aulas, al menos un personal de control por aula adicional (el docente no está en todas las puertas).
        int personalPedido = request.idsPersonalControl() == null ? 0 : (int) request.idsPersonalControl().stream()
                .filter(java.util.Objects::nonNull).distinct().count();
        if (!adicionales.isEmpty() && personalPedido < adicionales.size()) {
            throw new IllegalArgumentException(ExamenControlService.minimoPorAulas(adicionales.size() + 1));
        }
        Paralelo paralelo = resolverParalelo(materia, docente, request.idParalelo());
        TipoExamen tipo = request.tipo() == null ? null : TipoExamen.exigir(request.tipo());
        validarTipoEnGrupo(paralelo.getId().getIdParalelo(), tipo, request.fecha(), request.horaInicio(), null);
        validarGrupoSinCruce(paralelo.getId().getIdParalelo(), request.fecha(), request.horaInicio(), request.duracionMinutos(), null);
        validarNoExisteExamenDuplicado(materia.getId(), paralelo.getId().getIdParalelo(),
                request.fecha(), request.horaInicio(), request.duracionMinutos(), null);

        Integer idExamen = ((Number) entityManager
                .createNativeQuery("SELECT nextval('examen_id_examen_seq')")
                .getSingleResult()).intValue();

        ExamenId examenId = new ExamenId();
        examenId.setIdExamen(idExamen);
        examenId.setIdParalelo(paralelo.getId().getIdParalelo());

        Examen examen = new Examen();
        examen.setId(examenId);
        examen.setIdMateria(materia.getId());
        examen.setIdDocente(docente.getIdUsuario());
        examen.setFecha(request.fecha());
        examen.setHoraInicio(request.horaInicio());
        examen.setDuracionMinutos(request.duracionMinutos());
        examen.setIdAmbiente(ambiente.getId());
        examen.setEstado("programado");
        examen.setModoReparto(modoReparto(request.modoReparto(), Examen.MODO_ALFABETICO));
        examen.setTipo(tipo == null ? null : tipo.name());
        normasExamenService.validarParaRegistro(request.normasGenerales(), request.normasParticulares());
        Examen guardado = examenRepository.save(examen);
        normasExamenService.registrar(idExamen, request.normasGenerales(), request.normasParticulares());
        guardarAulasAdicionales(idExamen, adicionales);
        auditoriaService.registrar("EXAMEN_CREADO", Map.of(
                "idExamen", guardado.getId().getIdExamen(),
                "idParalelo", guardado.getId().getIdParalelo(),
                "examen", resumen(guardado)));
        // El personal de control elegido en el registro: en la misma transacción (si alguien está ocupado, no se crea).
        if (request.idsPersonalControl() != null && !request.idsPersonalControl().isEmpty() && examenControlService != null) {
            var personal = examenControlService.asignar(idExamen, request.idsPersonalControl());
            auditoriaService.registrar("PERSONAL_CONTROL_ASIGNADO", AuditoriaService.datos("idExamen", idExamen,
                    "personal", personal.stream().map(p -> (p.nombre() + " " + p.apellidos()).trim()).toList(),
                    "agregados", personal.stream().map(p -> (p.nombre() + " " + p.apellidos()).trim()).toList()));
        }
        return toResponse(guardado);
    }

    @Transactional
    public ExamenResponse actualizar(Integer idExamen, Integer idParalelo, ActualizarExamenRequest request) {
        notificacionService.emitirCambio(NotificacionService.CAMBIO_EXAMEN, idExamen, null);
        ExamenId examenId = new ExamenId();
        examenId.setIdExamen(idExamen);
        examenId.setIdParalelo(idParalelo);

        Examen examen = examenRepository.findById(examenId)
                .orElseThrow(() -> new ExamenNoEncontradoException(idExamen));
        if (EstadoExamen.FINALIZADO.equals(EstadoExamen.de(examen, LocalDateTime.now()))) {
            // Editarlo mezclaría la sesión que ya terminó con la nueva: para repetirlo se reprograma.
            throw new ControlIngresoException(HttpStatus.CONFLICT,
                    "El examen ya finalizó y no se puede editar. Para repetirlo, usa \"Reprogramar\".");
        }

        Ambiente ambiente = ambienteRepository.bloquear(request.idAmbiente())
                .orElseThrow(() -> new IllegalArgumentException("El ambiente indicado no existe"));

        boolean cambiaHorario = !request.fecha().equals(examen.getFecha())
                || !request.horaInicio().equals(examen.getHoraInicio());
        if (cambiaHorario) {
            validarNoPasado(request.fecha(), request.horaInicio());
        }
        // Solo si cambia el horario o la duración: un examen antiguo fuera de la jornada se puede seguir editando.
        if (cambiaHorario || !request.duracionMinutos().equals(examen.getDuracionMinutos())) {
            validarJornada(request.horaInicio(), request.duracionMinutos());
        }

        Materia materia = resolverMateria(request.idMateria(), request.asignatura().trim());
        // Como al crearlo: el DOCENTE no puede pasarle su examen a otro docente.
        Docente docente = SesionActual.gestionaSoloPropios()
                ? docenteRepository.findById(examen.getIdDocente())
                        .orElseThrow(() -> new IllegalArgumentException("El docente del examen no está registrado como DOCENTE."))
                : resolverDocente(request.idDocente(), request.docente().trim());
        // IMP-12: si el docente cambia la materia, la nueva tiene que ser suya (la actual se puede mantener).
        if (!materia.getId().equals(examen.getIdMateria())) {
            docenteMateriaService.exigirQueSeaSuya(docente.getIdUsuario(), materia.getId());
        }
        // Validar conflictos excluyendo el propio examen.
        Conjunto conjunto = new Conjunto(materia.getId(), docente.getIdUsuario());
        validarSinConflicto(request.idAmbiente(), request.fecha(), request.horaInicio(), request.duracionMinutos(), idExamen, conjunto);
        validarDocenteSinCruce(conjunto, request.fecha(), request.horaInicio(), request.duracionMinutos(), idExamen);
        // null conserva las aulas adicionales que ya tenía; igual se revalidan con el nuevo horario.
        List<Integer> idsAdicionales = request.idAmbientesAdicionales() != null
                ? request.idAmbientesAdicionales()
                : examenAulaRepository.adicionalesDe(idExamen).stream().map(ea -> ea.getId().getIdAmbiente()).toList();
        List<Ambiente> adicionales = validarAulasAdicionales(ambiente, idsAdicionales,
                request.fecha(), request.horaInicio(), request.duracionMinutos(), idExamen, conjunto);

        Map<String, Object> antes = resumen(examen);
        normasExamenService.actualizar(examen, request.normasGenerales(), request.normasParticulares());

        boolean cambiaParalelo = !materia.getId().equals(examen.getIdMateria())
                || !docente.getIdUsuario().equals(examen.getIdDocente())
                || (request.idParalelo() != null && !request.idParalelo().equals(examen.getId().getIdParalelo()));
        if (cambiaParalelo) {
            examen = moverAParalelo(examen, resolverParalelo(materia, docente, request.idParalelo()));
        }
        // null conserva el tipo que tenía (también «sin especificar» en exámenes de antes de V69).
        TipoExamen tipo = request.tipo() == null ? TipoExamen.de(examen.getTipo()) : TipoExamen.exigir(request.tipo());
        validarTipoEnGrupo(examen.getId().getIdParalelo(), tipo, request.fecha(), request.horaInicio(), idExamen);
        validarGrupoSinCruce(examen.getId().getIdParalelo(), request.fecha(), request.horaInicio(), request.duracionMinutos(), idExamen);
        validarNoExisteExamenDuplicado(materia.getId(), examen.getId().getIdParalelo(),
                request.fecha(), request.horaInicio(), request.duracionMinutos(), idExamen);

        examen.setTipo(tipo == null ? null : tipo.name());
        examen.setFecha(request.fecha());
        examen.setHoraInicio(request.horaInicio());
        examen.setDuracionMinutos(request.duracionMinutos());
        examen.setIdAmbiente(ambiente.getId());
        examen.setModoReparto(modoReparto(request.modoReparto(), examen.getModoReparto()));

        Examen guardado = examenRepository.save(examen);
        guardarAulasAdicionales(idExamen, adicionales);
        // El personal de control: sin cruces con el nuevo horario y en aulas que sigan siendo del examen.
        if (examenControlService != null) {
            examenRepository.flush();
            examenControlService.revisarTrasCambio(idExamen);
        }
        auditoriaService.registrar("EXAMEN_MODIFICADO", Map.of(
                "idExamen", idExamen,
                "idParaleloAnterior", idParalelo,
                "idParalelo", guardado.getId().getIdParalelo(),
                "antes", antes,
                "despues", resumen(guardado)));
        return toResponse(guardado);
    }

    /**
     * id_paralelo forma parte de la PK del examen y de la FK compuesta a paralelo
     * (id_paralelo, id_materia, id_docente), así que cambiar asignatura o docente
     * exige mover el examen al paralelo correspondiente.
     */
    private Examen moverAParalelo(Examen examen, Paralelo destino) {
        Integer idExamen = examen.getId().getIdExamen();
        Integer idParaleloActual = examen.getId().getIdParalelo();
        Number dependientes = (Number) entityManager.createNativeQuery("""
                SELECT (SELECT COUNT(*) FROM public.asistencia_examen WHERE id_examen = :e AND id_paralelo = :p)
                     + (SELECT COUNT(*) FROM public.intento_ingreso WHERE id_examen = :e AND id_paralelo = :p)
                     + (SELECT COUNT(*) FROM public.registro_control_ingreso WHERE id_examen = :e AND id_paralelo = :p)
                     + (SELECT COUNT(*) FROM public.incidencia WHERE id_examen = :e AND id_paralelo = :p)
                """)
                .setParameter("e", idExamen)
                .setParameter("p", idParaleloActual)
                .getSingleResult();
        if (dependientes.longValue() > 0) {
            throw new ConflictoExamenException(
                    "No se puede cambiar la asignatura o el docente: el examen ya tiene estudiantes habilitados "
                            + "o registros de ingreso. Registra un examen nuevo para la otra asignatura.");
        }

        ParaleloId destinoId = destino.getId();
        entityManager.flush();
        entityManager.detach(examen);
        entityManager.createNativeQuery("""
                UPDATE public.examen
                   SET id_paralelo = :np, id_materia = :m, id_docente = :d
                 WHERE id_examen = :e AND id_paralelo = :p
                """)
                .setParameter("np", destinoId.getIdParalelo())
                .setParameter("m", destinoId.getIdMateria())
                .setParameter("d", destinoId.getIdDocente())
                .setParameter("e", idExamen)
                .setParameter("p", idParaleloActual)
                .executeUpdate();

        ExamenId nuevoId = new ExamenId();
        nuevoId.setIdExamen(idExamen);
        nuevoId.setIdParalelo(destinoId.getIdParalelo());
        return examenRepository.findById(nuevoId)
                .orElseThrow(() -> new IllegalStateException("No se pudo mover el examen al nuevo paralelo"));
    }

    @Transactional
    public void cancelar(Integer idExamen, Integer idParalelo) {
        notificacionService.emitirCambio(NotificacionService.CAMBIO_EXAMEN, idExamen, null);
        ExamenId examenId = new ExamenId();
        examenId.setIdExamen(idExamen);
        examenId.setIdParalelo(idParalelo);

        Examen examen = examenRepository.findById(examenId)
                .orElseThrow(() -> new ExamenNoEncontradoException(idExamen));
        String estadoAnterior = examen.getEstado();
        examen.setEstado("cancelado");
        examenRepository.save(examen);
        auditoriaService.registrar("EXAMEN_CANCELADO", Map.of(
                "idExamen", idExamen,
                "idParalelo", idParalelo,
                "estadoAnterior", estadoAnterior == null ? "" : estadoAnterior));
    }

    /** idExamenExcluido: el propio examen al editar (id_examen es único), o null al crear. */
    /**
     * Repite un examen ya finalizado en otra fecha. La sesión que terminó se guarda en el historial
     * (con el resultado de cada estudiante) y todos vuelven a "no ingresado". Conserva el aula, las
     * aulas adicionales, los estudiantes y su habilitación.
     */
    @Transactional
    public ExamenResponse reprogramar(Integer idExamen, Integer idParalelo, ReprogramarExamenRequest request,
                                      String emailUsuario) {
        sesionExamenService.bloquearContexto(idExamen);
        ExamenId examenId = new ExamenId();
        examenId.setIdExamen(idExamen);
        examenId.setIdParalelo(idParalelo);
        Examen examen = examenRepository.findById(examenId)
                .orElseThrow(() -> new ExamenNoEncontradoException(idExamen));
        String estado = EstadoExamen.de(examen, LocalDateTime.now());
        if (!EstadoExamen.FINALIZADO.equals(estado)) {
            throw new ControlIngresoException(HttpStatus.CONFLICT, EstadoExamen.CANCELADO.equals(estado)
                    ? "Un examen cancelado no se puede reprogramar."
                    : "Solo se reprograma un examen que ya finalizó; para cambiar la fecha antes, edítalo.");
        }
        validarNoPasado(request.fecha(), request.horaInicio());
        validarJornada(request.horaInicio(), request.duracionMinutos());
        String motivo = MotivoReprogramacion.validar(request.motivo());
        Ambiente ambiente = ambienteRepository.bloquear(examen.getIdAmbiente())
                .orElseThrow(() -> new IllegalArgumentException("El ambiente del examen no existe"));
        Conjunto conjunto = new Conjunto(examen.getIdMateria(), examen.getIdDocente());
        validarSinConflicto(ambiente.getId(), request.fecha(), request.horaInicio(), request.duracionMinutos(), idExamen, conjunto);
        validarDocenteSinCruce(conjunto, request.fecha(), request.horaInicio(), request.duracionMinutos(), idExamen);
        validarTipoEnGrupo(examen.getId().getIdParalelo(), TipoExamen.de(examen.getTipo()),
                request.fecha(), request.horaInicio(), idExamen);
        validarGrupoSinCruce(examen.getId().getIdParalelo(), request.fecha(), request.horaInicio(), request.duracionMinutos(), idExamen);
        validarNoExisteExamenDuplicado(examen.getIdMateria(), examen.getId().getIdParalelo(),
                request.fecha(), request.horaInicio(), request.duracionMinutos(), idExamen);
        List<Integer> idsAdicionales = examenAulaRepository.adicionalesDe(idExamen).stream()
                .map(ea -> ea.getId().getIdAmbiente()).toList();
        validarAulasAdicionales(ambiente, idsAdicionales, request.fecha(), request.horaInicio(),
                request.duracionMinutos(), idExamen, conjunto);

        Integer idUsuario = usuarioRepository.findByEmail(emailUsuario).map(Usuario::getId).orElse(null);
        Map<String, Object> antes = resumen(examen);
        int sesion = sesionExamenService.archivarYReiniciar(examen, idUsuario, motivo);

        examen.setFecha(request.fecha());
        examen.setHoraInicio(request.horaInicio());
        examen.setDuracionMinutos(request.duracionMinutos());
        Examen guardado = examenRepository.save(examen);
        if (examenControlService != null) {
            examenRepository.flush();
            examenControlService.revisarTrasCambio(idExamen);
        }
        auditoriaService.registrar("EXAMEN_REPROGRAMADO", Map.of(
                "idExamen", idExamen,
                "sesionArchivada", sesion,
                "motivo", motivo,
                "antes", antes,
                "despues", resumen(guardado)));
        notificacionService.emitirCambio(NotificacionService.CAMBIO_EXAMEN, idExamen, null);
        notificacionService.emitirCambio(NotificacionService.CAMBIO_HABILITACION, idExamen, null);
        return toResponse(guardado);
    }

    /**
     * Solo el tipo de examen (V69), también en un examen finalizado: no cambia nada más, así que no toca la sesión ni a
     * los estudiantes. Un examen cancelado no se modifica.
     */
    @Transactional
    public ExamenResponse cambiarTipo(Integer idExamen, Integer idParalelo, String codigo) {
        ExamenId examenId = new ExamenId();
        examenId.setIdExamen(idExamen);
        examenId.setIdParalelo(idParalelo);
        Examen examen = examenRepository.findById(examenId)
                .orElseThrow(() -> new ExamenNoEncontradoException(idExamen));
        if (EstadoExamen.CANCELADO.equals(EstadoExamen.de(examen, LocalDateTime.now()))) {
            throw new ControlIngresoException(HttpStatus.CONFLICT, "Un examen cancelado no se modifica.");
        }
        TipoExamen tipo = TipoExamen.exigir(codigo);
        validarTipoEnGrupo(idParalelo, tipo, examen.getFecha(), examen.getHoraInicio(), idExamen);
        Map<String, Object> antes = resumen(examen);
        examen.setTipo(tipo.name());
        Examen guardado = examenRepository.save(examen);
        auditoriaService.registrar("EXAMEN_MODIFICADO", Map.of(
                "idExamen", idExamen,
                "idParaleloAnterior", idParalelo,
                "idParalelo", idParalelo,
                "antes", antes,
                "despues", resumen(guardado)));
        notificacionService.emitirCambio(NotificacionService.CAMBIO_EXAMEN, idExamen, null);
        return toResponse(guardado);
    }

    /**
     * Materia y docente del examen que se valida. Un aula solo se comparte en un examen conjunto: la misma materia y
     * el mismo docente con otro de sus grupos (G1 y G2), a la misma hora de inicio y con la misma duración (BUG-B02).
     */
    record Conjunto(Integer idMateria, Integer idDocente) {
        boolean con(Examen otro, LocalTime inicio, int duracionMinutos) {
            return idMateria.equals(otro.getIdMateria()) && idDocente.equals(otro.getIdDocente())
                    && inicio.equals(otro.getHoraInicio()) && Integer.valueOf(duracionMinutos).equals(otro.getDuracionMinutos());
        }

        boolean mismaMateriaYDocente(Examen otro) {
            return idMateria.equals(otro.getIdMateria()) && idDocente.equals(otro.getIdDocente());
        }
    }

    private void validarSinConflicto(
            Integer idAmbiente, java.time.LocalDate fecha, LocalTime inicio, int duracionMinutos,
            Integer idExamenExcluido, Conjunto conjunto) {
        List<Examen> enElAula = examenRepository.findByAmbienteAndFecha(idAmbiente, fecha).stream()
                .filter(e -> conjunto == null || !conjunto.con(e, inicio, duracionMinutos))
                .toList();
        Examen otro = primerSolapado(enElAula, inicio, duracionMinutos, idExamenExcluido);
        if (otro != null && conjunto != null && conjunto.mismaMateriaYDocente(otro)) {
            String nombre = ambienteRepository.findById(idAmbiente).map(Ambiente::getNombre).orElse("indicado");
            throw new ConflictoExamenException("El aula " + nombre + " ya tiene el examen de otro de tus grupos de esta materia ("
                    + otro.getHoraInicio() + " – " + finDe(otro) + "). Para tomarlo junto en la misma aula, usa la misma "
                    + "hora de inicio y la misma duración.");
        }
        if (otro != null) {
            String nombre = ambienteRepository.findById(idAmbiente).map(Ambiente::getNombre).orElse("indicado");
            throw new ConflictoExamenException(
                    "El ambiente " + nombre + " ya tiene un examen el " + fecha
                            + " entre " + otro.getHoraInicio() + " y " + finDe(otro)
                            + ". Elige otro horario o ambiente.");
        }
    }

    private static final java.time.format.DateTimeFormatter DIA = java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy");

    /**
     * Tipo de examen dentro del grupo (V69), como en la UMSS: cada tipo una sola vez por grupo (el grupo ya es del
     * periodo) y en orden: primer parcial, segundo, tercero (si la materia lo tiene), final y segunda instancia.
     * El examen de mesa va aparte. Los cancelados y los exámenes sin tipo (de antes de V69) no cuentan.
     */
    private void validarTipoEnGrupo(Integer idParalelo, TipoExamen tipo, java.time.LocalDate fecha, LocalTime inicio,
                                    Integer idExamenExcluido) {
        if (tipo == null) {
            return;
        }
        LocalDateTime este = LocalDateTime.of(fecha, inicio);
        for (Examen otro : examenRepository.vigentesDelParalelo(idParalelo)) {
            TipoExamen suyo = TipoExamen.de(otro.getTipo());
            if (suyo == null || (idExamenExcluido != null && otro.getId().getIdExamen().equals(idExamenExcluido))) {
                continue;
            }
            LocalDateTime delOtro = LocalDateTime.of(otro.getFecha(), otro.getHoraInicio());
            String cuando = otro.getFecha().format(DIA);
            if (suyo == tipo) {
                throw new ConflictoExamenException("Este grupo ya tiene " + (tipo.femenino() ? "una " : "un ")
                        + tipo.etiqueta().toLowerCase(java.util.Locale.ROOT) + " (" + cuando + "). Si cambió la fecha, "
                        + "edítalo o reprográmalo en vez de registrar otro.");
            }
            if (suyo.vaAntesDe(tipo) && !delOtro.isBefore(este)) {
                throw new ConflictoExamenException(conArticulo(tipo) + " tiene que ser después " + delArticulo(suyo)
                        + " del grupo (" + cuando + ").");
            }
            if (tipo.vaAntesDe(suyo) && !este.isBefore(delOtro)) {
                throw new ConflictoExamenException(conArticulo(tipo) + " tiene que ser antes " + delArticulo(suyo)
                        + " del grupo (" + cuando + ").");
            }
        }
    }

    private static String conArticulo(TipoExamen tipo) {
        return (tipo.femenino() ? "La " : "El ") + tipo.etiqueta().toLowerCase(java.util.Locale.ROOT);
    }

    private static String delArticulo(TipoExamen tipo) {
        return (tipo.femenino() ? "de la " : "del ") + tipo.etiqueta().toLowerCase(java.util.Locale.ROOT);
    }

    /**
     * Impide crear (o mover) un examen de la misma materia y grupo en una fecha y rango horario que ya esté
     * ocupado por otro examen vigente. idExamenExcluido permite editar/reprogramar el propio examen sin chocar
     * consigo mismo. Usa delParaleloEnFecha (idParalelo implica materia y docente por la PK compuesta).
     */
    private void validarNoExisteExamenDuplicado(
            Integer idMateria, Integer idParalelo, java.time.LocalDate fecha, LocalTime inicio, int duracionMinutos,
            Integer idExamenExcluido) {
        LocalTime fin = inicio.plusMinutes(duracionMinutos);
        for (Examen otro : examenRepository.delParaleloEnFecha(idParalelo, fecha)) {
            if (idExamenExcluido != null && otro.getId().getIdExamen().equals(idExamenExcluido)) {
                continue;
            }
            if (otro.getIdMateria().equals(idMateria)
                    && inicio.isBefore(otro.getHoraInicio().plusMinutes(otro.getDuracionMinutos()))
                    && otro.getHoraInicio().isBefore(fin)) {
                throw new ConflictoExamenException(
                        "Ya existe un examen de esta materia y grupo el " + fecha
                                + " entre " + otro.getHoraInicio() + " y "
                                + otro.getHoraInicio().plusMinutes(otro.getDuracionMinutos())
                                + ". No se pueden crear exámenes duplicados en el mismo horario.");
            }
        }
    }

    /**
     * BUG-B01: un docente no toma a la vez exámenes de materias distintas (no puede estar en dos aulas). Sí puede
     * tomar a la misma hora los de varios grupos de la misma materia (examen conjunto, BUG-B02).
     */
    private void validarDocenteSinCruce(Conjunto conjunto, java.time.LocalDate fecha, LocalTime inicio, int duracionMinutos,
                                        Integer idExamenExcluido) {
        List<Examen> deOtraMateria = examenRepository.findByIdDocenteOrderByFechaDescHoraInicioDesc(conjunto.idDocente()).stream()
                .filter(e -> fecha.equals(e.getFecha()) && !"cancelado".equalsIgnoreCase(e.getEstado())
                        && !conjunto.idMateria().equals(e.getIdMateria()))
                .toList();
        Examen otro = primerSolapado(deOtraMateria, inicio, duracionMinutos, idExamenExcluido);
        if (otro != null) {
            String materia = otro.getParalelo() != null && otro.getParalelo().getMateria() != null
                    ? otro.getParalelo().getMateria().getNombre() : "otra materia";
            throw new ConflictoExamenException("El docente ya tiene el examen de " + materia + " el " + fecha + " entre "
                    + otro.getHoraInicio() + " y " + finDe(otro) + ": no puede tomar dos exámenes de materias distintas a la vez.");
        }
    }

    /**
     * Regla de negocio (2.º test run): un mismo grupo no tiene dos exámenes que se crucen, aunque sea en aulas
     * distintas. Para más aulas, se agregan como aulas adicionales del mismo examen.
     */
    private void validarGrupoSinCruce(Integer idParalelo, java.time.LocalDate fecha, LocalTime inicio, int duracionMinutos,
                                      Integer idExamenExcluido) {
        Examen otro = primerSolapado(examenRepository.delParaleloEnFecha(idParalelo, fecha), inicio, duracionMinutos, idExamenExcluido);
        if (otro != null) {
            throw new ConflictoExamenException("Este grupo ya tiene un examen el " + fecha + " entre " + otro.getHoraInicio()
                    + " y " + finDe(otro) + ". Si necesitas más aulas, agrégalas como aulas adicionales de ese examen.");
        }
    }

    static final int MAX_AULAS_ADICIONALES = 9;

    /** ALFABETICO o LLEGADA; null deja el valor por defecto (al crear) o el que ya tenía (al editar). */
    private static String modoReparto(String valor, String porDefecto) {
        if (valor == null || valor.isBlank()) {
            return porDefecto == null ? Examen.MODO_ALFABETICO : porDefecto;
        }
        String modo = valor.trim().toUpperCase(Locale.ROOT);
        if (!modo.equals(Examen.MODO_ALFABETICO) && !modo.equals(Examen.MODO_LLEGADA)) {
            throw new IllegalArgumentException("El reparto debe ser por orden alfabético o por orden de llegada.");
        }
        return modo;
    }

    /**
     * Aulas que se suman a la principal, en el orden recibido. No pueden repetirse ni estar ocupadas
     * a esa hora, y si hay más de una aula todas necesitan aforo: el reparto llena cada una hasta su aforo.
     */
    private List<Ambiente> validarAulasAdicionales(
            Ambiente principal, List<Integer> ids, java.time.LocalDate fecha, LocalTime inicio, int duracionMinutos,
            Integer idExamenExcluido, Conjunto conjunto) {
        List<Integer> lista = listaSegura(ids);
        if (lista.size() > MAX_AULAS_ADICIONALES) {
            throw new IllegalArgumentException(
                    "Un examen admite hasta " + MAX_AULAS_ADICIONALES + " aulas adicionales.");
        }
        Set<Integer> vistos = new HashSet<>(Set.of(principal.getId()));
        for (Integer id : lista) {
            if (id == null || !vistos.add(id)) {
                throw new IllegalArgumentException("Cada aula del examen debe ser distinta.");
            }
        }
        // Bloqueo en orden de id (igual que en crear) para que dos registros no se crucen.
        Map<Integer, Ambiente> bloqueados = new HashMap<>();
        for (Integer id : lista.stream().sorted().toList()) {
            bloqueados.put(id, ambienteRepository.bloquear(id)
                    .orElseThrow(() -> new IllegalArgumentException("El ambiente indicado no existe")));
        }
        List<Ambiente> aulas = lista.stream().map(bloqueados::get).toList();
        for (Ambiente aula : aulas) {
            validarSinConflicto(aula.getId(), fecha, inicio, duracionMinutos, idExamenExcluido, conjunto);
        }
        if (!aulas.isEmpty()) {
            List<String> sinAforo = Stream.concat(Stream.of(principal), aulas.stream())
                    .filter(a -> a.getCapacidad() == null)
                    .map(Ambiente::getNombre)
                    .toList();
            if (!sinAforo.isEmpty()) {
                throw new IllegalArgumentException("Para repartir a los estudiantes en varias aulas, registra el aforo de: "
                        + String.join(", ", sinAforo) + ".");
            }
        }
        return aulas;
    }

    private void guardarAulasAdicionales(Integer idExamen, List<Ambiente> aulas) {
        examenAulaRepository.eliminarDe(idExamen);
        List<ExamenAula> filas = new ArrayList<>();
        for (int i = 0; i < aulas.size(); i++) {
            ExamenAula fila = new ExamenAula();
            fila.setId(new ExamenAulaId(idExamen, aulas.get(i).getId()));
            fila.setOrden((short) (i + 1));
            // La relación no se inserta (insertable = false), pero queda en caché tras guardar: sin ella,
            // la respuesta lee estas mismas filas con el aula en null y falla al armar la lista de aulas.
            fila.setAmbiente(aulas.get(i));
            filas.add(fila);
        }
        examenAulaRepository.saveAll(filas);
    }

    private static Examen primerSolapado(
            List<Examen> examenes, LocalTime inicio, int duracionMinutos, Integer idExamenExcluido) {
        LocalTime fin = inicio.plusMinutes(duracionMinutos);
        for (Examen otro : examenes) {
            if (otro.getId().getIdExamen().equals(idExamenExcluido)) {
                continue;
            }
            if (inicio.isBefore(finDe(otro)) && otro.getHoraInicio().isBefore(fin)) {
                return otro;
            }
        }
        return null;
    }

    private static LocalTime finDe(Examen examen) {
        return examen.getHoraInicio().plusMinutes(examen.getDuracionMinutos());
    }

    /** La jornada de la universidad: los exámenes empiezan desde las 06:45 y terminan a más tardar a las 21:45. */
    static final LocalTime HORA_APERTURA = LocalTime.of(6, 45);
    static final LocalTime HORA_CIERRE = LocalTime.of(21, 45);

    public static void validarJornada(LocalTime horaInicio, Integer duracionMinutos) {
        if (horaInicio == null || duracionMinutos == null) return;
        if (horaInicio.isBefore(HORA_APERTURA)) {
            throw new IllegalArgumentException("El examen no puede empezar antes de las 06:45.");
        }
        LocalTime fin = horaInicio.plusMinutes(duracionMinutos);
        // Si pasa de la medianoche, el fin «da la vuelta» y queda antes del inicio.
        if (fin.isAfter(HORA_CIERRE) || fin.isBefore(horaInicio)) {
            throw new IllegalArgumentException("El examen debe terminar a más tardar a las 21:45.");
        }
    }

    private void validarNoPasado(java.time.LocalDate fecha, LocalTime horaInicio) {
        java.time.LocalDate hoy = java.time.LocalDate.now();
        if (fecha.isBefore(hoy)) {
            throw new IllegalArgumentException("No se permite registrar un examen con fecha anterior a hoy.");
        }
        if (fecha.isEqual(hoy) && horaInicio.isBefore(LocalTime.now().withSecond(0).withNano(0))) {
            throw new IllegalArgumentException("Para hoy, la hora de inicio no puede ser anterior a la hora actual.");
        }
    }

    private Materia resolverMateria(Integer idMateria, String nombre) {
        if (idMateria != null) {
            return materiaRepository.findById(idMateria)
                    .map(this::corregirSiglaSiEsNombre)
                    .orElseThrow(() -> new IllegalArgumentException(
                            "La asignatura seleccionada no existe en el catálogo institucional."));
        }
        String texto = nombre == null ? "" : nombre.trim();
        return materiaRepository.findFirstByNombreIgnoreCaseOrderByIdAsc(texto)
                .or(() -> materiaRepository.findBySiglaIgnoreCase(texto))
                .map(this::corregirSiglaSiEsNombre)
                .orElseThrow(() -> new IllegalArgumentException(
                        "No se encontró una asignatura en el catálogo institucional: " + texto
                                + ". Selecciona una sugerencia válida."));
    }

    private Materia corregirSiglaSiEsNombre(Materia materia) {
        if (!siglaEsNombreConcatenado(materia.getSigla(), materia.getNombre())) {
            return materia;
        }
        materia.setSigla(siglaUnicaDesdeNombre(materia.getNombre()));
        return materiaRepository.save(materia);
    }

    private boolean siglaEsNombreConcatenado(String sigla, String nombre) {
        if (sigla == null || sigla.isBlank() || sigla.contains("-")) {
            return false;
        }

        String compacta = compactar(sigla);
        if (compacta.length() <= 4) {
            return false;
        }
        String compactaNombre = compactar(nombre);
        return compactaNombre.startsWith(compacta)
                || compacta.startsWith(compactaNombre.substring(0, Math.min(8, compactaNombre.length())));
    }

    /** Sigla sugerida y libre a partir del nombre: «Teoría de Grafos» → TG-101 (la usa también el catálogo de materias). */
    public String siglaUnicaDesdeNombre(String nombre) {
        String prefijo = prefijoDesdeNombre(nombre);
        int n = 101;
        String candidata = prefijo + "-" + n;
        while (materiaRepository.findBySiglaIgnoreCase(candidata).isPresent()) {
            n++;
            candidata = prefijo + "-" + n;
        }
        return candidata;
    }

    private String prefijoDesdeNombre(String nombre) {
        String normalizado = Normalizer.normalize(nombre, Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "")
                .toUpperCase(Locale.ROOT)
                .replaceAll("[^A-Z0-9\\s]", " ");
        List<String> palabras = new ArrayList<>();
        for (String palabra : normalizado.trim().split("\\s+")) {
            if (palabra.isBlank() || PALABRAS_VACIAS.contains(palabra) || esNivel(palabra)) {
                continue;
            }
            palabras.add(palabra);
        }
        if (palabras.isEmpty()) {
            return "MAT";
        }
        if (palabras.size() == 1) {
            String unica = palabras.get(0);
            return unica.length() >= 3 ? unica.substring(0, 3) : unica;
        }
        StringBuilder iniciales = new StringBuilder();
        for (String palabra : palabras) {
            iniciales.append(palabra.charAt(0));
        }
        if (iniciales.length() >= 3) {
            return iniciales.substring(0, 3);
        }
        String ultima = palabras.get(palabras.size() - 1);
        for (int i = 1; i < ultima.length() && iniciales.length() < 3; i++) {
            iniciales.append(ultima.charAt(i));
        }
        String primera = palabras.get(0);
        for (int i = 1; i < primera.length() && iniciales.length() < 3; i++) {
            iniciales.append(primera.charAt(i));
        }
        return iniciales.toString();
    }

    private boolean esNivel(String palabra) {
        return palabra.matches("I|II|III|IV|V|VI|VII|VIII|IX|X") || palabra.matches("\\d+");
    }

    private String compactar(String texto) {
        return Normalizer.normalize(texto, Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "")
                .toUpperCase(Locale.ROOT)
                .replaceAll("[^A-Z0-9]", "");
    }

    /**
     * Solo un docente del catálogo y activo. Sin id (exámenes antiguos) se acepta únicamente
     * una coincidencia exacta del nombre completo, nunca un texto parcial o inventado.
     */
    private Docente resolverDocente(Integer idDocente, String texto) {
        Docente docente;
        if (idDocente != null) {
            docente = docenteRepository.findById(idDocente)
                    .orElseThrow(() -> new IllegalArgumentException(
                            "El docente seleccionado no está registrado como DOCENTE."));
        } else {
            List<Docente> matches = docenteRepository.findByNombreCompleto(texto == null ? "" : texto.trim());
            if (matches.size() != 1) {
                throw new IllegalArgumentException(
                        "Selecciona un docente de las sugerencias del catálogo institucional.");
            }
            docente = matches.get(0);
        }
        String estado = docente.getUsuario() == null ? null : docente.getUsuario().getEstado();
        if (estado != null && !estado.equalsIgnoreCase("activo")) {
            throw new IllegalArgumentException("El docente seleccionado no está habilitado.");
        }
        return docente;
    }

    /**
     * El grupo del examen: el elegido (debe ser de esa materia y ese docente); si no se eligió, el único que tiene
     * el docente en la materia. Con varios grupos (G1, G2…) hay que elegir uno. Sin ninguno, se crea el G1.
     */
    private java.util.Optional<Paralelo> buscarParaleloExistente(Materia materia, Docente docente, Integer idParalelo, Integer periodo) {
        List<Paralelo> grupos = paraleloRepository.deMateriaYDocente(materia.getId(), docente.getIdUsuario()).stream()
                .filter(p -> delPeriodo(p, periodo)).toList();
        if (idParalelo != null) {
            var grupo = grupos.stream().filter(p -> p.getId().getIdParalelo().equals(idParalelo)).findFirst();
            if (grupo.isEmpty()) throw new IllegalArgumentException("El grupo elegido no es de esta materia y este docente.");
            return grupo;
        }
        if (grupos.size() > 1) {
            throw new IllegalArgumentException("El docente tiene varios grupos en " + materia.getNombre() + ": elige el grupo del examen.");
        }
        return grupos.stream().findFirst();
    }

    private Paralelo resolverParalelo(Materia materia, Docente docente, Integer idParalelo) {
        Integer periodo = periodoActivo();
        return buscarParaleloExistente(materia, docente, idParalelo, periodo)
                .orElseGet(() -> {
                    Integer nuevoId = ((Number) entityManager
                            .createNativeQuery("SELECT nextval('paralelo_id_paralelo_seq')")
                            .getSingleResult()).intValue();
                    ParaleloId pid = new ParaleloId();
                    pid.setIdParalelo(nuevoId);
                    pid.setIdMateria(materia.getId());
                    pid.setIdDocente(docente.getIdUsuario());
                    Paralelo p = new Paralelo();
                    p.setId(pid);
                    p.setMateria(materia);
                    p.setDocente(docente);
                    p.setIdPeriodo(periodo);
                    // Cada grupo de una materia tiene un solo docente: si el G1 ya es de otro, toma el primero libre.
                    p.setNombreGrupo(primerGrupoLibre(materia.getId()));
                    return paraleloRepository.save(p);
                });
    }

    /** El primer grupo (G1…G20) de la materia que todavía no tiene docente. */
    private String primerGrupoLibre(Integer idMateria) {
        java.util.Set<String> ocupados = new java.util.HashSet<>();
        Integer periodo = periodoActivo();
        for (Paralelo otro : paraleloRepository.findByIdIdMateria(idMateria)) {
            if (otro.getNombreGrupo() != null && delPeriodo(otro, periodo)) {
                String g = otro.getNombreGrupo().trim().toUpperCase(java.util.Locale.ROOT);
                ocupados.add(g.matches("\\d{1,2}") ? "G" + g : g);
            }
        }
        for (int i = 1; i <= 20; i++) {
            if (!ocupados.contains("G" + i)) return "G" + i;
        }
        throw new IllegalArgumentException("La materia ya tiene sus 20 grupos con docente: asigna el grupo al docente desde Usuarios.");
    }

    private static <T> List<T> listaSegura(List<T> lista) {
        return lista == null ? List.of() : lista;
    }

    private Map<String, Object> resumen(Examen examen) {
        Map<String, Object> datos = new HashMap<>();
        datos.put("idMateria", examen.getIdMateria());
        datos.put("idDocente", examen.getIdDocente());
        datos.put("idAmbiente", examen.getIdAmbiente());
        datos.put("fecha", String.valueOf(examen.getFecha()));
        datos.put("horaInicio", String.valueOf(examen.getHoraInicio()));
        datos.put("duracionMinutos", examen.getDuracionMinutos());
        datos.put("estado", examen.getEstado());
        datos.put("normas", normasExamenService.resumen(examen.getId().getIdExamen()));
        datos.put("modoReparto", examen.getModoReparto());
        datos.put("tipo", examen.getTipo());
        return datos;
    }

    /** Materias, nombres de docente y de ambiente de un grupo de exámenes, leídos en una consulta por tabla. */
    private record Catalogos(
            Map<Integer, Materia> materias,
            Map<Integer, String> docentes,
            Map<Integer, Ambiente> ambientes,
            Map<Integer, List<ExamenAula>> adicionales,
            Map<Integer, NormasExamenService.Normas> normas,
            Map<Integer, String> grupos) {
    }

    private Catalogos catalogosDe(Collection<Examen> examenes) {
        Set<Integer> idsMateria = new HashSet<>();
        Set<Integer> idsDocente = new HashSet<>();
        Set<Integer> idsAmbiente = new HashSet<>();
        for (Examen examen : examenes) {
            idsMateria.add(examen.getIdMateria());
            idsDocente.add(examen.getIdDocente());
            idsAmbiente.add(examen.getIdAmbiente());
        }
        Map<Integer, Materia> materias = new HashMap<>();
        for (Materia materia : materiaRepository.findAllById(idsMateria)) {
            materias.put(materia.getId(), corregirSiglaSiEsNombre(materia));
        }
        Map<Integer, String> docentes = new HashMap<>();
        for (Docente docente : docenteRepository.findAllConUsuario(idsDocente)) {
            docentes.put(docente.getIdUsuario(),
                    docente.getUsuario().getNombre() + " " + docente.getUsuario().getApellidos());
        }
        Map<Integer, Ambiente> ambientes = new HashMap<>();
        for (Ambiente ambiente : ambienteRepository.findAllById(idsAmbiente)) {
            ambientes.put(ambiente.getId(), ambiente);
        }
        Set<Integer> idsExamen = examenes.stream().map(e -> e.getId().getIdExamen()).collect(Collectors.toSet());
        Map<Integer, List<ExamenAula>> adicionales = idsExamen.isEmpty() ? Map.of()
                : examenAulaRepository.adicionalesDe(idsExamen).stream()
                        .collect(Collectors.groupingBy(ea -> ea.getId().getIdExamen()));
        // Nombre de cada grupo (G1, G2…), para distinguir exámenes de la misma materia.
        Map<Integer, String> grupos = new HashMap<>();
        for (Paralelo p : paraleloRepository.findAllByIdParalelos(
                examenes.stream().map(e -> e.getId().getIdParalelo()).collect(Collectors.toSet()))) {
            grupos.put(p.getId().getIdParalelo(), p.getNombreGrupo());
        }
        return new Catalogos(materias, docentes, ambientes, adicionales, normasExamenService.leerDe(idsExamen), grupos);
    }

    private ExamenResponse toResponse(Examen examen) {
        return toResponse(examen, catalogosDe(List.of(examen)));
    }

    private ExamenResponse toResponse(Examen examen, Catalogos catalogos) {
        NormasExamenService.Normas normas = catalogos.normas()
                .getOrDefault(examen.getId().getIdExamen(), NormasExamenService.Normas.VACIAS);
        List<String> generales = normas.generales();
        List<NormaParticularRequest> particulares = normas.particulares();

        Materia materia = catalogos.materias().get(examen.getIdMateria());
        String asignatura = materia != null ? materia.getNombre() : "—";
        String sigla = materia != null ? materia.getSigla() : "—";
        String docenteNombre = catalogos.docentes().getOrDefault(examen.getIdDocente(), "—");
        Ambiente ambiente = catalogos.ambientes().get(examen.getIdAmbiente());
        String ambienteNombre = ambiente != null ? ambiente.getNombre() : "—";
        String ambienteUbicacion = ambiente != null ? ambiente.getUbicacion() : null;
        List<AulaExamenResponse> aulas = new ArrayList<>();
        aulas.add(new AulaExamenResponse(examen.getIdAmbiente(), ambienteNombre,
                ambiente != null ? ambiente.getCapacidad() : null, 0));
        catalogos.adicionales().getOrDefault(examen.getId().getIdExamen(), List.of()).stream()
                .sorted(Comparator.comparing(ExamenAula::getOrden))
                .forEach(ea -> aulas.add(new AulaExamenResponse(ea.getAmbiente().getId(),
                        ea.getAmbiente().getNombre(), ea.getAmbiente().getCapacidad(), ea.getOrden())));

        return new ExamenResponse(
                examen.getId().getIdExamen(),
                examen.getId().getIdParalelo(),
                asignatura,
                sigla,
                docenteNombre,
                examen.getFecha(),
                examen.getHoraInicio(),
                examen.getDuracionMinutos(),
                examen.getIdAmbiente(),
                ambienteNombre,
                ambienteUbicacion,
                EstadoExamen.de(examen, LocalDateTime.now()),
                generales,
                particulares,
                examen.getIdMateria(),
                examen.getIdDocente(),
                aulas,
                examen.getModoReparto(),
                catalogos.grupos().get(examen.getId().getIdParalelo()),
                examen.getTipo());
    }
}
