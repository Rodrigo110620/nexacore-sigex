ALTER TABLE reporte_qr_duplicado
    ADD COLUMN metodo_identificacion varchar(10) NOT NULL DEFAULT 'QR',
    ADD CONSTRAINT ck_reporte_metodo_identificacion
        CHECK (metodo_identificacion IN ('QR', 'CI', 'CODIGO_SIS') AND (NOT qr_vencido OR metodo_identificacion = 'QR'));
