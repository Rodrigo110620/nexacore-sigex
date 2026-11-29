package com.nexacore.examenes;

import com.nexacore.examenes.dto.RegisterUserRequest;
import com.nexacore.examenes.dto.RegisterUserResponse;
import com.nexacore.examenes.exceptions.CiDuplicadoException;
import com.nexacore.examenes.exceptions.CorreoNoEnviadoException;
import com.nexacore.examenes.exceptions.EmailDuplicadoException;
import com.nexacore.examenes.models.Rol;
import com.nexacore.examenes.repositories.RolRepository;
import com.nexacore.examenes.repositories.UsuarioRepository;
import com.nexacore.examenes.repositories.UsuarioRolRepository;
import com.nexacore.examenes.services.EmailService;
import com.nexacore.examenes.services.UsuarioService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.ActiveProfiles;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

/**
 * Alta de usuarios: correo en minúsculas, CI duplicado con mensaje propio y
 * reversión del registro si no sale el correo con la clave temporal.
 * Sin @Transactional en la clase para probar el rollback real de registrar().
 */
@SpringBootTest
@ActiveProfiles("test")
class UsuarioRegistroTests {

    @Autowired UsuarioService usuarioService;
    @Autowired UsuarioRepository usuarioRepository;
    @Autowired UsuarioRolRepository usuarioRolRepository;
    @Autowired RolRepository rolRepository;
    @MockitoBean EmailService emailService;

    @BeforeEach
    void setUp() {
        if (rolRepository.findByNombre("ADMIN").isEmpty()) {
            Rol rol = new Rol();
            rol.setNombre("ADMIN");
            rolRepository.save(rol);
        }
        when(emailService.enviarAcceso(anyString(), anyString(), anyString(), org.mockito.ArgumentMatchers.anyLong())).thenReturn(true);
    }

    @Autowired com.nexacore.examenes.repositories.PasswordResetTokenRepository enlaces;

    @AfterEach
    void limpiar() {
        enlaces.deleteAll();
        usuarioRolRepository.deleteAll();
        usuarioRepository.deleteAll();
    }

    private static RegisterUserRequest request(String email, String ci) {
        return new RegisterUserRequest("Ana", "Pérez", ci, email, "ADMIN", true, true, null);
    }

    @Test
    void guardaElCorreoEnMinusculas() {
        RegisterUserResponse r = usuarioService.registrar(request("  Ana.Perez@UMSS.edu.bo ", "1234567"));
        assertThat(r.email()).isEqualTo("ana.perez@umss.edu.bo");
        assertThat(usuarioRepository.findByEmail("ana.perez@umss.edu.bo")).isPresent();
    }

    @Test
    void elMismoCorreoConOtrasMayusculasEsDuplicado() {
        usuarioService.registrar(request("ana@umss.edu.bo", "1234567"));
        assertThatThrownBy(() -> usuarioService.registrar(request("ANA@umss.edu.bo", "7654321")))
                .isInstanceOf(EmailDuplicadoException.class);
    }

    @Autowired com.nexacore.examenes.repositories.EstudianteRepository estudianteRepository;

    @Test
    void elPersonalNoPuedeUsarElCiNiElCorreoDeUnEstudiante() {
        var est = new com.nexacore.examenes.models.Estudiante();
        est.setCodigoSis("209990001");
        est.setNombre("Eva");
        est.setApellidos("Prueba");
        est.setCi("8887776");
        est.setEmail("209990001@est.umss.edu");
        estudianteRepository.saveAndFlush(est);
        try {
            // Si no, el estudiante ya no podría activar su cuenta («Ya existe una cuenta con tu correo o tu CI»).
            // El correo de un estudiante (@est.umss.edu) no sirve para el personal: lo rechaza el dominio.
            assertThatThrownBy(() -> usuarioService.registrar(request("209990001@est.umss.edu", "1112223")))
                    .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("@est.umss.edu es solo para las cuentas de estudiantes");
            assertThatThrownBy(() -> usuarioService.registrar(request("eva.docente@umss.edu", "8887776")))
                    .isInstanceOf(CiDuplicadoException.class).hasMessageContaining("es de un estudiante");
            // Editar sin cambiar el correo ni el CI sigue funcionando.
            var r = usuarioService.registrar(request("eva.docente@umss.edu", "1112223"));
            usuarioService.actualizar(r.id(), new RegisterUserRequest("Eva", "Docente", "1112223", "eva.docente@umss.edu", "ADMIN", true, true, null));
            assertThatThrownBy(() -> usuarioService.actualizar(r.id(), new RegisterUserRequest("Eva", "Docente", "8887776", "eva.docente@umss.edu", "ADMIN", true, true, null)))
                    .isInstanceOf(CiDuplicadoException.class);
        } finally {
            estudianteRepository.delete(est);
        }
    }

    @Test
    void ciDuplicadoTieneSuPropioError() {
        usuarioService.registrar(request("ana@umss.edu.bo", "1234567"));
        assertThatThrownBy(() -> usuarioService.registrar(request("otra@umss.edu.bo", "1234567")))
                .isInstanceOf(CiDuplicadoException.class)
                .hasMessageContaining("1234567");
    }

    @Test
    void siNoSaleElCorreoNoQuedaElUsuario() {
        when(emailService.enviarAcceso(anyString(), anyString(), anyString(), org.mockito.ArgumentMatchers.anyLong()))
                .thenThrow(new CorreoNoEnviadoException("ana@umss.edu.bo"));
        assertThatThrownBy(() -> usuarioService.registrar(request("ana@umss.edu.bo", "1234567")))
                .isInstanceOf(CorreoNoEnviadoException.class);
        assertThat(usuarioRepository.findByEmail("ana@umss.edu.bo")).isEmpty();
    }

