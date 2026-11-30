package com.nexacore.examenes;

import com.nexacore.examenes.models.Rol;
import com.nexacore.examenes.models.PasswordResetToken;
import com.nexacore.examenes.models.Usuario;
import com.nexacore.examenes.models.UsuarioRol;
import com.nexacore.examenes.models.UsuarioRolId;
import com.nexacore.examenes.security.JwtService;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.time.LocalDateTime;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Pruebas de las tareas B3 (JwtService y AuthService) y B4 (POST /auth/login).
 *
 * Cubre los criterios de aceptacion de la HU AUTH-02:
 *   - Login correcto devuelve token, nombre y roles.
 *   - Credenciales incorrectas devuelven 401.
 *   - Cuenta inactiva devuelve 401 con mensaje distinto.
 *   - Datos invalidos devuelven 400 indicando los campos.
 *   - El JWT contiene el email y los roles del usuario.
 *
 * Usa el perfil "test" (H2 en memoria, Flyway desactivado), por eso el
 * usuario de prueba se crea aqui y no depende del seed V3.
 */
@SpringBootTest
@ActiveProfiles("test")
@AutoConfigureMockMvc
@Transactional
class AuthLoginTests {

    private static final String EMAIL = "marcelo.b34@umss.edu.bo";
    private static final String PASSWORD = "Admin123*";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private EntityManager entityManager;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private JwtService jwtService;

    private Usuario usuario;

    /**
     * Crea un usuario activo con rol ADMIN y contrasena cifrada con BCrypt.
     * El flush + clear obliga a Hibernate a releer el usuario desde la base,
     * para que la coleccion perezosa usuarioRoles incluya el rol recien creado.
     */
    @BeforeEach
    void prepararUsuario() {
        Rol rol = new Rol();
        rol.setNombre("ADMIN");
        entityManager.persist(rol);

        usuario = new Usuario();
        usuario.setNombre("Marcelo");
        usuario.setApellidos("Vallejos");
        usuario.setCi("TEST-B34-001");
        usuario.setEmail(EMAIL);
        usuario.setPassword(passwordEncoder.encode(PASSWORD));
        usuario.setEstado("activo");
        entityManager.persist(usuario);
        entityManager.flush();

        UsuarioRolId id = new UsuarioRolId();
        id.setIdUsuario(usuario.getId());
        id.setIdRol(rol.getId());

        UsuarioRol usuarioRol = new UsuarioRol();
        usuarioRol.setId(id);
        usuarioRol.setIdUsuario(usuario);
        usuarioRol.setIdRol(rol);
        entityManager.persist(usuarioRol);

        entityManager.flush();
        entityManager.clear();
    }

    private String cuerpoLogin(String email, String password) {
        return "{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}";
    }

