package com.nexacore.examenes;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nexacore.examenes.dto.ActualizarExamenRequest;
import com.nexacore.examenes.dto.CrearExamenRequest;
import com.nexacore.examenes.dto.ExamenResponse;
import com.nexacore.examenes.dto.NormaParticularRequest;
import com.nexacore.examenes.exceptions.ConflictoExamenException;
import com.nexacore.examenes.exceptions.ExamenNoEncontradoException;
import com.nexacore.examenes.models.Ambiente;
import com.nexacore.examenes.models.Docente;
import com.nexacore.examenes.models.Examen;
import com.nexacore.examenes.models.ExamenAula;
import com.nexacore.examenes.models.ExamenId;
import com.nexacore.examenes.models.Materia;
import com.nexacore.examenes.models.Paralelo;
import com.nexacore.examenes.models.ParaleloId;
import com.nexacore.examenes.models.Usuario;
import com.nexacore.examenes.repositories.AmbienteRepository;
import com.nexacore.examenes.repositories.AsistenciaExamenRepository;
import com.nexacore.examenes.repositories.DocenteRepository;
import com.nexacore.examenes.repositories.EstudianteRepository;
import com.nexacore.examenes.repositories.ExamenAulaRepository;
import com.nexacore.examenes.repositories.ExamenRepository;
import com.nexacore.examenes.repositories.MateriaRepository;
import com.nexacore.examenes.repositories.ParaleloRepository;
import com.nexacore.examenes.repositories.UsuarioRepository;
import com.nexacore.examenes.services.AuditoriaService;
import com.nexacore.examenes.services.ExamenService;
import com.nexacore.examenes.services.NormasExamenService;
import com.nexacore.examenes.models.NormaExamen;
import com.nexacore.examenes.repositories.NormaExamenRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Registro y edición de exámenes: fecha válida y conflictos de horario por ambiente y por docente. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ExamenServiceTests {

    private static final int AMBIENTE = 3;
    private static final int OTRO_AMBIENTE = 4;
    private static final int MATERIA = 8;
    private static final int DOCENTE = 20;
    private static final int PARALELO = 2;
    private static final LocalDate FECHA = LocalDate.now().plusDays(7);

    @Mock ExamenRepository examenRepository;
    @Mock AmbienteRepository ambienteRepository;
    @Mock MateriaRepository materiaRepository;
    @Mock DocenteRepository docenteRepository;
    @Mock ParaleloRepository paraleloRepository;
    @Mock UsuarioRepository usuarioRepository;
    @Mock EstudianteRepository estudianteRepository;
    @Mock AsistenciaExamenRepository asistenciaExamenRepository;
    @Mock EntityManager entityManager;
    @Mock ExamenAulaRepository examenAulaRepository;
    @Mock NormaExamenRepository normaExamenRepository;
    /** Normas "guardadas" por el repositorio simulado. */
    final List<NormaExamen> normasGuardadas = new java.util.ArrayList<>();

    ExamenService service;

    @BeforeEach
    void preparar() {
        service = new ExamenService(examenRepository, ambienteRepository, materiaRepository,
                docenteRepository, paraleloRepository, usuarioRepository, estudianteRepository,
                asistenciaExamenRepository, new ObjectMapper(), examenAulaRepository,
                org.mockito.Mockito.mock(AuditoriaService.class),
                new NormasExamenService(normaExamenRepository, estudianteRepository, asistenciaExamenRepository),
                mock(com.nexacore.examenes.services.NotificacionService.class),
                mock(com.nexacore.examenes.services.SesionExamenService.class),
                mock(com.nexacore.examenes.services.DocenteMateriaService.class));
        org.mockito.Mockito.lenient().when(normaExamenRepository.saveAllAndFlush(any())).thenAnswer(inv -> {
            Iterable<NormaExamen> normas = inv.getArgument(0);
            normas.forEach(n -> { if (!normasGuardadas.contains(n)) normasGuardadas.add(n); });
            return normas;
        });
        org.mockito.Mockito.lenient().when(normaExamenRepository.findByIdExamenInAndActivaTrueOrderByIdAsc(any()))
                .thenAnswer(inv -> normasGuardadas.stream().filter(NormaExamen::isActiva)
                        .filter(n -> ((java.util.Collection<?>) inv.getArgument(0)).contains(n.getIdExamen())).toList());
        org.mockito.Mockito.lenient().when(normaExamenRepository.findByIdExamenAndActivaTrueOrderByIdAsc(any()))
                .thenAnswer(inv -> normasGuardadas.stream().filter(NormaExamen::isActiva)
                        .filter(n -> n.getIdExamen().equals(inv.getArgument(0))).toList());
        ReflectionTestUtils.setField(service, "entityManager", entityManager);
    }

    @Test
    void compruebaCrucesDelGrupoAntesDeRegistrarSinGuardarNada() {
        prepararCatalogo();
        prepararRegistro();
        when(examenRepository.delParaleloEnFecha(PARALELO, FECHA))
                .thenReturn(List.of(examen(90, OTRO_AMBIENTE, DOCENTE, LocalTime.of(9, 0), 60)));

        assertThatThrownBy(() -> service.validarHorarioRegistro(MATERIA, DOCENTE, PARALELO, FECHA, LocalTime.of(9, 30), 45))
                .isInstanceOf(ConflictoExamenException.class)
                .hasMessageContaining("Este grupo ya tiene un examen");
        service.validarHorarioRegistro(MATERIA, DOCENTE, PARALELO, FECHA, LocalTime.of(10, 0), 45);

        verify(examenRepository, never()).save(any());
        verify(paraleloRepository, never()).save(any());
    }

    @Test
    void crearRegistraElExamenProgramadoSiNoHayConflictos() {
        prepararCatalogo();
        prepararRespuesta();
        prepararRegistro();
        // Termina justo cuando empieza el nuevo: contiguos, no se cruzan.
        when(examenRepository.findByAmbienteAndFecha(AMBIENTE, FECHA))
                .thenReturn(List.of(examen(90, AMBIENTE, 30, LocalTime.of(8, 0), 60)));

        ExamenResponse creado = service.crear(crearRequest(AMBIENTE, LocalTime.of(9, 0), 90));

        assertThat(creado.idExamen()).isEqualTo(50);
        assertThat(creado.estado()).isEqualTo("programado");
        assertThat(creado.ambienteNombre()).isEqualTo("691A");
        assertThat(creado.ambienteUbicacion()).isEqualTo("FCyT UMSS");
    }

    @Test
    void crearRechazaSiElAmbienteYaTieneUnExamenQueSeCruza() {
        prepararCatalogo();
        prepararRegistro();
        when(ambienteRepository.bloquear(AMBIENTE)).thenReturn(Optional.of(ambiente(AMBIENTE)));
        when(examenRepository.findByAmbienteAndFecha(AMBIENTE, FECHA))
                .thenReturn(List.of(examen(90, AMBIENTE, 30, LocalTime.of(8, 0), 120)));

        assertThatThrownBy(() -> service.crear(crearRequest(AMBIENTE, LocalTime.of(9, 0), 90)))
                .isInstanceOf(ConflictoExamenException.class)
                .hasMessageContaining("ya tiene un examen el");
        verify(examenRepository, never()).save(any());
    }

    @Test
    void elMismoDocenteNoTomaOtraMateriaALaMismaHoraAunqueSeaEnOtraAula() {
        // BUG-B01: el docente no puede estar en dos aulas a la vez con materias distintas.
        prepararCatalogo();
        prepararRegistro();
        when(examenRepository.findByAmbienteAndFecha(AMBIENTE, FECHA)).thenReturn(List.of());
        Examen deOtraMateria = examen(77, OTRO_AMBIENTE, DOCENTE, LocalTime.of(9, 30), 60);
        deOtraMateria.setIdMateria(MATERIA + 1);
        when(examenRepository.findByIdDocenteOrderByFechaDescHoraInicioDesc(DOCENTE)).thenReturn(List.of(deOtraMateria));

        assertThatThrownBy(() -> service.crear(crearRequest(AMBIENTE, LocalTime.of(9, 0), 90)))
                .isInstanceOf(ConflictoExamenException.class)
                .hasMessageContaining("no puede tomar dos exámenes de materias distintas a la vez");
        verify(examenRepository, never()).save(any());
    }

    @Test
    void elMismoDocentePuedeTenerOtroExamenDeLaMismaMateriaALaMismaHoraEnOtraAula() {
        // BUG-B02: otro grupo de la misma materia a la misma hora sí (examen conjunto).
        prepararCatalogo();
        prepararRespuesta();
        prepararRegistro();
        when(examenRepository.findByAmbienteAndFecha(AMBIENTE, FECHA)).thenReturn(List.of());
        when(examenRepository.findByIdDocenteOrderByFechaDescHoraInicioDesc(DOCENTE))
                .thenReturn(List.of(examen(77, OTRO_AMBIENTE, DOCENTE, LocalTime.of(9, 0), 90)));

        ExamenResponse creado = service.crear(crearRequest(AMBIENTE, LocalTime.of(9, 0), 90));

        assertThat(creado.estado()).isEqualTo("programado");
    }

    @Test
    void crearRechazaExamenDuplicadoMismoGrupoMismaHora() {
        prepararCatalogo();
        prepararRespuesta();
        prepararRegistro();
        // Ambiente libre, pero ya existe un examen del mismo grupo, misma fecha y misma hora.
        when(examenRepository.findByAmbienteAndFecha(AMBIENTE, FECHA))
                .thenReturn(List.of());
        when(examenRepository.delParaleloEnFecha(PARALELO, FECHA))
                .thenReturn(List.of(examen(91, AMBIENTE, DOCENTE, LocalTime.of(9, 0), 90)));

        assertThatThrownBy(() -> service.crear(crearRequest(AMBIENTE, LocalTime.of(9, 0), 90)))
                .isInstanceOf(ConflictoExamenException.class);
        verify(examenRepository, never()).save(any());
    }

    @Test
    void crearPermiteOtraMateriaOtraHoraMismoGrupo() {
        prepararCatalogo();
        prepararRespuesta();
        prepararRegistro();
        // Existe un examen de otra materia en el mismo grupo y fecha, pero a otra hora (sin solapamiento).
        // validarGrupoSinCruce (preexistente) no lanza por falta de solapamiento, y mi validación por
        // materia tampoco lanza porque la materia es distinta.
        when(examenRepository.findByAmbienteAndFecha(AMBIENTE, FECHA))
                .thenReturn(List.of());
        Examen otroMateria = new Examen();
        ExamenId otroId = new ExamenId();
        otroId.setIdExamen(91);
        otroId.setIdParalelo(PARALELO);
        otroMateria.setId(otroId);
        otroMateria.setIdMateria(99);
        otroMateria.setIdDocente(DOCENTE);
        otroMateria.setIdAmbiente(AMBIENTE);
        otroMateria.setFecha(FECHA);
        otroMateria.setHoraInicio(LocalTime.of(14, 0));
        otroMateria.setDuracionMinutos(60);
        otroMateria.setEstado("programado");
        when(examenRepository.delParaleloEnFecha(PARALELO, FECHA))
                .thenReturn(List.of(otroMateria));

        ExamenResponse creado = service.crear(crearRequest(AMBIENTE, LocalTime.of(9, 0), 90));

        assertThat(creado.estado()).isEqualTo("programado");
    }

    @Test
    void crearRechazaUnaFechaPasada() {
        when(ambienteRepository.bloquear(AMBIENTE)).thenReturn(Optional.of(ambiente(AMBIENTE)));
        CrearExamenRequest ayer = new CrearExamenRequest("Cálculo I", "Ana Rojas", LocalDate.now().minusDays(1),
                LocalTime.of(9, 0), 90, AMBIENTE, List.of(), List.of(), MATERIA, DOCENTE);

        assertThatThrownBy(() -> service.crear(ayer))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("fecha anterior a hoy");
        verify(examenRepository, never()).save(any());
    }

    @Test
    void actualizarNoChocaConElPropioExamen() {
        prepararCatalogo();
        prepararRespuesta();
        Examen propio = examen(50, AMBIENTE, DOCENTE, LocalTime.of(9, 0), 90);
        when(examenRepository.findById(any())).thenReturn(Optional.of(propio));
        when(examenRepository.findByAmbienteAndFecha(AMBIENTE, FECHA)).thenReturn(List.of(propio));
        when(examenRepository.delParaleloEnFecha(PARALELO, FECHA)).thenReturn(List.of(propio));
        when(examenRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        ExamenResponse editado = service.actualizar(50, PARALELO, actualizarRequest(LocalTime.of(9, 0), 120));

        assertThat(editado.duracionMinutos()).isEqualTo(120);
    }

    @Test
    void actualizarNoChocaConElPropioExamenAlMantenerHorario() {
        prepararCatalogo();
        prepararRespuesta();
        Examen propio = examen(50, AMBIENTE, DOCENTE, LocalTime.of(9, 0), 90);
        when(examenRepository.findById(any())).thenReturn(Optional.of(propio));
        when(examenRepository.findByAmbienteAndFecha(AMBIENTE, FECHA)).thenReturn(List.of(propio));
        when(examenRepository.delParaleloEnFecha(PARALELO, FECHA)).thenReturn(List.of(propio));
        when(examenRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        ExamenResponse editado = service.actualizar(50, PARALELO, actualizarRequest(LocalTime.of(9, 0), 90));

        assertThat(editado.duracionMinutos()).isEqualTo(90);
    }

    @Test
    void elDocenteEditaSuExamenPeroNoSeLoPuedePasarAOtroDocente() {
        prepararCatalogo();
        prepararRespuesta();
        Examen propio = examen(50, AMBIENTE, DOCENTE, LocalTime.of(9, 0), 90);
        when(examenRepository.findById(any())).thenReturn(Optional.of(propio));
        when(examenRepository.findByAmbienteAndFecha(AMBIENTE, FECHA)).thenReturn(List.of(propio));
        when(examenRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(docenteRepository.findById(DOCENTE)).thenReturn(Optional.of(docente()));
        org.springframework.security.core.context.SecurityContextHolder.getContext().setAuthentication(
                new org.springframework.security.authentication.UsernamePasswordAuthenticationToken("ana.rojas@umss.edu", null,
                        List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_DOCENTE"))));
        try {
            // El formulario manda otro docente (99): el examen sigue siendo de quien lo edita.
            service.actualizar(50, PARALELO, new ActualizarExamenRequest("Cálculo I", "Otro Docente", FECHA,
                    LocalTime.of(9, 0), 120, AMBIENTE, List.of(), List.of(), MATERIA, 99, List.of(), List.of()));
        } finally {
            org.springframework.security.core.context.SecurityContextHolder.clearContext();
        }

        assertThat(propio.getIdDocente()).isEqualTo(DOCENTE);
        assertThat(propio.getDuracionMinutos()).isEqualTo(120);
        verify(docenteRepository, never()).findById(99);
    }

    @Test
    void actualizarResponde404SiElExamenNoExiste() {
        when(examenRepository.findById(any())).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.actualizar(99, PARALELO, actualizarRequest(LocalTime.of(9, 0), 90)))
                .isInstanceOf(ExamenNoEncontradoException.class);
    }

    @Test
    void cancelarResponde404SiElExamenNoExiste() {
        when(examenRepository.findById(any())).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.cancelar(99, PARALELO))
                .isInstanceOf(ExamenNoEncontradoException.class);
    }

    @Test
    void listarCargaLosCatalogosUnaSolaVezParaTodosLosExamenes() {
        prepararRespuesta();
        when(examenRepository.findAllByOrderByFechaDescHoraInicioDesc()).thenReturn(List.of(
                examen(50, AMBIENTE, DOCENTE, LocalTime.of(8, 0), 60),
                examen(51, AMBIENTE, DOCENTE, LocalTime.of(10, 0), 60),
                examen(52, AMBIENTE, DOCENTE, LocalTime.of(12, 0), 60)));

        List<ExamenResponse> examenes = service.listar();

        assertThat(examenes).extracting(ExamenResponse::docente).containsOnly("Ana Rojas");
        verify(materiaRepository, times(1)).findAllById(any());
        verify(docenteRepository, times(1)).findAllConUsuario(any());
        verify(ambienteRepository, times(1)).findAllById(any());
        verify(docenteRepository, never()).findById(any());
    }

    @Test
    void crearRechazaUnDocenteInactivo() {
        when(ambienteRepository.bloquear(AMBIENTE)).thenReturn(Optional.of(ambiente(AMBIENTE)));
        when(materiaRepository.findById(MATERIA)).thenReturn(Optional.of(materia()));
        Docente inactivo = docente();
        inactivo.getUsuario().setEstado("inactivo");
        when(docenteRepository.findById(DOCENTE)).thenReturn(Optional.of(inactivo));
        when(examenRepository.findByAmbienteAndFecha(AMBIENTE, FECHA)).thenReturn(List.of());

        assertThatThrownBy(() -> service.crear(crearRequest(AMBIENTE, LocalTime.of(9, 0), 90)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("no está habilitado");
        verify(examenRepository, never()).save(any());
    }

    @Test
    void crearSinIdDeDocenteSoloAceptaElNombreCompletoExacto() {
        when(ambienteRepository.bloquear(AMBIENTE)).thenReturn(Optional.of(ambiente(AMBIENTE)));
        when(materiaRepository.findById(MATERIA)).thenReturn(Optional.of(materia()));
        when(docenteRepository.findByNombreCompleto("Ana")).thenReturn(List.of());
        when(examenRepository.findByAmbienteAndFecha(AMBIENTE, FECHA)).thenReturn(List.of());
        CrearExamenRequest inventado = new CrearExamenRequest("Cálculo I", "Ana", FECHA,
                LocalTime.of(9, 0), 90, AMBIENTE, List.of(), List.of(), MATERIA, null);

        assertThatThrownBy(() -> service.crear(inventado))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Selecciona un docente");
        verify(examenRepository, never()).save(any());
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "ababababababab",          // patrón repetitivo
            "jajajajajajaja",          // patrón repetitivo
            "Prohibido <script> aquí", // caracteres no permitidos
            "###########",             // solo caracteres especiales
    })
    void crearRechazaNormasSinContenidoReal(String norma) {
        prepararCatalogo();
        when(examenRepository.findByAmbienteAndFecha(AMBIENTE, FECHA)).thenReturn(List.of());
        prepararParalelo();

        assertThatThrownBy(() -> service.crear(new CrearExamenRequest("Cálculo I", "Ana Rojas", FECHA,
                LocalTime.of(9, 0), 90, AMBIENTE, List.of(norma), List.of(), MATERIA, DOCENTE)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Norma general");
        verify(examenRepository, never()).save(any());
    }

    @Test
    void crearAceptaNormasConNumerosYSignosDentroDeTexto() {
        prepararCatalogo();
        prepararRespuesta();
        prepararRegistro();
        when(examenRepository.findByAmbienteAndFecha(AMBIENTE, FECHA)).thenReturn(List.of());
        ExamenResponse creado = service.crear(new CrearExamenRequest("Cálculo I", "Ana Rojas", FECHA,
                LocalTime.of(9, 0), 90, AMBIENTE,
                List.of("CI: original y vigente", "Tolerancia de 30 minutos"),
                List.of(),
                MATERIA, DOCENTE));

        assertThat(creado.normasGenerales()).containsExactly("CI: original y vigente", "Tolerancia de 30 minutos");
    }

    @Test
    void crearNoAceptaNormasParticularesPorqueAunNoHayEstudiantesAsociados() {
        prepararCatalogo();
        when(examenRepository.findByAmbienteAndFecha(AMBIENTE, FECHA)).thenReturn(List.of());
        prepararParalelo();

        assertThatThrownBy(() -> service.crear(new CrearExamenRequest("Cálculo I", "Ana Rojas", FECHA,
                LocalTime.of(9, 0), 90, AMBIENTE, List.of(),
                List.of(new NormaParticularRequest("Alguien Inventado", "Tiempo adicional de 15 min")),
                MATERIA, DOCENTE)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("después de asociar a los estudiantes");
        verify(examenRepository, never()).save(any());
    }

    @Test
    void crearConAulaAdicionalExigeAforoEnTodasLasAulas() {
        prepararCatalogo();
        when(ambienteRepository.bloquear(OTRO_AMBIENTE)).thenReturn(Optional.of(ambiente(OTRO_AMBIENTE)));
        when(examenRepository.findByAmbienteAndFecha(any(), any())).thenReturn(List.of());

        assertThatThrownBy(() -> service.crear(crearConAulas(List.of(OTRO_AMBIENTE))))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("registra el aforo de");
        verify(examenRepository, never()).save(any());
    }

    @Test
    void crearRechazaAulaAdicionalOcupadaEnEseHorario() {
        prepararCatalogo();
        when(ambienteRepository.bloquear(OTRO_AMBIENTE)).thenReturn(Optional.of(ambiente(OTRO_AMBIENTE)));
        when(examenRepository.findByAmbienteAndFecha(AMBIENTE, FECHA)).thenReturn(List.of());
        when(examenRepository.findByAmbienteAndFecha(OTRO_AMBIENTE, FECHA))
                .thenReturn(List.of(examen(91, OTRO_AMBIENTE, 30, LocalTime.of(9, 30), 60)));

        assertThatThrownBy(() -> service.crear(crearConAulas(List.of(OTRO_AMBIENTE))))
                .isInstanceOf(ConflictoExamenException.class)
                .hasMessageContaining("ya tiene un examen el");
        verify(examenRepository, never()).save(any());
    }

    @Test
    void crearRechazaAulaAdicionalRepetida() {
        prepararCatalogo();
        when(examenRepository.findByAmbienteAndFecha(AMBIENTE, FECHA)).thenReturn(List.of());

        assertThatThrownBy(() -> service.crear(crearConAulas(List.of(AMBIENTE))))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("debe ser distinta");
    }

    @Test
    void crearGuardaLasAulasAdicionalesEnOrden() {
        when(ambienteRepository.bloquear(AMBIENTE)).thenReturn(Optional.of(conAforo(ambiente(AMBIENTE), 40)));
        when(ambienteRepository.bloquear(OTRO_AMBIENTE)).thenReturn(Optional.of(conAforo(ambiente(OTRO_AMBIENTE), 30)));
        when(materiaRepository.findById(MATERIA)).thenReturn(Optional.of(materia()));
        when(docenteRepository.findById(DOCENTE)).thenReturn(Optional.of(docente()));
        when(examenRepository.findByAmbienteAndFecha(any(), any())).thenReturn(List.of());
        prepararRespuesta();
        prepararRegistro();

        service.crear(crearConAulas(List.of(OTRO_AMBIENTE)));

        ArgumentCaptor<List<ExamenAula>> filas = ArgumentCaptor.forClass(List.class);
        verify(examenAulaRepository).saveAll(filas.capture());
        assertThat(filas.getValue()).singleElement().satisfies(fila -> {
            assertThat(fila.getId().getIdAmbiente()).isEqualTo(OTRO_AMBIENTE);
            assertThat(fila.getOrden()).isEqualTo((short) 1);
        });
    }

    // ── Tipo de examen (V69): uno de cada tipo por grupo y en el orden de la UMSS ──

    @Test
    void elTipoDeExamenSeGuardaYSeDevuelve() {
        prepararCatalogo();
        prepararRespuesta();
        prepararRegistro();
        when(examenRepository.vigentesDelParalelo(PARALELO)).thenReturn(List.of());

        ExamenResponse creado = service.crear(conTipo("SEGUNDA_INSTANCIA"));

        assertThat(creado.tipo()).isEqualTo("SEGUNDA_INSTANCIA");
        ArgumentCaptor<Examen> guardado = ArgumentCaptor.forClass(Examen.class);
        verify(examenRepository).save(guardado.capture());
        assertThat(guardado.getValue().getTipo()).isEqualTo("SEGUNDA_INSTANCIA");
    }

    @Test
    void elGrupoNoTieneDosExamenesDelMismoTipo() {
        prepararCatalogo();
        prepararRegistro();
        when(examenRepository.vigentesDelParalelo(PARALELO))
                .thenReturn(List.of(deTipo(70, "PRIMER_PARCIAL", FECHA.minusDays(20))));

        assertThatThrownBy(() -> service.crear(conTipo("PRIMER_PARCIAL")))
                .isInstanceOf(ConflictoExamenException.class)
                .hasMessageContaining("Este grupo ya tiene un primer parcial");
        verify(examenRepository, never()).save(any());
    }

    @Test
    void losParcialesElFinalYLaSegundaInstanciaVanEnOrden() {
        prepararCatalogo();
        prepararRegistro();
        // El segundo parcial ya está programado después de la fecha del nuevo «primero».
        when(examenRepository.vigentesDelParalelo(PARALELO))
                .thenReturn(List.of(deTipo(71, "SEGUNDO_PARCIAL", FECHA.minusDays(1))));
        assertThatThrownBy(() -> service.crear(conTipo("PRIMER_PARCIAL")))
                .isInstanceOf(ConflictoExamenException.class)
                .hasMessageContaining("El primer parcial tiene que ser antes del segundo parcial");

        // La segunda instancia es después del final.
        when(examenRepository.vigentesDelParalelo(PARALELO))
                .thenReturn(List.of(deTipo(72, "FINAL", FECHA.plusDays(2))));
        assertThatThrownBy(() -> service.crear(conTipo("SEGUNDA_INSTANCIA")))
                .isInstanceOf(ConflictoExamenException.class)
                .hasMessageContaining("La segunda instancia tiene que ser después del examen final");
        verify(examenRepository, never()).save(any());
    }

    @Test
    void elTercerParcialVaEntreElSegundoYElFinalYLaMesaVaAparte() {
        prepararCatalogo();
        prepararRespuesta();
        prepararRegistro();
        when(examenRepository.vigentesDelParalelo(PARALELO)).thenReturn(List.of(
                deTipo(73, "SEGUNDO_PARCIAL", FECHA.minusDays(10)),
                deTipo(74, "FINAL", FECHA.plusDays(10)),
                deTipo(75, "PRIMER_PARCIAL", FECHA.plusDays(30)))); // fuera de orden, pero la mesa no cuenta el orden

        assertThat(service.crear(conTipo("MESA")).tipo()).isEqualTo("MESA");
        when(examenRepository.vigentesDelParalelo(PARALELO)).thenReturn(List.of(
                deTipo(73, "SEGUNDO_PARCIAL", FECHA.minusDays(10)),
                deTipo(74, "FINAL", FECHA.plusDays(10))));
        assertThat(service.crear(conTipo("TERCER_PARCIAL")).tipo()).isEqualTo("TERCER_PARCIAL");
    }

    @Test
    void unTipoDesconocidoSeRechaza() {
        prepararCatalogo();
        prepararRegistro();
        assertThatThrownBy(() -> service.crear(conTipo("QUIZ")))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("no existe");
    }

    @Test
    void alEditarSinTipoSeConservaYAlCambiarloSeValida() {
        prepararCatalogo();
        prepararRespuesta();
        Examen actual = deTipo(76, "PRIMER_PARCIAL", FECHA);
        when(examenRepository.findById(any())).thenReturn(Optional.of(actual));
        when(examenRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(examenRepository.vigentesDelParalelo(PARALELO))
                .thenReturn(List.of(actual, deTipo(77, "FINAL", FECHA.plusDays(20))));

        assertThat(service.actualizar(76, PARALELO, actualizarRequest(LocalTime.of(9, 0), 90)).tipo())
                .isEqualTo("PRIMER_PARCIAL");
        assertThatThrownBy(() -> service.actualizar(76, PARALELO, actualizarConTipo("FINAL")))
                .isInstanceOf(ConflictoExamenException.class)
                .hasMessageContaining("Este grupo ya tiene un examen final");
    }

    @Test
    void aUnExamenFinalizadoSinTipoSeLePuedePonerElTipo() {
        prepararRespuesta();
        Examen viejo = deTipo(80, null, LocalDate.now().minusDays(10));
        when(examenRepository.findById(any())).thenReturn(Optional.of(viejo));
        when(examenRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(examenRepository.vigentesDelParalelo(PARALELO)).thenReturn(List.of(viejo));

        assertThat(service.cambiarTipo(80, PARALELO, "PRIMER_PARCIAL").tipo()).isEqualTo("PRIMER_PARCIAL");
        assertThat(viejo.getTipo()).isEqualTo("PRIMER_PARCIAL");
    }

    @Test
    void elTipoDeUnExamenViejoTambienRespetaLasReglasDelGrupo() {
        Examen viejo = deTipo(81, null, LocalDate.now().minusDays(10));
        when(examenRepository.findById(any())).thenReturn(Optional.of(viejo));
        when(examenRepository.vigentesDelParalelo(PARALELO))
                .thenReturn(List.of(viejo, deTipo(82, "PRIMER_PARCIAL", LocalDate.now().minusDays(20))));

        assertThatThrownBy(() -> service.cambiarTipo(81, PARALELO, "PRIMER_PARCIAL"))
                .isInstanceOf(ConflictoExamenException.class)
                .hasMessageContaining("Este grupo ya tiene un primer parcial");
        verify(examenRepository, never()).save(any());
    }

    @Test
    void aUnExamenCanceladoNoSeLeCambiaElTipo() {
        Examen cancelado = deTipo(83, null, LocalDate.now().minusDays(10));
        cancelado.setEstado("cancelado");
        when(examenRepository.findById(any())).thenReturn(Optional.of(cancelado));

        assertThatThrownBy(() -> service.cambiarTipo(83, PARALELO, "FINAL"))
                .hasMessageContaining("cancelado");
        verify(examenRepository, never()).save(any());
    }

    private static Examen deTipo(int idExamen, String tipo, LocalDate fecha) {
        Examen examen = examen(idExamen, OTRO_AMBIENTE, DOCENTE, LocalTime.of(9, 0), 90);
        examen.setFecha(fecha);
        examen.setTipo(tipo);
        return examen;
    }

    private static CrearExamenRequest conTipo(String tipo) {
        return new CrearExamenRequest("Cálculo I", "Ana Rojas", FECHA, LocalTime.of(9, 0), 90, AMBIENTE,
                List.of(), List.of(), MATERIA, DOCENTE, null, null, null, null, tipo);
    }

    private static ActualizarExamenRequest actualizarConTipo(String tipo) {
        return new ActualizarExamenRequest("Cálculo I", "Ana Rojas", FECHA, LocalTime.of(9, 0), 90, AMBIENTE,
                List.of(), List.of(), MATERIA, DOCENTE, List.of(), List.of(), null, null, null, tipo);
    }

    private static CrearExamenRequest crearConAulas(List<Integer> adicionales) {
        // Con aulas adicionales hace falta personal de control: uno por cada una.
        List<Integer> personal = java.util.stream.IntStream.range(0, adicionales.size()).mapToObj(i -> 900 + i).toList();
        return new CrearExamenRequest("Cálculo I", "Ana Rojas", FECHA, LocalTime.of(9, 0), 90, AMBIENTE,
                List.of(), List.of(), MATERIA, DOCENTE, adicionales, null, null, personal);
    }

    private static Ambiente conAforo(Ambiente ambiente, int capacidad) {
        ambiente.setCapacidad(capacidad);
        return ambiente;
    }

    /** Lo que se consulta al validar: ambiente (bloqueado), asignatura y docente. */
    private void prepararCatalogo() {
        when(ambienteRepository.bloquear(AMBIENTE)).thenReturn(Optional.of(ambiente(AMBIENTE)));
        when(materiaRepository.findById(MATERIA)).thenReturn(Optional.of(materia()));
        when(docenteRepository.findById(DOCENTE)).thenReturn(Optional.of(docente()));
    }

    /** Lo que se consulta al armar la respuesta. */
    private void prepararRespuesta() {
        when(materiaRepository.findAllById(any())).thenReturn(List.of(materia()));
        when(docenteRepository.findAllConUsuario(any())).thenReturn(List.of(docente()));
        when(ambienteRepository.findAllById(any())).thenReturn(List.of(ambiente(AMBIENTE)));
    }

    private static Materia materia() {
        Materia materia = new Materia();
        materia.setId(MATERIA);
        materia.setNombre("Cálculo I");
        materia.setSigla("MAT-101");
        return materia;
    }

    private static Docente docente() {
        Usuario usuario = new Usuario();
        usuario.setNombre("Ana");
        usuario.setApellidos("Rojas");
        Docente docente = new Docente();
        docente.setIdUsuario(DOCENTE);
        docente.setUsuario(usuario);
        return docente;
    }

    private void prepararParalelo() {
        ParaleloId pid = new ParaleloId();
        pid.setIdParalelo(PARALELO);
        pid.setIdMateria(MATERIA);
        pid.setIdDocente(DOCENTE);
        Paralelo paralelo = new Paralelo();
        paralelo.setId(pid);
        when(paraleloRepository.deMateriaYDocente(MATERIA, DOCENTE)).thenReturn(java.util.List.of(paralelo));
        Query secuencia = mock(Query.class);
        when(secuencia.getSingleResult()).thenReturn(50L);
        when(entityManager.createNativeQuery(anyString())).thenReturn(secuencia);
    }

    private void prepararRegistro() {
        ParaleloId pid = new ParaleloId();
        pid.setIdParalelo(PARALELO);
        pid.setIdMateria(MATERIA);
        pid.setIdDocente(DOCENTE);
        Paralelo paralelo = new Paralelo();
        paralelo.setId(pid);
        when(paraleloRepository.deMateriaYDocente(MATERIA, DOCENTE)).thenReturn(java.util.List.of(paralelo));
        Query secuencia = mock(Query.class);
        when(secuencia.getSingleResult()).thenReturn(50L);
        // Lenient: este stub solo se usa cuando se debe crear un paralelo nuevo (orElseGet); en los tests
        // donde el grupo ya existe no se invoca y Mockito strict lo marca como innecesario.
        org.mockito.Mockito.lenient().when(entityManager.createNativeQuery(anyString())).thenReturn(secuencia);
        org.mockito.Mockito.lenient().when(examenRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
    }

    private static Ambiente ambiente(int id) {
        Ambiente ambiente = new Ambiente();
        ambiente.setId(id);
        ambiente.setNombre("691A");
        ambiente.setUbicacion("FCyT UMSS");
        return ambiente;
    }

    private static Examen examen(int idExamen, int idAmbiente, int idDocente, LocalTime inicio, int duracion) {
        ExamenId id = new ExamenId();
        id.setIdExamen(idExamen);
        id.setIdParalelo(PARALELO);
        Examen examen = new Examen();
        examen.setId(id);
        examen.setIdMateria(MATERIA);
        examen.setIdDocente(idDocente);
        examen.setIdAmbiente(idAmbiente);
        examen.setFecha(FECHA);
        examen.setHoraInicio(inicio);
        examen.setDuracionMinutos(duracion);
        examen.setEstado("programado");
        return examen;
    }

    private static CrearExamenRequest crearRequest(int idAmbiente, LocalTime inicio, int duracion) {
        return new CrearExamenRequest("Cálculo I", "Ana Rojas", FECHA, inicio, duracion, idAmbiente,
                List.of(), List.of(), MATERIA, DOCENTE);
    }

    private static ActualizarExamenRequest actualizarRequest(LocalTime inicio, int duracion) {
        return new ActualizarExamenRequest("Cálculo I", "Ana Rojas", FECHA, inicio, duracion, AMBIENTE,
                List.of(), List.of(), MATERIA, DOCENTE, List.of(), List.of());
    }
}
