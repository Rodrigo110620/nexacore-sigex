package com.nexacore.examenes.services;

import com.nexacore.examenes.models.PasswordResetToken;
import com.nexacore.examenes.models.Usuario;
import com.nexacore.examenes.repositories.PasswordResetTokenRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.HexFormat;

/**
 * Enlaces de un solo uso para elegir la contraseña: el de una cuenta nueva del personal (en vez de mandar una
 * contraseña temporal por correo) y el de «Reenviar acceso». Usan la misma tabla y la misma pantalla que «Olvidé mi
 * contraseña» (/reset-password); solo se guarda el hash SHA-256 del enlace.
 */
@Service
public class EnlaceAccesoService {

    /** Cuánto vale el enlace de una cuenta nueva o reenviado: unos días, porque la persona puede no verlo enseguida. */
    public static final Duration VIGENCIA_ACCESO = Duration.ofHours(72);
    private static final SecureRandom RANDOM = new SecureRandom();

    private final PasswordResetTokenRepository repository;

    /**
     * Anular los enlaces anteriores es un UPDATE que limpia el contexto de JPA (clearAutomatically): sin escribir antes
     * lo pendiente, se perdía p. ej. el rol del usuario recién registrado (lo detectó UsuarioListadoTests).
     */
    @jakarta.persistence.PersistenceContext
    private jakarta.persistence.EntityManager entityManager;

    public EnlaceAccesoService(PasswordResetTokenRepository repository) {
        this.repository = repository;
    }

    /** Anula los enlaces pendientes del usuario y crea uno nuevo. Devuelve el enlace en claro (solo viaja por correo). */
    @Transactional
    public String crear(Usuario usuario, Duration vigencia) {
        if (entityManager != null) entityManager.flush();
        repository.invalidatePendingForUsuario(usuario);
        String token = generarToken();
        PasswordResetToken fila = new PasswordResetToken();
        fila.setUsuario(usuario);
        fila.setTokenHash(hash(token));
        fila.setCreatedAt(LocalDateTime.now());
        fila.setExpiresAt(LocalDateTime.now().plus(vigencia));
        repository.save(fila);
        return token;
    }

    public static String generarToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    public static String hash(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 no disponible", ex);
        }
    }
}
