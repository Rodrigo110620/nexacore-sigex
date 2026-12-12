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
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@ActiveProfiles("test")
@Testcontainers(disabledWithoutDocker = true)
@Transactional
class MateriaNombreUnicoTests {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:15.10");

    @DynamicPropertySource
    static void configurarPostgres(DynamicPropertyRegistry propiedades) {
        MateriaCatalogoPostgresTests.configurarPostgres(propiedades, POSTGRES);
    }

    @Autowired MateriaCatalogoService service;
    @Autowired MateriaRepository materias;

    private Materia existente(String sigla, String nombre) {
        Materia materia = new Materia();
        materia.setSigla(sigla);
        materia.setNombre(nombre);
        return materias.saveAndFlush(materia);
    }

    @ParameterizedTest
    @ValueSource(strings = {"Física General", "  FÍSICA   GENERAL  ", "física general"})
    void noCreaMismoNombreAunqueCambieLaSigla(String nombre) {
        existente("UNQ-101", "Física General");
        assertThatThrownBy(() -> service.crear(new MateriaRequest("UNQ-102", nombre, null)))
                .isInstanceOf(ControlIngresoException.class).hasMessageContaining("Ya existe una materia con el nombre");
        assertThat(materias.findBySiglaIgnoreCase("UNQ-102")).isEmpty();
    }

    @Test
    void noCreaDuplicadoSinSiglaNiDeMateriaDesactivada() {
        Materia materia = existente("UNQ-101", "Base de Datos Institucional");
        materia.setActiva(false);
        materias.flush();
        assertThatThrownBy(() -> service.crear(new MateriaRequest("", "base de datos institucional", null)))
                .hasMessageContaining("Ya existe una materia con el nombre");
    }

    @Test
    void noRenombraOtraMateriaConNombreExistente() {
        existente("UNQ-101", "Física General");
        Materia otra = existente("UNQ-102", "Química General");
        assertThatThrownBy(() -> service.editar(otra.getId(), new MateriaRequest("UNQ-102", "FÍSICA General", null)))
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
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void importarRechazaNombresDuplicadosYContinuaConLasFilasValidas() {
        existente("UNQ-201", "Física Aplicada");
        existente("UNQ-202", "Química Aplicada");
        String csv = """
                sigla;nombre
                UNQ-203;Física Aplicada
                UNQ-202;FÍSICA APLICADA
                UNQ-204;Teoría de Grafos
                UNQ-205;TEORÍA  DE GRAFOS
                UNQ-206;Bases de Datos Aplicadas
                UNQ-201;Física Aplicada
                """;
        var resultado = service.importar(csv.getBytes(StandardCharsets.UTF_8));
        assertThat(resultado.creadas()).isEqualTo(2);
        assertThat(resultado.errores()).hasSize(3).allSatisfy(error ->
                assertThat(error).contains("Ya existe una materia con el nombre"));
        assertThat(resultado.sinCambios()).containsExactly("UNQ-201");
        assertThat(materias.findBySiglaIgnoreCase("UNQ-202").orElseThrow().getNombre()).isEqualTo("Química Aplicada");
        assertThat(materias.findBySiglaIgnoreCase("UNQ-205")).isEmpty();
    }
}
