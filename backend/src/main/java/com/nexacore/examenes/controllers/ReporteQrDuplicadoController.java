package com.nexacore.examenes.controllers;

import com.nexacore.examenes.services.ReporteQrDuplicadoService;
import com.nexacore.examenes.services.QrEstudianteService;
import com.nexacore.examenes.models.ReporteQrDuplicado.MetodoIdentificacion;
import com.nexacore.examenes.models.ReporteQrDuplicado.IdentidadPresente;
import com.nexacore.examenes.dto.ReporteQrDuplicadoResponse.IngresoOriginal;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/reportes-qr-duplicado")
public class ReporteQrDuplicadoController {

    /** Cada operación queda en el historial de operaciones (Configuración). */
    @org.springframework.beans.factory.annotation.Autowired
    private com.nexacore.examenes.services.AuditoriaService auditoria;
    private final ReporteQrDuplicadoService service;
    private final QrEstudianteService qrEstudianteService;
    public ReporteQrDuplicadoController(ReporteQrDuplicadoService service, QrEstudianteService qrEstudianteService) {
        this.service = service;
        this.qrEstudianteService = qrEstudianteService;
    }
    @PreAuthorize("@examenAccesoService.puedeControlar(#idExamen, authentication)")
    @PostMapping(consumes = "multipart/form-data")
    public ResponseEntity<Integer> registrar(@RequestParam Integer idExamen, @RequestParam Integer idEstudianteQr,
            @RequestParam String nombresPresentado, @RequestParam(required = false) String ciPresentado,
            @RequestParam(defaultValue = "true") boolean presentoCarnet,
            @RequestParam(required = false) String codigoSisPresentado, @RequestParam String detalle,
            @RequestParam String fechaHoraDispositivo, @RequestParam(value = "foto", required = false) MultipartFile foto,
            @RequestParam(required = false) String qrVencido,
            @RequestParam(defaultValue = "NO_SE_SABE") IdentidadPresente identidadPresente,
            @RequestParam(defaultValue = "QR") MetodoIdentificacion metodoIdentificacion, Authentication authentication) {
        String sisQrVencido = qrVencido == null ? null : qrEstudianteService.validarParaReporteDeVencimiento(qrVencido);
        Integer id = service.registrar(idExamen, idEstudianteQr, nombresPresentado,
                ciPresentado, presentoCarnet, codigoSisPresentado, detalle, fechaHoraDispositivo, foto,
                authentication.getName(), sisQrVencido, metodoIdentificacion, identidadPresente);
        auditoria.registrar("QR_DUPLICADO_REPORTADO", com.nexacore.examenes.services.AuditoriaService.datos("idExamen", idExamen, "idEstudiante", idEstudianteQr,
                "presentado", nombresPresentado, "motivo", detalle, "qrVencido", sisQrVencido != null,
                "metodoIdentificacion", metodoIdentificacion.name()));
        return ResponseEntity.status(HttpStatus.CREATED).body(id);
    }

    @PreAuthorize("@examenAccesoService.puedeControlar(#idExamen, authentication)")
    @GetMapping("/examen/{idExamen}/estudiante/{idEstudiante}/ingreso-original")
    public ResponseEntity<IngresoOriginal> ingresoOriginal(@PathVariable Integer idExamen, @PathVariable Integer idEstudiante) {
        var ingreso = service.consultarIngresoOriginal(idExamen, idEstudiante);
        return ingreso == null ? ResponseEntity.noContent().build() : ResponseEntity.ok(ingreso);
    }
    @PreAuthorize("@examenAccesoService.puedeVerControl(#idExamen, authentication)")
    @GetMapping("/examen/{idExamen}")
    public ResponseEntity<java.util.List<com.nexacore.examenes.dto.ReporteQrDuplicadoResponse>> listar(@PathVariable Integer idExamen) {
        return ResponseEntity.ok(service.listar(idExamen));
    }
    /** «QR duplicados reportados» del inicio: los que faltan revisar, de todos los exámenes. */
    @PreAuthorize("@permisos.tiene(authentication, 'REPORTES_VER')")
    @GetMapping("/pendientes")
    public ResponseEntity<java.util.List<com.nexacore.examenes.dto.ReporteQrPendienteResponse>> pendientes() {
        return ResponseEntity.ok(service.pendientes());
    }

    @PreAuthorize("@permisos.tiene(authentication, 'REPORTES_VER')")
    @PostMapping("/{idReporte}/revisado")
    public ResponseEntity<Void> marcarRevisado(@PathVariable Integer idReporte, Authentication authentication) {
        var reporte = service.marcarRevisado(idReporte, authentication.getName());
        auditoria.registrar("QR_DUPLICADO_REVISADO", com.nexacore.examenes.services.AuditoriaService.datos("idExamen", reporte.getIdExamen(),
                "idEstudiante", reporte.getIdEstudianteQr(), "presentado", reporte.getNombresPresentado(),
                "metodoIdentificacion", reporte.getMetodoIdentificacion().name(), "qrVencido", reporte.isQrVencido()));
        return ResponseEntity.noContent().build();
    }

    @PreAuthorize("@examenAccesoService.puedeVerControl(#idExamen, authentication)")
    @GetMapping("/examen/{idExamen}/{idReporte}/foto")
    public ResponseEntity<byte[]> foto(@PathVariable Integer idExamen, @PathVariable Integer idReporte) {
        var reporte = service.obtener(idExamen, idReporte);
        if (reporte.getFotoContenido() == null) return ResponseEntity.noContent().build();
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(reporte.getFotoTipoContenido()))
                .header("X-Content-Type-Options", "nosniff").body(reporte.getFotoContenido());
    }
}
