package com.nexacore.examenes;

import com.nexacore.examenes.models.AsistenciaExamen;
import com.nexacore.examenes.models.Estudiante;
import com.nexacore.examenes.models.Notificacion;
import com.nexacore.examenes.models.ReporteQrDuplicado;
import com.nexacore.examenes.models.ReporteQrDuplicado.MetodoIdentificacion;
import com.nexacore.examenes.models.Usuario;
import com.nexacore.examenes.repositories.*;
import com.nexacore.examenes.services.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.web.MockMultipartFile;
import java.time.LocalDateTime;
import java.util.Optional;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ReporteQrSisTests {
    @ParameterizedTest
    @CsvSource({
            "QR, QR_VENCIDO, QR vencido",
            "CI, IDENTIFICACION_DUPLICADA, Identificación duplicada por CI",
            "CODIGO_SIS, IDENTIFICACION_DUPLICADA, Identificación duplicada por código SIS"
    })
    void guardaElMetodoYNotificaParaElExamen(MetodoIdentificacion metodo, String tipoAviso, String titulo) {
        var repository = mock(ReporteQrDuplicadoRepository.class);
        var asistencias = mock(AsistenciaExamenRepository.class);
        var usuarios = mock(UsuarioRepository.class);
        var notificaciones = mock(NotificacionService.class);
        var registros = mock(RegistroControlIngresoRepository.class);
        var titular = new Estudiante();
        titular.setCodigoSis("202401234");
        titular.setNombre("Luis");
        titular.setApellidos("Prueba");
        var asistencia = new AsistenciaExamen();
        asistencia.setEstudiante(titular);
        when(asistencias.buscarContexto(10, 7)).thenReturn(Optional.of(asistencia));
        var control = new Usuario();
        control.setId(4);
        when(usuarios.findByEmail("control@umss.edu")).thenReturn(Optional.of(control));
        when(repository.save(any(ReporteQrDuplicado.class))).thenAnswer(invocation -> {
            ReporteQrDuplicado reporte = invocation.getArgument(0);
            reporte.setId(42);
            return reporte;
        });
        var service = new ReporteQrDuplicadoService(repository, asistencias, usuarios, mock(EstudianteRepository.class),
                notificaciones, mock(SesionExamenService.class), registros);
        var foto = new MockMultipartFile("foto", "evidencia.png", "image/png",
                java.util.Base64.getDecoder().decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMB/6XHF6sAAAAASUVORK5CYII="));

        boolean vencido = metodo == MetodoIdentificacion.QR;
        String sisIncorrecto = vencido ? "202401235" : null;
        assertThrows(com.nexacore.examenes.exceptions.ControlIngresoException.class,
                () -> service.registrar(7, 10, "Ana Prueba", null, false, null,
                        "Documento revisado por control", "2026-12-09T10:00:00-04:00", foto, "control@umss.edu", sisIncorrecto, metodo));
        verifyNoInteractions(repository, notificaciones);

        LocalDateTime ingresoPrevio = vencido ? null : LocalDateTime.of(2026, 12, 9, 9, 50);
        asistencia.setFechaHoraIngreso(ingresoPrevio);
        var original = new com.nexacore.examenes.models.RegistroControlIngreso();
        var idOriginal = new com.nexacore.examenes.models.RegistroControlIngresoId();
        idOriginal.setIdControl(99);
        original.setId(idOriginal);
        original.setFechaHora(ingresoPrevio);
        original.setResultadoAutorizacion("AUTORIZADO");
        original.setTipoIngreso("MANUAL");
        original.setIdUsuarioControl(4);
        when(registros.findByIdIdEstudianteAndIdIdExamenOrderByFechaHoraDesc(10, 7)).thenReturn(java.util.List.of(original));
        control.setNombre("Ana");
        control.setApellidos("Control");
        when(usuarios.findById(4)).thenReturn(Optional.of(control));
        assertEquals(42, service.registrar(7, 10, "Ana Prueba", null, false, null,
                "Documento revisado por control", "2026-12-09T10:00:00-04:00", vencido ? foto : null, "control@umss.edu",
                vencido ? "202401234" : null, metodo, ReporteQrDuplicado.IdentidadPresente.TITULAR));
        verify(repository).save(argThat(reporte -> reporte.getMetodoIdentificacion() == metodo
                && reporte.isQrVencido() == vencido && reporte.getIdEstudianteQr() == 10
                && reporte.getIdentidadPresente() == ReporteQrDuplicado.IdentidadPresente.TITULAR
                && (vencido ? reporte.getFotoContenido() != null && reporte.getIdControlOriginal() == null
                : reporte.getFotoContenido() == null && Integer.valueOf(99).equals(reporte.getIdControlOriginal())
                        && ingresoPrevio.equals(reporte.getHoraIngresoOriginal()) && "MANUAL".equals(reporte.getTipoIngresoOriginal())
                        && "Ana Control".equals(reporte.getAutorIngresoOriginal()))));
        verify(notificaciones).publicar(eq(tipoAviso), eq(titulo + ": Luis Prueba"), anyString(),
                eq(7), eq(10), eq("/dashboard/control/7/informacion"), eq("control@umss.edu"));
        assertEquals(ingresoPrevio, asistencia.getFechaHoraIngreso());
    }

    @ParameterizedTest
    @ValueSource(strings = {"777777777", "000000000", "123456789", "121212121"})
    void sisFicticioNoGuardaReporte(String sis) {
        var repository = mock(ReporteQrDuplicadoRepository.class);
        var asistencias = mock(AsistenciaExamenRepository.class);
        var asistencia = new AsistenciaExamen();
        asistencia.setFechaHoraIngreso(LocalDateTime.now());
        when(asistencias.buscarContexto(10, 7)).thenReturn(Optional.of(asistencia));
        var service = new ReporteQrDuplicadoService(repository, asistencias, mock(UsuarioRepository.class),
                mock(EstudianteRepository.class), mock(NotificacionService.class), mock(SesionExamenService.class),
                mock(RegistroControlIngresoRepository.class));
        assertThrows(IllegalArgumentException.class, () -> service.registrar(7, 10, "Ana Prueba", "74839201", true,
                sis, "Documento revisado por control", "2026-10-29T10:00:00-04:00", null, "control@umss.edu"));
        verifyNoInteractions(repository);
    }
    @ParameterizedTest
    @ValueSource(strings = {"Al", "Ana Ana Ana Ana Ana Ana Ana Ana Ana Ana Ana Ana Ana Ana Ana Ana Ana Ana Ana Ana"})
    void bug10RechazaNombresFueraDelLimiteSinGuardar(String nombres) {
        var repository = mock(ReporteQrDuplicadoRepository.class);
        var asistencias = mock(AsistenciaExamenRepository.class);
        var asistencia = new AsistenciaExamen();
        asistencia.setFechaHoraIngreso(LocalDateTime.now());
        when(asistencias.buscarContexto(10, 7)).thenReturn(Optional.of(asistencia));
        var service = new ReporteQrDuplicadoService(repository, asistencias, mock(UsuarioRepository.class),
                mock(EstudianteRepository.class), mock(NotificacionService.class), mock(SesionExamenService.class),
                mock(RegistroControlIngresoRepository.class));
        var error = assertThrows(com.nexacore.examenes.exceptions.ControlIngresoException.class,
                () -> service.registrar(7, 10, nombres, "74839201", true, null,
                        "Documento revisado por control", "2026-10-31T10:00:00-04:00", null, "control@umss.edu"));
        assertTrue(error.getMessage().contains("entre 3 y 75"));
        verifyNoInteractions(repository);
    }
}
