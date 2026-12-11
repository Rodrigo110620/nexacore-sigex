package com.nexacore.examenes;

import com.nexacore.examenes.dto.MateriaRequest;
import com.nexacore.examenes.exceptions.ControlIngresoException;
import com.nexacore.examenes.services.CsvAExcel;
import com.nexacore.examenes.services.DocenteMateriaService;
import com.nexacore.examenes.services.MateriaCatalogoService;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.io.ByteArrayInputStream;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Testcontainers(disabledWithoutDocker = true)
class MateriaCatalogoPostgresTests {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:15.10");

    @DynamicPropertySource
    static void configurarPostgres(DynamicPropertyRegistry propiedades) {
        configurarPostgres(propiedades, POSTGRES);
    }

    static void configurarPostgres(DynamicPropertyRegistry propiedades, PostgreSQLContainer<?> postgres) {
        propiedades.add("spring.datasource.url", postgres::getJdbcUrl);
        propiedades.add("spring.datasource.username", postgres::getUsername);
        propiedades.add("spring.datasource.password", postgres::getPassword);
        propiedades.add("spring.datasource.driver-class-name", postgres::getDriverClassName);
        propiedades.add("spring.jpa.database-platform", () -> "org.hibernate.dialect.PostgreSQLDialect");
        propiedades.add("spring.jpa.properties.hibernate.dialect", () -> "org.hibernate.dialect.PostgreSQLDialect");
        propiedades.add("spring.jpa.hibernate.ddl-auto", () -> "validate");
        propiedades.add("spring.flyway.enabled", () -> "true");
    }

    @Autowired MateriaCatalogoService catalogo;
    @Autowired DocenteMateriaService docenteMateriaService;
    @Autowired JdbcTemplate jdbc;
    @Autowired MockMvc mvc;

