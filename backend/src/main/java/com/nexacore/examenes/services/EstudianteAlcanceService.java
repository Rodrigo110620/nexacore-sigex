package com.nexacore.examenes.services;

import com.nexacore.examenes.models.Usuario;
import com.nexacore.examenes.repositories.EstudianteRepository;
import com.nexacore.examenes.repositories.UsuarioRepository;
import com.nexacore.examenes.security.Permiso;
import com.nexacore.examenes.security.Permisos;
import com.nexacore.examenes.security.SesionActual;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;

/**
 * Qué estudiantes puede ver el usuario. El ADMIN y los roles extra con ESTUDIANTES_VER ven a todos; el DOCENTE
 * (que solo ve sus exámenes) ve a los inscritos en sus paralelos o asociados a sus exámenes, y para asociar
 * estudiantes a uno de sus exámenes busca entre todos. El CONTROL, en la lista y la ficha, solo a los asociados a
 * los exámenes donde está asignado; la foto la ve de cualquiera, porque en la puerta identifica también a quien
 * se presenta a un examen que no le corresponde.
 */
@Service("estudianteAlcance")
public class EstudianteAlcanceService {

    private final EstudianteRepository estudianteRepository;
    private final UsuarioRepository usuarioRepository;
    private final ExamenAccesoService examenAccesoService;

    public EstudianteAlcanceService(EstudianteRepository estudianteRepository, UsuarioRepository usuarioRepository,
                                    ExamenAccesoService examenAccesoService) {
        this.estudianteRepository = estudianteRepository;
        this.usuarioRepository = usuarioRepository;
        this.examenAccesoService = examenAccesoService;
    }

    /**
     * Docente por el que hay que filtrar el listado, o null si ve a todos. Con {@code idExamen} (buscar a
     * quién asociar) no se filtra, pero solo si puede gestionar la habilitación de ese examen.
     */
    public Integer docenteParaFiltrar(Integer idExamen, Authentication authentication) {
        if (!SesionActual.esSoloDocente()) return null;
        if (idExamen != null) {
            if (!examenAccesoService.puedeGestionarHabilitacion(idExamen, authentication)) {
                throw new AccessDeniedException("No puedes asociar estudiantes a este examen.");
            }
            return null;
        }
        return idUsuario(authentication);
    }

    /** Personal de control por el que hay que filtrar la lista, o null si no es solo control. */
    public Integer controlParaFiltrar(Authentication authentication) {
        return SesionActual.esSoloControl() ? idUsuario(authentication) : null;
    }

    /** Ver la ficha de un estudiante: como {@link #puedeVer}, y el CONTROL solo de los de sus exámenes. */
    public boolean puedeVerFicha(Integer idEstudiante, Authentication authentication) {
        if (!SesionActual.esSoloControl()) return puedeVer(idEstudiante, authentication);
        Integer idControl = idUsuario(authentication);
        return idEstudiante != null && idControl != null && estudianteRepository.esDelControl(idEstudiante, idControl);
    }

    /** Ver la foto de un estudiante (y, para el DOCENTE, también su ficha). */
    public boolean puedeVer(Integer idEstudiante, Authentication authentication) {
        if (!SesionActual.esSoloDocente()) return true;
        Integer idDocente = idUsuario(authentication);
        return idEstudiante != null && idDocente != null && estudianteRepository.esDelDocente(idEstudiante, idDocente);
    }

    /**
     * Regenerar y reenviar el QR: quien gestiona estudiantes (ADMIN), con cualquiera; el DOCENTE, solo con
     * los suyos, para resolver el día del examen un QR que no llegó o se perdió. El QR nuevo va al correo
     * del estudiante.
     */
    public boolean puedeRegenerarQr(Integer idEstudiante, Authentication authentication) {
        if (Permisos.tiene(authentication, Permiso.ESTUDIANTES_GESTIONAR)) return true;
        return SesionActual.esSoloDocente() && puedeVer(idEstudiante, authentication);
    }

    private Integer idUsuario(Authentication authentication) {
        if (authentication == null) throw new AccessDeniedException("Sin sesión.");
        return usuarioRepository.findByEmail(authentication.getName()).map(Usuario::getId)
                .orElseThrow(() -> new AccessDeniedException("Usuario no encontrado."));
    }
}
