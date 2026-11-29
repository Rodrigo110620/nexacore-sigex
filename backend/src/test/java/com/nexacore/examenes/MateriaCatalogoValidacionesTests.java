package com.nexacore.examenes.services;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class MateriaCatalogoValidacionesTests {
    @Test
    void rechazaRepeticionesYSiglasConGuionesConsecutivos() {
        assertThat(MateriaCatalogoService.tieneRepeticionExcesiva("FFFF")).isTrue();
        assertThat(MateriaCatalogoService.tieneRepeticionExcesiva("FFDFGDF")).isFalse();
    }

    @Test
    void aceptaNombresAcademicosYRechazaCadenasSinFormaDeNombre() {
        assertThat(MateriaCatalogoService.esNombreValido("Física General")).isTrue();
        assertThat(MateriaCatalogoService.esNombreValido("Base de Datos I")).isTrue();
        assertThat(MateriaCatalogoService.esNombreValido("FFDDGD")).isFalse();
        assertThat(MateriaCatalogoService.esNombreValido("Física----General")).isFalse();
        assertThat(MateriaCatalogoService.esNombreValido("FFFF")).isFalse();
    }
}
