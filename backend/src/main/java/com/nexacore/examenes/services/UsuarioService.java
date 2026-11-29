package com.nexacore.examenes.services;

import com.nexacore.examenes.dto.CrearRolRequest;
import com.nexacore.examenes.dto.PageResponse;
import com.nexacore.examenes.dto.RegisterUserRequest;
import com.nexacore.examenes.dto.RegisterUserResponse;
import com.nexacore.examenes.dto.UsuarioListResponse;
import com.nexacore.examenes.dto.UsuarioStatsResponse;
import com.nexacore.examenes.exceptions.CiDuplicadoException;
import com.nexacore.examenes.exceptions.EmailDuplicadoException;
import com.nexacore.examenes.exceptions.RolDuplicadoException;
import com.nexacore.examenes.exceptions.RolInvalidoException;
import com.nexacore.examenes.exceptions.UsuarioNoEncontradoException;
import com.nexacore.examenes.models.Docente;
import com.nexacore.examenes.models.Rol;
import com.nexacore.examenes.models.Usuario;
import com.nexacore.examenes.models.UsuarioRol;
import com.nexacore.examenes.models.UsuarioRolId;
import com.nexacore.examenes.repositories.DocenteRepository;
import com.nexacore.examenes.repositories.EstudianteRepository;
import com.nexacore.examenes.repositories.RolRepository;
import com.nexacore.examenes.repositories.UsuarioRepository;
import com.nexacore.examenes.repositories.UsuarioRolRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVPrinter;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStreamWriter;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
/**
 * Lógica de negocio para la gestión de usuarios.
 *
 * Orden de validaciones en registrar():
 *   1. Rol válido  → 400 si no es ADMIN/DOCENTE/CONTROL
 *   2. Email único → 409 si ya existe
 *   3. Guardar usuario con password hasheado + asignar rol
 */
@Service
public class UsuarioService {

