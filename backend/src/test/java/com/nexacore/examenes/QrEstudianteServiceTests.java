package com.nexacore.examenes;

import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.MultiFormatReader;
import com.google.zxing.client.j2se.BufferedImageLuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import com.nexacore.examenes.models.Estudiante;
import com.nexacore.examenes.models.EstudianteQrCredencial;
import com.nexacore.examenes.repositories.EstudianteQrCredencialRepository;
import com.nexacore.examenes.repositories.EstudianteRepository;
import com.nexacore.examenes.services.QrEstudianteService;
import org.junit.jupiter.api.RepeatedTest;

import javax.imageio.ImageIO;
import java.io.ByteArrayInputStream;
import java.util.Optional;
import java.util.Base64;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Verifica un QR real: se codifica como PNG, se decodifica y el servidor valida su credencial. */
class QrEstudianteServiceTests {

    @RepeatedTest(100)
    void generaUnPngEscaneableYResuelveAlEstudianteCorrecto() throws Exception {
        EstudianteQrCredencialRepository credenciales = mock(EstudianteQrCredencialRepository.class);
        EstudianteRepository estudiantes = mock(EstudianteRepository.class);
        QrEstudianteService service = new QrEstudianteService(credenciales, estudiantes, "secreto-de-prueba-seguro-de-32-caracteres");
        Estudiante estudiante = new Estudiante();
        estudiante.setId(91);
        estudiante.setCodigoSis("202401234");
        estudiante.setNombre("María");
        estudiante.setApellidos("Quispe");
        AtomicReference<EstudianteQrCredencial> guardada = new AtomicReference<>();

        when(credenciales.findById(91)).thenReturn(Optional.empty());
        when(credenciales.save(any())).thenAnswer(invocation -> {
            EstudianteQrCredencial fila = invocation.getArgument(0);
            guardada.set(fila);
            return fila;
        });
        when(credenciales.findByHashCredencialAndRevocadoFalse(any())).thenAnswer(invocation ->
                Optional.ofNullable(guardada.get()).filter(f -> f.getHashCredencial().equals(invocation.getArgument(0))));
        when(estudiantes.findById(91)).thenReturn(Optional.of(estudiante));

        QrEstudianteService.QrGenerado qr = service.regenerar(estudiante);
        // Es el PNG original, sin perspectiva ni fondo de cámara. PURE_BARCODE evita
        // falsos negativos del detector de posición con algunos patrones aleatorios.
        String leidoDelPng = new MultiFormatReader().decode(new BinaryBitmap(new HybridBinarizer(
                new BufferedImageLuminanceSource(ImageIO.read(new ByteArrayInputStream(qr.png()))))),
                Map.of(DecodeHintType.PURE_BARCODE, true)).getText();

        assertEquals(qr.contenido(), leidoDelPng);
        assertTrue(leidoDelPng.startsWith("SIGEX2."));
        assertTrue(!leidoDelPng.contains("202401234"));
        assertEquals("202401234", service.validar(leidoDelPng));
        byte[] alterado = Base64.getUrlDecoder().decode(leidoDelPng.substring("SIGEX2.".length()));
        alterado[alterado.length - 1] ^= 1;
        String qrAlterado = "SIGEX2." + Base64.getUrlEncoder().withoutPadding().encodeToString(alterado);
        assertThrows(IllegalArgumentException.class, () -> service.validar(qrAlterado));
    }

