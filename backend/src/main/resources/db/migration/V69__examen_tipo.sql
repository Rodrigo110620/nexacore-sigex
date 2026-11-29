-- Tipo de examen (V69): como en la UMSS, una materia tiene sus parciales (dos o tres, según la materia), el examen
-- final, la segunda instancia (para quien reprobó) y el examen de mesa. Antes todos se veían iguales
-- («Cálculo II · G1») y solo la fecha los distinguía.
-- Los exámenes registrados antes quedan sin tipo (NULL = «Sin especificar»): no se inventa cuál era.
ALTER TABLE public.examen ADD COLUMN IF NOT EXISTS tipo varchar(20);
ALTER TABLE public.examen DROP CONSTRAINT IF EXISTS ck_examen_tipo;
ALTER TABLE public.examen ADD CONSTRAINT ck_examen_tipo CHECK (tipo IS NULL OR tipo IN
    ('PRIMER_PARCIAL', 'SEGUNDO_PARCIAL', 'TERCER_PARCIAL', 'FINAL', 'SEGUNDA_INSTANCIA', 'MESA'));
