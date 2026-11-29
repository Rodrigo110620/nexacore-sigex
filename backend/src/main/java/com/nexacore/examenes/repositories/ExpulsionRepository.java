package com.nexacore.examenes.repositories;

import com.nexacore.examenes.models.Expulsion;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

/**
 * Expulsiones (INCI-01). Un examen reprogramado conserva su id: lo que cuenta es la sesión actual,
 * es decir, lo posterior al cierre de la última sesión (SesionExamenService.ultimoCierre).
 */
public interface ExpulsionRepository extends JpaRepository<Expulsion, Integer> {

    /** Lectura escalar: evita devolver la fecha null que queda en la caché tras INSERT. */
    @Query(value = "SELECT fecha_hora FROM expulsion WHERE id_expulsion = :id", nativeQuery = true)
    LocalDateTime fechaHoraRegistrada(@Param("id") Integer id);

    /** Cuando el examen nunca se reprogramó (ultimoCierre null), cuenta todo. */
    LocalDateTime DESDE_SIEMPRE = LocalDateTime.of(2000, 1, 1, 0, 0);

    List<Expulsion> findByIdExamenAndFechaHoraAfterOrderByFechaHoraDesc(Integer idExamen, LocalDateTime desde);

    /** Las expulsiones anuladas no cuentan: el estudiante sigue con su examen. */
    boolean existsByIdEstudianteAndIdExamenAndFechaHoraAfterAndAnuladaEnIsNull(Integer idEstudiante, Integer idExamen, LocalDateTime desde);

    /** Exámenes con alguna expulsión (para el reporte de «Todos los exámenes»). */
    @Query("SELECT DISTINCT e.idExamen FROM Expulsion e")
    List<Integer> examenesConExpulsiones();

    /** Expulsiones de la sesión actual del examen, de la más reciente a la más antigua. */
    default List<Expulsion> deSesionActual(Integer idExamen, LocalDateTime ultimoCierre) {
        return findByIdExamenAndFechaHoraAfterOrderByFechaHoraDesc(idExamen,
                ultimoCierre == null ? DESDE_SIEMPRE : ultimoCierre);
    }

    /** El estudiante ya fue expulsado en la sesión actual (para no expulsarlo dos veces y mostrarlo en rojo). */
    Optional<Expulsion> findFirstByIdEstudianteAndIdExamenAndFechaHoraAfterAndAnuladaEnIsNullOrderByFechaHoraAsc(
            Integer idEstudiante, Integer idExamen, LocalDateTime desde);

    /** Hora oficial de la expulsión del estudiante en la sesión actual (su cronómetro se detiene ahí). */
    default Optional<LocalDateTime> horaExpulsionEnSesionActual(Integer idEstudiante, Integer idExamen,
                                                                LocalDateTime ultimoCierre) {
        return findFirstByIdEstudianteAndIdExamenAndFechaHoraAfterAndAnuladaEnIsNullOrderByFechaHoraAsc(idEstudiante, idExamen,
                ultimoCierre == null ? DESDE_SIEMPRE : ultimoCierre)
                .map(e -> e.getFechaHora());
    }

    /** Estudiantes del examen con una expulsión vigente desde el último cierre (para las fichas en lote). */
    @org.springframework.data.jpa.repository.Query("""
            SELECT DISTINCT x.idEstudiante FROM Expulsion x
            WHERE x.idExamen = :idExamen AND x.fechaHora > :desde AND x.anuladaEn IS NULL
            """)
    java.util.List<Integer> expulsadosDesde(@org.springframework.data.repository.query.Param("idExamen") Integer idExamen,
                                           @org.springframework.data.repository.query.Param("desde") LocalDateTime desde);

    default boolean expulsadoEnSesionActual(Integer idEstudiante, Integer idExamen, LocalDateTime ultimoCierre) {
        return existsByIdEstudianteAndIdExamenAndFechaHoraAfterAndAnuladaEnIsNull(idEstudiante, idExamen,
                ultimoCierre == null ? DESDE_SIEMPRE : ultimoCierre);
    }
}