    /** Aviso en vivo para que las listas abiertas recarguen; por campo para no cambiar el constructor. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private NotificacionService notificacionEnVivo;

    private static final String CAMBIO_USUARIO = NotificacionService.CAMBIO_USUARIO;

    private void avisarEnVivo(String tipo, Integer idEstudiante) {
        if (notificacionEnVivo != null) notificacionEnVivo.emitirCambio(tipo, null, idEstudiante);
    }
    private static final int TAMANO_MAXIMO_PAGINA = 100;
    private static final String SIN_ROL = "SIN_ROL";
    private static final String CARACTERES = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
    private static final SecureRandom RANDOM = new SecureRandom();
    private final UsuarioRepository usuarioRepository;
    private final RolRepository rolRepository;
    private final UsuarioRolRepository usuarioRolRepository;
    private final DocenteRepository docenteRepository;
    private final PasswordEncoder passwordEncoder;
    private final EmailService emailService;
    private final EstudianteRepository estudianteRepository;
    private final DocenteMateriaService docenteMateriaService;
    private final AuditoriaService auditoriaService;

    @PersistenceContext
    private EntityManager entityManager;
    public UsuarioService(UsuarioRepository usuarioRepository,
                          RolRepository rolRepository,
                          UsuarioRolRepository usuarioRolRepository,
                          DocenteRepository docenteRepository,
                          PasswordEncoder passwordEncoder,
                          EmailService emailService,
                          EstudianteRepository estudianteRepository,
                          DocenteMateriaService docenteMateriaService,
                          AuditoriaService auditoriaService,
                          EnlaceAccesoService enlaceAccesoService) {
        this.usuarioRepository = usuarioRepository;
        this.rolRepository = rolRepository;
        this.usuarioRolRepository = usuarioRolRepository;
        this.docenteRepository = docenteRepository;
        this.passwordEncoder = passwordEncoder;
        this.emailService = emailService;
        this.estudianteRepository = estudianteRepository;
        this.docenteMateriaService = docenteMateriaService;
        this.auditoriaService = auditoriaService;
        this.enlaceAccesoService = enlaceAccesoService;
    }

    /** Enlace de un solo uso para que el personal elija su contraseña (en vez de una contraseña temporal por correo). */
    private final EnlaceAccesoService enlaceAccesoService;
    /**
     * Registra un nuevo usuario y le asigna el rol indicado.
     *
     * @throws RolInvalidoException    si el rol no es ADMIN, DOCENTE o CONTROL
     * @throws EmailDuplicadoException si el email ya está en uso
     */
    @Transactional
    public RegisterUserResponse registrar(RegisterUserRequest request) {
        String rolNombre = request.rol().toUpperCase();
        // Valida contra la BD: si el rol no existe en la tabla rol → 400.
        // No hay lista fija: cualquier rol que se inserte en BD pasa a ser válido.
        Rol rol = buscarRolDePersonal(rolNombre);
        // IMP-12: un docente registrado desde el formulario necesita al menos una materia.
        boolean conMaterias = "DOCENTE".equals(rolNombre) && request.idMaterias() != null;
        if (conMaterias) docenteMateriaService.validar(request.idMaterias());
        if (conMaterias) docenteMateriaService.validarGrupos(null, request.idMaterias(), request.grupos());
        String email = normalizarEmail(request.email());
        dominioDelPersonal(email);
        String ci = request.ci().trim();
        if (usuarioRepository.findByEmail(email).isPresent()) {
            throw new EmailDuplicadoException(email);
        }
        if (usuarioRepository.existsByCi(ci)) {
            throw new CiDuplicadoException(ci);
        }
        noEsDeUnEstudiante(email, ci);
        // Contraseña aleatoria que nadie conoce: la persona elige la suya con el enlace que le llega por correo.
        String passwordInicial = generarPasswordTemporal();
        Usuario usuario = new Usuario();
        usuario.setNombre(normalizarNombre(request.nombre()));
        usuario.setApellidos(normalizarNombre(request.apellidos()));
        usuario.setCi(ci);
        usuario.setEmail(email);
        usuario.setPassword(passwordEncoder.encode(passwordInicial));
        usuario.setEstado(Boolean.TRUE.equals(request.activo()) ? "activo" : "inactivo");
        // Flush antes del correo: si la BD rechaza algo, no se manda una clave de una cuenta inexistente.
        usuarioRepository.saveAndFlush(usuario);
        UsuarioRolId urId = new UsuarioRolId();
        urId.setIdUsuario(usuario.getId());
        urId.setIdRol(rol.getId());
        UsuarioRol usuarioRol = new UsuarioRol();
        usuarioRol.setId(urId);
        usuarioRol.setIdUsuario(usuario);
        usuarioRol.setIdRol(rol);
        usuarioRolRepository.save(usuarioRol);
        // Si el rol es DOCENTE, crear fila en tabla docente (si no existe ya)
        sincronizarDocente(usuario, rolNombre);
        guardarDatosDocente(usuario.getId(), rolNombre, request.docente());
        if (conMaterias) docenteMateriaService.asignar(usuario.getId(), request.idMaterias(), request.grupos());
        String nombreCompleto = usuario.getNombre() + " " + usuario.getApellidos();
        // Un enlace de un solo uso (72 h) para elegir la contraseña; nunca se devuelve en la respuesta HTTP.
        // Si el envío falla, la excepción revierte el registro.
        boolean enviado = enviarEnlaceDeAcceso(usuario, nombreCompleto);
        auditoriaService.registrar("USUARIO_CREADO", Map.of("idUsuario", usuario.getId(), "nombre", nombreCompleto,
                "email", usuario.getEmail(), "rol", rolNombre, "estado", usuario.getEstado()));
        avisarEnVivo(CAMBIO_USUARIO, null);
        return new RegisterUserResponse(
                usuario.getId(),
                nombreCompleto,
                usuario.getEmail(),
                rolNombre,
                null,
                enviado
                        ? "Usuario registrado. Le enviamos un enlace para crear su contraseña (vence en 72 horas)."
                        : "Usuario registrado, pero el correo está deshabilitado: no se envió el enlace de acceso."
        );
    }

