package com.nexacore.examenes.dto;

import com.nexacore.examenes.models.ReporteQrDuplicado.MetodoIdentificacion;
import com.nexacore.examenes.models.ReporteQrDuplicado.IdentidadPresente;
import java.time.LocalDateTime;

/** Resumen privado de una incidencia de QR para el informe del examen. */
public record ReporteQrDuplicadoResponse(
        Integer idReporte, String estudianteQr, String codigoSisQr,
        String nombresPresentado, String ciPresentado, boolean presentoCarnet, String codigoSisPresentado,
        String detalle, String personalControl, String estado, LocalDateTime fechaHora, boolean qrVencido,
        MetodoIdentificacion metodoIdentificacion, Integer idEstudianteQr, IdentidadPresente identidadPresente,
        boolean tieneFoto, IngresoOriginal ingresoOriginal) {
    public record IngresoOriginal(Integer idRegistro, LocalDateTime fechaHora, String tipoIngreso, String registradoPor) {}
}
