package com.nexacore.examenes.repositories;

import com.nexacore.examenes.dto.EstudianteExamenFila;
import com.nexacore.examenes.dto.ResumenEstudiantesResponse;
import com.nexacore.examenes.models.Estudiante;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface EstudianteRepository extends JpaRepository<Estudiante, Integer> {

    /**
     * Bloquea al estudiante mientras se autoriza su ingreso: dos controles en exámenes distintos que se cruzan no
     * pueden dejarlo entrar a ambos a la vez.
     */
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT e FROM Estudiante e WHERE e.id = :idEstudiante")
    java.util.Optional<Estudiante> bloquearParaIngreso(@Param("idEstudiante") Integer idEstudiante);


    boolean existsByCodigoSisIgnoreCase(String codigoSis);

    boolean existsByCiIgnoreCase(String ci);

    boolean existsByEmailIgnoreCase(String email);

    List<Estudiante> findByCodigoSisIn(Collection<String> codigosSis);

    List<Estudiante> findByCiIn(Collection<String> cis);

    Optional<Estudiante> findByCodigoSis(String codigoSis);

    /** Estudiante dueño de una cuenta de usuario (rol ESTUDIANTE). */
    Optional<Estudiante> findByIdUsuario(Integer idUsuario);

    boolean existsByIdUsuario(Integer idUsuario);

    /**
     * Estudiante y su habilitación en un examen, en una sola consulta (HU ACCS-01).
     *
     * El filtro del examen va en el ON del LEFT JOIN y no en el WHERE: así el
     * estudiante sin fila en asistencia_examen igual se devuelve, con idExamen y
     * habilitado en null (NO_VINCULADO). Los dos métodos comparten esta parte y solo
     * cambian el WHERE, para que cada búsqueda use su índice único (uq_codigo_sis / uq_estudiante_ci).
     * Las carreras van en una subconsulta (no en un JOIN) para no repetir la fila del
     * estudiante que cursa más de una: llegan juntas separadas por coma, o null si no tiene.
     */
    String FILA_ESTUDIANTE_EXAMEN = """
            SELECT new com.nexacore.examenes.dto.EstudianteExamenFila(
                   e.id, e.nombre, e.apellidos, e.codigoSis, e.ci,
                   (SELECT listagg(cast(c.nombre as String), ', ') WITHIN GROUP (ORDER BY c.nombre)
                      FROM EstudianteCarrera ec JOIN ec.carrera c
                     WHERE ec.id.idEstudiante = e.id),
                   a.id.idExamen, a.habilitado, a.motivoInhabilitacion, a.fechaHoraIngreso,
                   a.idAmbienteIngreso, e.condicion,
                   CASE WHEN EXISTS (SELECT 1 FROM EstudianteFoto f WHERE f.idEstudiante = e.id)
                        THEN true ELSE false END)
            """;
    String ESTUDIANTE_EN_EXAMEN = """
            FROM Estudiante e
            LEFT JOIN AsistenciaExamen a
                   ON a.id.idEstudiante = e.id AND a.id.idExamen = :idExamen
            """;
    String IDENTIFICACION_ESTUDIANTE = FILA_ESTUDIANTE_EXAMEN + ESTUDIANTE_EN_EXAMEN;

    /** Identifica por código universitario (estudiante.codigo_sis), coincidencia exacta. */
    @Query(IDENTIFICACION_ESTUDIANTE + "WHERE e.codigoSis = :codigoSis")
    Optional<EstudianteExamenFila> identificarPorCodigoSis(@Param("codigoSis") String codigoSis,
                                                         @Param("idExamen") Integer idExamen);

    /** Identifica por CI (estudiante.ci), coincidencia exacta. */
    @Query(IDENTIFICACION_ESTUDIANTE + "WHERE e.ci = :ci")
    Optional<EstudianteExamenFila> identificarPorCi(@Param("ci") String ci,
                                                  @Param("idExamen") Integer idExamen);

    /** Asignados al examen: el mismo FROM exigiendo fila en asistencia_examen (el LEFT JOIN actúa como INNER). */
    String ASIGNADOS_AL_EXAMEN = ESTUDIANTE_EN_EXAMEN + "WHERE a.id.idExamen IS NOT NULL";

    /** habilitado NULL (pendiente de habilitación) cuenta como NO_HABILITADOS: tampoco puede ingresar. */
    String FILTRO_ESTADO = """
             AND (:estado = 'TODOS'
                  OR (:estado = 'HABILITADOS' AND a.habilitado = true)
                  OR (:estado = 'NO_HABILITADOS' AND (a.habilitado IS NULL OR a.habilitado = false))
                  OR (:estado = 'AUSENTES' AND a.habilitado = true AND a.fechaHoraIngreso IS NULL))
            """;

    /** El service valida estado; contenido y conteo comparten el filtro antes de paginar. */
    @Query(value = FILA_ESTUDIANTE_EXAMEN + ASIGNADOS_AL_EXAMEN + FILTRO_ESTADO
            + "ORDER BY e.apellidos, e.nombre, e.id",
            countQuery = "SELECT COUNT(e.id) " + ASIGNADOS_AL_EXAMEN + FILTRO_ESTADO)
    Page<EstudianteExamenFila> listarAsignadosAlExamen(@Param("idExamen") Integer idExamen,
                                                      @Param("estado") String estado,
                                                      Pageable pageable);

    /** Totales con las mismas reglas: COUNT ignora los NULL del CASE y de fecha_hora_ingreso. */
    @Query("""
            SELECT new com.nexacore.examenes.dto.ResumenEstudiantesResponse(
                   COUNT(e.id),
                   COUNT(CASE WHEN a.habilitado = true THEN 1 END),
                   COUNT(CASE WHEN a.habilitado IS NULL OR a.habilitado = false THEN 1 END),
                   COUNT(a.fechaHoraIngreso))
            """ + ASIGNADOS_AL_EXAMEN)
    ResumenEstudiantesResponse resumirAsignadosAlExamen(@Param("idExamen") Integer idExamen);

    /**
     * DASH-01: incidencias del examen desde el último cierre de sesión (una sola consulta): expulsiones
     * no anuladas, intentos incorrectos, excepciones de no habilitados, ingresos manuales, traslados y
     * reportes de QR duplicado. La excepción (INCI-04) también deja un intento en su historial: ese no se
     * cuenta dos veces.
     */
    @Query(value = """
            SELECT (SELECT COUNT(*) FROM expulsion WHERE id_examen = :idExamen AND fecha_hora > :desde AND anulada_en IS NULL)
                 + (SELECT COUNT(*) FROM intento_ingreso WHERE id_examen = :idExamen AND fecha_hora > :desde
                      AND observacion NOT LIKE 'Intento ingresar no habilitado ###%')
                 + (SELECT COUNT(*) FROM excepcion_no_habilitado WHERE id_examen = :idExamen AND fecha_hora > :desde)
                 + (SELECT COUNT(*) FROM registro_control_ingreso WHERE id_examen = :idExamen AND tipo_ingreso = 'MANUAL' AND fecha_hora > :desde)
                 + (SELECT COUNT(*) FROM traslado_ambiente WHERE id_examen = :idExamen AND fecha_hora_traslado > :desde)
                 + (SELECT COUNT(*) FROM reporte_qr_duplicado WHERE id_examen = :idExamen AND fecha_hora_servidor > :desde)
            """, nativeQuery = true)
    long contarIncidencias(@Param("idExamen") Integer idExamen, @Param("desde") java.time.LocalDateTime desde);

    /** DASH-01: estudiantes expulsados (expulsión vigente) en la sesión actual del examen. */
    @Query(value = "SELECT COUNT(DISTINCT id_estudiante) FROM expulsion WHERE id_examen = :idExamen AND fecha_hora > :desde AND anulada_en IS NULL",
            nativeQuery = true)
    long contarExpulsados(@Param("idExamen") Integer idExamen, @Param("desde") java.time.LocalDateTime desde);

    /** DASH-01: estudiantes trasladados de aula en la sesión actual del examen. */
    @Query(value = "SELECT COUNT(DISTINCT id_estudiante) FROM traslado_ambiente WHERE id_examen = :idExamen AND fecha_hora_traslado > :desde",
            nativeQuery = true)
    long contarTrasladados(@Param("idExamen") Integer idExamen, @Param("desde") java.time.LocalDateTime desde);


    /**
 * Listado general de estudiantes con búsqueda y filtros (paginado).
 * Para la pantalla de Gestión de Estudiantes (HU-01). Con idDocente, solo los inscritos en sus
 * paralelos o asociados a sus exámenes.
 */
@Query(value = """
        SELECT DISTINCT e FROM Estudiante e
        LEFT JOIN EstudianteCarrera ec ON ec.id.idEstudiante = e.id
        WHERE (:search IS NULL OR :search = '' OR
               CAST(FUNCTION('translate', LOWER(e.nombre), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%') OR
               CAST(FUNCTION('translate', LOWER(e.apellidos), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%') OR
               CAST(FUNCTION('translate', LOWER(CONCAT(e.nombre, ' ', e.apellidos)), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%') OR
               CAST(FUNCTION('translate', LOWER(CONCAT(e.apellidos, ' ', e.nombre)), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%') OR
               CAST(FUNCTION('translate', LOWER(e.codigoSis), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%') OR
               CAST(FUNCTION('translate', LOWER(e.ci), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%'))
          AND (:idFacultad IS NULL OR ec.id.idFacultad = :idFacultad)
          AND (:idCarrera IS NULL OR ec.id.idCarrera = :idCarrera)
          AND (:idDocente IS NULL OR (e.estadoMatricula = 'MATRICULADO' AND EXISTS (
               SELECT 1 FROM InscripcionParalelo ip
               WHERE ip.id.idEstudiante = e.id AND ip.id.idDocente = :idDocente
                 AND LOWER(ip.estado) = 'inscrito'
                 AND (:idMateria IS NULL OR ip.id.idMateria = :idMateria)
                 AND (:idParalelo IS NULL OR ip.id.idParalelo = :idParalelo))))
          AND (:idDocente IS NOT NULL OR (:idMateria IS NULL AND :idParalelo IS NULL) OR EXISTS (
               SELECT 1 FROM InscripcionParalelo ia
               WHERE ia.id.idEstudiante = e.id AND LOWER(ia.estado) = 'inscrito'
                 AND (:idMateria IS NULL OR ia.id.idMateria = :idMateria)
                 AND (:idParalelo IS NULL OR ia.id.idParalelo = :idParalelo)))
          AND (:cuenta IS NULL OR (:cuenta = 'ACTIVADA' AND e.idUsuario IS NOT NULL) OR (:cuenta = 'SIN_ACTIVAR' AND e.idUsuario IS NULL))
        ORDER BY e.apellidos, e.nombre
        """,
        countQuery = """
        SELECT COUNT(DISTINCT e) FROM Estudiante e
        LEFT JOIN EstudianteCarrera ec ON ec.id.idEstudiante = e.id
        WHERE (:search IS NULL OR :search = '' OR
               CAST(FUNCTION('translate', LOWER(e.nombre), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%') OR
               CAST(FUNCTION('translate', LOWER(e.apellidos), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%') OR
               CAST(FUNCTION('translate', LOWER(CONCAT(e.nombre, ' ', e.apellidos)), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%') OR
               CAST(FUNCTION('translate', LOWER(CONCAT(e.apellidos, ' ', e.nombre)), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%') OR
               CAST(FUNCTION('translate', LOWER(e.codigoSis), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%') OR
               CAST(FUNCTION('translate', LOWER(e.ci), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%'))
          AND (:idFacultad IS NULL OR ec.id.idFacultad = :idFacultad)
          AND (:idCarrera IS NULL OR ec.id.idCarrera = :idCarrera)
          AND (:idDocente IS NULL OR (e.estadoMatricula = 'MATRICULADO' AND EXISTS (
               SELECT 1 FROM InscripcionParalelo ip
               WHERE ip.id.idEstudiante = e.id AND ip.id.idDocente = :idDocente
                 AND LOWER(ip.estado) = 'inscrito'
                 AND (:idMateria IS NULL OR ip.id.idMateria = :idMateria)
                 AND (:idParalelo IS NULL OR ip.id.idParalelo = :idParalelo))))
          AND (:idDocente IS NOT NULL OR (:idMateria IS NULL AND :idParalelo IS NULL) OR EXISTS (
               SELECT 1 FROM InscripcionParalelo ia
               WHERE ia.id.idEstudiante = e.id AND LOWER(ia.estado) = 'inscrito'
                 AND (:idMateria IS NULL OR ia.id.idMateria = :idMateria)
                 AND (:idParalelo IS NULL OR ia.id.idParalelo = :idParalelo)))
          AND (:cuenta IS NULL OR (:cuenta = 'ACTIVADA' AND e.idUsuario IS NOT NULL) OR (:cuenta = 'SIN_ACTIVAR' AND e.idUsuario IS NULL))
        """)
Page<Estudiante> buscarConFiltros(
    @Param("search") String search,
    @Param("idFacultad") Integer idFacultad,
    @Param("idCarrera") Integer idCarrera,
    @Param("idDocente") Integer idDocente,
    @Param("idMateria") Integer idMateria,
    @Param("idParalelo") Integer idParalelo,
    @Param("cuenta") String cuenta,
    Pageable pageable
);

/** Sin filtro de cuenta (Todas). */
default Page<Estudiante> buscarConFiltros(String search, Integer idFacultad, Integer idCarrera,
        Integer idDocente, Integer idMateria, Integer idParalelo, Pageable pageable) {
    return buscarConFiltros(search, idFacultad, idCarrera, idDocente, idMateria, idParalelo, null, pageable);
}

default Page<Estudiante> buscarConFiltros(String search, Integer idFacultad, Integer idCarrera,
        Integer idDocente, Pageable pageable) {
    return buscarConFiltros(search, idFacultad, idCarrera, idDocente, null, null, null, pageable);
}

/**
 * Estudiantes del personal de control: los asociados a los exámenes donde está asignado (examen_control), con la
 * búsqueda y los filtros de la pantalla de Estudiantes.
 */
@Query(value = """
        SELECT DISTINCT e FROM Estudiante e
        LEFT JOIN EstudianteCarrera ec ON ec.id.idEstudiante = e.id
        WHERE (:search IS NULL OR :search = '' OR
               CAST(FUNCTION('translate', LOWER(e.nombre), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%') OR
               CAST(FUNCTION('translate', LOWER(e.apellidos), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%') OR
               CAST(FUNCTION('translate', LOWER(CONCAT(e.nombre, ' ', e.apellidos)), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%') OR
               CAST(FUNCTION('translate', LOWER(CONCAT(e.apellidos, ' ', e.nombre)), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%') OR
               CAST(FUNCTION('translate', LOWER(e.codigoSis), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%') OR
               CAST(FUNCTION('translate', LOWER(e.ci), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%'))
          AND (:idFacultad IS NULL OR ec.id.idFacultad = :idFacultad)
          AND (:idCarrera IS NULL OR ec.id.idCarrera = :idCarrera)
          AND EXISTS (SELECT 1 FROM AsistenciaExamen a, ExamenControl c
                      WHERE a.id.idEstudiante = e.id AND c.id.idExamen = a.id.idExamen AND c.id.idUsuario = :idControl)
          AND (:cuenta IS NULL OR (:cuenta = 'ACTIVADA' AND e.idUsuario IS NOT NULL) OR (:cuenta = 'SIN_ACTIVAR' AND e.idUsuario IS NULL))
        ORDER BY e.apellidos, e.nombre
        """,
        countQuery = """
        SELECT COUNT(DISTINCT e) FROM Estudiante e
        LEFT JOIN EstudianteCarrera ec ON ec.id.idEstudiante = e.id
        WHERE (:search IS NULL OR :search = '' OR
               CAST(FUNCTION('translate', LOWER(e.nombre), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%') OR
               CAST(FUNCTION('translate', LOWER(e.apellidos), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%') OR
               CAST(FUNCTION('translate', LOWER(CONCAT(e.nombre, ' ', e.apellidos)), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%') OR
               CAST(FUNCTION('translate', LOWER(CONCAT(e.apellidos, ' ', e.nombre)), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%') OR
               CAST(FUNCTION('translate', LOWER(e.codigoSis), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%') OR
               CAST(FUNCTION('translate', LOWER(e.ci), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String) LIKE CONCAT('%', :search, '%'))
          AND (:idFacultad IS NULL OR ec.id.idFacultad = :idFacultad)
          AND (:idCarrera IS NULL OR ec.id.idCarrera = :idCarrera)
          AND EXISTS (SELECT 1 FROM AsistenciaExamen a, ExamenControl c
                      WHERE a.id.idEstudiante = e.id AND c.id.idExamen = a.id.idExamen AND c.id.idUsuario = :idControl)
          AND (:cuenta IS NULL OR (:cuenta = 'ACTIVADA' AND e.idUsuario IS NOT NULL) OR (:cuenta = 'SIN_ACTIVAR' AND e.idUsuario IS NULL))
        """)
Page<Estudiante> buscarDelControl(
    @Param("search") String search,
    @Param("idFacultad") Integer idFacultad,
    @Param("idCarrera") Integer idCarrera,
    @Param("idControl") Integer idControl,
    @Param("cuenta") String cuenta,
    Pageable pageable
);

/** true si el estudiante está asociado a algún examen donde el usuario es personal de control. */
@Query("""
        SELECT COUNT(a) > 0 FROM AsistenciaExamen a, ExamenControl c
        WHERE a.id.idEstudiante = :idEstudiante AND c.id.idExamen = a.id.idExamen AND c.id.idUsuario = :idControl
        """)
boolean esDelControl(@Param("idEstudiante") Integer idEstudiante, @Param("idControl") Integer idControl);

@Query("""
        SELECT COUNT(e) > 0 FROM Estudiante e
        WHERE e.id = :idEstudiante AND e.estadoMatricula = 'MATRICULADO'
          AND EXISTS (SELECT 1 FROM InscripcionParalelo ip
                      WHERE ip.id.idEstudiante = e.id AND ip.id.idDocente = :idDocente
                        AND LOWER(ip.estado) = 'inscrito')
        """)
boolean esDelDocente(@Param("idEstudiante") Integer idEstudiante, @Param("idDocente") Integer idDocente);

@Query("""
        SELECT new com.nexacore.examenes.dto.MateriaDocenteResponse(
            p.id.idMateria, p.materia.nombre, p.id.idParalelo, p.nombreGrupo)
        FROM Paralelo p WHERE p.id.idDocente = :idDocente
          AND (p.idPeriodo IS NULL OR p.idPeriodo = (SELECT pa.id FROM PeriodoAcademico pa WHERE pa.activo = TRUE))
        ORDER BY p.materia.nombre, p.nombreGrupo
        """)
List<com.nexacore.examenes.dto.MateriaDocenteResponse> materiasDelDocente(@Param("idDocente") Integer idDocente);

@Query("""
        SELECT new com.nexacore.examenes.dto.MateriaDocenteResponse(
            i.id.idMateria, i.paralelo.materia.nombre, i.id.idParalelo, i.paralelo.nombreGrupo)
        FROM InscripcionParalelo i JOIN i.paralelo p
        WHERE i.id.idDocente = :idDocente AND i.id.idEstudiante = :idEstudiante
          AND LOWER(i.estado) = 'inscrito'
          AND (p.idPeriodo IS NULL OR p.idPeriodo = (SELECT pa.id FROM PeriodoAcademico pa WHERE pa.activo = TRUE))
        ORDER BY i.paralelo.materia.nombre, i.paralelo.nombreGrupo
        """)
List<com.nexacore.examenes.dto.MateriaDocenteResponse> materiasDelEstudiante(
    @Param("idDocente") Integer idDocente, @Param("idEstudiante") Integer idEstudiante);
}