    private boolean enviarEnlaceDeAcceso(Usuario usuario, String nombreCompleto) {
        String enlace = enlaceAccesoService.crear(usuario, EnlaceAccesoService.VIGENCIA_ACCESO);
        return emailService.enviarAcceso(usuario.getEmail(), nombreCompleto, enlace, EnlaceAccesoService.VIGENCIA_ACCESO.toHours());
    }

    /**
     * «Reenviar acceso»: un enlace nuevo para elegir la contraseña (los anteriores dejan de servir). Para quien no
     * recibió el correo, se le venció el enlace o se corrigió su correo. Solo cuentas activas del personal.
     */
    @Transactional
    public String reenviarAcceso(Integer id) {
        Usuario usuario = buscarUsuarioDelPersonal(id);
        if (!"activo".equalsIgnoreCase(usuario.getEstado())) {
            throw new IllegalArgumentException("La cuenta está inactiva: actívala antes de reenviar el acceso.");
        }
        String nombreCompleto = usuario.getNombre() + " " + usuario.getApellidos();
        boolean enviado = enviarEnlaceDeAcceso(usuario, nombreCompleto);
        auditoriaService.registrar("ACCESO_REENVIADO", Map.of("idUsuario", usuario.getId(), "nombre", nombreCompleto,
                "email", usuario.getEmail()));
        return enviado
                ? "Le enviamos a " + usuario.getEmail() + " un enlace nuevo para crear su contraseña (vence en 72 horas)."
                : "El correo está deshabilitado: no se envió el enlace de acceso.";
    }
    /**
     * El CI y el correo de un estudiante son suyos: si una cuenta del personal los usara, el estudiante ya no podría
     * activar la suya («Ya existe una cuenta con tu correo o tu CI»). null = no se revisa ese dato.
     */
    private void noEsDeUnEstudiante(String email, String ci) {
        if (email != null && estudianteRepository.existsByEmailIgnoreCase(email)) {
            throw EmailDuplicadoException.conMensaje("El correo " + email
                    + " es de un estudiante: no puede usarse para una cuenta del personal.");
        }
        if (ci != null && estudianteRepository.existsByCiIgnoreCase(ci)) {
            throw CiDuplicadoException.conMensaje("El CI " + ci
                    + " es de un estudiante: no puede usarse para una cuenta del personal.");
        }
    }

