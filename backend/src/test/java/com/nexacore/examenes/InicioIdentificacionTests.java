package com.nexacore.examenes;

import com.nexacore.examenes.models.ReporteQrDuplicado;
import com.nexacore.examenes.repositories.ReporteQrDuplicadoRepository;
import com.nexacore.examenes.repositories.AsistenciaExamenRepository;
import com.nexacore.examenes.services.InicioAdminService;
import com.nexacore.examenes.services.InicioControlService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;
import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class InicioIdentificacionTests {
    @Autowired ReporteQrDuplicadoRepository reportes;
    @Autowired AsistenciaExamenRepository asistencias;
    @Autowired InicioAdminService admin;
    @Autowired InicioControlService control;

    @Test
    void losPanelesDistinguenCiSisQrYVencimientoSinDuplicarTotales() {
        var ahora = asistencias.obtenerFechaHoraServidor();
        for (int i = 0; i < 4; i++) {
            var reporte = new ReporteQrDuplicado();
            reporte.setIdExamen(20); reporte.setIdEstudianteQr(10); reporte.setIdUsuarioControl(-1);
            reporte.setNombresPresentado("Ana Pérez"); reporte.setDetalle("Prueba de identificación");
            reporte.setFechaHoraServidor(ahora); reporte.setFechaHoraDispositivo(ahora);
            reporte.setMetodoIdentificacion(i == 0 ? ReporteQrDuplicado.MetodoIdentificacion.CI
                    : i == 1 ? ReporteQrDuplicado.MetodoIdentificacion.CODIGO_SIS : ReporteQrDuplicado.MetodoIdentificacion.QR);
            reporte.setQrVencido(i == 3);
            reportes.save(reporte);
        }
        reportes.flush();
        var resumen = control.misRegistros();
        assertThat(resumen.qrDuplicados()).isEqualTo(4);
        assertThat(resumen.recientes()).extracting(r -> r.tipo()).containsExactlyInAnyOrder("CI_DUPLICADO", "CODIGO_SIS_DUPLICADO", "QR_DUPLICADO", "QR_VENCIDO");
        var motivos = admin.resumen().motivos();
        assertThat(motivos).extracting(m -> m.tipo()).contains("CI_DUPLICADO", "CODIGO_SIS_DUPLICADO", "QR_DUPLICADO", "QR_VENCIDO");
        assertThat(motivos).filteredOn(m -> m.tipo().endsWith("DUPLICADO") || m.tipo().equals("QR_VENCIDO"))
                .allSatisfy(m -> assertThat(m.cantidad()).isEqualTo(1));
    }
}
