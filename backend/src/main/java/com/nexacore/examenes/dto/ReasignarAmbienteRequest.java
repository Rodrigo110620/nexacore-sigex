package com.nexacore.examenes.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record ReasignarAmbienteRequest(
        @NotNull(message = "El aula destino es obligatoria")
        Integer idAmbienteDestino,
        @NotBlank(message = "El motivo es obligatorio")
        @Size(min = 10, max = 200, message = "El motivo debe tener entre 10 y 200 caracteres")
        String motivo,
        @Size(max = 65, message = "La observación no puede superar 65 caracteres")
        String observacion,
        /** Hora del dispositivo cuando el traslado se hizo sin conexión y llega después (ISO con offset); opcional. */
        String fechaHoraDispositivo
) {
    public ReasignarAmbienteRequest(Integer idAmbienteDestino, String motivo, String observacion) {
        this(idAmbienteDestino, motivo, observacion, null);
    }
}
