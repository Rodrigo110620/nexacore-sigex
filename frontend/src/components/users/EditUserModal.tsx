import { X, Info, Check, CircleAlert, Mail, Dot, UserRoundPen } from 'lucide-react';
import { useEffect, useState } from 'react';
import api from '../../services/api';
import { reenviarAcceso } from '../../services/userService';
import PersonalInfoSection from '../admin/PersonalInfoSection';
import { ConfirmDiscardDialog } from '../examenes/ExamFormDialogs';
import CredentialsSection from '../admin/CredentialsSection';
import SelectorMaterias from '../admin/SelectorMaterias';
import { asignarMateriasAlDocente, gruposPorMateria, materiasDelDocente, type MateriaDto } from '../../services/materiaService';
import {
  type FormErrors,
  type RegisterUserFormState,
  type Rol,
} from '../../types/usuario.types';
import {
  hasErrors,
  sanitizeNombreInput,
  validateApellidos,
  validateDocumento,
  validateStaffEmail,
  validateForm,
  validateNombre,
  validateRol,
} from '../../utils/validators';
import DatosDocenteCampos from '../admin/DatosDocenteCampos';
import { DATOS_DOCENTE_INICIALES, errorEspecialidad, normalizarEspecialidad, type DatosDocente } from '../../utils/datosDocente';

interface User {
  id?: string | number;
  nombre?: string;
  apellidos?: string;
  ci?: string;
  email?: string;
  rol?: string;
  estado?: string;
}

interface EditUserModalProps {
  isOpen: boolean;
  onClose: () => void;
  user?: User | null;
  onSaveSuccess?: (updatedUser: unknown) => void;
}

function buildFormFromUser(user?: User | null): RegisterUserFormState {
  return {
    nombre: user?.nombre || '',
    apellidos: user?.apellidos || '',
    tipoDocumento: 'CI',
    documento: user?.ci || '',
    email: user?.email || '',
    rol: (user?.rol as Rol) || 'DOCENTE',
    activo: user?.estado === 'activo',
    notificarEmail: false,
  };
}

