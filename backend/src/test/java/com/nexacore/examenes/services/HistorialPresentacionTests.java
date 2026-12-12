package com.nexacore.examenes.services;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nexacore.examenes.dto.HistorialOperacionResponse.Diferencia;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** El historial se lee en español y con nombres: no ids ni JSON. */
class HistorialPresentacionTests {

    private final ObjectMapper json = new ObjectMapper();

    @SuppressWarnings("unchecked")
    private HistorialPresentacion presentacion() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.query(contains("JOIN materia"), any(RowMapper.class), any(Object[].class))).thenReturn(List.of("Base de Datos I · G2"));
        when(jdbc.query(contains("duracion_minutos"), any(RowMapper.class), any(Object[].class))).thenReturn(List.of(List.of(
                new com.nexacore.examenes.dto.HistorialOperacionResponse.Dato("Horario", "06:45 – 08:15 (90 min)"),
                new com.nexacore.examenes.dto.HistorialOperacionResponse.Dato("Docente", "Juan Pérez Quiroga"))));
        when(jdbc.queryForList(contains("FROM ambiente"), eq(String.class), eq(3))).thenReturn(List.of("607"));
        when(jdbc.queryForList(contains("FROM ambiente"), eq(String.class), eq(4))).thenReturn(List.of("692A"));
        when(jdbc.queryForList(contains("FROM estudiante"), eq(String.class), eq(6))).thenReturn(List.of("Ana Pérez"));
        return new HistorialPresentacion(jdbc);
    }

    private JsonNode leer(String texto) throws Exception {
        return json.readTree(texto);
    }

    @Test
    void diferenciaQrCiYCodigoSisEnElHistorial() throws Exception {
        for (String[] caso : new String[][]{{"QR", "QR duplicado"}, {"CI", "identificación duplicada por CI"}, {"CODIGO_SIS", "identificación duplicada por código SIS"}}) {
            var datos = json.createObjectNode().put("idEstudiante", 6).put("idExamen", 2).put("metodoIdentificacion", caso[0]);
            assertThat(presentacion().vista("QR_DUPLICADO_REPORTADO", datos).resumen()).contains(caso[1]);
            assertThat(presentacion().vista("QR_DUPLICADO_REVISADO", datos).resumen()).contains(caso[1]);
        }
        assertThat(presentacion().vista("QR_DUPLICADO_REPORTADO", leer("{\"idEstudiante\":6,\"qrVencido\":true}" )).resumen()).contains("QR vencido");
    }

    @Test
    void reprogramarMuestraSoloLoQueCambioConNombresYElMotivo() throws Exception {
        var vista = presentacion().vista("EXAMEN_REPROGRAMADO", leer("""
                {"idExamen":2,"motivo":"Fecha cambiada",
                 "antes":{"fecha":"2026-11-07","horaInicio":"21:21:00","idAmbiente":3,"duracionMinutos":90,"normas":"Carnet"},
                 "despues":{"fecha":"2026-11-11","horaInicio":"06:45","idAmbiente":4,"duracionMinutos":90,"normas":"Carnet"}}
                """));
        assertThat(vista.objetivo()).isEqualTo("Base de Datos I · G2");
        assertThat(vista.resumen()).isEqualTo("Reprogramó el examen para el 11/11/2026 a las 06:45");
        assertThat(vista.motivo()).isEqualTo("Fecha cambiada");
        assertThat(vista.examen()).extracting(com.nexacore.examenes.dto.HistorialOperacionResponse.Dato::valor)
                .containsExactly("06:45 – 08:15 (90 min)", "Juan Pérez Quiroga");
        assertThat(vista.diferencias()).containsExactly(
                new Diferencia("Fecha", "07/11/2026", "11/11/2026"),
                new Diferencia("Hora", "21:21", "06:45"),
                new Diferencia("Aula", "607", "692A"));
    }

    @Test
    void habilitacionDiceAQuienYConQueMotivo() throws Exception {
        var vista = presentacion().vista("HABILITACION_ACTUALIZADA", leer("""
                {"idExamen":1,"idParalelo":1,"estado":"NO_HABILITADO","motivo":"No pagó la matrícula",
                 "estudiantes":[{"idEstudiante":6,"estadoAnterior":"PENDIENTE"}]}
                """));
        assertThat(vista.resumen()).isEqualTo("Marcó como no habilitado a Ana Pérez");
        assertThat(vista.motivo()).isEqualTo("No pagó la matrícula");
        assertThat(vista.diferencias()).containsExactly(new Diferencia("Ana Pérez", "Pendiente", "No habilitado"));
    }

    @Test
    void elFiltroComparaSinTildesYUsaElMismoCatalogo() {
        assertThat(HistorialPresentacion.codigo("Exámenes")).isEqualTo("EXAMENES");
        assertThat(HistorialPresentacion.codigo("Habilitación")).isEqualTo("HABILITACION");
        assertThat(HistorialPresentacion.tipoDe("HABILITACION_ACTUALIZADA").operacion()).isEqualTo("Habilitación");
        assertThat(HistorialPresentacion.casoSql(false)).contains("WHEN 'USUARIO_DESBLOQUEADO' THEN 'ACTIVAR'");
    }

    @Test
    void lasSesionesSeNombranYMuestranElDispositivo() throws Exception {
        var p = presentacion();
        var otra = p.vista("SESION_CERRADA", leer("""
                {"sesionCerrada":"Chrome en Android","propia":false,"dispositivo":"Firefox en Windows"}"""));
        assertThat(otra.resumen()).isEqualTo("Cerró su sesión abierta en Chrome en Android");
        assertThat(otra.examen()).extracting(d -> d.campo() + ": " + d.valor()).containsExactly("Dispositivo: Firefox en Windows");
        assertThat(p.vista("SESION_CERRADA", leer("{\"propia\":true}")).resumen()).isEqualTo("Cerró su sesión");
        assertThat(p.vista("SESION_INICIADA", leer("""
                {"dispositivo":"Chrome en Linux","ip":"10.0.0.5","otrasSesiones":["Chrome en Android"]}""")).resumen())
                .isEqualTo("Inició sesión; su cuenta ya estaba abierta en Chrome en Android");
        assertThat(p.vista("CUENTA_BLOQUEADA_INTENTOS", leer("{\"intentos\":3,\"minutos\":15}")).resumen())
                .isEqualTo("La cuenta se bloqueó 15 minutos por 3 contraseñas incorrectas seguidas");
        assertThat(HistorialPresentacion.tipoDe("SESION_CERRADA").modulo()).isEqualTo("Sesiones");
        assertThat(HistorialPresentacion.tipoDe("PERIODO_ACTIVADO").operacion()).isEqualTo("Activar");
    }

    @Test
    void elRechazoAutomaticoDiceQueLoDenegoElSistema() throws Exception {
        var v = presentacion().vista("INGRESO_DENEGADO", leer("""
                {"idExamen":2,"idEstudiante":6,"automatico":true,"motivo":"Ya está rindiendo Cálculo II"}"""));
        assertThat(v.resumen()).isEqualTo("El sistema denegó el ingreso de Ana Pérez");
        assertThat(v.motivo()).isEqualTo("Ya está rindiendo Cálculo II");
    }
}
