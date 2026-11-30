package com.nexacore.examenes;

import com.nexacore.examenes.models.Usuario;
import com.nexacore.examenes.repositories.EstudianteRepository;
import com.nexacore.examenes.repositories.UsuarioRepository;
import com.nexacore.examenes.services.EstudianteAlcanceService;
import com.nexacore.examenes.services.ExamenAccesoService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** El DOCENTE ve a los estudiantes de sus paralelos y exámenes (para asociar en su examen, a todos); el CONTROL, a los de sus exámenes. */
class EstudianteAlcanceServiceTests {

    private final EstudianteRepository estudiantes = mock(EstudianteRepository.class);
    private final UsuarioRepository usuarios = mock(UsuarioRepository.class);
    private final ExamenAccesoService examenes = mock(ExamenAccesoService.class);
    private final EstudianteAlcanceService alcance = new EstudianteAlcanceService(estudiantes, usuarios, examenes);

    @AfterEach
    void limpiar() {
        SecurityContextHolder.clearContext();
    }

    private Authentication sesion(String email, String rol) {
        Authentication auth = new UsernamePasswordAuthenticationToken(email, null, List.of(new SimpleGrantedAuthority("ROLE_" + rol)));
        SecurityContextHolder.getContext().setAuthentication(auth);
        return auth;
    }

    private void usuario(String email, int id) {
        Usuario u = new Usuario();
        u.setId(id);
        when(usuarios.findByEmail(email)).thenReturn(Optional.of(u));
    }

    @Test
    void elAdminVeATodos() {
        Authentication admin = sesion("admin@umss.edu", "ADMIN");
        assertThat(alcance.docenteParaFiltrar(null, admin)).isNull();
        assertThat(alcance.controlParaFiltrar(admin)).isNull();
        assertThat(alcance.puedeVer(5, admin)).isTrue();
        assertThat(alcance.puedeVerFicha(5, admin)).isTrue();
        verify(estudiantes, never()).esDelDocente(any(), any());
        verify(estudiantes, never()).esDelControl(any(), any());
    }

    @Test
    void elControlSoloVeEnLaListaYLaFichaALosDeSusExamenesPeroLaFotoDeCualquiera() {
        usuario("control@umss.edu", 9);
        Authentication control = sesion("control@umss.edu", "CONTROL");
        when(estudiantes.esDelControl(5, 9)).thenReturn(true);
        when(estudiantes.esDelControl(6, 9)).thenReturn(false);

        assertThat(alcance.controlParaFiltrar(control)).isEqualTo(9);
        assertThat(alcance.docenteParaFiltrar(null, control)).isNull();
        assertThat(alcance.puedeVerFicha(5, control)).isTrue();
        assertThat(alcance.puedeVerFicha(6, control)).isFalse();
        // En la puerta identifica también a quien se presenta a un examen que no le corresponde.
        assertThat(alcance.puedeVer(6, control)).isTrue();
    }

    @Test
    void elDocenteNoSeFiltraComoControl() {
        usuario("ana@umss.edu", 7);
        Authentication docente = sesion("ana@umss.edu", "DOCENTE");
        when(estudiantes.esDelDocente(5, 7)).thenReturn(true);
        assertThat(alcance.controlParaFiltrar(docente)).isNull();
        assertThat(alcance.puedeVerFicha(5, docente)).isTrue();
        verify(estudiantes, never()).esDelControl(any(), any());
    }

    @Test
    void elDocenteSoloVeASusEstudiantes() {
        usuario("ana@umss.edu", 7);
        Authentication docente = sesion("ana@umss.edu", "DOCENTE");
        when(estudiantes.esDelDocente(5, 7)).thenReturn(true);
        when(estudiantes.esDelDocente(6, 7)).thenReturn(false);

        assertThat(alcance.docenteParaFiltrar(null, docente)).isEqualTo(7);
        assertThat(alcance.puedeVer(5, docente)).isTrue();
        assertThat(alcance.puedeVer(6, docente)).isFalse();
    }

    @Test
    void elDocenteRegeneraElQrSoloDeSusEstudiantesYElAdminDeCualquiera() {
        usuario("ana@umss.edu", 7);
        Authentication docente = sesion("ana@umss.edu", "DOCENTE");
        when(estudiantes.esDelDocente(5, 7)).thenReturn(true);
        when(estudiantes.esDelDocente(6, 7)).thenReturn(false);
        assertThat(alcance.puedeRegenerarQr(5, docente)).isTrue();
        assertThat(alcance.puedeRegenerarQr(6, docente)).isFalse();

        assertThat(alcance.puedeRegenerarQr(6, sesion("admin@umss.edu", "ADMIN"))).isTrue();
        assertThat(alcance.puedeRegenerarQr(6, sesion("control@umss.edu", "CONTROL"))).isFalse();
    }

    @Test
    void paraAsociarEnSuExamenElDocenteBuscaEntreTodos() {
        Authentication docente = sesion("ana@umss.edu", "DOCENTE");
        when(examenes.puedeGestionarHabilitacion(3, docente)).thenReturn(true);
        when(examenes.puedeGestionarHabilitacion(4, docente)).thenReturn(false);

        assertThat(alcance.docenteParaFiltrar(3, docente)).isNull();
        assertThatThrownBy(() -> alcance.docenteParaFiltrar(4, docente)).isInstanceOf(AccessDeniedException.class);
    }
}
