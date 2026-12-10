# SIGEX — Sistema de Gestión de Exámenes masivos

Sistema Informático para la Gestión, Validación y Control de Ingreso de Estudiantes durante la Realización de
Exámenes Masivos.

**NexaCore Arquitectura de Software S.R.L.**
Convocatoria CPTIS-452026-2026 | UMSS — Taller de Ingeniería de Software

| | |
|---|---|
| Sistema en producción | https://nexacore.apps.cs.umss.edu.bo |
| API | https://nexacore-api.apps.cs.umss.edu.bo/api/v1 |
| Manuales | Instalación, Técnico y de Usuario (entregados con la documentación del proyecto) |

---

## Requisitos Previos

Instala esto en tu PC antes de empezar:

| Herramienta | Versión requerida | Link |
|---|---|---|
| Git | Última | https://git-scm.com |
| Java JDK | **21** (Temurin recomendado) | https://adoptium.net/es |
| Docker Desktop | Última | https://www.docker.com |
| Node.js | **20.19.0 estrictamente** | https://nodejs.org |
| pnpm | >= 8 | `npm install -g pnpm` |

> Maven **no necesitas instalarlo** — el proyecto incluye Maven Wrapper (`./mvnw`).

---

## Levantar el proyecto (primera vez)

### 1. Clonar y ubicarse en la rama de desarrollo

```bash
git clone https://github.com/Rodrigo110620/nexacore-sigex.git
cd nexacore-sigex
git checkout develop
```

### 2. Configurar variables de entorno

```bash
# Linux / macOS
cp .env.example .env

# Windows (CMD)
copy .env.example .env
```

Abre el `.env` y ajusta al menos `DOCKER_DB_PASSWORD` y `JWT_SECRET`.
El backend carga este archivo automáticamente al arrancar (no hace falta exportar variables a mano).

### 3. Levantar la base de datos

```bash
docker compose -f docker-compose.dev.yml up -d
```

Esto levanta PostgreSQL en `:5432` y PgAdmin en `:5050` (solo para desarrollo).

### 4. Ejecutar el backend

```bash
cd backend
./mvnw spring-boot:run          # Linux / macOS
mvnw.cmd spring-boot:run        # Windows
```

> En IntelliJ o VS Code: abrir la carpeta `backend` y pulsar el botón Run.

### 5. Ejecutar el frontend

```bash
cd frontend
pnpm install
pnpm dev
```

---

## URLs locales

| Servicio | URL |
|---|---|
| Frontend (React) | http://localhost:3000 (si está ocupado: 3001, 3002…) |
| Backend API | http://localhost:8080/api/v1 |
| Health check | http://localhost:8080/api/v1/health |
| Swagger UI | http://localhost:8080/api/v1/swagger-ui/index.html |
| PgAdmin | http://localhost:5050 |

**Móvil / otra PC (misma WiFi):** arranca el front con `pnpm dev` y abre `http://<IP-de-tu-PC>:3000`. El front usa `/api/v1` y Vite hace proxy al backend; no hace falta poner la IP en `VITE_API_BASE_URL`. Puerto del front: `FRONTEND_PORT` en `.env`.

### Cámara QR desde el celular por HTTPS local

HTTP por IP permite abrir la aplicación, pero la cámara requiere un contexto
seguro. Para usar el lector existente en la misma WiFi:

1. Obtén externamente un certificado PEM y su clave privada PEM para la IP o
   nombre de la computadora (incluido en el SAN). El certificado y su cadena
   deben ser confiables para el navegador del celular. No basta con omitir una
   advertencia. Conserva la clave fuera del repositorio y no la copies al teléfono.
2. Conserva `VITE_API_BASE_URL=/api/v1` en `.env`. En `.env.https.local` de la
   raíz (ignorado por Git) configura las rutas absolutas o relativas a esa raíz:

   ```dotenv
   DEV_HTTPS_CERT_PATH=C:/certificados-sigex/lan-cert.pem
   DEV_HTTPS_KEY_PATH=C:/certificados-sigex/lan-key.pem
   ```