    /**
     * Actualiza los datos de un usuario existente.
     */
    @Transactional
    public RegisterUserResponse actualizar(Integer id, RegisterUserRequest request) {
        // 1. Buscar el usuario existente (Ya recibe Integer correctamente)
        Usuario usuario = buscarUsuarioDelPersonal(id);
        // 2. Validar si el correo o el CI cambiaron y ya pertenecen a otro usuario
        String email = normalizarEmail(request.email());
        // Una cuenta del personal creada antes con @est.umss.edu sigue igual; solo no se puede pasar a ese dominio.
        if (!usuario.getEmail().equalsIgnoreCase(email)) dominioDelPersonal(email);
        String ci = request.ci().trim();
        if (!usuario.getEmail().equalsIgnoreCase(email)
                && usuarioRepository.findByEmail(email).isPresent()) {
            throw new EmailDuplicadoException(email);
        }
        if (usuarioRepository.existsByCiAndIdNot(ci, id)) {
            throw new CiDuplicadoException(ci);
        }
        // Solo si cambian: las cuentas de prueba del laboratorio ya usan correos de estudiante y se deben poder editar.
        noEsDeUnEstudiante(usuario.getEmail().equalsIgnoreCase(email) ? null : email, ci.equals(usuario.getCi()) ? null : ci);
        // 3. Validar el rol
        String rolNombre = request.rol().toUpperCase();
        Rol rol = buscarRolDePersonal(rolNombre);
        // 4. Actualizar campos personales y de estado (nombre/apellidos en formato Título)
        usuario.setNombre(normalizarNombre(request.nombre()));
        usuario.setApellidos(normalizarNombre(request.apellidos()));
        usuario.setCi(ci);
        usuario.setEmail(email);
        usuario.setEstado(Boolean.TRUE.equals(request.activo()) ? "activo" : "inactivo");
        usuarioRepository.save(usuario);
        if (!Boolean.TRUE.equals(request.activo()) && notificacionEnVivo != null) {
            notificacionEnVivo.cortarConexiones(usuario.getId(), null, null);
        }
        // 5. Borrar el rol antiguo antes de asignar el nuevo
        usuarioRolRepository.deleteByUsuarioId(id); 
        // 6. Asignar el nuevo rol actualizado
        UsuarioRolId urId = new UsuarioRolId();
        urId.setIdUsuario(usuario.getId());
        urId.setIdRol(rol.getId());
        UsuarioRol usuarioRol = new UsuarioRol();
        usuarioRol.setId(urId);
        usuarioRol.setIdUsuario(usuario);
        usuarioRol.setIdRol(rol);
        usuarioRolRepository.save(usuarioRol);
        // Si el nuevo rol es DOCENTE, crear/mantener fila en tabla docente
        sincronizarDocente(usuario, rolNombre);
        guardarDatosDocente(usuario.getId(), rolNombre, request.docente());
        String nombreCompleto = usuario.getNombre() + " " + usuario.getApellidos();
        auditoriaService.registrar("USUARIO_EDITADO", Map.of("idUsuario", usuario.getId(), "nombre", nombreCompleto,
                "email", usuario.getEmail(), "rol", rolNombre, "estado", usuario.getEstado()));
        avisarEnVivo(CAMBIO_USUARIO, null);
        return new RegisterUserResponse(
                usuario.getId(),
                nombreCompleto,
                usuario.getEmail(),
                rolNombre,
                null,
                "Usuario actualizado correctamente"
        );
    }
    /**
     * Bloquea (inactivo) o desbloquea (activo) a un usuario desde el listado.
     * Desbloquear también levanta el bloqueo temporal por intentos fallidos.
     * El cambio surte efecto en la siguiente petición del usuario: JwtAuthFilter relee su estado.
     *
     * @throws UsuarioNoEncontradoException si no existe (404)
     * @throws IllegalArgumentException     si el administrador intenta bloquear su propia cuenta (400)
     */
    @Transactional
    public UsuarioListResponse cambiarEstado(Integer id, boolean activo, String emailSolicitante) {
        Usuario usuario = buscarUsuarioDelPersonal(id);
        if (!activo && usuario.getEmail().equalsIgnoreCase(emailSolicitante)) {
            throw new IllegalArgumentException("No puedes bloquear tu propia cuenta.");
        }
        usuario.setEstado(activo ? "activo" : "inactivo");
        if (activo) {
            usuario.setIntentosFallidos(0);
            usuario.setBloqueadoHasta(null);
        }
        usuarioRepository.save(usuario);
        // Desactivado: se cortan sus conexiones en vivo (dejan de llegarle avisos en las pantallas abiertas).
        if (!activo && notificacionEnVivo != null) notificacionEnVivo.cortarConexiones(usuario.getId(), null, null);
        auditoriaService.registrar(activo ? "USUARIO_DESBLOQUEADO" : "USUARIO_BLOQUEADO",
                Map.of("idUsuario", usuario.getId(), "nombre", usuario.getNombre() + " " + usuario.getApellidos(),
                        "email", usuario.getEmail(), "estado", usuario.getEstado()));
        avisarEnVivo(CAMBIO_USUARIO, null);
        return aListResponse(usuario);
    }

