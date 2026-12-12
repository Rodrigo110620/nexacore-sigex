package com.nexacore.examenes.repositories;

import com.nexacore.examenes.models.Materia;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface MateriaRepository extends JpaRepository<Materia, Integer> {
    /** Compatibilidad con peticiones de examen que todavía identifican la materia por nombre. */
    Optional<Materia> findFirstByNombreIgnoreCaseOrderByIdAsc(String nombre);
    Optional<Materia> findBySiglaIgnoreCase(String sigla);

    @Query(value = """
            SELECT nombre FROM public.materia
            WHERE public.normalizar_nombre_materia(nombre) COLLATE "C" = public.normalizar_nombre_materia(:nombre)
              AND id_materia IS DISTINCT FROM CAST(:excepto AS integer)
            """, nativeQuery = true)
    Optional<String> nombreEnConflicto(@Param("nombre") String nombre, @Param("excepto") Integer excepto);

    @Query("""
            SELECT m FROM Materia m
            WHERE m.activa = true
              AND (CAST(FUNCTION('translate', LOWER(m.nombre), 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun') AS String)
                    LIKE CONCAT('%', :q, '%')
               OR LOWER(m.sigla) LIKE CONCAT('%', :q, '%'))
            ORDER BY m.nombre
            """)
    /** q sin tildes y en minúsculas (TextoBusqueda.sinTildes): "fisic" encuentra "Física". */
    List<Materia> buscar(@Param("q") String q);
}
