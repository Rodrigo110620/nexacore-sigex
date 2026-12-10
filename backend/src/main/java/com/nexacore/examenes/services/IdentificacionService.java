package com.nexacore.examenes.services;

import com.nexacore.examenes.dto.EstudianteAsignadoResponse;
import com.nexacore.examenes.dto.EstudianteExamenFila;
import com.nexacore.examenes.dto.IdentificacionResponse;
import com.nexacore.examenes.dto.PageResponse;
import com.nexacore.examenes.dto.ResumenEstudiantesResponse;
import com.nexacore.examenes.exceptions.ControlIngresoException;
import com.nexacore.examenes.exceptions.EstudianteNoEncontradoException;
import com.nexacore.examenes.repositories.EstudianteRepository;
import com.nexacore.examenes.repositories.AmbienteRepository;
import com.nexacore.examenes.repositories.ExamenRepository;
import com.nexacore.examenes.repositories.TrasladoAmbienteRepository;
import com.nexacore.examenes.utils.ValidacionIdentificador;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Identificación del estudiante en el control de ingreso (HU ACCS-01).
 *
 * Busca por código universitario (estudiante.codigo_sis) o por CI (estudiante.ci)
 * y resuelve su estado en el examen según asistencia_examen:
 *   sin fila           → NO_VINCULADO
 *   habilitado = true  → HABILITADO
 *   false o null       → DESHABILITADO (null = pendiente de habilitación: tampoco puede ingresar)
 * También lista y resume los asignados al examen; si el examen no existe responde 404.
 */
@Service
public class IdentificacionService {

    /** Motivo que se muestra cuando el estudiante está asociado pero aún no fue habilitado ni deshabilitado. */
    public static final String MOTIVO_PENDIENTE = "Pendiente de habilitación";

    private static final int TAMANO_MAXIMO_PAGINA = 100;
    private static final Set<String> FILTROS_ESTADO = Set.of("TODOS", "HABILITADOS", "NO_HABILITADOS", "AUSENTES");

    private final EstudianteRepository estudianteRepository;
    private final ExamenRepository examenRepository;
    private final QrEstudianteService qrEstudianteService;
    private final TrasladoAmbienteRepository trasladoRepository;
    private final AmbienteRepository ambienteRepository;
    private final SesionExamenService sesionExamenService;

    public IdentificacionService(EstudianteRepository estudianteRepository, ExamenRepository examenRepository,
                                 QrEstudianteService qrEstudianteService, TrasladoAmbienteRepository trasladoRepository,
                                 AmbienteRepository ambienteRepository, SesionExamenService sesionExamenService) {
        this.trasladoRepository = trasladoRepository;
        this.ambienteRepository = ambienteRepository;
        this.sesionExamenService = sesionExamenService;
        this.estudianteRepository = estudianteRepository;
        this.examenRepository = examenRepository;
        this.qrEstudianteService = qrEstudianteService;
    }

    /**
     * @param tipo  "codigo" o "ci", sin distinguir mayúsculas
     * @param valor código universitario (9 dígitos) o CI (8 dígitos), sin espacios ni signos
     * @throws IllegalArgumentException        si el tipo no es válido o el valor no cumple su formato (400)
     * @throws ControlIngresoException         si el examen no existe (404)
     * @throws EstudianteNoEncontradoException si ningún estudiante tiene ese código o CI (404)
     */
    @Transactional(readOnly = true)
    public IdentificacionResponse identificar(Integer idExamen, String tipo, String valor) {
        String tipoBusqueda = tipo == null ? "" : tipo.trim().toLowerCase(Locale.ROOT);
        if (!tipoBusqueda.equals("codigo") && !tipoBusqueda.equals("ci")) {
            throw new IllegalArgumentException("El tipo de búsqueda debe ser 'codigo' o 'ci'");
        }
        if (tipoBusqueda.equals("codigo")) {
            ValidacionIdentificador.validarCodigoUniversitario(valor);
        } else {
            ValidacionIdentificador.validarCi(valor);
        }
        verificarExamen(idExamen);
        return tipoBusqueda.equals("codigo")
                ? responder(estudianteRepository.identificarPorCodigoSis(valor, idExamen), "código universitario", valor)
                : responder(estudianteRepository.identificarPorCi(valor, idExamen), "CI", valor);
    }

