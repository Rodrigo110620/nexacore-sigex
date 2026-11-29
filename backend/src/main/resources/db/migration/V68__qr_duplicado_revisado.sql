-- Revisión de los reportes de QR duplicado (V68). Antes quedaban siempre «PENDIENTE»: el contador de «Incidencias por
-- revisar» del inicio solo crecía y no había dónde darlos por revisados. Ahora el ADMIN (o quien ve los reportes) los
-- marca como REVISADO, con quién y cuándo.
ALTER TABLE public.reporte_qr_duplicado DROP CONSTRAINT IF EXISTS ck_reporte_incidencia_estado;
ALTER TABLE public.reporte_qr_duplicado
    ADD CONSTRAINT ck_reporte_incidencia_estado CHECK (estado IN ('PENDIENTE', 'PRUEBA', 'REVISADO'));
ALTER TABLE public.reporte_qr_duplicado ADD COLUMN IF NOT EXISTS revisado_en timestamp;
ALTER TABLE public.reporte_qr_duplicado ADD COLUMN IF NOT EXISTS id_usuario_revisa integer;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_reporte_qr_usuario_revisa') THEN
        ALTER TABLE public.reporte_qr_duplicado ADD CONSTRAINT fk_reporte_qr_usuario_revisa
            FOREIGN KEY (id_usuario_revisa) REFERENCES public.usuario (id_usuario) ON DELETE SET NULL;
    END IF;
END $$;
