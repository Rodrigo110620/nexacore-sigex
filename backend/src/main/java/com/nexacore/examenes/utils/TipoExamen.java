package com.nexacore.examenes.utils;

import java.util.Locale;

/**
 * Tipo de examen como se evalúa en la UMSS (V69). Los parciales, el final y la segunda instancia van en ese orden
 * dentro del grupo; el examen de mesa va aparte (es para quien rinde la materia sin cursarla de nuevo).
 * Un examen registrado antes de V69 no tiene tipo (null = «Sin especificar»).
 */
public enum TipoExamen {
    PRIMER_PARCIAL("Primer parcial", 1),
    SEGUNDO_PARCIAL("Segundo parcial", 2),
    /** Solo algunas materias tienen tres parciales. */
    TERCER_PARCIAL("Tercer parcial", 3),
    FINAL("Examen final", 4),
    /** Después del final, para quien reprobó. */
    SEGUNDA_INSTANCIA("Segunda instancia", 5),
    /** Fuera del orden de los parciales. */
    MESA("Examen de mesa", 0);

    public static final String SIN_ESPECIFICAR = "Sin especificar";

    private final String etiqueta;
    /** Lugar en la secuencia del grupo; 0 = fuera de la secuencia. */
    private final int orden;

    TipoExamen(String etiqueta, int orden) {
        this.etiqueta = etiqueta;
        this.orden = orden;
    }

    public String etiqueta() {
        return etiqueta;
    }

    /** Para el artículo en los mensajes: «la segunda instancia». */
    public boolean femenino() {
        return this == SEGUNDA_INSTANCIA;
    }

    public boolean enSecuencia() {
        return orden > 0;
    }

    /** true si este examen va antes que el otro en la secuencia del grupo (ambos en secuencia). */
    public boolean vaAntesDe(TipoExamen otro) {
        return enSecuencia() && otro.enSecuencia() && orden < otro.orden;
    }

    /** El tipo guardado o null si no tiene (o es un valor desconocido). */
    public static TipoExamen de(String codigo) {
        if (codigo == null || codigo.isBlank()) return null;
        try {
            return valueOf(codigo.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    /** Lo que se muestra: «Primer parcial», … o null si el examen no tiene tipo. */
    public static String etiquetaDe(String codigo) {
        TipoExamen tipo = de(codigo);
        return tipo == null ? null : tipo.etiqueta;
    }

    /** Valida el tipo pedido al registrar o editar (obligatorio). */
    public static TipoExamen exigir(String codigo) {
        if (codigo == null || codigo.isBlank()) {
            throw new IllegalArgumentException("Elige el tipo de examen (primer parcial, segundo parcial, examen final…).");
        }
        TipoExamen tipo = de(codigo);
        if (tipo == null) {
            throw new IllegalArgumentException("El tipo de examen «" + codigo + "» no existe.");
        }
        return tipo;
    }
}