    @org.junit.jupiter.api.Test
    void soloPermiteReportarUnaCredencialVencidaAutenticaYNoRevocada() {
        var credenciales = mock(EstudianteQrCredencialRepository.class);
        var estudiantes = mock(EstudianteRepository.class);
        var service = new QrEstudianteService(credenciales, estudiantes, "secreto-de-prueba-seguro-de-32-caracteres");
        var estudiante = new Estudiante();
        estudiante.setId(91);
        estudiante.setCodigoSis("202401234");
        var credencial = new EstudianteQrCredencial();
        credencial.setVersion(java.util.UUID.randomUUID());
        when(estudiantes.findByCodigoSis("202401234")).thenReturn(Optional.of(estudiante));
        when(credenciales.findById(91)).thenReturn(Optional.of(credencial));
        String datos = estudiante.getCodigoSis() + "." + credencial.getVersion() + ".";
        String vencido = org.springframework.test.util.ReflectionTestUtils.invokeMethod(service, "cifrar", "SIGEX3", datos + "1");
        String vigente = org.springframework.test.util.ReflectionTestUtils.invokeMethod(service, "cifrar", "SIGEX3", datos + "4102444800");

        assertThrows(QrEstudianteService.QrVencidoException.class, () -> service.validar(vencido));
        assertEquals("202401234", service.validarParaReporteDeVencimiento(vencido));
        assertThrows(IllegalArgumentException.class, () -> service.validarParaReporteDeVencimiento(vigente));
        credencial.setRevocado(true);
        assertThrows(IllegalArgumentException.class, () -> service.validarParaReporteDeVencimiento(vencido));
    }

    private static String sha256(String texto) throws Exception {
        return java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256")
                .digest(texto.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
    }

    @org.junit.jupiter.api.Test
    void elQrFijoGuardaElHashDeSuContenidoParaReconocerloSinServidor() throws Exception {
        EstudianteQrCredencialRepository credenciales = mock(EstudianteQrCredencialRepository.class);
        QrEstudianteService service = new QrEstudianteService(credenciales, mock(EstudianteRepository.class), "secreto-de-prueba-seguro-de-32-caracteres");
        Estudiante estudiante = new Estudiante();
        estudiante.setId(91);
        estudiante.setCodigoSis("202401234");
        AtomicReference<EstudianteQrCredencial> guardada = new AtomicReference<>();
        when(credenciales.findById(91)).thenReturn(Optional.empty());
        when(credenciales.save(any())).thenAnswer(invocation -> { guardada.set(invocation.getArgument(0)); return invocation.getArgument(0); });

        QrEstudianteService.QrGenerado qr = service.regenerar(estudiante);

        assertEquals(sha256(qr.contenido()), guardada.get().getHashContenido());
        when(credenciales.vigentesDelExamen(20)).thenReturn(java.util.List.of(guardada.get()));
        assertEquals(java.util.List.of(new QrEstudianteService.QrSinConexion(91, sha256(qr.contenido()))),
                service.sinConexionDelExamen(20));
    }

    @org.junit.jupiter.api.Test
    void unQrEnviadoAntesDeV67GuardaSuHashLaPrimeraVezQueSeEscaneaConConexion() throws Exception {
        EstudianteQrCredencialRepository credenciales = mock(EstudianteQrCredencialRepository.class);
        EstudianteRepository estudiantes = mock(EstudianteRepository.class);
        QrEstudianteService service = new QrEstudianteService(credenciales, estudiantes, "secreto-de-prueba-seguro-de-32-caracteres");
        Estudiante estudiante = new Estudiante();
        estudiante.setId(91);
        estudiante.setCodigoSis("202401234");
        AtomicReference<EstudianteQrCredencial> guardada = new AtomicReference<>();
        when(credenciales.findById(91)).thenReturn(Optional.empty());
        when(credenciales.save(any())).thenAnswer(invocation -> { guardada.set(invocation.getArgument(0)); return invocation.getArgument(0); });
        when(credenciales.findByHashCredencialAndRevocadoFalse(any())).thenAnswer(invocation ->
                Optional.ofNullable(guardada.get()).filter(f -> f.getHashCredencial().equals(invocation.getArgument(0))));
        when(estudiantes.findById(91)).thenReturn(Optional.of(estudiante));
        String contenido = service.regenerar(estudiante).contenido();
        guardada.get().setHashContenido(null); // como una credencial creada antes de la migración

        assertEquals("202401234", service.validar(" " + contenido + " "));

        assertEquals(sha256(contenido), guardada.get().getHashContenido());
    }
}