    /**
     * CSV con los usuarios que cumplen los mismos filtros del listado, sin paginar,
     * ordenados por nombre. Separador ';' y BOM para que Excel en español lo abra en columnas.
     */
    @Transactional(readOnly = true)
    public byte[] exportarCsv(String search, String rol, String estado) {
        List<UsuarioListResponse> filas = usuarioRepository.buscar(
                        escaparComodinesLike(com.nexacore.examenes.utils.TextoBusqueda.sinTildes(normalizar(search))),
                        normalizar(rol).toUpperCase(Locale.ROOT),
                        normalizar(estado).toLowerCase(Locale.ROOT),
                        Pageable.unpaged())
                .stream()
                .sorted(Comparator.comparing(Usuario::getNombre, String.CASE_INSENSITIVE_ORDER)
                        .thenComparing(Usuario::getApellidos, String.CASE_INSENSITIVE_ORDER))
                .map(this::aListResponse)
                .toList();

        var out = new ByteArrayOutputStream();
        var formato = CSVFormat.DEFAULT.builder()
                .setDelimiter(';')
                .setRecordSeparator("\n")
                .setHeader("id", "nombre", "apellidos", "ci", "email", "rol", "estado")
                .build();
        try (var writer = new OutputStreamWriter(out, StandardCharsets.UTF_8)) {
            // El BOM va antes de crear el printer: CSVPrinter escribe el encabezado al construirse.
            writer.write('\uFEFF');
            var printer = new CSVPrinter(writer, formato);
            for (UsuarioListResponse u : filas) {
                printer.printRecord(u.id(), u.nombre(), u.apellidos(), u.ci(), u.email(), u.rol(), u.estado());
            }
            printer.flush();
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo generar el CSV de usuarios.", e);
        }
        return out.toByteArray();
    }

    /** Devuelve los roles de personal para el selector del formulario (sin el rol ESTUDIANTE). */
    public List<Rol> listarRoles() {
        return rolRepository.findAll().stream()
                .filter(rol -> !Rol.ESTUDIANTE.equals(rol.getNombre()))
                .toList();
    }

    /**
     * Usuario del personal. La cuenta de un estudiante se gestiona desde Estudiantes, por eso aquí
     * responde como si no existiera.
     */
    private Usuario buscarUsuarioDelPersonal(Integer id) {
        Usuario usuario = usuarioRepository.findById(id)
                .orElseThrow(() -> new UsuarioNoEncontradoException(id));
        if (estudianteRepository.existsByIdUsuario(id)) {
            throw new UsuarioNoEncontradoException(id);
        }
        return usuario;
    }

