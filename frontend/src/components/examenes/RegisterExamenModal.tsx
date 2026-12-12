import { useEffect, useRef, useState } from 'react'
import {
  X,
  Info,
  Check,
  CircleAlert,
  FilePenLine,
  Pencil,
  Trash2,
  Plus,
  ShieldCheck,
  UserRoundCheck,
  Dot,
  ChevronsDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import {
  INITIAL_EXAMEN_FORM,
  type NormaGeneral,
  type RegisterExamenFormErrors,
  type RegisterExamenFormState,
} from '../../types/examen.types'
import { crearAmbiente, listarAmbientes, listarAmbientesConDisponibilidad, type AmbienteDto } from '../../services/ambienteService'
import useListaVisible from '../../hooks/useListaVisible'
import PersonalControlRegistro from './PersonalControlRegistro'
import { crearExamen, crucesDeEstudiantes, validarHorarioRegistro, type CruceEstudianteDto, type ModoReparto, type TipoExamen } from '../../services/examenService'
import { TIPOS_EXAMEN, textoTipoExamen } from '../../utils/examenFormat'
import {
  detalleAmbiente,
  formatAmPm,
  formatFechaDisplay,
  isNetworkError,
  isOffline,
  minutesBetween,
  sanitizeNormaInput,
  sanitizeAmbienteInput,
  validateAmbienteNombre,
  mensajeErrorCrearAmbiente,
  toTitleCaseTexto,
  NORMA_MIN,
  NORMA_MAX,
  AMBIENTE_MAX,
  todayISO,
  validateExamenForm,
  validateNormaTexto,
  filtrarAmbientes,
  examFieldClass,
  EXAM_SECTION_CARD_CLASS,
  aulasSinAforo,
  aulasAdicionalesOcupadas,
  horaMinimaFin,
  horaMinimaInicio,
} from '../../utils/examFormUtils'
import AsignaturaAutocomplete from './AsignaturaAutocomplete'
import { gruposDeMateria, type GrupoDto } from '../../services/materiaService'
import DocenteAutocomplete from './DocenteAutocomplete'
import AulasAdicionalesEditor from './AulasAdicionalesEditor'
import HoraSelector, { HORA_ULTIMO_INICIO } from './HoraSelector'
import { ahoraServidorMs } from '../../services/tiempoService'
import { ConfirmDiscardDialog, NormaTexto, OfflineDialog } from './ExamFormDialogs'
import { useAuth } from '../../context/AuthContext'
import FechaInput from './FechaInput'
import { gestionaSoloPropios, tienePermiso } from '../../utils/permisos'
import ErrorCarga from '../ui/ErrorCarga'

interface RegisterExamenModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess?: () => void
  /** Materia ya elegida (desde «Programar el primer examen» de Mis materias del inicio del docente). */
  materiaInicial?: { id: number; nombre: string } | null
}

type Step = 1 | 2 | 3

const STEPS: { id: Step; titulo: string; detalle: string; campos: (keyof RegisterExamenFormErrors)[] }[] = [
  { id: 1, titulo: 'Información Básica', detalle: 'Asignatura y docente', campos: ['asignatura', 'docente'] },
  { id: 2, titulo: 'Programación y Ambiente', detalle: 'Fecha, horario y aula', campos: ['fecha', 'horaInicio', 'horaFin', 'idAmbiente'] },
  { id: 3, titulo: 'Normas y Confirmación', detalle: 'Reglamento y resumen', campos: [] },
]

const STEP_DESCRIPCION: Record<Step, string> = {
  1: 'Seleccione la asignatura y el docente responsable de la evaluación.',
  2: 'Defina la fecha, el horario y el ambiente donde se rendirá el examen.',
  3: 'Revise las normas del examen y confirme los datos antes de registrar.',
}

const ERROR_AMBIENTES = 'No se pudo cargar el catálogo de ambientes.'

