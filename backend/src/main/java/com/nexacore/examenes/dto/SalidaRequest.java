package com.nexacore.examenes.dto;

import jakarta.validation.constraints.NotNull;

/** Registrar la salida del estudiante del examen. */
public record SalidaRequest(@NotNull Integer idEstudiante, @NotNull Integer idExamen,
        /** Hora del dispositivo si la salida se marcó sin conexión y llega después (ISO con offset); opcional. */
        String fechaHoraDispositivo) {
    public SalidaRequest(Integer idEstudiante, Integer idExamen) {
        this(idEstudiante, idExamen, null);
    }
}