    /**
     * Busca un rol que se pueda asignar al personal. El rol ESTUDIANTE es solo para la cuenta de
     * un estudiante y no se asigna desde la gestión de usuarios.
     */
    private Rol buscarRolDePersonal(String rolNombre) {
        if (Rol.ESTUDIANTE.equals(rolNombre)) {
            throw new IllegalArgumentException(
                    "El rol ESTUDIANTE es solo para la cuenta de un estudiante; no se asigna a usuarios del personal.");
        }
        return rolRepository.findByNombre(rolNombre)
                .orElseThrow(() -> new RolInvalidoException(rolNombre));
    }
    /**
     * Crea un nuevo rol en el sistema.
     *
     * @throws RolDuplicadoException si ya existe un rol con ese nombre
     */
    @Transactional
    public Rol crearRol(CrearRolRequest request) {
        String nombre = request.nombre().toUpperCase();
        if (rolRepository.findByNombre(nombre).isPresent()) {
            throw new RolDuplicadoException(nombre);
        }
        Rol rol = new Rol();
        rol.setNombre(nombre);
        return rolRepository.save(rol);
    }
    /**
     * Lista los usuarios registrados de forma paginada, ordenados por nombre ascendente
     * (tarea B1), con búsqueda y filtros opcionales combinables (tarea B2).
     *
     * Valores fuera de rango se ajustan en lugar de fallar:
     * page negativo pasa a 0 y size queda entre 1 y 100.
     *
     * Los filtros null o en blanco no se aplican. El filtrado ocurre en la base de datos.
     * El mapeo a DTO ocurre dentro de la transacción porque usuarioRoles es LAZY.
     *
     * @param search texto parcial a buscar en nombre, apellidos, email o CI (sin distinguir mayúsculas)
     * @param rol    ADMIN, DOCENTE o CONTROL (sin distinguir mayúsculas)
     * @param estado activo o inactivo (sin distinguir mayúsculas)
     */
    @Transactional(readOnly = true)
    public PageResponse<UsuarioListResponse> listar(int page, int size, String search, String rol, String estado) {
        int paginaValida = Math.max(page, 0);
        int tamanoValido = Math.min(Math.max(size, 1), TAMANO_MAXIMO_PAGINA);
        PageRequest pageable = PageRequest.of(paginaValida, tamanoValido, Sort.by("nombre").ascending());
        Page<Usuario> usuarios = usuarioRepository.buscar(
                escaparComodinesLike(com.nexacore.examenes.utils.TextoBusqueda.sinTildes(normalizar(search))),
                normalizar(rol).toUpperCase(Locale.ROOT),
                normalizar(estado).toLowerCase(Locale.ROOT),
                pageable);
        return PageResponse.de(usuarios.map(this::aListResponse));
    }
    /** Convierte null o texto en blanco a cadena vacía, que la consulta interpreta como "sin filtro". */
    private String normalizar(String valor) {
        return valor == null ? "" : valor.trim();
    }
    /** Escapa \, % y _ para que el texto buscado se compare literalmente y no como comodín de LIKE. */
    private String escaparComodinesLike(String valor) {
        return valor.replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_");
    }
    /** Convierte la entidad al DTO del listado, sin exponer el password. */
    private UsuarioListResponse aListResponse(Usuario usuario) {
        String titulo = docenteRepository.findById(usuario.getId())
                .map(Docente::getTitulo)
                .filter(valor -> valor != null && !valor.isBlank())
                .orElse(null);
        return new UsuarioListResponse(
                usuario.getId(),
                usuario.getNombre(),
                usuario.getApellidos(),
                usuario.getEmail(),
                usuario.getCi(),
                obtenerPrimerRol(usuario),
                usuario.getEstado(),
                titulo,
                bloqueoVigente(usuario),
                usuarioFotoService != null && usuarioFotoService.tiene(usuario.getId()) ? "/usuarios/" + usuario.getId() + "/foto" : null
        );
    }

    /** Foto de perfil del personal (V54); por campo para no cambiar el constructor. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private UsuarioFotoService usuarioFotoService;

    /** Fin del bloqueo por intentos fallidos si sigue vigente; null si ya venció o no hay bloqueo. */
    private static LocalDateTime bloqueoVigente(Usuario usuario) {
        LocalDateTime hasta = usuario.getBloqueadoHasta();
        return hasta != null && LocalDateTime.now().isBefore(hasta) ? hasta : null;
    }
    /**
     * Genera una contraseña provisional de 10 caracteres usando SecureRandom.
     * Excluye caracteres ambiguos (0/O, 1/l/I) para facilitar la lectura.
     */
    private String generarPasswordTemporal() {
        StringBuilder sb = new StringBuilder(10);
        for (int i = 0; i < 10; i++) {
            sb.append(CARACTERES.charAt(RANDOM.nextInt(CARACTERES.length())));
        }
        return sb.toString();
    }
    /** Devuelve el nombre del primer rol del usuario, o "SIN_ROL" si no tiene ninguno. */
    private String obtenerPrimerRol(Usuario usuario) {
        if (usuario.getUsuarioRoles() == null) {
            return SIN_ROL;
        }
        return usuario.getUsuarioRoles().stream()
                .map(UsuarioRol::getIdRol)
                .filter(Objects::nonNull)
                .map(Rol::getNombre)
                .filter(Objects::nonNull)
                .findFirst()
                .orElse(SIN_ROL);
    }
    /**
     * Devuelve las estadísticas agregadas de usuarios del sistema.
     */
    @Transactional(readOnly = true)
    public UsuarioStatsResponse obtenerEstadisticas() {
        long total = usuarioRepository.contarPersonal();
        long administradores = usuarioRepository.countByRolNombre("ADMIN");
        long docentes = usuarioRepository.countByRolNombre("DOCENTE");
        long personalControl = usuarioRepository.countByRolNombre("CONTROL");
        long activos = usuarioRepository.contarPersonalPorEstado("activo");
        long inactivos = usuarioRepository.contarPersonalPorEstado("inactivo");
        return new UsuarioStatsResponse(
                total,
                administradores,
                docentes,
                personalControl,
                activos,
                inactivos
        );
    }

