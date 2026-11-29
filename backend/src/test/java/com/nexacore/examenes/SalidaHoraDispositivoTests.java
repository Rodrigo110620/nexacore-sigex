package com.nexacore.examenes;

import com.nexacore.examenes.exceptions.ControlIngresoException;
import com.nexacore.examenes.services.SalidaExamenService;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** Salida marcada sin conexión que llega después: se guarda la hora del dispositivo, acotada al ingreso y a ahora. */
class SalidaHoraDispositivoTests {
    private static final LocalDateTime INGRESO = LocalDateTime.parse("2026-11-28T09:05:00");
    private static final LocalDateTime SERVIDOR = LocalDateTime.parse("2026-11-28T12:00:00");

    @Test
    void sinHoraDelDispositivoEsLaDelServidor() {
        assertEquals(SERVIDOR, SalidaExamenService.momentoDeLaSalida(null, INGRESO, SERVIDOR));
        assertEquals(SERVIDOR, SalidaExamenService.momentoDeLaSalida(" ", INGRESO, SERVIDOR));
    }

    @Test
    void conHoraDelDispositivoSeGuardaEsaHora() {
        assertEquals(LocalDateTime.parse("2026-11-28T10:30:00"),
                SalidaExamenService.momentoDeLaSalida("2026-11-28T10:30:00-04:00", INGRESO, SERVIDOR));
    }

    @Test
    void nuncaAntesDelIngresoNiDespuesDeAhora() {
        assertEquals(INGRESO, SalidaExamenService.momentoDeLaSalida("2026-11-28T09:00:00-04:00", INGRESO, SERVIDOR));
        assertEquals(SERVIDOR, SalidaExamenService.momentoDeLaSalida("2026-11-28T13:00:00-04:00", INGRESO, SERVIDOR));
    }

    @Test
    void unaHoraInvalidaOMuyAntiguaSeRechaza() {
        assertThrows(ControlIngresoException.class, () -> SalidaExamenService.momentoDeLaSalida("ayer", INGRESO, SERVIDOR));
        assertThrows(ControlIngresoException.class,
                () -> SalidaExamenService.momentoDeLaSalida("2026-11-26T10:00:00-04:00", INGRESO, SERVIDOR));
    }
}
