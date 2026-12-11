package com.nexacore.examenes.models;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import java.time.LocalDateTime;

@Getter @Setter
@Entity
@Table(name = "reporte_qr_duplicado")
public class ReporteQrDuplicado {
    public enum MetodoIdentificacion { QR, CI, CODIGO_SIS }
    public enum IdentidadPresente { TITULAR, NO_TITULAR, NO_SE_SABE }

    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "id_reporte") private Integer id;
    @Column(name = "id_examen", nullable = false) private Integer idExamen;
    @Column(name = "id_estudiante_qr", nullable = false) private Integer idEstudianteQr;
    @Column(name = "id_usuario_control", nullable = false) private Integer idUsuarioControl;
    @Column(name = "nombres_presentado", nullable = false) private String nombresPresentado;
    @Column(name = "ci_presentado") private String ciPresentado;
    @Column(name = "presento_carnet", nullable = false) private boolean presentoCarnet = true;
    @Column(name = "codigo_sis_presentado") private String codigoSisPresentado;
    @Column(name = "detalle", nullable = false) private String detalle;
    @Column(name = "qr_vencido", nullable = false) private boolean qrVencido;
    @Enumerated(EnumType.STRING)
    @Column(name = "metodo_identificacion", nullable = false, length = 10)
    private MetodoIdentificacion metodoIdentificacion = MetodoIdentificacion.QR;
    @Enumerated(EnumType.STRING)
    @Column(name = "identidad_presente", nullable = false, length = 16)
    private IdentidadPresente identidadPresente = IdentidadPresente.NO_SE_SABE;
    @Column(name = "id_control_original") private Integer idControlOriginal;
    @Column(name = "hora_ingreso_original") private LocalDateTime horaIngresoOriginal;
    @Column(name = "tipo_ingreso_original") private String tipoIngresoOriginal;
    @Column(name = "autor_ingreso_original") private String autorIngresoOriginal;
    @Column(name = "foto_contenido") private byte[] fotoContenido;
    @Column(name = "foto_tipo_contenido") private String fotoTipoContenido;
    @Column(name = "fecha_hora_dispositivo", nullable = false) private LocalDateTime fechaHoraDispositivo;
    @Column(name = "fecha_hora_servidor", nullable = false) private LocalDateTime fechaHoraServidor;
    @Column(name = "estado", nullable = false) private String estado = "PENDIENTE";
    /** V68: cuándo y quién lo dio por revisado; null mientras está pendiente. */
    @Column(name = "revisado_en") private LocalDateTime revisadoEn;
    @Column(name = "id_usuario_revisa") private Integer idUsuarioRevisa;
}