    /**
     * Guarda nombres y apellidos en formato Título (ej. Rodrigo Figueroa).
     * Elimina espacios extremos, colapsa espacios dobles y rechaza la misma letra repetida.
     */
    /** Los correos se guardan en minúsculas: "Ana@UMSS.edu.bo" y "ana@umss.edu.bo" son el mismo usuario. */
    /**
     * Correo del personal a partir del nombre: primer nombre y primer apellido, sin tildes ni ñ, en minúsculas
     * («Ana María Rojas Vidal» → ana.rojas@umss.edu). Si ya lo usa un usuario o un estudiante: ana.rojas2, ana.rojas3…
     * Lo usan la importación (que ya no pide el correo) y el formulario (como sugerencia que se puede editar).
     * Vacío si el nombre o los apellidos no tienen letras.
     */
    public String correoSugerido(String nombre, String apellidos) {
        String primero = correoBase(nombre, apellidos);
        if (primero.isEmpty()) return "";
        String base = primero.substring(0, primero.indexOf('@'));
        for (int n = 1; ; n++) {
            String candidato = base + (n == 1 ? "" : String.valueOf(n)) + "@" + DOMINIO_PERSONAL;
            if (usuarioRepository.findByEmail(candidato).isEmpty() && !estudianteRepository.existsByEmailIgnoreCase(candidato)) {
                return candidato;
            }
        }
    }

    public static final String DOMINIO_PERSONAL = "umss.edu";

    /** nombre.apellido@umss.edu sin mirar si ya existe; vacío si el nombre o los apellidos no tienen letras. */
    public static String correoBase(String nombre, String apellidos) {
        String n = parteDeCorreo(nombre), a = parteDeCorreo(apellidos);
        return n.isEmpty() || a.isEmpty() ? "" : n + "." + a + "@" + DOMINIO_PERSONAL;
    }