    @Test
    void conCorreoDeshabilitadoLoDiceEnLaRespuesta() {
        when(emailService.enviarAcceso(anyString(), anyString(), anyString(), org.mockito.ArgumentMatchers.anyLong())).thenReturn(false);
        RegisterUserResponse r = usuarioService.registrar(request("ana@umss.edu.bo", "1234567"));
        assertThat(r.mensaje()).contains("deshabilitado");
    }

    @org.junit.jupiter.api.Test
    void elPersonalNuevoUsaElDominioDelPersonalYLasCuentasAntiguasSeConservan() {
        assertThatThrownBy(() -> usuarioService.registrar(request("nuevo.control@est.umss.edu", "5554443")))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("@umss.edu");
        assertThatThrownBy(() -> usuarioService.registrar(request("nuevo.control@est.umss.edu.bo", "5554443")))
                .isInstanceOf(IllegalArgumentException.class);
        var conBo = usuarioService.registrar(request("nuevo.control@umss.edu.bo", "5554443"));
        // Cuenta antigua del personal con @est.umss.edu: se edita sin cambiarle el correo, pero no se pasa a ese dominio.
        var antigua = usuarioService.registrar(request("antigua.control@umss.edu", "5554442"));
        var fila = usuarioRepository.findById(antigua.id()).orElseThrow();
        fila.setEmail("antigua.control@est.umss.edu");
        usuarioRepository.saveAndFlush(fila);
        usuarioService.actualizar(antigua.id(), new RegisterUserRequest("Antigua", "Control", "5554442",
                "antigua.control@est.umss.edu", "ADMIN", true, false, null));
        assertThatThrownBy(() -> usuarioService.actualizar(conBo.id(), new RegisterUserRequest("Nuevo", "Control", "5554443",
                "nuevo.control@est.umss.edu", "ADMIN", true, false, null)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @org.junit.jupiter.api.Test
    void elCorreoSugeridoEsNombreApellidoSinTildesYSeNumeraSiYaExiste() {
        assertThat(usuarioService.correoSugerido("José María", "Ñuflo Vargas")).isEqualTo("jose.nuflo@umss.edu");
        assertThat(usuarioService.correoSugerido("   ", "Rojas")).isEmpty();
        usuarioService.registrar(request("ana.perez@umss.edu", "4445556"));
        assertThat(usuarioService.correoSugerido("Ana", "Pérez Quispe")).isEqualTo("ana.perez2@umss.edu");
        usuarioService.registrar(request("ana.perez2@umss.edu", "4445557"));
        assertThat(usuarioService.correoSugerido("ANA", "perez")).isEqualTo("ana.perez3@umss.edu");
    }

    @org.junit.jupiter.api.Test
    void alRegistrarSeEnviaUnEnlaceDeUnSoloUsoYNoUnaContrasena() {
        var r = usuarioService.registrar(request("enlace.nuevo@umss.edu", "6667778"));
        var token = org.mockito.ArgumentCaptor.forClass(String.class);
        org.mockito.Mockito.verify(emailService).enviarAcceso(org.mockito.ArgumentMatchers.eq("enlace.nuevo@umss.edu"),
                anyString(), token.capture(), org.mockito.ArgumentMatchers.eq(72L));
        assertThat(r.mensaje()).contains("enlace").contains("72 horas");
        // Solo se guarda el hash del enlace, y vence en unas 72 h.
        var fila = enlaces.findByTokenHashAndUsedAtIsNull(com.nexacore.examenes.services.EnlaceAccesoService.hash(token.getValue())).orElseThrow();
        assertThat(fila.getExpiresAt()).isBetween(java.time.LocalDateTime.now().plusHours(71), java.time.LocalDateTime.now().plusHours(73));
    }

    @org.junit.jupiter.api.Test
    void reenviarAccesoAnulaElEnlaceAnteriorYSoloSirveConCuentasActivas() {
        var r = usuarioService.registrar(request("reenviar.acceso@umss.edu", "6667779"));
        var primero = org.mockito.ArgumentCaptor.forClass(String.class);
        org.mockito.Mockito.verify(emailService).enviarAcceso(anyString(), anyString(), primero.capture(), org.mockito.ArgumentMatchers.anyLong());

        assertThat(usuarioService.reenviarAcceso(r.id())).contains("reenviar.acceso@umss.edu").contains("72 horas");
        var segundo = org.mockito.ArgumentCaptor.forClass(String.class);
        org.mockito.Mockito.verify(emailService, org.mockito.Mockito.times(2)).enviarAcceso(anyString(), anyString(), segundo.capture(), org.mockito.ArgumentMatchers.anyLong());
        String nuevo = segundo.getAllValues().get(1);
        assertThat(nuevo).isNotEqualTo(primero.getValue());
        assertThat(enlaces.findByTokenHashAndUsedAtIsNull(com.nexacore.examenes.services.EnlaceAccesoService.hash(primero.getValue()))).isEmpty();
        assertThat(enlaces.findByTokenHashAndUsedAtIsNull(com.nexacore.examenes.services.EnlaceAccesoService.hash(nuevo))).isPresent();

        var fila = usuarioRepository.findById(r.id()).orElseThrow();
        fila.setEstado("inactivo");
        usuarioRepository.saveAndFlush(fila);
        assertThatThrownBy(() -> usuarioService.reenviarAcceso(r.id())).isInstanceOf(IllegalArgumentException.class).hasMessageContaining("inactiva");
    }
}
