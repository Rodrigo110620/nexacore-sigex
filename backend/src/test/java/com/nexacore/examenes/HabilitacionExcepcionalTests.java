package com.nexacore.examenes;

import com.nexacore.examenes.exceptions.ControlIngresoException;
import com.nexacore.examenes.models.AsistenciaExamen;
import com.nexacore.examenes.models.Examen;
import com.nexacore.examenes.models.ExcepcionNoHabilitado;
import com.nexacore.examenes.repositories.*;
import com.nexacore.examenes.services.*;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class HabilitacionExcepcionalTests {
    @Test
    void apruebaDuranteElExamenUnaSolaVezYDejaElIngresoParaControl() {
        var excepciones = mock(ExcepcionNoHabilitadoRepository.class);
        var asistencias = mock(AsistenciaExamenRepository.class);
        var notificaciones = mock(NotificacionService.class);
        var auditoria = mock(AuditoriaService.class);
        var sesiones = mock(SesionExamenService.class);
        var servicio = new ExcepcionService(excepciones, mock(EstudianteRepository.class), mock(UsuarioRepository.class),
                mock(IntentoIngresoRepository.class), mock(ExamenRepository.class), notificaciones, mock(AmbienteRepository.class),
                sesiones, asistencias, auditoria);
        var ahora = LocalDateTime.of(2026, 12, 9, 10, 15);
        var solicitud = new ExcepcionNoHabilitado();
        solicitud.setIdEstudiante(10);
        solicitud.setFechaHora(ahora.minusMinutes(5));
        solicitud.setAccionTomada(ExcepcionNoHabilitado.SOLICITUD_HABILITACION);
        when(excepciones.findByIdAndIdExamen(1, 20)).thenReturn(Optional.of(solicitud));
        var examen = new Examen();
        examen.setFecha(ahora.toLocalDate());
        examen.setHoraInicio(ahora.minusMinutes(15).toLocalTime());
        examen.setDuracionMinutos(60);
        var asistencia = new AsistenciaExamen();
        asistencia.setExamen(examen);
        asistencia.setIdParalelo(5);
        asistencia.setHabilitado(false);
        asistencia.setMotivoInhabilitacion("Observado");
        when(asistencias.buscarParaAutorizar(10, 20)).thenReturn(Optional.of(asistencia));
        when(asistencias.obtenerFechaHoraServidor()).thenReturn(ahora.plusHours(1), ahora);

        assertThrows(ControlIngresoException.class, () -> servicio.habilitarPorExcepcion(20, 1));
        assertFalse(asistencia.getHabilitado());
        assertNull(solicitud.getHabilitadaEn());
        verifyNoInteractions(notificaciones);

        servicio.habilitarPorExcepcion(20, 1);
        servicio.habilitarPorExcepcion(20, 1);
        assertTrue(asistencia.getHabilitado());
        assertNull(asistencia.getMotivoInhabilitacion());
        assertNull(asistencia.getFechaHoraIngreso());
        assertEquals(ahora, solicitud.getHabilitadaEn());
        verify(notificaciones).emitirCambio(NotificacionService.CAMBIO_HABILITACION, 20, 10);
    }
}