export default function EditUserModal({ isOpen, onClose, user, onSaveSuccess }: EditUserModalProps) {
  const [form, setForm] = useState<RegisterUserFormState>(() => buildFormFromUser(user));
  const [errors, setErrors] = useState<FormErrors>({});
  const [generalError, setGeneralError] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [registeredEmail, setRegisteredEmail] = useState('');
  const [descartar, setDescartar] = useState(false);
  // «Reenviar acceso»: enlace nuevo para crear la contraseña (p. ej. si el correo no le llegó o se corrigió).
  const [reenvio, setReenvio] = useState<{ estado: 'enviando' | 'ok' | 'error'; mensaje?: string } | null>(null);
  // IMP-12: materias del docente (null mientras se cargan o si no es docente).
  const [materias, setMaterias] = useState<MateriaDto[] | null>(null);
  const [materiasIniciales, setMateriasIniciales] = useState<MateriaDto[]>([]);
  // Título, especialidad y categoría del docente (solo el ADMIN los cambia).
  const [datosDocente, setDatosDocente] = useState<DatosDocente>(DATOS_DOCENTE_INICIALES);
  const [errorEspecialidadDocente, setErrorEspecialidadDocente] = useState('');
  const [datosDocenteIniciales, setDatosDocenteIniciales] = useState<DatosDocente>(DATOS_DOCENTE_INICIALES);

  useEffect(() => {
    if (!isOpen || !user?.id || user.rol !== 'DOCENTE') return;
    let vigente = true;
    api.get<{ titulo: string | null; especialidad: string | null; categoria: DatosDocente['categoria'] } | ''>(`/usuarios/${user.id}/docente`)
      .then(({ data }) => {
        if (!vigente || !data) return;
        const datos: DatosDocente = { titulo: data.titulo ?? '', especialidad: data.especialidad ?? '', categoria: data.categoria ?? 'INTERINO' };
        setDatosDocente(datos);
        setDatosDocenteIniciales(datos);
      })
      .catch(() => undefined);
    return () => { vigente = false; };
  }, [isOpen, user?.id, user?.rol]);

  useEffect(() => {
    if (!isOpen || !user?.id || user.rol !== 'DOCENTE') return;
    let vigente = true;
    materiasDelDocente(Number(user.id))
      .then((lista) => {
        if (!vigente) return;
        setMaterias(lista);
        setMateriasIniciales(lista);
      })
      .catch(() => {
        if (vigente) setMaterias([]);
      });
    return () => { vigente = false; };
  }, [isOpen, user?.id, user?.rol]);

  if (!isOpen) return null;

  const esDocente = form.rol === 'DOCENTE';
  const listaMaterias = materias ?? [];
  // Cambian si cambia alguna materia o alguno de sus grupos.
  const idsDe = (l: MateriaDto[]) => l.map((m) => `${m.id}:${(m.grupos ?? []).join('|')}`).sort().join(',');
  const cambianMaterias = esDocente && idsDe(listaMaterias) !== idsDe(materiasIniciales);

  const handleChange = (field: keyof RegisterUserFormState, value: string | boolean | Rol) => {
    setForm({ ...form, [field]: value });
    if (errors[field as keyof FormErrors]) {
      setErrors({ ...errors, [field]: undefined });
    }
    if (generalError) setGeneralError('');
  };

  const handleBlur = (field: keyof RegisterUserFormState): string => {
  const value = form[field];
  if (typeof value !== 'string' || !value.trim()) return '';

  let error = '';
  if (field === 'nombre') error = validateNombre(value);
  if (field === 'apellidos') error = validateApellidos(value);
  if (field === 'documento') error = validateDocumento(value);
  // Una cuenta antigua con @est.umss.edu se edita sin cambiar el correo: solo se valida si lo cambian.
  if (field === 'email' && value.trim().toLowerCase() !== user?.email?.toLowerCase()) error = validateStaffEmail(value);
  if (field === 'rol') error = validateRol(value);

  if (error) setErrors({ ...errors, [field]: error });
  return error;
};

  const handleClose = () => {
    setErrors({});
    setGeneralError('');
    setSuccess(false);
    setRegisteredEmail('');
    setDescartar(false);
    onClose();
  };

  // BUG 11 (2.º test run): con cambios sin guardar, la X y Cancelar piden confirmar antes de descartar.
  const hayCambios = !success && (JSON.stringify(form) !== JSON.stringify(buildFormFromUser(user)) || cambianMaterias
    || (esDocente && JSON.stringify(datosDocente) !== JSON.stringify(datosDocenteIniciales)));
  const pedirCerrar = () => {
    if (loading) return;
    if (hayCambios) setDescartar(true);
    else handleClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError('');
    setSuccess(false);

    const cleanForm: RegisterUserFormState = {
      ...form,
      nombre: sanitizeNombreInput(form.nombre, { trimEnds: true }),
      apellidos: sanitizeNombreInput(form.apellidos, { trimEnds: true }),
      documento: form.documento.trim(),
      email: form.email.trim(),
    };

    const formErrors = validateForm(cleanForm);
    if (user?.email && cleanForm.email.toLowerCase() === user.email.toLowerCase()) {
      delete formErrors.email;
    }
    setErrors(formErrors);

    if (hasErrors(formErrors)) {
      setGeneralError('Por favor, completa todos los campos obligatorios');
      return;
    }
    const errorEsp = esDocente ? errorEspecialidad(datosDocente.especialidad) : null;
    setErrorEspecialidadDocente(errorEsp ?? '');
    if (errorEsp) {
      setGeneralError(`Especialidad: ${errorEsp}`);
      return;
    }
    if (esDocente && listaMaterias.length === 0) {
      setErrors({ ...formErrors, materias: 'Elige al menos una materia para el docente.' });
      setGeneralError('Elige al menos una materia para el docente.');
      return;
    }

    const docenteNormalizado = { ...datosDocente, especialidad: normalizarEspecialidad(datosDocente.especialidad) };
    setLoading(true);
    try {
      await api.put(`/usuarios/${user?.id}`, {
        nombre: cleanForm.nombre,
        apellidos: cleanForm.apellidos,
        ci: cleanForm.documento,
        email: cleanForm.email,
        rol: cleanForm.rol,
        activo: cleanForm.activo,
        notificarEmail: false,
        ...(esDocente ? { docente: docenteNormalizado } : {}),
      }, { _skipAutoLogout: true } as object);
      if (esDocente) { setDatosDocente(docenteNormalizado); setDatosDocenteIniciales(docenteNormalizado); }
      if (esDocente && (cambianMaterias || user?.rol !== 'DOCENTE')) {
        await asignarMateriasAlDocente(Number(user?.id), listaMaterias.map((m) => m.id), gruposPorMateria(listaMaterias));
        setMateriasIniciales(listaMaterias);
      }
      setRegisteredEmail(cleanForm.email);
      setSuccess(true);
      onSaveSuccess?.(cleanForm);
    } catch (err: unknown) {
      const error = err as {
        response?: {
          status?: number;
          data?: {
            mensaje?: string;
            campos?: Record<string, string>;
          };
        };
      };
      const status = error.response?.status;
      const data = error.response?.data;

      if (status === 409) {
        setGeneralError(data?.mensaje ?? 'El email ya está registrado.');
      } else if (status === 400) {
        if (data?.campos) {
          const fieldErrors: FormErrors = {};
          if (data.campos.email) fieldErrors.email = data.campos.email;
          if (data.campos.ci || data.campos.documento) {
            fieldErrors.documento = data.campos.ci || data.campos.documento;
          }
          if (data.campos.nombre) fieldErrors.nombre = data.campos.nombre;
          if (data.campos.apellidos) fieldErrors.apellidos = data.campos.apellidos;
          if (data.campos.rol) fieldErrors.rol = data.campos.rol;
          setErrors(fieldErrors);
          setGeneralError('Verifica los campos marcados en rojo.');
        } else {
          setGeneralError(data?.mensaje ?? 'Verifica los datos ingresados.');
        }
      } else if (status === 403) {
        setGeneralError('No tienes permisos para editar usuarios.');
      } else if (status === 401) {
        setGeneralError('Sesión expirada. Inicia sesión nuevamente.');
      } else {
        setGeneralError(data?.mensaje ?? 'Ocurrió un problema al intentar guardar los cambios. Intenta más tarde.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-end justify-center bg-[#011140]/25 pb-[calc(3.5rem+env(safe-area-inset-bottom))] sm:z-50 sm:items-center sm:bg-black/45 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-user-title"
    >
      <ConfirmDiscardDialog open={descartar} onStay={() => setDescartar(false)} onLeave={handleClose} />
      <div className="flex h-[70dvh] max-h-[680px] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-[#D8E3F5] bg-white shadow-2xl sm:h-auto sm:max-h-[min(90dvh,900px)] sm:rounded-2xl sm:border-gray-100">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-gray-100 px-4 pb-3 pt-2 sm:px-6 sm:pb-4 sm:pt-6">
          <div className="min-w-0 flex-1">
            <div aria-hidden="true" className="mx-auto mb-3 h-1 w-11 rounded-full bg-[#C4D2E7] sm:hidden" />
            <div className="flex items-center gap-2">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#E9F1FF] text-[#0439D9] sm:hidden">
                <UserRoundPen size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 id="edit-user-title" className="text-sm font-bold text-[#011140] sm:text-xl">
                  Editar Usuario
                </h2>
                <p className="mt-0.5 text-[11px] leading-snug text-gray-500 sm:mt-1 sm:text-xs">
                  <span className="sm:hidden">Modifica los datos del miembro</span>
                  <span className="hidden sm:inline">
                    Modifica los datos del usuario para mantener actualizada su información y sus roles de acceso.
                  </span>
                </p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={pedirCerrar}
            aria-label="Cerrar"
            className="mt-4 shrink-0 rounded-full bg-[#F1F6FF] p-2 text-[#627A9B] transition-colors hover:bg-gray-100 hover:text-gray-600 sm:mt-0 sm:rounded-lg sm:bg-transparent"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-6">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
              <PersonalInfoSection
                form={form}
                errors={errors}
                onChange={handleChange}
                onBlur={handleBlur}
              />
              <CredentialsSection
                form={form}
                onChange={handleChange}
                onBlur={handleBlur}
                showPasswordNotice={false}
              />
            </div>

            {user && user.estado === 'activo' && (
              <div className="mt-4 flex flex-col gap-2 rounded-lg border border-[#D8E3F5] bg-[#F8FBFF] p-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-[#45628D]">¿No le llegó el correo o se le venció el enlace? Le enviamos uno nuevo a <span className="font-semibold text-[#011140]">{user.email}</span>; los anteriores dejan de servir. Si corriges el correo, guarda los cambios primero.</p>
                <button type="button" disabled={reenvio?.estado === 'enviando'}
                  onClick={async () => {
                    setReenvio({ estado: 'enviando' })
                    try { setReenvio({ estado: 'ok', mensaje: await reenviarAcceso(Number(user.id)) }) }
                    catch (err) {
                      const msg = (err as { response?: { data?: { mensaje?: string } } }).response?.data?.mensaje
                      setReenvio({ estado: 'error', mensaje: msg ?? 'No se pudo reenviar el acceso. Intenta de nuevo.' })
                    }
                  }}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#0439D9] px-3 py-2 text-xs font-semibold text-[#0439D9] hover:bg-[#EEF3FF] disabled:opacity-60">
                  <Mail size={14} aria-hidden="true" />{reenvio?.estado === 'enviando' ? 'Enviando…' : 'Reenviar acceso'}
                </button>
              </div>
            )}
            {reenvio?.mensaje && (
              <p role={reenvio.estado === 'error' ? 'alert' : 'status'} className={`mt-2 rounded-lg p-2.5 text-xs font-semibold ${reenvio.estado === 'error' ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-800'}`}>{reenvio.mensaje}</p>
            )}

            {esDocente && (
              <>
              <section aria-label="Datos del docente" className="mt-5 border-t border-gray-100 pt-5">
                <DatosDocenteCampos value={datosDocente} error={errorEspecialidadDocente || undefined}
                  onChange={(d) => { setDatosDocente(d); setErrorEspecialidadDocente(''); if (generalError) setGeneralError(''); }} />
              </section>
              <section aria-labelledby="materias-docente" className="mt-5 flex flex-col gap-3 border-t border-gray-100 pt-5">
                <div>
                  <h3 id="materias-docente" className="text-xs font-bold tracking-wide text-[#011140]">MATERIAS DEL DOCENTE</h3>
                  <p className="mt-0.5 text-xs text-[#627A9B]">Solo podrá programar exámenes y ver estudiantes de estas materias.</p>
                </div>
                {materias === null && user?.rol === 'DOCENTE'
                  ? <p className="text-xs text-[#627A9B]">Cargando sus materias…</p>
                  : <SelectorMaterias value={listaMaterias} idDocente={user?.id != null ? Number(user.id) : null} onChange={(l) => { setMaterias(l); if (generalError) setGeneralError(''); }} error={errors.materias} />}
              </section>
              </>
            )}

            <div className="mt-4 hidden sm:block">
              <div className="flex items-start gap-3 rounded-lg border border-[#DBEAFE] bg-[#EFF6FF] p-3">
                <Info size={16} className="mt-0.5 flex-shrink-0 text-[#0439D9]" />
                <p className="text-[0.70rem] leading-relaxed text-[#011140]">
                  Toda acción de edición quedará auditada bajo la norma de seguridad académica institucional.
                </p>
              </div>
            </div>

            {generalError && (
              <div className="mt-4 flex items-start rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3">
                <CircleAlert className="mr-2 mt-0.5 flex-shrink-0 text-[#B91C1C]" size={18} />
                <p className="text-xs text-[#B91C1C]">{generalError}</p>
              </div>
            )}
          </div>

          <div className="shrink-0 border-t border-[#e3eaf1] bg-white px-4 py-3 sm:bg-[#f8fbff] sm:px-6 sm:py-4">
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="hidden text-[0.75rem] text-gray-400 sm:flex sm:items-center">
                <span className="text-[#3B82F6]"><Dot /></span> Campos con (*) son mandatorios
              </p>
              <div className="[&>*]:min-w-0 [&>*]:flex-1 sm:[&>*]:flex-none flex w-full flex-row gap-2 sm:w-auto sm:flex-row sm:gap-3">
                <button
                  type="button"
                  onClick={pedirCerrar}
                  className="w-full rounded-lg px-4 py-2 text-sm font-medium text-[#627A9B] transition-colors hover:bg-gray-200 sm:w-auto sm:px-5 sm:py-2.5 sm:text-[#011140]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0439D9] px-4 py-3 text-sm font-bold text-white shadow-md shadow-[#0439D9]/20 transition-colors hover:bg-[#0027a2] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:px-5 sm:py-2.5"
                >
                  {loading ? (
                    'Guardando...'
                  ) : (
                    <>
                      <span className="sm:hidden">Guardar Cambios</span>
                      <span className="hidden sm:flex sm:items-center sm:gap-2">
                        <Check size={18} strokeWidth={4} aria-hidden="true" className="shrink-0" />
                        Guardar cambios
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>

      {success && (
        <div className="absolute inset-0 z-[60] flex items-end justify-center bg-black/40 pb-[calc(3.5rem+env(safe-area-inset-bottom))] sm:items-center sm:p-4">
          <div className="w-full max-w-md overflow-hidden rounded-t-2xl border border-[#BFDBFE] bg-[#f0f5ff] shadow-2xl sm:rounded-2xl">
            <div className="flex flex-col items-center px-5 pb-4 pt-8 sm:px-6">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-green-100 sm:h-16 sm:w-16">
                <Check className="text-green-600" size={34} />
              </div>
              <h3 className="mb-1 text-center text-base font-bold text-[#011140] sm:text-lg">
                Usuario actualizado correctamente
              </h3>
              <p className="text-center text-xs text-gray-600">
                La información de la cuenta fue actualizada con éxito.
              </p>
            </div>

            <div className="px-5 pb-4 sm:px-6">
              <div className="rounded-lg border border-[#BFDBFE] bg-white p-4">
                <div className="mb-2 flex items-center justify-center gap-2 text-[#0439D9]">
                  <Mail size={18} aria-hidden="true" />
                  <p className="text-center text-[0.70rem] font-medium text-[#011140]">
                    Correo institucional:
                  </p>
                </div>
                <p className="break-all text-center text-sm font-semibold text-[#011140]">
                  {registeredEmail}
                </p>
              </div>
            </div>

            <div className="px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-6">
              <button
                type="button"
                onClick={handleClose}
                className="w-full rounded-lg bg-[#0439D9] px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-[#0027a2]"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