3. Desde `frontend`, con Node 20.19.0, usa `pnpm dev --mode https`; en Windows
   puedes evitar otro Node/pnpm del PATH ejecutando directamente:
   `& 'C:\Program Files\nodejs\node.exe' node_modules/vite/bin/vite.js --mode https`.
   Si ya hay un frontend en uso, añade `--port 3001 --strictPort` para no reemplazarlo.
   Abre `https://<IP-de-tu-PC>:<puerto-que-indique-Vite>` desde el celular. La red
   y el firewall deben permitir acceder a ese puerto. El backend conserva su
   conexión HTTP local a través del proxy `/api`; no necesita exponerse al celular.
4. Comprueba `window.isSecureContext === true`, permite la cámara y escanea un
   QR válido SIGEX2 o SIGEX3. Repite en escritorio, reescanea y verifica que al
   salir se apague la cámara. Registra dispositivo, navegador y resultado.

Sin el perfil `https` ni rutas TLS en `.env`, se conserva HTTP. Si se configura
solo una o un archivo no se puede leer, Vite falla al iniciar. HMR usa `wss` con
HTTPS si defines `VITE_HMR_HOST`. Estas opciones no configuran TLS en el build ni en producción.
La configuración no genera certificados ni instala confianza; la validación en
un celular real sigue siendo necesaria para cerrar esta mejora.

---

## Convenciones del equipo

### Ramas

```
main        → producción (solo merge de develop con PR revisada)
develop     → integración continua (rama principal de trabajo)
feature/descripcion-corta  → nueva funcionalidad
fix/descripcion-corta      → corrección de bug
```

**Regla:** Nadie hace push directo a `main`. Todo va a `develop` mediante Pull Request revisada por al menos 1 compañero.

### Commits

