package com.nexacore.examenes.dto;

import jakarta.validation.constraints.NotBlank;

/** Solo el tipo de examen (PRIMER_PARCIAL, FINAL…): también se puede poner en un examen ya finalizado. */
public record CambiarTipoExamenRequest(
        @NotBlank(message = "Elige el tipo de examen")
        String tipo
) {}
