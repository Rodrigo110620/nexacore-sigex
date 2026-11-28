package com.nexacore.examenes.dto;

/** Un reporte de QR duplicado sin revisar, con su examen, para «Incidencias por revisar» del inicio. */
public record ReporteQrPendienteResponse(Integer idExamen, String examen, ReporteQrDuplicadoResponse reporte) {}
