package com.nexacore.examenes;

import com.nexacore.examenes.services.AuditoriaService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** La vista previa de un reporte no es una descarga: el historial la registra solo al descargar el archivo. */
@SpringBootTest
@ActiveProfiles("test")
@AutoConfigureMockMvc
class ExportacionVistaPreviaTests {

    @Autowired MockMvc mockMvc;
    @MockitoBean AuditoriaService auditoria;

    private static final String REPORTE = """
            {"titulo":"Expulsiones","filtros":[],"columnas":["Estudiante"],"filas":[["Ana"]]}
            """;
    private static final String GRUPO = """
            {"titulo":"Incidencias","filtros":[],"secciones":[{"titulo":"Expulsiones","filtros":[],"columnas":["Estudiante"],"filas":[["Ana"]]}]}
            """;

    @Test
    void laVistaPreviaNoQuedaEnElHistorialYLaDescargaSi() throws Exception {
        mockMvc.perform(post("/reportes/exportar.pdf").param("vistaPrevia", "true").with(user("a@umss.edu").roles("ADMIN")).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(REPORTE)).andExpect(status().isOk());
        mockMvc.perform(post("/reportes/exportar-grupo.xlsx").param("vistaPrevia", "true").with(user("a@umss.edu").roles("ADMIN")).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(GRUPO)).andExpect(status().isOk());
        verify(auditoria, never()).registrar(eq("REPORTE_EXPORTADO"), any());

        mockMvc.perform(post("/reportes/exportar.pdf").with(user("a@umss.edu").roles("ADMIN")).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(REPORTE)).andExpect(status().isOk());
        mockMvc.perform(post("/reportes/exportar-grupo.xlsx").with(user("a@umss.edu").roles("ADMIN")).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(GRUPO)).andExpect(status().isOk());
        verify(auditoria, times(2)).registrar(eq("REPORTE_EXPORTADO"), any());
    }
}