    /** La primera palabra, sin tildes ni ñ y solo con letras y números. */
    static String parteDeCorreo(String texto) {
        String palabra = texto == null ? "" : texto.trim().split("\\s+")[0];
        return java.text.Normalizer.normalize(palabra, java.text.Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
    }

    /** Dominios del personal: @umss.edu y @umss.edu.bo. El de estudiantes (@est.umss.edu) es solo de su cuenta. */
    public static final String MSG_DOMINIO_PERSONAL =
            "El personal usa su correo @umss.edu (o @umss.edu.bo); @est.umss.edu es solo para las cuentas de estudiantes.";

    static void dominioDelPersonal(String email) {
        String dominio = email == null ? "" : email.substring(email.lastIndexOf('@') + 1).toLowerCase(Locale.ROOT);
        if (!dominio.equals("umss.edu") && !dominio.equals("umss.edu.bo")) {
            throw new IllegalArgumentException(MSG_DOMINIO_PERSONAL);
        }
    }

    private static String normalizarEmail(String valor) {
        return valor.trim().toLowerCase(Locale.ROOT);
    }

    private static String normalizarNombre(String valor) {
        if (valor == null) {
            return null;
        }
        Locale locale = Locale.forLanguageTag("es-BO");
        String normalizado = aFormatoTitulo(
                valor.trim().replaceAll("\\s{2,}", " "),
                locale);
        String soloLetras = normalizado.replaceAll("[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]", "");
        if (soloLetras.length() >= 2) {
            String upper = soloLetras.toUpperCase(locale);
            char primera = upper.charAt(0);
            boolean mismaLetra = true;
            for (int i = 1; i < upper.length(); i++) {
                if (upper.charAt(i) != primera) {
                    mismaLetra = false;
                    break;
                }
            }
            if (mismaLetra) {
                throw new IllegalArgumentException(
                        "El nombre o apellido no puede ser la misma letra repetida");
            }
        }
        return normalizado;
    }

    /**
     * Si el rol es DOCENTE y no tiene fila en docente, la crea.
     * No borra la fila al pasar a ADMIN/CONTROL: paralelo y examen siguen
     * apuntando a ese docente y un DELETE rompe la FK.
     */
    @Transactional
    private void sincronizarDocente(Usuario usuario, String rolNombre) {
        if (!"DOCENTE".equals(rolNombre) || docenteRepository.existsById(usuario.getId())) {
            return;
        }
        entityManager.createNativeQuery(
                "INSERT INTO docente (id_usuario, categoria) VALUES (:id, 'INTERINO') ON CONFLICT (id_usuario) DO NOTHING")
                .setParameter("id", usuario.getId())
                .executeUpdate();
    }

    /** Título, especialidad y categoría del DOCENTE (solo el ADMIN los registra o cambia). Vacío = sin dato. */
    private void guardarDatosDocente(Integer idUsuario, String rolNombre, com.nexacore.examenes.dto.DatosDocenteRequest datos) {
        if (datos == null || !"DOCENTE".equals(rolNombre)) return;
        entityManager.createNativeQuery("UPDATE docente SET titulo = :titulo, especialidad = :especialidad, "
                        + "categoria = COALESCE(:categoria, categoria) WHERE id_usuario = :id")
                .setParameter("titulo", vacioANull(datos.titulo()))
                .setParameter("especialidad", enFormatoOracion(vacioANull(datos.especialidad())))
                .setParameter("categoria", vacioANull(datos.categoria()))
                .setParameter("id", idUsuario)
                .executeUpdate();
    }

    /** «  bases   DE datos » → «Bases de datos»: un espacio entre palabras, mayúscula inicial y el resto en minúscula. */
    static String enFormatoOracion(String valor) {
        if (valor == null) return null;
        String t = valor.strip().replaceAll("\\s+", " ").toLowerCase(java.util.Locale.forLanguageTag("es"));
        return t.isEmpty() ? null : Character.toUpperCase(t.charAt(0)) + t.substring(1);
    }

    private static String vacioANull(String valor) {
        return valor == null || valor.isBlank() ? null : valor.strip();
    }

    /** Datos profesionales del docente, para editarlos (null si el usuario no es docente). */
    @Transactional(readOnly = true)
    public com.nexacore.examenes.dto.DatosDocenteRequest datosDocente(Integer idUsuario) {
        // Con SQL directo, igual que al guardar: así no se lee una copia vieja en memoria.
        List<?> filas = entityManager.createNativeQuery("SELECT titulo, especialidad, categoria FROM docente WHERE id_usuario = :id")
                .setParameter("id", idUsuario).getResultList();
        if (filas.isEmpty()) return null;
        Object[] f = (Object[]) filas.get(0);
        return new com.nexacore.examenes.dto.DatosDocenteRequest((String) f[0], (String) f[1], (String) f[2]);
    }

    /** Primera letra mayúscula y resto minúsculas por palabra (respeta ' y -). */
    private static String aFormatoTitulo(String valor, Locale locale) {
        StringBuilder out = new StringBuilder(valor.length());
        boolean nuevaPalabra = true;
        for (int i = 0; i < valor.length(); ) {
            int cp = valor.codePointAt(i);
            i += Character.charCount(cp);
            if (cp == ' ' || cp == '\'' || cp == '-') {
                out.appendCodePoint(cp);
                nuevaPalabra = true;
                continue;
            }
            String ch = new String(Character.toChars(cp));
            if (nuevaPalabra) {
                out.append(ch.toUpperCase(locale));
                nuevaPalabra = false;
            } else {
                out.append(ch.toLowerCase(locale));
            }
        }
        return out.toString();
    }
}
