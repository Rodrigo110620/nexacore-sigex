package com.nexacore.examenes;

import com.nexacore.examenes.dto.MateriaRequest;
import com.nexacore.examenes.exceptions.ControlIngresoException;
import com.nexacore.examenes.models.Materia;
import com.nexacore.examenes.repositories.MateriaRepository;
import com.nexacore.examenes.services.MateriaCatalogoService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class MateriaNombreUnicoTests {
    @Autowired MateriaCatalogoService service;
    @Autowired MateriaRepository materias;

    private Materia existente(String sigla, String nombre) {
        Materia materia = new Materia();
        materia.setSigla(sigla);
        materia.setNombre(nombre);
        return materias.saveAndFlush(materia);
    }

    @ParameterizedTest
    @ValueSource(strings = {"Física General", "  FISICA   GENERAL  ", "física general"})
    void noCreaMismoNombreAunqueCambieLaSigla(String nombre) {
        existente("UNQ-101", "Física General");
        assertThatThrownBy(() -> service.crear(new MateriaRequest("UNQ-102", nombre, null)))
                .isInstanceOf(ControlIngresoException.class).hasMessageContaining("Ya existe una materia con el nombre");
        assertThat(materias.findBySiglaIgnoreCase("UNQ-102")).isEmpty();
    }

    @Test
    void noCreaDuplicadoSinSiglaNiDeMateriaDesactivada() {
        Materia materia = existente("UNQ-101", "Base de Datos I");
        materia.setActiva(false);
        materias.flush();
        assertThatThrownBy(() -> service.crear(new MateriaRequest("", "base de datos i", null)))
                .hasMessageContaining("Ya existe una materia con el nombre");
    }

    @Test
    void noRenombraOtraMateriaConNombreExistente() {
        existente("UNQ-101", "Física General");
        Materia otra = existente("UNQ-102", "Química General");
        assertThatThrownBy(() -> service.editar(otra.getId(), new MateriaRequest("UNQ-102", "Fisica General", null)))
                .hasMessageContaining("Ya existe una materia con el nombre");
        assertThat(otra.getNombre()).isEqualTo("Química General");
    }

    @Test
    void permiteCorregirSiglaYConservarElNombreDeLaMismaMateria() {
        Materia materia = existente("UNQ-101", "Física General");
        var resultado = service.editar(materia.getId(), new MateriaRequest("UNQ-103", "Física General", null));
        assertThat(resultado.sigla()).isEqualTo("UNQ-103");
        assertThat(resultado.nombre()).isEqualTo("Física General");
    }

    @Test
    void importarRechazaNombresDuplicadosYContinuaConLasFilasValidas() {
        existente("UNQ-101", "Física General");
        existente("UNQ-102", "Química General");
        String csv = """
                sigla;nombre
                UNQ-103;Fisica General
                UNQ-102;FÍSICA GENERAL
                UNQ-104;Teoría de Grafos
                UNQ-105;TEORIA  DE GRAFOS
                UNQ-106;Base de Datos I
                UNQ-101;Física General
                """;
        var resultado = service.importar(csv.getBytes(StandardCharsets.UTF_8));
        assertThat(resultado.creadas()).isEqualTo(2);
        assertThat(resultado.errores()).hasSize(3).allSatisfy(error ->
                assertThat(error).contains("Ya existe una materia con el nombre"));
        assertThat(resultado.sinCambios()).containsExactly("UNQ-101");
        assertThat(materias.findBySiglaIgnoreCase("UNQ-102").orElseThrow().getNombre()).isEqualTo("Química General");
        assertThat(materias.findBySiglaIgnoreCase("UNQ-105")).isEmpty();
    }
}
