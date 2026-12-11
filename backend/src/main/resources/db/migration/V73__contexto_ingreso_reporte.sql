ALTER TABLE reporte_qr_duplicado
    ALTER COLUMN foto_contenido DROP NOT NULL,
    ALTER COLUMN foto_tipo_contenido DROP NOT NULL,
    ADD COLUMN identidad_presente varchar(16) NOT NULL DEFAULT 'NO_SE_SABE',
    ADD COLUMN id_control_original integer,
    ADD COLUMN hora_ingreso_original timestamp,
    ADD COLUMN tipo_ingreso_original varchar(10),
    ADD COLUMN autor_ingreso_original text;
