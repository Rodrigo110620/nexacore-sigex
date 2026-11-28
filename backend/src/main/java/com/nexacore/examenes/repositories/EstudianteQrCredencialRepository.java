package com.nexacore.examenes.repositories;

import com.nexacore.examenes.models.EstudianteQrCredencial;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface EstudianteQrCredencialRepository extends JpaRepository<EstudianteQrCredencial, Integer> {
    Optional<EstudianteQrCredencial> findByHashCredencialAndRevocadoFalse(String hashCredencial);

    /** Hash del QR fijo vigente de cada estudiante asociado al examen (V67): el control lo reconoce sin servidor. */
    @Query("""
            SELECT q FROM EstudianteQrCredencial q
            WHERE q.revocado = false AND q.hashContenido IS NOT NULL
              AND q.idEstudiante IN (SELECT a.id.idEstudiante FROM AsistenciaExamen a WHERE a.id.idExamen = :idExamen)
            """)
    List<EstudianteQrCredencial> vigentesDelExamen(@Param("idExamen") Integer idExamen);
}
