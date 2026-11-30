package com.nexacore.examenes;

import com.nexacore.examenes.utils.TipoExamen;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Los tipos de examen viven en dos lugares: aquí (TipoExamen) y en el frontend (TIPOS_EXAMEN de examenFormat.ts y el
 * tipo TipoExamen de examenService.ts). Si alguien agrega o renombra uno solo en un lado, esta prueba lo avisa.
 * Se omite si el frontend no está junto al backend (p. ej. al compilar solo el backend en Docker).
 */
class TipoExamenFrontendTests {

    private static final Path FORMATO = Path.of("..", "frontend", "src", "utils", "examenFormat.ts");
    private static final Path SERVICIO = Path.of("..", "frontend", "src", "services", "examenService.ts");

    @Test
    void losTiposYSusTextosCoincidenConElFrontend() throws Exception {
        Assumptions.assumeTrue(Files.isRegularFile(FORMATO) && Files.isRegularFile(SERVICIO), "sin el frontend al lado");
        String formato = Files.readString(FORMATO);
        String servicio = Files.readString(SERVICIO);

        Matcher m = Pattern.compile("valor:\\s*'([A-Z_]+)',\\s*texto:\\s*'([^']+)'").matcher(formato);
        List<String> enFrontend = new java.util.ArrayList<>();
        while (m.find()) {
            enFrontend.add(m.group(1));
            TipoExamen tipo = TipoExamen.de(m.group(1));
            assertThat(tipo).as("el frontend tiene un tipo que el backend no conoce: %s", m.group(1)).isNotNull();
            assertThat(m.group(2)).as("texto de %s", m.group(1)).isEqualTo(tipo.etiqueta());
        }
        assertThat(enFrontend).containsExactlyInAnyOrderElementsOf(Arrays.stream(TipoExamen.values()).map(Enum::name).toList());

        Matcher union = Pattern.compile("export type TipoExamen\\s*=([^\\n]+)").matcher(servicio);
        assertThat(union.find()).as("examenService.ts declara el tipo TipoExamen").isTrue();
        for (TipoExamen t : TipoExamen.values()) {
            assertThat(union.group(1)).as("TipoExamen de examenService.ts incluye %s", t).contains("'" + t.name() + "'");
        }
    }
}