Usamos [Conventional Commits](https://www.conventionalcommits.org/es/):

```
feat: agregar endpoint de login JWT
fix: corregir validación de código QR duplicado
refactor: extraer lógica de examen a ExamenService
docs: actualizar README con pasos de instalación
chore: agregar migración V2 de esquema BD
test: agregar test de integración para HealthController
```

### Migraciones de base de datos

- Cada cambio de esquema va en un archivo nuevo: `V2__descripcion.sql`, `V3__descripcion.sql`...
- **Nunca modificar, renombrar ni borrar** archivos `V_` ya commiteados. Borrar el archivo no deshace lo que
  la migración hizo en las bases donde ya se aplicó. Para corregirla, agrega una migración nueva
  (como la `V33`, que quita una restricción que dejó una `V30` que ya no existe).
- Antes de crear una migración, revisa en `develop` cuál es el último número para no repetirlo con otra rama.
- Los archivos van en `backend/src/main/resources/db/migration/`.
- `PostgresIntegracionTests` aplica todas las migraciones en un PostgreSQL real (con Docker) y comprueba que
  Hibernate valide el esquema. Si falla, la migración tiene un problema.
- **Cuidado con `DB_TARGET=supabase` en tu `.env`:** al arrancar el backend, Flyway migra la base compartida
  del equipo. Para probar migraciones nuevas usa `DB_TARGET=docker`.
- Si una migración ya aplicada se edita, el backend **no arranca** ("Validate failed: checksum mismatch").
  Es a propósito: revierte la edición y crea una migración nueva. `FLYWAY_REPARAR=true` alinea los
  checksums, pero úsalo solo una vez y sabiendo por qué.

---

## Pruebas

```bash
cd backend  && ./mvnw test                 # backend: JUnit, Spring Boot Test y Testcontainers
cd frontend && TZ=UTC pnpm test            # frontend: Vitest y Testing Library
cd frontend && pnpm typecheck && pnpm lint
```

Las mismas comprobaciones corren en GitHub Actions en cada pull request a `develop` y `main`.

---

## Despliegue (servidor del laboratorio)

Producción corre en el servidor del Laboratorio de Computación de la FCyT, administrado con **Coolify**:
frontend en https://nexacore.apps.cs.umss.edu.bo y API en https://nexacore-api.apps.cs.umss.edu.bo/api/v1.

- **Solo `main` despliega:** al fusionar un pull request de `develop` a `main`, el laboratorio reconstruye
  y vuelve a levantar el sistema. Al arrancar, el backend aplica con Flyway las migraciones pendientes.
- `docker-compose.yml` es el de ese servidor: levanta **solo el backend y el frontend** (Nginx), en la red
  externa `coolify`, sin publicar puertos (el proxy de Coolify los enruta). **La base de datos no está en
  este archivo:** es la PostgreSQL del laboratorio, indicada con `DB_HOST`, `DB_PORT`, `DOCKER_DB_NAME`,
  `DOCKER_DB_USER` y `DOCKER_DB_PASSWORD`.
- Las variables de entorno de producción las carga el laboratorio en su panel; no se modifica
  `docker-compose.yml` (sí el `Dockerfile`).
- El laboratorio no respalda la base de datos: el ADMIN descarga el respaldo en **Configuración → Respaldo**.

Para levantarlo en otro servidor con Docker, el paso a paso (red `coolify`, base de datos, variables y
verificación) está en el **Manual de Instalación**. En una computadora, para desarrollar o probar, usa los
pasos de «Levantar el proyecto» de arriba.

**Usuario inicial** (lo crean las migraciones): `201904725@est.umss.edu` / `Admin123*`. Cámbialo al
instalar, desde **Mi perfil**.

### Variables de entorno

- **Nunca** subir `.env` a Git. Solo `.env.example` con valores de ejemplo.
- Si agregas una variable nueva, actualiza `.env.example`.

---

## Estructura del proyecto

```
nexacore-sigex/
├── .env.example              Variables de entorno (plantilla)
├── docker-compose.yml        Servidor del laboratorio: backend + frontend (la base es externa)
├── docker-compose.dev.yml    Desarrollo: PostgreSQL + PgAdmin
├── backend/                  Spring Boot 3.5 / Java 21
│   ├── mvnw / mvnw.cmd       Maven Wrapper (no necesitas Maven instalado)
│   ├── pom.xml
│   └── src/main/java/com/nexacore/examenes/
│       ├── config/           CORS, Security, Swagger
│       ├── controllers/      Endpoints REST (HealthController, ...)
│       ├── dto/              Objetos de transferencia (request/response)
│       ├── exceptions/       Manejo global de errores
│       ├── models/           Entidades JPA
│       ├── repositories/     Interfaces Spring Data JPA
│       ├── security/         Filtros JWT, UserDetailsService
│       ├── services/         Lógica de negocio
│       └── utils/            Helpers
│   (migraciones de Flyway, V1 a V69: backend/src/main/resources/db/migration/)
└── frontend/                 React 18 + Vite + TypeScript + Tailwind
    └── src/
        ├── components/       Componentes reutilizables
        ├── context/          Contextos globales (AuthContext, ...)
        ├── hooks/            Custom hooks
        ├── pages/            Páginas por módulo
        │   ├── Login/              Inicio de sesión, activar cuenta y contraseña
        │   ├── Dashboard/          Inicio de cada rol
        │   ├── Examenes/           Exámenes y su detalle
        │   ├── Control/            Control de ingreso en la puerta
        │   ├── panel_admin/        Usuarios, estudiantes, reportes, configuración y mesa de ayuda
        │   └── PortalEstudiante/   Portal del estudiante (sus exámenes y su QR)
        ├── routes/           Definición de rutas React Router
        ├── services/         api.ts — cliente axios centralizado
        ├── types/            Tipos TypeScript globales
        └── utils/            Helpers / formatters
```

---

## Sprints (según propuesta técnica)

| Sprint | Período | Entregable |
|---|---|---|
| Sprint 1 | 31 ago – 18 sep 2026 | Arquitectura, BD, auth base. Deploy v0.1 |
| Sprint 2 | 19 sep – 08 oct 2026 | UX/UI Mobile-First, aulas, roles. Deploy v0.2 |
| Sprint 3 | 09 oct – 28 oct 2026 | Control de ingreso, QR. Deploy v0.3 |
| Sprint 4 | 29 oct – 18 nov 2026 | Auditoría, excepciones, reportes. Deploy v0.4 |
| Sprint 5 | 19 nov – 07 dic 2026 | Pruebas de estrés, manuales, capacitación. Deploy v1.0 |

---

## Equipo NexaCore

| Rol | Integrante |
|---|---|
| Product Owner / Rep. Legal | Lia Cárdenas Morales |
| Scrum Master | Aaron David Rafael Montaño |
| Dev Team | Rodrigo Figueroa Camacho |
| Dev Team | Fernando Pereira Torrico |
| QA de desarrollo | Wilber Ojeda Valente |
| Dev Team | Marcelo Vallejos Tinta |