    @Test
    void elAltaRechazaElMismoNombreConOtraSigla() {
        catalogo.crear(new MateriaRequest("DUP-101", "Algoritmos Avanzados", null));
        assertThatThrownBy(() -> catalogo.crear(new MateriaRequest("DUP-102", "  algoritmos   AVANZADOS  ", null)))
                .isInstanceOfSatisfying(ControlIngresoException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(e).hasMessageContaining("Ya existe una materia con el nombre");
                });
    }

    @Test
    void laEdicionRechazaElNombreDeOtraMateria() {
        catalogo.crear(new MateriaRequest("DUP-103", "Álgebra Superior", null));
        var otra = catalogo.crear(new MateriaRequest("DUP-104", "Geometría Superior", null));
        assertThatThrownBy(() -> catalogo.editar(otra.idMateria(), new MateriaRequest("DUP-104", "ÁLGEBRA Superior", null)))
                .isInstanceOfSatisfying(ControlIngresoException.class, e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT));
        assertThat(jdbc.queryForObject("SELECT nombre FROM materia WHERE id_materia = ?", String.class, otra.idMateria()))
                .isEqualTo("Geometría Superior");
    }

    @Test
    void elCsvRechazaUnaColisionYContinuaConLaFilaValida() {
        String csv = """
                sigla;nombre;carreras
                DUP-201;Base de Datos I;
                DUP-202;Diseño de Compiladores;Ingeniería de Sistemas|Ingeniería Informática
                DUP-203;diseño  de COMPILADORES;
                DUP-204;Lenguajes Formales;
                """;
        var resultado = catalogo.importar(csv.getBytes(UTF_8), "materias.csv");
        assertThat(resultado.creadas()).isEqualTo(2);
        assertThat(resultado.errores()).hasSize(2).allMatch(e -> e.contains("Ya existe una materia con el nombre"));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM materia WHERE sigla = 'DUP-204'", Integer.class)).isEqualTo(1);
    }

    @Test
    void elXlsxRechazaRenombrarPorSiglaYContinuaConLaFilaValida() {
        var existente = catalogo.crear(new MateriaRequest("DUP-301", "Métodos Numéricos", null));
        String csv = """
                sigla;nombre;carreras
                DUP-301;Cálculo I;
                DUP-302;Física I;
                DUP-303;Análisis Numérico;
                """;
        var resultado = catalogo.importar(CsvAExcel.convertir(csv.getBytes(UTF_8), "Materias"), "materias.xlsx");
        assertThat(resultado.creadas()).isEqualTo(1);
        assertThat(resultado.actualizadas()).isEmpty();
        assertThat(resultado.errores()).hasSize(2).allMatch(e -> e.contains("Ya existe una materia con el nombre"));
        assertThat(jdbc.queryForObject("SELECT nombre FROM materia WHERE id_materia = ?", String.class, existente.idMateria()))
                .isEqualTo("Métodos Numéricos");
    }

    @Test
    void rechazaLaSiglaRepetidaElAltaSinSiglaYElNombreDeUnaMateriaInactiva() {
        var materia = catalogo.crear(new MateriaRequest("DUP-401", "Ingeniería de Datos", null));
        assertThatThrownBy(() -> catalogo.crear(new MateriaRequest("dup-401", "Ingeniería de Datos", null)))
                .isInstanceOfSatisfying(ControlIngresoException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(e).hasMessageContaining("Ya existe la materia con sigla DUP-401");
                });
        assertThatThrownBy(() -> catalogo.crear(new MateriaRequest(null, materia.nombre(), null)))
                .isInstanceOfSatisfying(ControlIngresoException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(e).hasMessageContaining("Ya existe una materia con el nombre");
                });
        catalogo.cambiarEstado(materia.idMateria(), false);
        assertThatThrownBy(() -> catalogo.crear(new MateriaRequest("DUP-402", materia.nombre(), null)))
                .isInstanceOfSatisfying(ControlIngresoException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(e).hasMessageContaining("Ya existe una materia con el nombre");
                });
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void elAltaDevuelveHttp409ConUnaInstruccionParaReutilizarLaMateria() throws Exception {
        catalogo.crear(new MateriaRequest("DUP-501", "Optimización Aplicada", null));
        mvc.perform(post("/materias").contentType("application/json").content("""
                        {"sigla":"DUP-502","nombre":"Optimización Aplicada"}
                        """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.mensaje").value("Ya existe una materia con el nombre «Optimización Aplicada». "
                        + "Edite la materia existente para asociarla a otras carreras."));
    }

    @Test
    void corregirLaSiglaProvisionalConservaCarrerasDocenteGruposInscripcionYExamen() {
        var carreras = jdbc.queryForList("SELECT id_carrera FROM carrera WHERE nombre IN ('Ingeniería de Sistemas', 'Ingeniería Informática')", Integer.class);
        var materia = catalogo.crear(new MateriaRequest(null, "Diseño Óptico", carreras));
        assertThat(materia.siglaProvisional()).isTrue();
        // Estas diferencias ortográficas sí identifican otros nombres.
        catalogo.crear(new MateriaRequest("DUP-601", "Diseno Óptico", null));
        catalogo.crear(new MateriaRequest("DUP-602", "Diseño Optico", null));

        int docente = jdbc.queryForObject("""
                INSERT INTO usuario (nombre, apellidos, ci, email, password, estado)
                VALUES ('Docente','Prueba','87654321','docente.catalogo@umss.edu','x','activo') RETURNING id_usuario
                """, Integer.class);
        jdbc.update("INSERT INTO docente (id_usuario, categoria) VALUES (?, 'INTERINO')", docente);
        docenteMateriaService.asignar(docente, List.of(materia.idMateria()), Map.of(materia.idMateria(), List.of("G1", "G2")));
        int grupo = jdbc.queryForObject("SELECT id_paralelo FROM paralelo WHERE id_materia = ? AND nombre_grupo = 'G1'",
                Integer.class, materia.idMateria());
        int alumno = jdbc.queryForObject("""
                INSERT INTO estudiante (codigo_sis,nombre,apellidos,ci,email)
                VALUES ('209977061','Alumno','Prueba','9977061','209977061@est.umss.edu') RETURNING id_estudiante
                """, Integer.class);
        jdbc.update("INSERT INTO inscripcion_paralelo (id_estudiante,id_paralelo,id_materia,id_docente) VALUES (?,?,?,?)",
                alumno, grupo, materia.idMateria(), docente);
        int examen = jdbc.queryForObject("""
                INSERT INTO examen (id_paralelo, fecha, hora_inicio, duracion_minutos, id_materia, id_docente, id_ambiente)
                VALUES (?, CURRENT_DATE + 1, TIME '08:00', 90, ?, ?, (SELECT min(id_ambiente) FROM ambiente))
                RETURNING id_examen
                """, Integer.class, grupo, materia.idMateria(), docente);

        var editada = catalogo.editar(materia.idMateria(), new MateriaRequest("DUP-603", materia.nombre(), null));
        assertThat(editada.siglaProvisional()).isFalse();
        assertThat(editada.idMateria()).isEqualTo(materia.idMateria());
        assertThat(editada.carreras()).extracting(c -> c.idCarrera()).containsExactlyInAnyOrderElementsOf(carreras);
        assertThat(docenteMateriaService.materiasConGrupos(docente)).singleElement().satisfies(m -> {
            assertThat(m.id()).isEqualTo(materia.idMateria());
            assertThat(m.grupos()).containsExactly("G1", "G2");
        });
        assertThat(jdbc.queryForList("SELECT id_estudiante FROM inscripcion_paralelo WHERE id_paralelo = ? AND id_materia = ?",
                Integer.class, grupo, materia.idMateria())).containsExactly(alumno);
        assertThat(jdbc.queryForList("SELECT id_examen FROM examen WHERE id_paralelo = ? AND id_materia = ?",
                Integer.class, grupo, materia.idMateria())).containsExactly(examen);
    }

    @Test
    void actualizarPorSiglaYReimportarConservaElCatalogo() {
        var existente = catalogo.crear(new MateriaRequest("DUP-701", "Computación Teórica", null));
        String csv = """
                sigla;nombre;carreras
                DUP-701;Computación Teórica Avanzada;Ingeniería de Sistemas|Ingeniería Informática
                DUP-702;Introducción a los Grafos;Carrera que no existe
                ;Sin sigla;
                DUP-703;Bioinformática;
                DUP-703;Repetida en el archivo;
                """;
        var resultado = catalogo.importar(csv.getBytes(UTF_8), "materias.csv");
        assertThat(resultado.actualizadas()).containsExactly("DUP-701");
        assertThat(jdbc.queryForObject("SELECT nombre FROM materia WHERE id_materia = ?", String.class, existente.idMateria()))
                .isEqualTo("Computación Teórica Avanzada");
        assertThat(resultado.creadas()).isEqualTo(1);
        assertThat(resultado.errores()).hasSize(3)
                .anyMatch(e -> e.startsWith("Fila 3:") && e.contains("no existe la carrera"))
                .anyMatch(e -> e.startsWith("Fila 4:") && e.contains("sigla es obligatoria"))
                .anyMatch(e -> e.startsWith("Fila 6:") && e.contains("repetida en el archivo"));
        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM materia_carrera mc JOIN materia m USING (id_materia) WHERE m.sigla = 'DUP-701'
                """, Integer.class)).isEqualTo(2);
        for (var formato : List.of("csv", "xlsx")) {
            var archivo = formato.equals("csv") ? catalogo.catalogoCsv() : catalogo.catalogoXlsx();
            var reimportado = catalogo.importar(archivo, "catalogo." + formato);
            assertThat(reimportado.creadas()).isZero();
            assertThat(reimportado.actualizadas()).isEmpty();
            assertThat(reimportado.errores()).isEmpty();
            assertThat(reimportado.sinCambios()).contains("DUP-701", "DUP-703");
        }
        assertThatThrownBy(() -> catalogo.importar("x".getBytes(UTF_8), "materias.pdf"))
                .hasMessageContaining("CSV (.csv) o Excel (.xlsx)");
    }

    @Test
    void ambasPlantillasContienenSoloEncabezados() throws Exception {
        assertThat(new String(catalogo.plantillaCsv(), UTF_8).replace("\uFEFF", "").lines())
                .containsExactly("sigla;nombre;carreras");
        try (var libro = new XSSFWorkbook(new ByteArrayInputStream(catalogo.plantillaXlsx()))) {
            var hoja = libro.getSheetAt(0);
            assertThat(hoja.getPhysicalNumberOfRows()).isEqualTo(1);
            var celdas = hoja.getRow(0);
            assertThat(celdas.getPhysicalNumberOfCells()).isEqualTo(3);
            assertThat(List.of(celdas.getCell(0).getStringCellValue(), celdas.getCell(1).getStringCellValue(),
                    celdas.getCell(2).getStringCellValue())).containsExactly("sigla", "nombre", "carreras");
        }
        assertThatThrownBy(() -> catalogo.importar(catalogo.plantillaCsv(), "plantilla.csv"))
                .hasMessageContaining("solo tiene el encabezado");
        assertThatThrownBy(() -> catalogo.importar(catalogo.plantillaXlsx(), "plantilla.xlsx"))
                .hasMessageContaining("solo tiene el encabezado");
    }

    @Test
    void dosAltasConcurrentesSoloGuardanUnaMateria() throws Exception {
        var listas = new CountDownLatch(2);
        var inicio = new CountDownLatch(1);
        try (var ejecutor = Executors.newFixedThreadPool(2)) {
            var primera = ejecutor.submit(() -> intentarAltaConcurrente(listas, inicio, "DUP-801", "Robótica Industrial"));
            var segunda = ejecutor.submit(() -> intentarAltaConcurrente(listas, inicio, "DUP-802", "  ROBÓTICA   industrial  "));
            boolean ambasListas = listas.await(5, TimeUnit.SECONDS);
            inicio.countDown();
            assertThat(ambasListas).isTrue();
            assertThat(List.of(primera.get(10, TimeUnit.SECONDS), segunda.get(10, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(HttpStatus.CREATED, HttpStatus.CONFLICT);
        }
        assertThat(jdbc.queryForObject("SELECT count(*) FROM materia WHERE sigla IN ('DUP-801','DUP-802')", Integer.class))
                .isEqualTo(1);
    }

    private HttpStatus intentarAltaConcurrente(CountDownLatch listas, CountDownLatch inicio, String sigla, String nombre) throws InterruptedException {
        listas.countDown();
        if (!inicio.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("No se inició la prueba concurrente");
        try {
            catalogo.crear(new MateriaRequest(sigla, nombre, null));
            return HttpStatus.CREATED;
        } catch (ControlIngresoException e) {
            assertThat(e).hasMessageContaining("Ya existe una materia con el nombre");
            return e.getStatus();
        }
    }

    @Test
    void flywayInformaColisionesHistoricasSinAlterarlas() {
        // Segunda base del contenedor efímero con todas las migraciones previas al índice.
        jdbc.execute("CREATE DATABASE catalogo_historico");
        var fuente = new DriverManagerDataSource(POSTGRES.getJdbcUrl().replace("/" + POSTGRES.getDatabaseName() + "?", "/catalogo_historico?"),
                POSTGRES.getUsername(), POSTGRES.getPassword());
        var historica = new JdbcTemplate(fuente);
        assertThat(historica.queryForObject("SELECT current_database()", String.class)).isEqualTo("catalogo_historico");
        Flyway.configure().dataSource(fuente).target("73").load().migrate();
        historica.update("INSERT INTO materia (sigla, nombre) VALUES ('HIST-101', '  CÁLCULO   I  ')");
        var filas = historica.queryForList("SELECT id_materia, sigla, nombre FROM materia ORDER BY id_materia");

        assertThatThrownBy(() -> Flyway.configure().dataSource(fuente).load().migrate())
                .isInstanceOf(FlywayException.class)
                .hasMessageContaining("existen materias duplicadas")
                .hasMessageContaining("IDs de materia");
        assertThat(historica.queryForList("SELECT id_materia, sigla, nombre FROM materia ORDER BY id_materia")).isEqualTo(filas);
        assertThat(historica.queryForObject("SELECT to_regclass('public.ux_materia_nombre_normalizado') IS NULL", Boolean.class))
                .isTrue();
    }
}
