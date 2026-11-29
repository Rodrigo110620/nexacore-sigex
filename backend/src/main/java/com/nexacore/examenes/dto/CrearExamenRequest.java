package com.nexacore.examenes.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

public record CrearExamenRequest(
        @NotBlank(message = "La asignatura es obligatoria")
        String asignatura,

        @NotBlank(message = "El docente responsable es obligatorio")
        String docente,

        @NotNull(message = "La fecha es obligatoria")
        LocalDate fecha,

        @NotNull(message = "La hora de inicio es obligatoria")
        LocalTime horaInicio,

        @NotNull(message = "La duración es obligatoria")
        @Min(value = 1, message = "La duración debe ser al menos 1 minuto")
        Integer duracionMinutos,

        @NotNull(message = "El ambiente es obligatorio")
        Integer idAmbiente,

        List<String> normasGenerales,

        List<NormaParticularRequest> normasParticulares,

        Integer idMateria,

        Integer idDocente,

        /** Aulas que se suman a la principal cuando los estudiantes no caben; se llenan en este orden. */
        List<Integer> idAmbientesAdicionales,

        /** ALFABETICO o LLEGADA; null = ALFABETICO. Solo importa con más de un aula. */
        String modoReparto,

        /** El grupo (paralelo) del examen. Obligatorio si el docente tiene más de un grupo en la materia. */
        Integer idParalelo,

        /** Personal de control que se asigna junto con el examen (opcional; también se puede asignar después). */
        List<Integer> idsPersonalControl,

        /** Tipo de examen (TipoExamen): primer parcial, segundo parcial, final… Obligatorio al registrar. */
        @NotBlank(message = "Elige el tipo de examen")
        String tipo
) {
    public CrearExamenRequest(String asignatura, String docente, LocalDate fecha, LocalTime horaInicio,
                              Integer duracionMinutos, Integer idAmbiente, List<String> normasGenerales,
                              List<NormaParticularRequest> normasParticulares, Integer idMateria, Integer idDocente,
                              List<Integer> idAmbientesAdicionales, String modoReparto, Integer idParalelo,
                              List<Integer> idsPersonalControl) {
        this(asignatura, docente, fecha, horaInicio, duracionMinutos, idAmbiente, normasGenerales,
                normasParticulares, idMateria, idDocente, idAmbientesAdicionales, modoReparto, idParalelo,
                idsPersonalControl, null);
    }

    public CrearExamenRequest(String asignatura, String docente, LocalDate fecha, LocalTime horaInicio,
                              Integer duracionMinutos, Integer idAmbiente, List<String> normasGenerales,
                              List<NormaParticularRequest> normasParticulares, Integer idMateria, Integer idDocente,
                              List<Integer> idAmbientesAdicionales, String modoReparto, Integer idParalelo) {
        this(asignatura, docente, fecha, horaInicio, duracionMinutos, idAmbiente, normasGenerales,
                normasParticulares, idMateria, idDocente, idAmbientesAdicionales, modoReparto, idParalelo, null);
    }

    public CrearExamenRequest(String asignatura, String docente, LocalDate fecha, LocalTime horaInicio,
                              Integer duracionMinutos, Integer idAmbiente, List<String> normasGenerales,
                              List<NormaParticularRequest> normasParticulares, Integer idMateria, Integer idDocente,
                              List<Integer> idAmbientesAdicionales, String modoReparto) {
        this(asignatura, docente, fecha, horaInicio, duracionMinutos, idAmbiente, normasGenerales,
                normasParticulares, idMateria, idDocente, idAmbientesAdicionales, modoReparto, null);
    }

    public CrearExamenRequest(String asignatura, String docente, LocalDate fecha, LocalTime horaInicio,
                              Integer duracionMinutos, Integer idAmbiente, List<String> normasGenerales,
                              List<NormaParticularRequest> normasParticulares, Integer idMateria, Integer idDocente,
                              List<Integer> idAmbientesAdicionales) {
        this(asignatura, docente, fecha, horaInicio, duracionMinutos, idAmbiente, normasGenerales,
                normasParticulares, idMateria, idDocente, idAmbientesAdicionales, null);
    }

    public CrearExamenRequest(String asignatura, String docente, LocalDate fecha, LocalTime horaInicio,
                              Integer duracionMinutos, Integer idAmbiente, List<String> normasGenerales,
                              List<NormaParticularRequest> normasParticulares, Integer idMateria, Integer idDocente) {
        this(asignatura, docente, fecha, horaInicio, duracionMinutos, idAmbiente, normasGenerales,
                normasParticulares, idMateria, idDocente, null, null);
    }
}
