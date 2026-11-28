package com.nexacore.examenes;

import com.nexacore.examenes.models.ReporteQrDuplicado;
import com.nexacore.examenes.repositories.ReporteQrDuplicadoRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.time.LocalDateTime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** «QR duplicados reportados» del inicio del ADMIN: se listan los pendientes y se dan por revisados (V68). */
@SpringBootTest
@ActiveProfiles("test")
@AutoConfigureMockMvc
class ReporteQrRevisionTests {

    @Autowired MockMvc mockMvc;
    @Autowired ReporteQrDuplicadoRepository repository;

    @AfterEach
    void limpiar() { repository.deleteAll(); }

    private ReporteQrDuplicado reporte(String estado) {
        ReporteQrDuplicado r = new ReporteQrDuplicado();
        r.setIdExamen(20); r.setIdEstudianteQr(10); r.setIdUsuarioControl(1);
        r.setNombresPresentado("Otra Persona"); r.setDetalle("El QR era de otro estudiante");
        r.setFotoContenido(new byte[]{1}); r.setFotoTipoContenido("image/jpeg");
        r.setFechaHoraDispositivo(LocalDateTime.now()); r.setFechaHoraServidor(LocalDateTime.now());
        r.setEstado(estado);
        return repository.save(r);
    }

    @Test
    void elAdminVeLosPendientesYAlRevisarlosDejanDeContar() throws Exception {
        ReporteQrDuplicado pendiente = reporte("PENDIENTE");
        reporte("PRUEBA");
        mockMvc.perform(get("/reportes-qr-duplicado/pendientes").with(user("a@umss.edu").roles("ADMIN")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].idExamen").value(20))
                .andExpect(jsonPath("$[0].reporte.idReporte").value(pendiente.getId()));

        mockMvc.perform(post("/reportes-qr-duplicado/" + pendiente.getId() + "/revisado").with(user("a@umss.edu").roles("ADMIN")).with(csrf()))
                .andExpect(status().isNoContent());
        // Repetirlo no falla ni cambia nada.
        mockMvc.perform(post("/reportes-qr-duplicado/" + pendiente.getId() + "/revisado").with(user("a@umss.edu").roles("ADMIN")).with(csrf()))
                .andExpect(status().isNoContent());

        ReporteQrDuplicado revisado = repository.findById(pendiente.getId()).orElseThrow();
        assertThat(revisado.getEstado()).isEqualTo("REVISADO");
        assertThat(revisado.getRevisadoEn()).isNotNull();
        mockMvc.perform(get("/reportes-qr-duplicado/pendientes").with(user("a@umss.edu").roles("ADMIN")))
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void elControlNoLosVeNiLosRevisaYUnReporteQueNoExisteDa404() throws Exception {
        ReporteQrDuplicado pendiente = reporte("PENDIENTE");
        mockMvc.perform(get("/reportes-qr-duplicado/pendientes").with(user("c@umss.edu").roles("CONTROL")))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/reportes-qr-duplicado/" + pendiente.getId() + "/revisado").with(user("c@umss.edu").roles("CONTROL")).with(csrf()))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/reportes-qr-duplicado/999999/revisado").with(user("a@umss.edu").roles("ADMIN")).with(csrf()))
                .andExpect(status().isNotFound());
        assertThat(repository.findById(pendiente.getId()).orElseThrow().getEstado()).isEqualTo("PENDIENTE");
    }
}