    /** El QR se autentica antes de reutilizar la misma identificación por SIS. */
    @Transactional(readOnly = true)
    public IdentificacionResponse identificarQr(Integer idExamen, String contenidoQr) {
        verificarExamen(idExamen);
        String codigoSis;
        boolean vencido = false;
        try {
            codigoSis = qrEstudianteService.validar(contenidoQr);
        } catch (QrEstudianteService.QrVencidoException error) {
            codigoSis = error.codigoSis();
            vencido = true;
        }
        return responder(estudianteRepository.identificarPorCodigoSis(codigoSis, idExamen), "código QR", "", vencido);
    }

    /** Asignados al examen con el mismo PageResponse y límites de página que el listado de usuarios. */
    @Transactional(readOnly = true)
    public PageResponse<EstudianteAsignadoResponse> listarAsignados(Integer idExamen, String estado, int page, int size) {
        String filtro = estado == null || estado.isBlank() ? "TODOS" : estado.trim().toUpperCase(Locale.ROOT);
        if (!FILTROS_ESTADO.contains(filtro)) {
            throw new IllegalArgumentException("El estado debe ser TODOS, HABILITADOS, NO_HABILITADOS o AUSENTES");
        }
        verificarExamen(idExamen);
        PageRequest pagina = PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), TAMANO_MAXIMO_PAGINA));
        Map<Integer, String[]> traslados = trasladosDeLaSesion(idExamen);
        var filas = estudianteRepository.listarAsignadosAlExamen(idExamen, filtro, pagina);
        // Nombre del aula de ingreso de cada fila, en una sola consulta: así lo ve también el CONTROL,
        // que no tiene permiso para listar las aulas.
        Set<Integer> aulas = new java.util.HashSet<>();
        filas.forEach(f -> { if (f.idAmbienteIngreso() != null) aulas.add(f.idAmbienteIngreso()); });
        Map<Integer, String> nombres = new java.util.HashMap<>();
        if (!aulas.isEmpty()) ambienteRepository.findAllById(aulas).forEach(a -> nombres.put(a.getId(), a.getNombre()));
        // Hora de salida de los de esta página (V56), en una sola consulta.
        Map<Integer, java.time.LocalDateTime> salidas = new java.util.HashMap<>();
        Set<Integer> ids = new java.util.HashSet<>();
        filas.forEach(f -> ids.add(f.idEstudiante()));
        if (!ids.isEmpty() && jdbc != null) {
            jdbc.query("SELECT id_estudiante, fecha_hora_salida FROM asistencia_examen WHERE id_examen = :examen "
                    + "AND id_estudiante IN (:ids) AND fecha_hora_salida IS NOT NULL",
                    new org.springframework.jdbc.core.namedparam.MapSqlParameterSource("examen", idExamen).addValue("ids", ids),
                    rs -> { salidas.put(rs.getInt(1), rs.getTimestamp(2).toLocalDateTime()); });
        }
        // Sin salida marcada, sin expulsión vigente y con el examen terminado: salió al cierre (hora de fin).
        java.time.LocalDateTime fin = salidaExamenService == null ? null : salidaExamenService.finSiTermino(idExamen);
        Set<Integer> expulsados = fin == null ? Set.of() : salidaExamenService.expulsados(idExamen);
        return PageResponse.de(filas.map(fila -> {
            var a = aAsignado(fila, traslados.get(fila.idEstudiante()), nombres.get(fila.idAmbienteIngreso()));
            var salida = salidas.get(fila.idEstudiante());
            boolean alCierre = salida == null && fin != null && a.ingresado() && !expulsados.contains(fila.idEstudiante());
            return new EstudianteAsignadoResponse(a.idEstudiante(), a.nombre(), a.apellidos(), a.codigoSis(), a.ci(), a.carrera(),
                    a.estado(), a.motivoInhabilitacion(), a.ingresado(), a.idAmbienteIngreso(), a.fotoUrl(), a.trasladadoDesde(),
                    a.trasladadoA(), a.aulaIngreso(), alCierre ? fin : salida, alCierre);
        }));
    }

    /**
     * INCI-03: por estudiante trasladado en la sesión actual, {aula original, aula actual}: el origen del
     * primer traslado y el destino del último (puede haber varios). Así todo el personal ve
     * "Trasladado de 691A a 692B", también al recargar.
     */
    private Map<Integer, String[]> trasladosDeLaSesion(Integer idExamen) {
        Map<Integer, Integer[]> ids = new java.util.HashMap<>();
        for (var t : trasladoRepository.deSesionActual(idExamen, sesionExamenService.ultimoCierre(idExamen))) {
            ids.computeIfAbsent(t.getIdEstudiante(), k -> new Integer[]{t.getIdAmbienteOrigen(), null})[1] = t.getIdAmbienteDestino();
        }
        if (ids.isEmpty()) return Map.of();
        Set<Integer> aulas = new java.util.HashSet<>();
        ids.values().forEach(par -> aulas.addAll(java.util.Arrays.asList(par)));
        Map<Integer, String> nombres = new java.util.HashMap<>();
        ambienteRepository.findAllById(aulas).forEach(a -> nombres.put(a.getId(), a.getNombre()));
        Map<Integer, String[]> resultado = new java.util.HashMap<>();
        ids.forEach((idEstudiante, par) -> resultado.put(idEstudiante, new String[]{nombres.get(par[0]), nombres.get(par[1])}));
        return resultado;
    }

    /** Salida al cierre (V56); por campo para no cambiar el constructor. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private SalidaExamenService salidaExamenService;

    /** Consultas sueltas (hora de salida); por campo para no cambiar el constructor. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate jdbc;

    /** Ocupación de las aulas (alerta de aforo); por campo para no cambiar el constructor. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private AforoService aforoService;

    /** @throws ControlIngresoException si el examen no existe (404) */
    @Transactional(readOnly = true)
    public ResumenEstudiantesResponse resumir(Integer idExamen) {
        verificarExamen(idExamen);
        ResumenEstudiantesResponse r = estudianteRepository.resumirAsignadosAlExamen(idExamen);
        java.time.LocalDateTime cierre = sesionExamenService.ultimoCierre(idExamen);
        java.time.LocalDateTime desde = cierre == null ? java.time.LocalDateTime.of(2000, 1, 1, 0, 0) : cierre;
        long incidencias = estudianteRepository.contarIncidencias(idExamen, desde);
        return new ResumenEstudiantesResponse(r.total(), r.habilitados(), r.noHabilitados(), r.ingresados(), incidencias,
                estudianteRepository.contarExpulsados(idExamen, desde), estudianteRepository.contarTrasladados(idExamen, desde), aforoService == null ? java.util.List.of() : aforoService.delExamen(idExamen));
    }

    private void verificarExamen(Integer idExamen) {
        if (!examenRepository.existsByIdIdExamen(idExamen)) {
            throw new ControlIngresoException(HttpStatus.NOT_FOUND, "No se encontró el examen " + idExamen);
        }
    }

    private IdentificacionResponse responder(Optional<EstudianteExamenFila> resultado, String campo, String valor) {
        return responder(resultado, campo, valor, false);
    }

    private IdentificacionResponse responder(Optional<EstudianteExamenFila> resultado, String campo, String valor, boolean qrVencido) {
        EstudianteExamenFila fila = resultado.orElseThrow(() -> new EstudianteNoEncontradoException(campo, valor));
        IdentificacionResponse.Estado estado = estadoDe(fila);
        return new IdentificacionResponse(fila.idEstudiante(), fila.nombre(), fila.apellidos(), fila.codigoSis(), fila.ci(),
                fila.carrera(), EstudianteService.fotoUrl(fila.idEstudiante(), fila.tieneFoto()), estado,
                motivoDe(fila, estado), fila.condicion(), fila.fechaHoraIngreso() != null, qrVencido);
    }

    private EstudianteAsignadoResponse aAsignado(EstudianteExamenFila fila, String[] traslado, String aulaIngreso) {
        IdentificacionResponse.Estado estado = estadoDe(fila);
        return new EstudianteAsignadoResponse(fila.idEstudiante(), fila.nombre(), fila.apellidos(), fila.codigoSis(),
                fila.ci(), fila.carrera(), estado, motivoDe(fila, estado), fila.fechaHoraIngreso() != null,
                fila.idAmbienteIngreso(),
                EstudianteService.fotoUrl(fila.idEstudiante(), fila.tieneFoto()),
                traslado == null ? null : traslado[0], traslado == null ? null : traslado[1], aulaIngreso);
    }

    private IdentificacionResponse.Estado estadoDe(EstudianteExamenFila fila) {
        if (fila.idExamen() == null) {
            return IdentificacionResponse.Estado.NO_VINCULADO;
        }
        return Boolean.TRUE.equals(fila.habilitado())
                ? IdentificacionResponse.Estado.HABILITADO
                : IdentificacionResponse.Estado.DESHABILITADO;
    }

    /** El motivo solo se expone si el estudiante está DESHABILITADO; si está pendiente, se indica así. */
    private String motivoDe(EstudianteExamenFila fila, IdentificacionResponse.Estado estado) {
        if (estado != IdentificacionResponse.Estado.DESHABILITADO) {
            return null;
        }
        return fila.habilitado() == null ? MOTIVO_PENDIENTE : fila.motivoInhabilitacion();
    }
}
