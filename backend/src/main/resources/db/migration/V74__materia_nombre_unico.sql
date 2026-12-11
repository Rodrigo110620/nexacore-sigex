CREATE FUNCTION public.normalizar_nombre_materia(nombre text) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    RETURN lower(btrim(regexp_replace(nombre, '[[:space:]]+', ' ', 'g')));

-- El inventario y el índice deben ver el mismo catálogo aunque haya escrituras concurrentes.
LOCK TABLE public.materia IN SHARE MODE;

DO $$
DECLARE
    colision record;
BEGIN
    SELECT public.normalizar_nombre_materia(nombre) COLLATE "C" AS clave,
           array_agg(id_materia ORDER BY id_materia) AS ids
      INTO colision
      FROM public.materia
     GROUP BY 1
    HAVING count(*) > 1
     ORDER BY 1
     LIMIT 1;

    IF FOUND THEN
        RAISE EXCEPTION USING
            MESSAGE = 'No se puede aplicar la unicidad del nombre: existen materias duplicadas.',
            DETAIL = format('Nombre normalizado: %s. IDs de materia: %s.', colision.clave, colision.ids),
            HINT = 'Revise los homónimos y sus relaciones antes de volver a ejecutar la migración.';
    END IF;
END $$;

CREATE UNIQUE INDEX ux_materia_nombre_normalizado
    ON public.materia (public.normalizar_nombre_materia(nombre) COLLATE "C");