    @Test
    @DisplayName("Sin foto de perfil, /auth/me/foto responde 204 (no es un error; se muestran las iniciales)")
    void sinFotoDePerfilResponde204() throws Exception {
        String respuesta = mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(cuerpoLogin(EMAIL, PASSWORD)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String token = new com.fasterxml.jackson.databind.ObjectMapper().readTree(respuesta).get("token").asText();
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/auth/me/foto")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("B4: login correcto devuelve 200 con token, nombre y roles")
    void loginCorrectoDevuelveToken() throws Exception {
        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(cuerpoLogin(EMAIL, PASSWORD)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.nombre").value("Marcelo Vallejos"))
                .andExpect(jsonPath("$.roles[0]").value("ADMIN"));
    }

    @Test
    @DisplayName("B4: contrasena incorrecta devuelve 401")
    void passwordIncorrectaDevuelve401() throws Exception {
        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(cuerpoLogin(EMAIL, "claveEquivocada")))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.estado").value(401))
                .andExpect(jsonPath("$.token").doesNotExist());
    }

    @Test
    @DisplayName("B4: email inexistente devuelve 401")
    void emailInexistenteDevuelve401() throws Exception {
        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(cuerpoLogin("no.existe@umss.edu.bo", PASSWORD)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.estado").value(401));
    }

    @Test
    @DisplayName("B4: cuenta inactiva devuelve 401 aunque la contrasena sea correcta")
    void usuarioInactivoDevuelve401() throws Exception {
        Usuario inactivo = entityManager.find(Usuario.class, usuario.getId());
        inactivo.setEstado("inactivo");
        entityManager.flush();
        entityManager.clear();

        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(cuerpoLogin(EMAIL, PASSWORD)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.estado").value(401))
                .andExpect(jsonPath("$.token").doesNotExist());
    }

    @Test
    @DisplayName("B4: datos invalidos devuelven 400 indicando los campos")
    void datosInvalidosDevuelven400() throws Exception {
        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(cuerpoLogin("correo-sin-formato", "")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.estado").value(400))
                .andExpect(jsonPath("$.errores.email").isNotEmpty())
                .andExpect(jsonPath("$.errores.password").isNotEmpty());
    }

    @Test
    @DisplayName("B3: el JWT generado es valido y contiene el email y los roles")
    void tokenContieneEmailYRoles() {
        String token = jwtService.generarToken(EMAIL, List.of("ADMIN"));

        Assertions.assertTrue(jwtService.esValido(token));
        Assertions.assertEquals(EMAIL, jwtService.extraerEmail(token));
        Assertions.assertEquals(List.of("ADMIN"), jwtService.extraerRoles(token));
    }

    @Test
    @DisplayName("B3: un token manipulado se rechaza")
    void tokenManipuladoNoEsValido() {
        String token = jwtService.generarToken(EMAIL, List.of("ADMIN"));

        Assertions.assertFalse(jwtService.esValido(token + "x"));
        Assertions.assertFalse(jwtService.esValido("token.no.valido"));
    }

    @Test
    @DisplayName("Cambio de contraseña rechaza una nueva clave débil")
    void cambioPasswordRechazaClaveDebil() throws Exception {
        String token = jwtService.generarToken(EMAIL, List.of("ADMIN"));
        mockMvc.perform(put("/auth/cambiar-password")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"passwordActual\":\"Admin123*\",\"passwordNueva\":\"segura12!\",\"passwordConfirmacion\":\"segura12!\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("Restablecimiento rechaza una nueva clave débil antes de consumir el token")
    void resetPasswordRechazaClaveDebil() throws Exception {
        mockMvc.perform(post("/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\":\"token-de-prueba\",\"passwordNueva\":\"segura12!\",\"passwordConfirmacion\":\"segura12!\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje").value("La nueva contraseña debe incluir una mayúscula"));
    }

    @Test
    @DisplayName("Cambio de contraseña acepta una clave fuerte y permite usarla")
    void cambioPasswordAceptaClaveFuerte() throws Exception {
        String token = jwtService.generarToken(EMAIL, List.of("ADMIN"));
        mockMvc.perform(put("/auth/cambiar-password")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"passwordActual\":\"Admin123*\",\"passwordNueva\":\"NuevaClave1!\",\"passwordConfirmacion\":\"NuevaClave1!\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(cuerpoLogin(EMAIL, "NuevaClave1!")))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("Restablecimiento acepta una clave fuerte y consume el enlace")
    void resetPasswordAceptaClaveFuerte() throws Exception {
        String rawToken = "token-de-prueba-fuerte";
        byte[] hash = MessageDigest.getInstance("SHA-256")
                .digest(rawToken.getBytes(StandardCharsets.UTF_8));
        PasswordResetToken resetToken = new PasswordResetToken();
        resetToken.setUsuario(entityManager.find(Usuario.class, usuario.getId()));
        resetToken.setTokenHash(HexFormat.of().formatHex(hash));
        resetToken.setExpiresAt(LocalDateTime.now().plusMinutes(30));
        entityManager.persist(resetToken);
        entityManager.flush();

        // «Enlace no válido»: antes de usarlo, el enlace vale; uno que no existe, no.
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/auth/reset-password/estado").param("token", rawToken))
                .andExpect(status().isOk()).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.valido").value(true));
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/auth/reset-password/estado").param("token", "no-existe"))
                .andExpect(status().isOk()).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.valido").value(false));

        String body = "{\"token\":\"" + rawToken
                + "\",\"passwordNueva\":\"NuevaClave1!\",\"passwordConfirmacion\":\"NuevaClave1!\"}";
        mockMvc.perform(post("/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk());

        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(cuerpoLogin(EMAIL, "NuevaClave1!")))
                .andExpect(status().isOk());
        mockMvc.perform(post("/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isBadRequest());        // Ya usado: deja de valer.
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/auth/reset-password/estado").param("token", rawToken))
                .andExpect(status().isOk()).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.valido").value(false));
    }

    @Test
    @DisplayName("Un enlace vencido no vale (pantalla «Enlace no válido»)")
    void enlaceVencidoNoVale() throws Exception {
        String rawToken = "token-de-prueba-vencido";
        byte[] hash = MessageDigest.getInstance("SHA-256").digest(rawToken.getBytes(StandardCharsets.UTF_8));
        PasswordResetToken resetToken = new PasswordResetToken();
        resetToken.setUsuario(entityManager.find(Usuario.class, usuario.getId()));
        resetToken.setTokenHash(HexFormat.of().formatHex(hash));
        resetToken.setExpiresAt(LocalDateTime.now().minusMinutes(1));
        entityManager.persist(resetToken);
        entityManager.flush();

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/auth/reset-password/estado").param("token", rawToken))
                .andExpect(status().isOk()).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.valido").value(false));
    }

    private void loginFallido() throws Exception {
        mockMvc.perform(post("/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(cuerpoLogin(EMAIL, "claveEquivocada")));
    }

    @Test
    @DisplayName("AUTH-02: el tercer intento fallido seguido bloquea la cuenta 15 minutos (423)")
    void tercerIntentoFallidoBloqueaLaCuenta() throws Exception {
        loginFallido();
        loginFallido();
        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(cuerpoLogin(EMAIL, "claveEquivocada")))
                .andExpect(status().isLocked())
                .andExpect(jsonPath("$.estado").value(423))
                .andExpect(jsonPath("$.mensaje").value(org.hamcrest.Matchers.containsString("15 minutos")));

        entityManager.flush();
        entityManager.clear();
        Usuario bloqueado = entityManager.find(Usuario.class, usuario.getId());
        Assertions.assertNotNull(bloqueado.getBloqueadoHasta());
        Assertions.assertTrue(bloqueado.getBloqueadoHasta().isAfter(LocalDateTime.now().plusMinutes(14)));
    }

    @Test
    @DisplayName("AUTH-02: con la cuenta bloqueada ni la contraseña correcta permite entrar")
    void cuentaBloqueadaRechazaPasswordCorrecta() throws Exception {
        Usuario bloqueado = entityManager.find(Usuario.class, usuario.getId());
        bloqueado.setBloqueadoHasta(LocalDateTime.now().plusMinutes(10));
        entityManager.flush();
        entityManager.clear();

        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(cuerpoLogin(EMAIL, PASSWORD)))
                .andExpect(status().isLocked())
                .andExpect(jsonPath("$.token").doesNotExist());
    }

    @Test
    @DisplayName("AUTH-02: vencido el bloqueo se puede entrar y el contador vuelve a cero")
    void bloqueoVencidoPermiteEntrar() throws Exception {
        Usuario bloqueado = entityManager.find(Usuario.class, usuario.getId());
        bloqueado.setBloqueadoHasta(LocalDateTime.now().minusMinutes(1));
        bloqueado.setIntentosFallidos(2);
        entityManager.flush();
        entityManager.clear();

        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(cuerpoLogin(EMAIL, PASSWORD)))
                .andExpect(status().isOk());

        entityManager.flush();
        entityManager.clear();
        Usuario desbloqueado = entityManager.find(Usuario.class, usuario.getId());
        Assertions.assertNull(desbloqueado.getBloqueadoHasta());
        Assertions.assertEquals(0, desbloqueado.getIntentosFallidos());
    }

    @Test
    @DisplayName("AUTH-02: un login correcto reinicia los intentos fallidos (no son consecutivos)")
    void loginCorrectoReiniciaIntentos() throws Exception {
        loginFallido();
        loginFallido();
        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(cuerpoLogin(EMAIL, PASSWORD)))
                .andExpect(status().isOk());
        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(cuerpoLogin(EMAIL, "claveEquivocada")))
                .andExpect(status().isUnauthorized());
    }
}