export default function RegisterExamenModal({ isOpen, onClose, onSuccess, materiaInicial }: RegisterExamenModalProps) {
  const auth = useAuth()
  const { nombre } = auth
  // Quien solo gestiona sus propios exámenes (DOCENTE) los crea a su nombre.
  const esDocente = gestionaSoloPropios(auth)
  // Solo quien gestiona ambientes (ADMIN) da de alta uno nuevo; el resto elige del catálogo.
  const esAdmin = tienePermiso(auth, 'AMBIENTES_GESTIONAR')
  const [step, setStep] = useState<Step>(1)
  const [form, setForm] = useState<RegisterExamenFormState>(INITIAL_EXAMEN_FORM)
  const [errors, setErrors] = useState<RegisterExamenFormErrors>({})
  const [generalError, setGeneralError] = useState('')
  const [recargaAmbientes, setRecargaAmbientes] = useState(0)
  const [success, setSuccess] = useState(false)
  const [saving, setSaving] = useState(false)
  const [ambientes, setAmbientes] = useState<AmbienteDto[]>([])
  const [loadingAmbientes, setLoadingAmbientes] = useState(false)
  const [nuevoAmbienteNombre, setNuevoAmbienteNombre] = useState('')
  const [showNuevoAmbiente, setShowNuevoAmbiente] = useState(false)
  const [ambienteError, setAmbienteError] = useState('')
  const [aulasAdicionales, setAulasAdicionales] = useState<number[]>([])
  const [listaAbierta, setListaAbierta] = useState(false)
  const [modoReparto, setModoReparto] = useState<ModoReparto>('ALFABETICO')
  // Primer parcial, segundo, tercero, final, segunda instancia o mesa: obligatorio (V69).
  const [tipo, setTipo] = useState<TipoExamen | ''>('')
  const [tipoError, setTipoError] = useState('')
  const [normasGenerales, setNormasGenerales] = useState<NormaGeneral[]>([
    {
      id: 'ng-1',
      texto: 'No se permite calculadora programable ni celulares.',
    },
  ])
  const [nuevaNormaGeneral, setNuevaNormaGeneral] = useState('')
  const [showAddGeneral, setShowAddGeneral] = useState(false)
  const [editingGeneralId, setEditingGeneralId] = useState<string | null>(null)
  /** Evita un segundo envío antes de que React vuelva a pintar el botón deshabilitado. */
  const submittingRef = useRef(false)
  const [ambienteFilter, setAmbienteFilter] = useState('')
  const [ambienteListOpen, setAmbienteListOpen] = useState(false)
  const listaAmbientesRef = useListaVisible(ambienteListOpen)
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const ambienteBoxRef = useRef<HTMLDivElement | null>(null)
  const [asignaturaOk, setAsignaturaOk] = useState(false)
  const [docenteOk, setDocenteOk] = useState(false)
  const [idMateria, setIdMateria] = useState<number | null>(null)
  const [idDocente, setIdDocente] = useState<number | null>(null)
  // Si el docente tiene varios grupos (G1, G2…) en la materia, hay que elegir el del examen.
  const [grupos, setGrupos] = useState<GrupoDto[]>([])
  const [idParalelo, setIdParalelo] = useState<number | null>(null)
  const [dirty, setDirty] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  const [offlineOpen, setOfflineOpen] = useState(false)
  const [expandedNormas, setExpandedNormas] = useState<Record<string, boolean>>({})
  const [normaGeneralError, setNormaGeneralError] = useState('')

  // Al abrir con una materia ya elegida, el formulario llega con ella seleccionada (y sus grupos).
  useEffect(() => {
    if (!isOpen || !materiaInicial) return
    queueMicrotask(() => {
      setForm((f) => ({ ...f, asignatura: materiaInicial.nombre }))
      setAsignaturaOk(true)
      setIdMateria(materiaInicial.id)
    })
  }, [isOpen, materiaInicial])

  useEffect(() => {
    let vigente = true
    if (!idMateria || (!esDocente && !idDocente)) {
      queueMicrotask(() => { if (vigente) { setGrupos([]); setIdParalelo(null) } })
      return () => { vigente = false }
    }
    gruposDeMateria(idMateria, esDocente ? null : idDocente)
      .then((lista) => {
        if (!vigente) return
        setGrupos(lista)
        setIdParalelo(lista.length === 1 ? lista[0].idParalelo : null)
      })
      .catch(() => { if (vigente) { setGrupos([]); setIdParalelo(null) } })
    return () => { vigente = false }
  }, [idMateria, idDocente, esDocente])

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!ambienteListOpen) return
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node
      if (ambienteBoxRef.current && !ambienteBoxRef.current.contains(target)) {
        setAmbienteListOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('touchstart', onPointerDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('touchstart', onPointerDown)
    }
  }, [ambienteListOpen])

  useEffect(() => {
    if (!isOpen) return
    let cancelled = false
    const handle = window.setTimeout(() => {
      setLoadingAmbientes(true)
      setGeneralError('')
      listarAmbientes()
        .then((data) => {
          // Si la disponibilidad ya llegó, no la pisa con la lista sin "Ocupado".
          if (!cancelled) setAmbientes((prev) => (prev.some((a) => a.disponible !== undefined) ? prev : data))
        })
        .catch(() => {
          if (!cancelled) setGeneralError(ERROR_AMBIENTES)
        })
        .finally(() => {
          if (!cancelled) setLoadingAmbientes(false)
        })
    }, 0)
    return () => {
      cancelled = true
      window.clearTimeout(handle)
    }
  }, [isOpen, recargaAmbientes])

  // Estudiantes del grupo con otro examen a esa hora (aviso al revisar, paso 3): el docente puede cambiar el horario.
  const [cruces, setCruces] = useState<{ clave: string; lista: CruceEstudianteDto[] } | null>(null)
  // Personal de control elegido al registrar; sin nadie, se avisa una vez antes de guardar.
  const [personalControl, setPersonalControl] = useState<number[]>([])
  const [avisoSinControl, setAvisoSinControl] = useState(false)
  const claveCruces = `${idParalelo ?? ''}|${form.fecha}|${form.horaInicio}|${form.horaFin}`
  useEffect(() => {
    const dur = minutesBetween(form.horaInicio, form.horaFin)
    if (step !== 3 || !idParalelo || !form.fecha || !form.horaInicio || dur === null) return
    let cancelled = false
    const clave = `${idParalelo}|${form.fecha}|${form.horaInicio}|${form.horaFin}`
    crucesDeEstudiantes({ idParalelo, fecha: form.fecha, horaInicio: form.horaInicio, duracionMinutos: dur })
      .then((lista) => { if (!cancelled) setCruces({ clave, lista }) })
      .catch(() => { /* solo es un aviso: si falla, no impide registrar */ })
    return () => { cancelled = true }
  }, [step, idParalelo, form.fecha, form.horaInicio, form.horaFin])

  // Refrescar disponibilidad cuando cambian fecha, hora o duración
  useEffect(() => {
    const dur = minutesBetween(form.horaInicio, form.horaFin)
    if (!form.fecha || !form.horaInicio || dur === null) return
    let cancelled = false
    const handle = window.setTimeout(() => {
      listarAmbientesConDisponibilidad({
        fecha: form.fecha,
        horaInicio: form.horaInicio.length === 5 ? `${form.horaInicio}:00` : form.horaInicio,
        duracionMinutos: dur,
        // El aula del otro grupo de la misma materia a la misma hora se puede compartir (examen conjunto).
        idMateria,
        idDocente,
      })
        .then((data) => { if (!cancelled) setAmbientes(data) })
        .catch(() => { /* silencioso: ya tenemos la lista base */ })
    }, 400)
    return () => { cancelled = true; window.clearTimeout(handle) }
  }, [form.fecha, form.horaInicio, form.horaFin, idMateria, idDocente, recargaAmbientes])

  const duracion = minutesBetween(form.horaInicio, form.horaFin)
  const minimoInicio = horaMinimaInicio(form.fecha, new Date(ahoraServidorMs()))
  const { fecha, horaInicio } = form
  const claveHorario = isOpen && step >= 2 && idMateria && fecha && duracion !== null
    ? `${idMateria}|${idDocente ?? ''}|${idParalelo ?? ''}|${fecha}|${horaInicio}|${duracion}` : null
  const [revisionHorario, setRevisionHorario] = useState<{
    clave: string
    estado: 'libre' | 'conflicto' | 'sin_verificar'
    mensaje?: string
  } | null>(null)
  useEffect(() => {
    if (!claveHorario || !idMateria || duracion === null) return
    const consulta = new AbortController()
    const timer = window.setTimeout(() => {
      void validarHorarioRegistro({ idMateria, idDocente, idParalelo, fecha, horaInicio, duracionMinutos: duracion }, consulta.signal)
        .then(() => {
          if (!consulta.signal.aborted) setRevisionHorario({ clave: claveHorario, estado: 'libre' })
        })
        .catch((error: unknown) => {
          if (consulta.signal.aborted) return
          const respuesta = (error as { response?: { status: number; data?: { mensaje?: string } } }).response
          setRevisionHorario(respuesta?.status === 409
            ? { clave: claveHorario, estado: 'conflicto', mensaje: respuesta.data?.mensaje ?? 'Ya hay un examen en ese horario.' }
            : { clave: claveHorario, estado: 'sin_verificar' })
        })
    }, 250)
    return () => { window.clearTimeout(timer); consulta.abort() }
  }, [claveHorario, idMateria, idDocente, idParalelo, fecha, horaInicio, duracion])

  if (!isOpen) return null

  const horarioVigente = claveHorario && revisionHorario?.clave === claveHorario ? revisionHorario : null
  const consultandoHorario = Boolean(claveHorario && !horarioVigente)
  const conflictoHorario = horarioVigente?.estado === 'conflicto' ? horarioVigente.mensaje : null
  const crucesVigentes = cruces && cruces.clave === claveCruces ? cruces.lista : []
  const ambienteSeleccionado = ambientes.find((a) => String(a.id) === form.idAmbiente)
  // Si el aula principal pasa a ser una de las adicionales, deja de contarse dos veces.
  const adicionalesVigentes = aulasAdicionales.filter((idAula) => String(idAula) !== form.idAmbiente)
  const nombresAdicionales = adicionalesVigentes
    .map((idAula) => ambientes.find((a) => a.id === idAula)?.nombre)
    .filter(Boolean)
    .join(', ')
  const horarioCompleto = Boolean(form.fecha && form.horaInicio && form.horaFin && duracion !== null)
  const ambienteOcupado = horarioCompleto && ambienteSeleccionado?.disponible === false
  const sinSolapamientoUi = horarioCompleto && ambienteSeleccionado?.disponible === true
  const ambientesFiltrados = filtrarAmbientes(ambientes, ambienteFilter)
  const fieldClass = examFieldClass
  const sectionCardClass = EXAM_SECTION_CARD_CLASS
  const docenteResponsable = esDocente ? (nombre ?? '') : form.docente
  const formParaValidar = esDocente ? { ...form, docente: nombre ?? '' } : form

  const handleChange = (field: keyof RegisterExamenFormState, raw: string) => {
    const value = field === 'asignatura' || field === 'docente' ? toTitleCaseTexto(raw) : raw
    setForm((prev) => ({ ...prev, [field]: value }))
    setDirty(true)
    if (field === 'asignatura') { setAsignaturaOk(false); setIdMateria(null) }
    if (field === 'docente') { setDocenteOk(false); setIdDocente(null) }
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }))
    if (generalError) setGeneralError('')
    if (success) setSuccess(false)
  }

  const resetAll = () => {
    setStep(1)
    setPersonalControl([])
    setAvisoSinControl(false)
    setForm(INITIAL_EXAMEN_FORM)
    setGrupos([])
    setIdParalelo(null)
    setErrors({})
    setGeneralError('')
    setSuccess(false)
    setSaving(false)
    setShowAddGeneral(false)
    setShowNuevoAmbiente(false)
    setNuevaNormaGeneral('')
    setNuevoAmbienteNombre('')
    setAmbienteError('')
    setAulasAdicionales([])
    setModoReparto('ALFABETICO')
    setTipo('')
    setTipoError('')
    setEditingGeneralId(null)
    submittingRef.current = false
    setAmbienteFilter('')
    setAmbienteListOpen(false)
    setNormasGenerales([
      {
        id: 'ng-1',
        texto: 'No se permite calculadora programable ni celulares.',
      },
    ])
    setAsignaturaOk(false)
    setDocenteOk(false)
    setIdMateria(null)
    setIdDocente(null)
    setDirty(false)
    setConfirmClose(false)
    setOfflineOpen(false)
    setExpandedNormas({})
    setNormaGeneralError('')
  }

  const handleClose = () => {
    if (saving) return
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
    resetAll()
    onClose()
  }

  const requestClose = () => {
    if (saving) return
    if (dirty) {
      setConfirmClose(true)
      return
    }
    handleClose()
  }

  const validarTodo = () =>
    validateExamenForm(formParaValidar, {
      asignaturaSeleccionada: asignaturaOk,
      docenteSeleccionado: esDocente ? Boolean(nombre) : docenteOk,
      ambienteOcupado,
    })

  /** Aulas adicionales ocupadas o sin aforo: el examen no se puede repartir en ellas. */
  const problemaDeAulas = (): string | null => {
    const ocupadas = aulasAdicionalesOcupadas(ambientes, adicionalesVigentes)
    if (ocupadas.length > 0) {
      return `${ocupadas.length === 1 ? 'El aula' : 'Las aulas'} ${ocupadas.join(', ')} ${
        ocupadas.length === 1 ? 'está ocupada' : 'están ocupadas'
      } en ese horario. Quítala del examen o cambia el horario.`
    }
    const sinAforo = aulasSinAforo(ambientes, form.idAmbiente, adicionalesVigentes)
    if (sinAforo.length > 0) {
      // El DOCENTE no registra aforos: debe pedirlo al administrador o quitar esas aulas.
      return esDocente
        ? `Falta el aforo de: ${sinAforo.join(', ')}. Pide al administrador que lo registre o quita ${sinAforo.length === 1 ? 'esa aula' : 'esas aulas'} para continuar.`
        : `Para repartir a los estudiantes en varias aulas, registra el aforo de: ${sinAforo.join(', ')}.`
    }
    return null
  }

  const goNext = () => {
    const campos = STEPS[step - 1].campos
    const todos = validarTodo()
    const stepErrors: RegisterExamenFormErrors = {}
    for (const campo of campos) {
      if (todos[campo]) stepErrors[campo] = todos[campo]
    }
    setErrors(stepErrors)
    const faltaTipo = step === 1 && !tipo
    if (faltaTipo) setTipoError('Elige el tipo de examen.')
    if (Object.keys(stepErrors).length > 0 || faltaTipo) {
      setGeneralError('Completa los campos obligatorios de este paso para continuar.')
      return
    }
    if (step === 1 && grupos.length > 1 && !idParalelo) {
      setGeneralError('El docente tiene varios grupos en esta materia: elige el grupo del examen.')
      return
    }
    // BUG 3 (2.º test run): las aulas sin aforo o ocupadas se corrigen en el paso 2, no al final.
    if (step === 2) {
      if (consultandoHorario || conflictoHorario) return
      const problema = problemaDeAulas()
      if (problema) {
        setGeneralError(problema)
        return
      }
    }
    setGeneralError('')
    setStep((s) => (s < 3 ? ((s + 1) as Step) : s))
  }

  const goBack = () => {
    setGeneralError('')
    setErrors({})
    setStep((s) => (s > 1 ? ((s - 1) as Step) : s))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (step < 3) {
      goNext()
      return
    }
    if (submittingRef.current || success || consultandoHorario || conflictoHorario) return
    if (isOffline()) {
      setOfflineOpen(true)
      return
    }
    const nextErrors = validarTodo()
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      const pasoConError = STEPS.find((s) => s.campos.some((c) => nextErrors[c]))
      if (pasoConError) setStep(pasoConError.id)
      setGeneralError('Hay datos del examen por corregir en este paso.')
      setSuccess(false)
      return
    }

    if (!tipo) {
      setStep(1)
      setTipoError('Elige el tipo de examen.')
      setGeneralError('Elige el tipo de examen (primer parcial, segundo parcial, examen final…).')
      return
    }

    const duracion = minutesBetween(form.horaInicio, form.horaFin)
    if (duracion === null) {
      setGeneralError('La hora de fin debe ser posterior al inicio.')
      return
    }

    const problemaAulas = problemaDeAulas()
    if (problemaAulas) {
      setStep(2)
      setGeneralError(problemaAulas)
      return
    }

    // Con aulas adicionales, al menos un personal de control por cada una (el docente no está en todas las puertas).
    if (adicionalesVigentes.length > 0 && personalControl.length < adicionalesVigentes.length) {
      const aulas = adicionalesVigentes.length + 1
      setGeneralError(`El examen se reparte en ${aulas} aulas: asigna al menos ${adicionalesVigentes.length} ${adicionalesVigentes.length === 1 ? 'persona' : 'personas'} de control (una por cada aula adicional).`)
      return
    }
    if (personalControl.length === 0 && !avisoSinControl) {
      setAvisoSinControl(true)
      return
    }

    submittingRef.current = true
    setSaving(true)
    setGeneralError('')
    try {
      await crearExamen({
        asignatura: toTitleCaseTexto(form.asignatura.trim()),
        docente: toTitleCaseTexto(docenteResponsable.trim()),
        fecha: form.fecha,
        horaInicio: form.horaInicio.length === 5 ? `${form.horaInicio}:00` : form.horaInicio,
        duracionMinutos: duracion,
        idAmbiente: Number(form.idAmbiente),
        normasGenerales: normasGenerales.filter((n) => n.activa !== false).map((n) => n.texto),
        // Las particulares se agregan al editar, cuando el examen ya tiene estudiantes (MAST-03).
        normasParticulares: [],
        idMateria,
        idDocente,
        idParalelo,
        idAmbientesAdicionales: adicionalesVigentes,
        modoReparto,
        idsPersonalControl: personalControl,
        tipo,
      })
      setSuccess(true)
      onSuccess?.()
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
      closeTimerRef.current = setTimeout(() => {
        resetAll()
        onClose()
        closeTimerRef.current = null
      }, 900)
    } catch (err: unknown) {
      // Solo si falló se permite reintentar; tras un registro exitoso el botón queda bloqueado.
      submittingRef.current = false
      if (isNetworkError(err)) {
        setOfflineOpen(true)
        return
      }
      const error = err as {
        response?: { status?: number; data?: { mensaje?: string } }
      }
      const status = error.response?.status
      const mensaje = error.response?.data?.mensaje
      if (status === 409) {
        setGeneralError(mensaje ?? 'Conflicto de ambiente u horario.')
      } else if (status === 400) {
        setGeneralError(mensaje ?? 'Verifica los datos del examen.')
      } else {
        setGeneralError(mensaje ?? 'No se pudo registrar el examen. Intenta más tarde.')
      }
    } finally {
      setSaving(false)
    }
  }

  const otrasNormasGenerales = () =>
    normasGenerales
      .filter((n) => n.activa !== false && n.id !== editingGeneralId)
      .map((n) => n.texto)

  const guardarAmbiente = async () => {
    const nombre = nuevoAmbienteNombre.trim().toUpperCase()
    const error = validateAmbienteNombre(nombre, ambientes)
    setAmbienteError(error ?? '')
    if (error) return
    try {
      const creado = await crearAmbiente({ nombre })
      setAmbientes((prev) =>
        [...prev, creado].sort((a, b) => a.nombre.localeCompare(b.nombre)),
      )
      handleChange('idAmbiente', String(creado.id))
      setAmbienteFilter(creado.nombre)
      setAmbienteListOpen(false)
      setNuevoAmbienteNombre('')
      setShowNuevoAmbiente(false)
    } catch (err) {
      setAmbienteError(mensajeErrorCrearAmbiente(err))
    }
  }

  const addNormaGeneral = () => {
    const texto = nuevaNormaGeneral.trim()
    const otras = otrasNormasGenerales()
    const error = validateNormaTexto(texto, otras)
    setNormaGeneralError(error ?? '')
    if (error) return
    setDirty(true)
    if (editingGeneralId) {
      setNormasGenerales((prev) =>
        prev.map((n) => (n.id === editingGeneralId ? { ...n, texto } : n)),
      )
      setEditingGeneralId(null)
    } else {
      setNormasGenerales((prev) => [...prev, { id: `ng-${Date.now()}`, texto }])
    }
    setNuevaNormaGeneral('')
    setShowAddGeneral(false)
  }

  return (
    <div
      className="fixed inset-0 z-30 flex items-end justify-center bg-[#011140]/25 pb-[calc(3.5rem+env(safe-area-inset-bottom))] sm:z-50 sm:items-center sm:bg-black/45 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="register-examen-title"
    >
      <div className="relative flex h-[70dvh] max-h-[680px] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-[#D8E3F5] bg-white shadow-2xl sm:h-auto sm:max-h-[min(90dvh,900px)] sm:rounded-2xl sm:border-gray-100">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-gray-100 px-4 pb-3 pt-2 sm:px-6 sm:pb-4 sm:pt-5">
          <div className="min-w-0 flex-1">
            <div aria-hidden="true" className="mx-auto mb-3 h-1 w-11 rounded-full bg-[#C4D2E7] sm:hidden" />
            <div className="flex items-center gap-2">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#E9F1FF] text-[#0439D9]">
                <FilePenLine size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 id="register-examen-title" className="text-sm font-bold text-[#011140]">
                    Registrar Nuevo Examen
                  </h2>
                  <span className="rounded bg-[#E9F1FF] px-2 py-0.5 text-xs font-bold text-[#0439D9]">
                    Paso {step} de {STEPS.length}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-gray-500">{STEP_DESCRIPCION[step]}</p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={requestClose}
            disabled={saving}
            aria-label="Cerrar"
            className="mt-4 shrink-0 rounded-full bg-[#F1F6FF] p-2 text-[#627A9B] transition-colors hover:bg-gray-100 hover:text-gray-600 disabled:opacity-50 sm:mt-0 sm:rounded-lg sm:bg-transparent"
          >
            <X size={20} />
          </button>
        </div>

        <ol className="grid shrink-0 grid-cols-3 border-b border-gray-100 px-4 pt-3 sm:px-6" aria-label="Progreso del registro">
          {STEPS.map((s) => {
            const done = step > s.id
            const current = step === s.id
            return (
              <li
                key={s.id}
                aria-current={current ? 'step' : undefined}
                className={`flex min-w-0 items-center gap-2 border-b-2 pb-3 ${s.id > 1 ? 'pl-3' : ''} ${
                  current
                    ? 'border-[#0439D9] text-[#011140]'
                    : done
                      ? 'border-emerald-400 bg-emerald-50 text-emerald-700'
                      : 'border-gray-200 text-gray-400'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    done ? 'bg-emerald-500 text-white' : current ? 'bg-[#0439D9] text-white' : 'bg-gray-200 text-gray-500'
                  }`}
                >
                  {done ? <Check size={12} aria-hidden="true" /> : s.id}
                </span>
                {/* En móvil solo el paso actual muestra su nombre, para que no se corten los textos. */}
                <div className={`min-w-0 ${current ? '' : 'hidden sm:block'}`}>
                  <p className="truncate text-[11px] font-bold">{s.titulo}</p>
                  <p className="truncate text-[11px] text-gray-500">
                    {current ? 'EN CURSO' : done ? `PASO ${s.id} COMPLETADO` : 'Pendiente'}
                  </p>
                </div>
              </li>
            )
          })}
        </ol>

        <form
          noValidate
          onSubmit={handleSubmit}
          onKeyDown={(e) => {
            // En el paso final, Enter dentro de un campo (p. ej. una norma) no debe registrar el examen.
            if (step === 3 && e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault()
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          {/* BUG 2 (2.º test run): mientras hay una lista de sugerencias abierta, el contenido se agranda para
              mostrarla sin desplazar; cerrada, el modal vuelve a su tamaño justo. */}
          <div className={`min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 transition-[min-height] duration-150 sm:px-6 sm:py-5 ${listaAbierta && step === 1 ? 'sm:min-h-[320px]' : ''}`}>
            {step === 1 && (
            <section className={sectionCardClass}>
              <h3 className="mb-3 flex items-center gap-2 text-xs font-bold tracking-wide text-[#011140]">
                <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[#0439D9]" aria-hidden="true" />
                INFORMACIÓN BÁSICA DEL EXAMEN
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="min-w-0">
                  <label htmlFor="registrar-asignatura" className="mb-1 block text-xs font-medium text-[#011140]">
                    Asignatura <span className="text-red-500">*</span>
                  </label>
                  <AsignaturaAutocomplete
                    id="registrar-asignatura"
                    value={form.asignatura}
                    error={errors.asignatura}
                    onChange={(value) => handleChange('asignatura', value)}
                    onListaAbierta={setListaAbierta}
                    onSelect={(materia) => {
                      handleChange('asignatura', materia.nombre)
                      setAsignaturaOk(true)
                      setIdMateria(materia.id)
                    }}
                  />
                  {errors.asignatura && (
                    <p className="mt-1 text-[10px] text-red-500">{errors.asignatura}</p>
                  )}
                </div>
                <div className="min-w-0">
                  <label htmlFor="registrar-docente" className="mb-1 block text-xs font-medium text-[#011140]">
                    Docente Responsable <span className="text-red-500">*</span>
                  </label>
                  {esDocente ? (
                    <input
                      id="registrar-docente"
                      value={docenteResponsable}
                      readOnly
                      aria-label="Docente Responsable"
                      className={`${fieldClass()} cursor-not-allowed bg-gray-100 text-gray-600`}
                    />
                  ) : (
                  <DocenteAutocomplete
                    id="registrar-docente"
                    value={form.docente}
                    error={errors.docente}
                    onChange={(value) => handleChange('docente', value)}
                    onListaAbierta={setListaAbierta}
                    onSelect={(docente) => {
                      handleChange('docente', `${docente.nombre} ${docente.apellidos}`.trim())
                      setDocenteOk(true)
                      setIdDocente(docente.id)
                    }}
                  />
                  )}
                  {errors.docente && (
                    <p className="mt-1 text-[10px] text-red-500">{errors.docente}</p>
                  )}
                </div>
                <div className="min-w-0">
                  <label htmlFor="registrar-tipo" className="mb-1 block text-xs font-medium text-[#011140]">
                    Tipo de examen <span className="text-red-500">*</span>
                  </label>
                  <select id="registrar-tipo" value={tipo} className={fieldClass(tipoError)}
                    aria-invalid={tipoError ? true : undefined} aria-describedby="registrar-tipo-ayuda"
                    onChange={(e) => { setTipo(e.target.value as TipoExamen | ''); setTipoError(''); setDirty(true); if (generalError) setGeneralError('') }}>
                    <option value="">Elige el tipo</option>
                    {TIPOS_EXAMEN.map((t) => <option key={t.valor} value={t.valor}>{t.texto}</option>)}
                  </select>
                  <p id="registrar-tipo-ayuda" className={`mt-1 text-[10px] ${tipoError ? 'text-red-500' : 'text-[#627A9B]'}`}>
                    {tipoError || (TIPOS_EXAMEN.find((t) => t.valor === tipo)?.ayuda ?? 'Parciales, final, segunda instancia o examen de mesa.')}
                  </p>
                </div>
                {grupos.length > 1 && (
                  <div className="min-w-0">
                    <label htmlFor="registrar-grupo" className="mb-1 block text-xs font-medium text-[#011140]">
                      Grupo <span className="text-red-500">*</span>
                    </label>
                    <select id="registrar-grupo" value={idParalelo ?? ''} className={fieldClass()}
                      onChange={(e) => { setIdParalelo(e.target.value ? Number(e.target.value) : null); setDirty(true); if (generalError) setGeneralError('') }}>
                      <option value="">Elige el grupo</option>
                      {grupos.map((g) => (
                        <option key={g.idParalelo} value={g.idParalelo}>{g.nombreGrupo} · {g.inscritos} {g.inscritos === 1 ? 'inscrito' : 'inscritos'}</option>
                      ))}
                    </select>
                    <p className="mt-1 text-[10px] text-[#627A9B]">Al asociar estudiantes se traen los inscritos de este grupo.</p>
                  </div>
                )}
              </div>
            </section>
            )}

            {step === 2 && (
            <>
            <div className="flex items-start gap-3 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] p-3">
              <Info size={16} className="mt-0.5 shrink-0 text-[#0439D9]" aria-hidden="true" />
              <p className="text-[11px] leading-relaxed text-[#011140] sm:text-xs">
                <span className="font-semibold">Validación de Ambiente y Horarios en Tiempo Real:</span>{' '}
                El sistema audita automáticamente la disponibilidad del aula para prevenir
                solapamientos o cruces con otros exámenes.
              </p>
            </div>

            <section className={sectionCardClass}>
              <h3 className="mb-3 flex items-center gap-2 text-xs font-bold tracking-wide text-[#011140]">
                <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[#0439D9]" aria-hidden="true" />
                PROGRAMACIÓN Y AMBIENTE
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="min-w-0">
                  <label htmlFor="registrar-fecha" className="mb-1 block text-xs font-medium text-[#011140]">
                    Fecha de Evaluación <span className="text-red-500">*</span>
                  </label>
                  <FechaInput
                    id="registrar-fecha"
                    label="Fecha de Evaluación"
                    min={todayISO()}
                    value={form.fecha}
                    error={errors.fecha}
                    onChange={(v) => handleChange('fecha', v)}
                  />
                  {errors.fecha && <p className="mt-1 text-[10px] text-red-500">{errors.fecha}</p>}
                </div>
                <div className="grid grid-cols-2 gap-3 sm:contents">
                <div className="min-w-0">
                  <label htmlFor="registrar-hora-inicio" className="mb-1 block text-xs font-medium text-[#011140]">
                    Hora de Inicio <span className="text-red-500">*</span>
                  </label>
                  <HoraSelector
                    id="registrar-hora-inicio"
                    label="Hora de inicio"
                    value={form.horaInicio}
                    error={errors.horaInicio}
                    minimo={minimoInicio}
                    maximo={HORA_ULTIMO_INICIO}
                    onChange={(v) => handleChange('horaInicio', v)}
                  />
                  {errors.horaInicio && (
                    <p className="mt-1 text-[10px] text-red-500">{errors.horaInicio}</p>
                  )}
                </div>
                <div className="min-w-0">
                  <label htmlFor="registrar-hora-fin" className="mb-1 block text-xs font-medium text-[#011140]">
                    Hora de Fin / Duración <span className="text-red-500">*</span>
                  </label>
                  <HoraSelector
                    id="registrar-hora-fin"
                    label="Hora de fin"
                    value={form.horaFin}
                    error={errors.horaFin}
                    minimo={horaMinimaFin(form.horaInicio, minimoInicio)}
                    onChange={(v) => handleChange('horaFin', v)}
                  />
                  {duracion !== null && (
                    <p className="mt-1 text-[10px] text-gray-500">{duracion} minutos</p>
                  )}
                  {errors.horaFin && (
                    <p className="mt-1 text-[10px] text-red-500">{errors.horaFin}</p>
                  )}
                </div>
                </div>
              </div>

              {consultandoHorario && <p role="status" className="mt-2 text-xs text-[#627A9B]">Comprobando si ya hay otro examen en ese horario…</p>}
              {conflictoHorario && <p role="alert" className="mt-2 rounded-lg bg-red-50 p-3 text-sm text-red-800">{conflictoHorario}</p>}
              {horarioVigente?.estado === 'sin_verificar' && (
                <p className="mt-2 text-xs text-amber-800">No se pudo comprobar el horario. SIGEX volverá a comprobarlo al guardar.</p>
              )}
              <div className="mt-3">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-[#011140]" htmlFor="ambiente-buscar">
                    Ambiente / Aula Asignada <span className="text-red-500">*</span>
                  </label>
                  <div className="flex items-center gap-2">
                    {sinSolapamientoUi && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700">
                        <Check size={12} aria-hidden="true" />
                        Aula disponible
                      </span>
                    )}
                    {ambienteOcupado && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 text-[10px] font-semibold text-red-600">
                        <CircleAlert size={12} aria-hidden="true" />
                        Ambiente ocupado
                      </span>
                    )}
                    {esAdmin && (
                      <button
                        type="button"
                        onClick={() => setShowNuevoAmbiente((v) => !v)}
                        className="text-[11px] font-semibold text-[#0439D9] hover:underline"
                      >
                        + Nuevo ambiente
                      </button>
                    )}
                  </div>
                </div>
                {esAdmin && showNuevoAmbiente && (
                  <div className="mb-2">
                    <div className="flex gap-2">
                      <input
                        value={nuevoAmbienteNombre}
                        onChange={(e) => {
                          setNuevoAmbienteNombre(sanitizeAmbienteInput(e.target.value))
                          if (ambienteError) setAmbienteError('')
                        }}
                        placeholder="Código o nombre (ej. 692F, INFLAB)"
                        maxLength={AMBIENTE_MAX}
                        aria-invalid={Boolean(ambienteError)}
                        className={fieldClass(ambienteError)}
                      />
                      <button
                        type="button"
                        onClick={guardarAmbiente}
                        className="shrink-0 rounded-lg bg-[#0439D9] px-3 text-xs font-semibold text-white"
                      >
                        Guardar
                      </button>
                    </div>
                    <div className="mt-1 flex justify-between gap-2 text-[10px]">
                      <span className="text-red-600">{ambienteError}</span>
                      <span className="shrink-0 text-gray-400">{nuevoAmbienteNombre.length}/{AMBIENTE_MAX}</span>
                    </div>
                  </div>
                )}

                <div ref={ambienteBoxRef} className="relative">
                  <div className="relative">
                    <input
                      id="ambiente-buscar"
                      type="text"
                      autoComplete="off"
                      disabled={loadingAmbientes}
                      value={
                        ambienteListOpen || !ambienteSeleccionado
                          ? ambienteFilter
                          : `${ambienteSeleccionado.nombre} — ${detalleAmbiente(ambienteSeleccionado)}`
                      }
                      placeholder={
                        loadingAmbientes
                          ? 'Cargando ambientes…'
                          : 'Buscar aula (ej. 692F, INFLAB)…'
                      }
                      onFocus={() => {
                        setAmbienteListOpen(true)
                        if (ambienteSeleccionado) {
                          setAmbienteFilter(ambienteSeleccionado.nombre)
                        }
                      }}
                      onChange={(e) => {
                        const value = e.target.value
                        setAmbienteFilter(value)
                        setAmbienteListOpen(true)
                        if (form.idAmbiente) handleChange('idAmbiente', '')
                      }}
                      className={`${fieldClass(errors.idAmbiente)} pr-10`}
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label={ambienteListOpen ? 'Cerrar lista de ambientes' : 'Abrir lista de ambientes'}
                      disabled={loadingAmbientes}
                      onClick={() => {
                        if (ambienteListOpen) {
                          setAmbienteListOpen(false)
                          return
                        }
                        setAmbienteListOpen(true)
                        if (ambienteSeleccionado) {
                          setAmbienteFilter(ambienteSeleccionado.nombre)
                        }
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-gray-400 hover:bg-gray-50 hover:text-[#0439D9]"
                    >
                      <ChevronsDown size={16} aria-hidden="true" />
                    </button>
                  </div>

                  {ambienteListOpen && !loadingAmbientes && (
                    <ul
                      ref={listaAmbientesRef}
                      role="listbox"
                      className="mt-1 max-h-40 overflow-y-auto overscroll-contain rounded-lg border border-[#D8E3F5] bg-white py-1 shadow-md"
                    >
                      {ambientesFiltrados.length === 0 ? (
                        <li className="px-3 py-2 text-xs text-gray-400">Sin coincidencias</li>
                      ) : (
                        ambientesFiltrados.map((a) => (
                          <li key={a.id}>
                            <button
                              type="button"
                              role="option"
                              aria-selected={form.idAmbiente === String(a.id)}
                              aria-disabled={a.disponible === false}
                              disabled={a.disponible === false}
                              className={`flex w-full flex-col px-3 py-2 text-left text-xs ${
                                a.disponible === false ? 'cursor-not-allowed opacity-60' : 'hover:bg-[#E9F1FF]'
                              } ${form.idAmbiente === String(a.id) ? 'bg-[#F8FBFF]' : ''}`}
                              onClick={() => {
                                if (a.disponible === false) return
                                handleChange('idAmbiente', String(a.id))
                                setAmbienteFilter(a.nombre)
                                setAmbienteListOpen(false)
                              }}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-[#011140]">{a.nombre}</span>
                                {a.disponible !== undefined && (
                                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold ${
                                    a.disponible
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-red-50 text-red-600'
                                  }`}>
                                    {a.disponible ? 'Disponible' : 'Ocupado'}
                                  </span>
                                )}
                              </div>
                              <span className="text-[10px] text-gray-500">{detalleAmbiente(a)}</span>
                              {a.disponible === false && a.ocupadoPor && (
                                <span className="text-[10px] font-semibold text-red-600">Ocupado por {a.ocupadoPor}</span>
                              )}
                            </button>
                          </li>
                        ))
                      )}
                    </ul>
                  )}
                </div>

                {!loadingAmbientes && ambientes.length === 0 && (
                  <p className="mt-1 text-[10px] text-amber-600">
                    No hay ambientes en el catálogo. Agrega uno con “+ Nuevo ambiente” o aplica
                    la migración V8.
                  </p>
                )}
                {errors.idAmbiente ? (
                  <p className="mt-1 text-[10px] text-red-500">{errors.idAmbiente}</p>
                ) : ambienteOcupado && (
                  <p className="mt-1 text-[10px] text-red-500">
                    El ambiente está ocupado en ese horario{ambienteSeleccionado?.ocupadoPor ? ` por ${ambienteSeleccionado.ocupadoPor}` : ''}. Elige otro ambiente u horario.
                  </p>
                )}
                <AulasAdicionalesEditor
                  ambientes={ambientes}
                  idPrincipal={form.idAmbiente}
                  value={adicionalesVigentes}
                  onChange={(ids) => { setAulasAdicionales(ids); setDirty(true) }}
                  modoReparto={modoReparto}
                  onModoRepartoChange={(modo) => { setModoReparto(modo); setDirty(true) }}
                  onAforoGuardado={(actualizado) => {
                    setAmbientes((prev) => prev.map((a) => a.id === actualizado.id ? { ...a, capacidad: actualizado.capacidad } : a))
                    setRecargaAmbientes((n) => n + 1)
                  }}
                />
              </div>
            </section>
            </>
            )}

            {step === 3 && (
            <>
            {crucesVigentes.length > 0 && (
              <section role="alert" className="rounded-xl border border-[#FEC84B] bg-[#FFFAEB] p-4 text-xs text-[#7A2E0E]">
                <p className="flex items-start gap-2 font-semibold">
                  <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                  {crucesVigentes.length === 1 ? '1 estudiante inscrito tiene' : `${crucesVigentes.length} estudiantes inscritos tienen`} otro
                  examen a esa hora. No podrán rendir los dos: en la puerta solo se permite el ingreso a uno.
                </p>
                <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto pl-6">
                  {crucesVigentes.slice(0, 50).map((c) => (
                    <li key={c.idEstudiante}>
                      <span className="font-semibold">{c.nombre}</span>{c.codigoSis ? ` (${c.codigoSis})` : ''}: {c.otrosExamenes}
                    </li>
                  ))}
                </ul>
                <button type="button" onClick={() => { setGeneralError(''); setStep(2) }}
                  className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#FEC84B] bg-white px-3 font-semibold text-[#7A2E0E] hover:bg-[#FEF0C7]">
                  Cambiar el horario
                </button>
              </section>
            )}
            <PersonalControlRegistro fecha={form.fecha} horaInicio={form.horaInicio}
              duracionMinutos={minutesBetween(form.horaInicio, form.horaFin)} idMateria={idMateria} idDocente={idDocente}
              minimo={adicionalesVigentes.length}
              elegidos={personalControl} onChange={(ids) => { setPersonalControl(ids); setAvisoSinControl(false) }} />
            {avisoSinControl && (
              <p role="alert" className="flex items-start gap-2 rounded-xl border border-[#FEC84B] bg-[#FFFAEB] p-3 text-xs text-[#7A2E0E]">
                <CircleAlert size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>El examen quedará <b>sin personal de control</b>. Puedes asignarlo después en el detalle del examen.
                  Toca <b>Registrar</b> otra vez para continuar así.</span>
              </p>
            )}
            <section className="rounded-xl border border-[#D8E3F5] bg-white p-4">
              <h3 className="mb-3 flex items-center gap-2 text-xs font-bold tracking-wide text-[#011140]">
                <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[#0439D9]" aria-hidden="true" />
                RESUMEN DEL EXAMEN
              </h3>
              <dl className="grid grid-cols-1 gap-x-4 gap-y-2.5 text-xs sm:grid-cols-2">
                {[
                  { label: 'Asignatura', value: form.asignatura, paso: 1 as Step },
                  { label: 'Tipo de examen', value: textoTipoExamen(tipo) ?? '', paso: 1 as Step },
                  { label: 'Docente responsable', value: docenteResponsable, paso: 1 as Step },
                  { label: 'Fecha', value: form.fecha ? formatFechaDisplay(form.fecha) : '', paso: 2 as Step },
                  {
                    label: 'Horario',
                    value:
                      form.horaInicio && form.horaFin
                        ? `${formatAmPm(form.horaInicio)} – ${formatAmPm(form.horaFin)}${duracion !== null ? ` (${duracion} min)` : ''}`
                        : '',
                    paso: 2 as Step,
                  },
                  {
                    label: 'Ambiente',
                    value: ambienteSeleccionado
                      ? `${ambienteSeleccionado.nombre} — ${detalleAmbiente(ambienteSeleccionado)}`
                        + (nombresAdicionales
                          ? ` · también ${nombresAdicionales} (${modoReparto === 'LLEGADA' ? 'por orden de llegada' : 'por orden alfabético'})`
                          : '')
                      : '',
                    paso: 2 as Step,
                  },
                ].map((item) => (
                  <div key={item.label} className="min-w-0">
                    <dt className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                      {item.label}
                      <button
                        type="button"
                        onClick={() => { setErrors({}); setGeneralError(''); setStep(item.paso) }}
                        className="normal-case tracking-normal text-[#0439D9] hover:underline"
                      >
                        Editar
                      </button>
                    </dt>
                    <dd className="mt-0.5 truncate font-semibold text-[#011140]">{item.value || '—'}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className={sectionCardClass}>
              <div className="mb-2 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-[#011140]">
                    <ShieldCheck size={14} className="shrink-0" aria-hidden="true" />
                    <span className="leading-tight">NORMAS GENERALES DEL EXAMEN</span>
                  </h3>
                  <p className="hidden text-[10px] text-gray-500 min-[960px]:block">
                    Reglamento obligatorio para todos los postulantes habilitados.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddGeneral((v) => !v)
                    if (showAddGeneral) {
                      setEditingGeneralId(null)
                      setNuevaNormaGeneral('')
                    }
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#0439D9] px-2.5 py-1.5 text-[11px] font-semibold text-[#0439D9] hover:bg-[#E9F1FF] min-[960px]:rounded-lg min-[960px]:px-3 min-[960px]:text-xs"
                >
                  <Plus size={14} />{' '}
                  {editingGeneralId ? 'Editando…' : (
                    <>
                      <span className="min-[960px]:hidden">Agregar general</span>
                      <span className="hidden min-[960px]:inline">Agregar norma general</span>
                    </>
                  )}
                </button>
              </div>
              {showAddGeneral && (
                <div className="mb-2">
                  <div className="flex gap-2">
                    <input
                      value={nuevaNormaGeneral}
                      onChange={(e) => {
                        const valor = sanitizeNormaInput(e.target.value)
                        setNuevaNormaGeneral(valor)
                        // Tras un intento fallido, el mensaje se recalcula en cada tecla.
                        if (normaGeneralError) setNormaGeneralError(validateNormaTexto(valor.trim(), otrasNormasGenerales()) ?? '')
                      }}
                      onBlur={() => setNuevaNormaGeneral((v) => v.trim())}
                      placeholder={`Escribe la norma general… (${NORMA_MIN}–${NORMA_MAX})`}
                      maxLength={NORMA_MAX}
                      aria-invalid={Boolean(normaGeneralError)}
                      className={fieldClass(normaGeneralError)}
                    />
                    <button
                      type="button"
                      onClick={addNormaGeneral}
                      className="shrink-0 rounded-lg bg-[#0439D9] px-3 text-xs font-semibold text-white"
                    >
                      {editingGeneralId ? 'Guardar' : 'Añadir'}
                    </button>
                  </div>
                  <div className="mt-1 flex justify-between gap-2 text-[10px]">
                    <span className="text-red-600">{normaGeneralError}</span>
                    <span className="shrink-0 text-gray-400">{nuevaNormaGeneral.length}/{NORMA_MAX}</span>
                  </div>
                </div>
              )}
              <ul className="space-y-2">
                {normasGenerales.filter((n) => n.activa !== false).map((n, idx) => (
                  <li
                    key={n.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-[#E8EEF7] bg-white px-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#FEF3C7] text-[10px] font-bold text-[#B45309]">
                        {idx + 1}
                      </span>
                      <NormaTexto
                        texto={n.texto}
                        expanded={Boolean(expandedNormas[n.id])}
                        onToggle={() => setExpandedNormas((prev) => ({ ...prev, [n.id]: !prev[n.id] }))}
                      />
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        aria-label="Editar norma"
                        onClick={() => {
                          setNuevaNormaGeneral(n.texto)
                          setEditingGeneralId(n.id)
                          setShowAddGeneral(true)
                        }}
                        className="rounded p-1 text-gray-400 hover:bg-gray-50 hover:text-[#0439D9]"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        aria-label="Eliminar norma"
                        onClick={() => {
                          setDirty(true)
                          setNormasGenerales((prev) => prev.map((x) => (x.id === n.id ? { ...x, activa: false } : x)))
                        }}
                        className="rounded p-1 text-gray-400 hover:bg-gray-50 hover:text-red-500"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <section className={sectionCardClass}>
              <h3 className="mb-1 flex items-center gap-1.5 text-xs font-bold tracking-wide text-[#011140]">
                <UserRoundCheck size={14} className="shrink-0" aria-hidden="true" />
                <span className="leading-tight">NORMAS PARTICULARES POR ESTUDIANTE</span>
              </h3>
              {/* MAST-03: la norma particular es para un estudiante del examen, y al registrarlo
                  todavía no tiene estudiantes asociados. */}
              <p className="rounded-lg border border-dashed border-[#B8CBEF] bg-white px-3 py-3 text-[11px] text-[#627A9B]">
                Se agregan al editar el examen, después de asociar a los estudiantes.
              </p>
            </section>
            </>
            )}
          </div>

          <div className="shrink-0 border-t border-[#e3eaf1] bg-white px-4 py-3 sm:bg-[#f8fbff] sm:px-6 sm:py-4">
            {generalError === ERROR_AMBIENTES ? (
              <ErrorCarga className="mb-2" mensaje={generalError} onReintentar={() => { setGeneralError(''); setRecargaAmbientes((n) => n + 1) }} />
            ) : generalError && (
              <div role="alert" className="mb-2 flex items-start rounded-md border border-[#FECACA] bg-[#FEF2F2] p-2.5">
                <CircleAlert className="mr-2 mt-0.5 shrink-0 text-[#B91C1C]" size={16} />
                <p className="text-xs text-[#B91C1C]">{generalError}</p>
              </div>
            )}
            {success && (
              <div role="status" className="mb-2 flex items-start rounded-md border border-emerald-200 bg-emerald-50 p-2.5">
                <Check className="mr-2 mt-0.5 shrink-0 text-emerald-700" size={16} />
                <p className="text-xs text-emerald-800">Examen registrado correctamente.</p>
              </div>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="hidden text-[10px] text-gray-400 sm:flex sm:items-center">
                <span className="text-[#3B82F6]"><Dot /></span> Campos con (*) son mandatorios
              </p>
              <div className="[&>*]:min-w-0 [&>*]:flex-1 sm:[&>*]:flex-none flex w-full flex-row gap-2 sm:w-auto sm:flex-row sm:gap-3">
                <button
                  type="button"
                  onClick={step === 1 ? requestClose : goBack}
                  disabled={saving}
                  className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-[#C9D7EC] px-4 py-2 text-sm font-semibold text-[#45628D] transition-colors hover:bg-gray-100 disabled:opacity-50 sm:w-auto sm:px-5 sm:py-2.5"
                >
                  {step === 1 ? 'Cancelar' : (
                    <>
                      <ChevronLeft size={16} aria-hidden="true" />
                      Atrás
                    </>
                  )}
                </button>
                {/* Keys distintas: si React reutiliza el mismo <button>, el clic en "Siguiente"
                    lo convierte en submit antes de la acción por defecto y registra solo. */}
                {step < 3 ? (
                <button
                  key="siguiente"
                  type="button"
                  onClick={goNext}
                  disabled={step === 2 && (consultandoHorario || Boolean(conflictoHorario))}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-1 rounded-lg bg-[#0439D9] px-4 py-3 text-sm font-bold text-white shadow-md shadow-[#0439D9]/20 transition-colors hover:bg-[#0027a2] sm:w-auto sm:px-6 sm:py-2.5"
                >
                  Siguiente paso
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
                ) : (
                <button
                  key="registrar"
                  type="submit"
                  disabled={saving || success || consultandoHorario || Boolean(conflictoHorario)}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0439D9] px-4 py-3 text-sm font-bold text-white shadow-md shadow-[#0439D9]/20 transition-colors hover:bg-[#0027a2] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:px-5 sm:py-2.5"
                >
                  {saving ? (
                    'Guardando…'
                  ) : (
                    <>
                      <span className="sm:hidden">+ Registrar Examen</span>
                      <span className="hidden items-center gap-2 sm:flex">
                        <Check size={18} strokeWidth={4} aria-hidden="true" className="shrink-0" />
                        Guardar y Registrar examen
                      </span>
                    </>
                  )}
                </button>
                )}
              </div>
            </div>
          </div>
        </form>
        <ConfirmDiscardDialog
          open={confirmClose}
          onStay={() => setConfirmClose(false)}
          onLeave={handleClose}
        />
        <OfflineDialog open={offlineOpen} onClose={() => setOfflineOpen(false)} />
      </div>
    </div>
  )
}
