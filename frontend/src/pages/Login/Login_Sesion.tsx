import { ArrowRight, CircleAlert, Eye, EyeOff, LifeBuoy, LockKeyhole } from 'lucide-react';
import { abrirMesaAyuda } from '../../utils/mesaAyuda';
import { validateLoginEmail, buildLoginEmail } from '../../utils/validators';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { loginUser, LoginSinConexionError } from '../../services/authService';
import { guardarCredencialSinConexion, recuperarSesionSinConexion } from '../../services/sesionSinConexion';
import { useAuth } from '../../context/AuthContext';
import LoginEmailField from '../../components/auth/LoginEmailField';

interface LoginSesionProps {
    isMobile?: boolean;
}

/** Título de la alerta según el mensaje: el backend distingue credenciales, cuenta inactiva y bloqueo. */
function tituloError(mensaje: string): string {
    const texto = mensaje.toLowerCase();
    if (texto.includes('conectar')) return 'Sin conexión al servidor';
    if (texto.includes('bloqueada')) return 'Cuenta bloqueada temporalmente';
    if (texto.includes('inactiva')) return 'Cuenta inactiva';
    if (texto.includes('demasiados')) return 'Demasiados intentos';
    return 'Credenciales no válidas';
}

export default function Login__Sesion({ isMobile = false }: LoginSesionProps) {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [emailError, setEmailError] = useState('');
    const [passwordError, setPasswordError] = useState('');
    const [generalError, setGeneralError] = useState('');
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

    const navigate = useNavigate();
    const { login } = useAuth();

    const validatePassword = (value: string): string => {
        if (!value.trim()) return 'La contraseña es obligatoria';
        if (value.length < 6) return 'La contraseña debe tener al menos 6 caracteres';
        return '';
    };

    const handleEmailBlur = () => {
        if (email.trim()) {
            setEmailError(validateLoginEmail(email));
        }
    };

    const handlePasswordBlur = () => {
        if (password.trim()) {
            setPasswordError(validatePassword(password));
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setGeneralError('');
        const emailErr = validateLoginEmail(email);
        const passwordErr = validatePassword(password);
        setEmailError(emailErr);
        setPasswordError(passwordErr);

        if (emailErr || passwordErr) return;

        setLoading(true);
        const correo = buildLoginEmail(email);
        try {
            const data = await loginUser({ email: correo, password });
            login(data.token, data.nombre, data.roles, data.permisos);
            // Para poder volver a entrar en este dispositivo si luego se cae el servidor (solo control y docente).
            void guardarCredencialSinConexion(correo, password, data);
            navigate('/dashboard', { replace: true });
        } catch (err: unknown) {
            if (err instanceof LoginSinConexionError) {
                const sesion = await recuperarSesionSinConexion(correo, password);
                if (sesion) {
                    login(sesion.token, sesion.nombre, sesion.roles, sesion.permisos, true);
                    navigate('/dashboard', { replace: true });
                    return;
                }
                setGeneralError('No se pudo conectar con el servidor. Sin conexión solo puede entrar quien ya inició sesión en este dispositivo en las últimas 12 horas, con la misma contraseña.');
                return;
            }
            const message = err instanceof Error ? err.message : 'Error inesperado. Intenta más tarde.';
            const credencialesInvalidas = message === 'El correo no está registrado' || message === 'La contraseña es incorrecta';
            setGeneralError(credencialesInvalidas ? 'Revisa tus credenciales e intenta de nuevo.' : message);
        } finally {
            setLoading(false);
        }
    };

    const formClass = isMobile
        ? 'w-full rounded-2xl border border-t-4 border-[#D8E3F5] border-t-[#0439D9] bg-white px-5 py-7 shadow-lg shadow-[#b9c9e6]'
        : 'h-full w-full rounded-md border border-t-4 border-t-[#0439D9] bg-white px-8 py-10 shadow-lg shadow-[#92aad2] xl:px-12 xl:py-12';

    return (
        <>
            <form onSubmit={handleSubmit} noValidate className={formClass}>
                <div className={`mb-2 flex flex-col gap-1 ${isMobile ? 'text-center' : 'text-left'}`}>
                    <h1 className="mt-1 text-2xl font-extrabold text-[#092068]">INICIAR SESIÓN</h1>
                    <p className={`text-sm text-gray-500 ${isMobile ? 'mb-8' : 'mb-10'}`}>
                        Ingresa con tus credenciales para acceder a la plataforma.
                    </p>
                </div>

                <div className="flex flex-col gap-4">
                    <LoginEmailField
                        value={email}
                        error={emailError}
                        onChange={(value) => {
                            setEmail(value);
                            if (emailError) setEmailError('');
                            if (generalError) setGeneralError('');
                        }}
                        onBlur={handleEmailBlur}
                    />

                    <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between text-[0.70rem] font-medium">
                            <label htmlFor="login-password" className="text-[#011140]">CONTRASEÑA</label>
                            <Link
                                to="/forgot-password"
                                className="text-[#0439D9] transition-colors hover:text-[#5086F2] hover:underline"
                            >
                                ¿Olvidaste tu contraseña?
                            </Link>
                        </div>
                        <div className="relative">
                            <LockKeyhole
                                className="absolute left-4 top-1/2 -translate-y-1/2 text-[#64748B]"
                                size={17}
                                aria-hidden="true"
                            />
                            <input
                                id="login-password"
                                type={showPassword ? 'text' : 'password'}
                                autoComplete="current-password"
                                aria-invalid={Boolean(passwordError)}
                                aria-describedby={passwordError ? 'login-password-error' : undefined}
                                value={password}
                                onChange={(e) => {
                                    setPassword(e.target.value);
                                    if (passwordError) setPasswordError('');
                                    if (generalError) setGeneralError('');
                                }}
                                onBlur={handlePasswordBlur}
                                placeholder="••••••••"
                                className={`w-full rounded-xl border border-[#CBD5E1] py-3 pl-11 pr-3 text-sm focus:outline-none focus:ring-1 transition-colors ${passwordError
                                        ? 'border-[#e5baba] bg-[#FEF2F2] focus:ring-[#FECACA]'
                                        : 'border-[#D8E3F5] focus:ring-[#E1ECFF]'
                                    }`}
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword((visible) => !visible)}
                                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                                className="absolute right-4 top-1/2 -translate-y-1/2 text-[#64748B]"
                            >
                                {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                            </button>
                        </div>
                        {passwordError && (
                            <p id="login-password-error" className="text-[0.80rem] font-bold text-[#7F1D1D] flex items-center gap-1">
                                <CircleAlert size={12} className="text-[#7F1D1D]" strokeWidth={3} aria-hidden="true" /> {passwordError}
                            </p>
                        )}
                    </div>

                    {generalError && (
                        <div role="alert" className="mr-2 flex items-start rounded-xl border border-[#EF4444] bg-[#FFF1F2] p-3">
                            <CircleAlert className="mr-2 text-[#B91C1C]" size={20} />
                            <div className="flex flex-col gap-0">
                                <p className="text-xs font-bold text-[#7F1D1D]">
                                    {tituloError(generalError)}
                                </p>
                                <p className="text-xs text-[#B91C1C]">{generalError}</p>
                            </div>
                        </div>
                    )}

                    <div className="mt-9 flex justify-center">
                        <button
                            type="submit"
                            disabled={loading}
                            className="flex w-full max-w-md items-center justify-center rounded-xl border bg-[#0439D9] px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-[#0027a2] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            {loading ? 'INGRESANDO...' : 'INGRESAR'}
                            {!loading && <ArrowRight className="ml-3" size={16} />}
                        </button>
                    </div>

                    <div className="mt-2 flex flex-col items-center gap-1 border-t border-[#E4E9F2] pt-5 text-center text-xs">
                        <span className="text-gray-500">¿Eres estudiante y es tu primer ingreso?</span>
                        <Link
                            to="/activar-cuenta"
                            className="font-semibold text-[#0439D9] transition-colors hover:text-[#5086F2] hover:underline"
                        >
                            Activar mi cuenta
                        </Link>
                        {/* En celular el encabezado no se muestra: este es el acceso a la mesa de ayuda. */}
                        <button
                            type="button"
                            onClick={() => abrirMesaAyuda()}
                            className="mt-2 inline-flex min-h-9 items-center gap-1.5 font-semibold text-[#45628D] transition-colors hover:text-[#0439D9]"
                        >
                            <LifeBuoy size={14} aria-hidden="true" />
                            ¿Necesitas ayuda? Mesa de ayuda
                        </button>
                    </div>
                </div>
            </form>
        </>
    );
}
