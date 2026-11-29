package com.nexacore.examenes.services;

import com.nexacore.examenes.exceptions.CorreoNoEnviadoException;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

/**
 * Envía correos vía SMTP (Mailtrap en desarrollo, Gmail/dominio en producción).
 * Si MAIL_ENABLED=false o faltan credenciales, no envía y no rompe el registro.
 */
@Service
public class EmailService {

    private static final Logger log = LoggerFactory.getLogger(EmailService.class);

    private final JavaMailSender mailSender;
    private final boolean enabled;
    private final String from;
    private final String username;
    private final String frontendUrl;

    public EmailService(
            JavaMailSender mailSender,
            @Value("${app.mail.enabled:true}") boolean enabled,
            @Value("${app.mail.from:noreply@sigex.local}") String from,
            @Value("${spring.mail.username:}") String username,
            @Value("${app.frontend-url:http://localhost:3000}") String frontendUrl) {
        this.mailSender = mailSender;
        this.enabled = enabled;
        this.from = from;
        this.username = username;
        this.frontendUrl = frontendUrl;
    }

    /** Envía el QR como imagen adjunta tras guardar al estudiante. Un fallo no debe borrar su registro. */
    public boolean enviarQrEstudiante(String destinatario, String nombreCompleto, String codigoSis, byte[] qrPng) {
        if (!enabled || !StringUtils.hasText(username)) {
            log.warn("QR no enviado (correo deshabilitado o SMTP no configurado) para {}", destinatario);
            return false;
        }
        try {
            MimeMessage mensaje = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(mensaje, true, "UTF-8");
            helper.setFrom(from); helper.setTo(destinatario);
            helper.setSubject("SIGEX — Tu código QR de ingreso a exámenes");
            helper.setText(construirHtmlQr(nombreCompleto, codigoSis), true);
            helper.addAttachment("sigex-qr-" + codigoSis + ".png", new org.springframework.core.io.ByteArrayResource(qrPng), "image/png");
            enviarConReintento(mensaje);
            log.info("QR enviado a {}", destinatario);
            return true;
        } catch (MessagingException | MailException ex) {
            log.error("No se pudo enviar el QR a {}: {}", destinatario, ex.getMessage());
            return false;
        }
    }

    private static String construirHtmlQr(String nombreCompleto, String codigoSis) {
        return "<html><body style=\"font-family:Arial;color:#011140\"><h2>SIGEX</h2><p>Hola, " + escapar(nombreCompleto)
                + ". Adjuntamos tu código QR para el ingreso a exámenes.</p><p><b>Código SIS:</b> " + escapar(codigoSis)
                + "</p><p>Muéstralo desde tu celular o impreso al personal de control. No lo compartas con otras personas.</p></body></html>";
    }

    /**
     * Bienvenida de una cuenta del personal (o «Reenviar acceso»): en vez de una contraseña, un enlace de un solo uso
     * para elegirla, que vence en {@code horas}. Ninguna contraseña viaja por correo.
     *
     * @return true si se envió; false si el correo está deshabilitado (MAIL_ENABLED=false)
     * @throws CorreoNoEnviadoException si el correo está habilitado pero no se pudo enviar
     */
    public boolean enviarAcceso(String destinatario, String nombreCompleto, String rawToken, long horas) {
        if (!enabled) {
            log.warn("Correo deshabilitado (MAIL_ENABLED=false); no se envía el enlace de acceso a {}", destinatario);
            return false;
        }
        if (!StringUtils.hasText(username)) {
            log.error("MAIL_USERNAME vacío: no se puede enviar el enlace de acceso a {}", destinatario);
            throw new CorreoNoEnviadoException(destinatario);
        }
        String base = frontendUrl.endsWith("/") ? frontendUrl.substring(0, frontendUrl.length() - 1) : frontendUrl;
        String url = base + "/reset-password?token=" + rawToken + "&nuevo=1";
        try {
            MimeMessage mimeMessage = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(mimeMessage, "UTF-8");
            helper.setFrom(from);
            helper.setTo(destinatario);
            helper.setSubject("SIGEX — Crea tu contraseña");
            helper.setText(construirHtmlBienvenida(nombreCompleto, destinatario, url, horas), true);
            enviarConReintento(mimeMessage);
            log.info("Correo de acceso enviado a {}", destinatario);
            return true;
        } catch (MessagingException | MailException ex) {
            log.error("No se pudo enviar correo a {}: {}", destinatario, ex.getMessage());
            throw new CorreoNoEnviadoException(destinatario);
        }
    }

    /**
     * Envía el enlace de restablecimiento de contraseña.
     * No registra el token ni la URL completa (evita filtrar secretos en logs).
     */
    public void enviarResetPassword(
            String destinatario,
            String nombreCompleto,
            String rawToken,
            int expirationMinutes) {
        String base = frontendUrl.endsWith("/") ? frontendUrl.substring(0, frontendUrl.length() - 1) : frontendUrl;
        String resetUrl = base + "/reset-password?token=" + rawToken;

        if (!enabled || !StringUtils.hasText(username)) {
            log.warn(
                    "Correo de reset no enviado (MAIL_ENABLED=false o MAIL_USERNAME vacío) para usuario {}. "
                            + "Configura SMTP o FRONTEND_URL en desarrollo.",
                    destinatario);
            return;
        }

        try {
            MimeMessage mimeMessage = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(mimeMessage, "UTF-8");
            helper.setFrom(from);
            helper.setTo(destinatario);
            helper.setSubject("SIGEX — Restablecer contraseña");
            helper.setText(construirHtmlReset(nombreCompleto, resetUrl, expirationMinutes), true);
            enviarConReintento(mimeMessage);
            log.info("Correo de restablecimiento enviado a {}", destinatario);
        } catch (MessagingException | MailException ex) {
            log.error("No se pudo enviar correo de reset a {}: {}", destinatario, ex.getMessage());
        }
    }

    /** Aviso al ADMIN de una consulta nueva en la mesa de ayuda, con el enlace a su bandeja. */
    public void enviarAvisoAyudaAdmin(String destinatario, String admin, String nombre, String correo, String tema, String mensaje) {
        if (!enabled || !StringUtils.hasText(username)) {
            log.warn("Aviso de la mesa de ayuda no enviado (MAIL_ENABLED=false o MAIL_USERNAME vacío) para {}", destinatario);
            return;
        }
        try {
            MimeMessage mimeMessage = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(mimeMessage, "UTF-8");
            helper.setFrom(from);
            helper.setTo(destinatario);
            helper.setReplyTo(correo);
            helper.setSubject("SIGEX — Nueva consulta en la mesa de ayuda: " + tema);
            String enlace = frontendUrl + "/dashboard/mesa-ayuda";
            helper.setText("<html><body style=\"font-family:Arial,sans-serif;color:#011140\"><p>Hola " + escapar(admin) + ",</p>"
                    + "<p>Llegó una consulta nueva a la mesa de ayuda:</p>"
                    + "<table style=\"border-collapse:collapse;font-size:14px\">"
                    + "<tr><td style=\"padding:4px 12px 4px 0;color:#627A9B\">Tema</td><td><b>" + escapar(tema) + "</b></td></tr>"
                    + "<tr><td style=\"padding:4px 12px 4px 0;color:#627A9B\">De</td><td>" + escapar(nombre) + " &lt;" + escapar(correo) + "&gt;</td></tr>"
                    + "</table>"
                    + "<p style=\"background:#F6F8FC;border-radius:8px;padding:12px\">" + escapar(mensaje).replace("\n", "<br>") + "</p>"
                    + "<p><a href=\"" + escapar(enlace) + "\" style=\"display:inline-block;background:#0439D9;color:#fff;padding:10px 18px;"
                    + "border-radius:8px;text-decoration:none;font-weight:bold\">Abrir la mesa de ayuda</a></p>"
                    + "<p style=\"color:#627A9B;font-size:13px\">Respóndela desde SIGEX para que quede registrada como atendida.</p>"
                    + "</body></html>", true);
            enviarConReintento(mimeMessage);
            log.info("Aviso de la mesa de ayuda enviado a {}", destinatario);
        } catch (MessagingException | MailException ex) {
            log.error("No se pudo enviar el aviso de la mesa de ayuda a {}: {}", destinatario, ex.getMessage());
        }
    }

    /** Respuesta de la mesa de ayuda a quien consultó (con su consulta citada). */
    public void enviarRespuestaAyuda(String destinatario, String nombre, String consulta, String respuesta) {
        if (!enabled || !StringUtils.hasText(username)) {
            log.warn("Respuesta de la mesa de ayuda no enviada (MAIL_ENABLED=false o MAIL_USERNAME vacío) para {}", destinatario);
            return;
        }
        try {
            MimeMessage mimeMessage = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(mimeMessage, "UTF-8");
            helper.setFrom(from);
            helper.setTo(destinatario);
            helper.setSubject("SIGEX — Respuesta de la mesa de ayuda");
            helper.setText("<html><body style=\"font-family:Arial,sans-serif;color:#011140\"><p>Hola "
                    + escapar(nombre) + ",</p><p>" + escapar(respuesta).replace("\n", "<br>") + "</p>"
                    + "<p style=\"margin-top:20px;color:#627A9B;font-size:13px\">Tu consulta:<br><i>"
                    + escapar(consulta).replace("\n", "<br>") + "</i></p>"
                    + "<p style=\"color:#627A9B;font-size:13px\">Mesa de ayuda de SIGEX</p></body></html>", true);
            enviarConReintento(mimeMessage);
            log.info("Respuesta de la mesa de ayuda enviada a {}", destinatario);
        } catch (MessagingException | MailException ex) {
            log.error("No se pudo enviar la respuesta de la mesa de ayuda a {}: {}", destinatario, ex.getMessage());
        }
    }

    /**
     * Envía el código de 6 dígitos para activar la cuenta del estudiante.
     * No registra el código en los logs.
     */
    public void enviarCodigoActivacion(String destinatario, String nombreCompleto, String codigo, int minutos) {
        if (!enabled || !StringUtils.hasText(username)) {
            log.warn("Correo de activación no enviado (MAIL_ENABLED=false o MAIL_USERNAME vacío) para {}", destinatario);
            return;
        }
        try {
            MimeMessage mimeMessage = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(mimeMessage, "UTF-8");
            helper.setFrom(from);
            helper.setTo(destinatario);
            helper.setSubject("SIGEX — Código para activar tu cuenta");
            helper.setText("<html><body style=\"font-family:Arial,sans-serif;color:#011140\"><p>Hola "
                    + escapar(nombreCompleto) + ",</p><p>Tu código para activar tu cuenta de SIGEX es:</p>"
                    + "<p style=\"font-size:28px;font-weight:bold;letter-spacing:6px;color:#0439D9\">" + escapar(codigo)
                    + "</p><p>Vence en " + minutos + " minutos. Si no fuiste tú, ignora este correo: nadie podrá"
                    + " activar tu cuenta sin este código.</p></body></html>", true);
            enviarConReintento(mimeMessage);
            log.info("Código de activación enviado a {}", destinatario);
        } catch (MessagingException | MailException ex) {
            log.error("No se pudo enviar el código de activación a {}: {}", destinatario, ex.getMessage());
        }
    }

    private static String construirHtmlBienvenida(String nombreCompleto, String email, String enlace, long horas) {
        String nombre = escapar(nombreCompleto);
        String correo = escapar(email);
        String url = escapar(enlace);
        String vence = String.valueOf(horas);

        return """
                <!DOCTYPE html>
                <html lang="es">
                <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
                <body style="margin:0;padding:0;background:#F0F4FA;font-family:Arial,Helvetica,sans-serif;">
                  <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="background:#F0F4FA;padding:32px 16px;">
                    <tr>
                      <td align="center">
                        <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(1,17,64,0.08);">
                          <tr>
                            <td style="background:linear-gradient(135deg,#011140 0%%,#0439D9 100%%);padding:28px 32px;text-align:center;">
                              <p style="margin:0;color:#ffffff;font-size:22px;font-weight:700;letter-spacing:1px;">SIGEX</p>
                              <p style="margin:8px 0 0;color:rgba(255,255,255,0.85);font-size:13px;">Sistema de Control de Ingreso a Exámenes</p>
                            </td>
                          </tr>
                          <tr>
                            <td style="padding:32px;">
                              <p style="margin:0 0 8px;color:#011140;font-size:18px;font-weight:700;">Hola, %s</p>
                              <p style="margin:0 0 24px;color:#4A5568;font-size:14px;line-height:1.6;">
                                Se creó tu cuenta en <strong style="color:#0439D9;">SIGEX</strong>.
                                Para entrar, primero crea tu contraseña con el botón de abajo.
                              </p>
                              <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="background:#F8FBFF;border:1px solid #D8E3F5;border-radius:12px;">
                                <tr>
                                  <td style="padding:20px 24px;">
                                    <p style="margin:0 0 4px;color:#627A9B;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;">Usuario (correo)</p>
                                    <p style="margin:0;color:#011140;font-size:15px;font-weight:600;">%s</p>
                                  </td>
                                </tr>
                              </table>
                              <p style="margin:24px 0 0;text-align:center;">
                                <a href="%s" style="display:inline-block;background:#0439D9;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;padding:12px 28px;border-radius:10px;">Crear mi contraseña</a>
                              </p>
                              <p style="margin:16px 0 0;color:#4A5568;font-size:12px;line-height:1.5;text-align:center;">
                                El enlace sirve una sola vez y vence en %s horas. Si vence, pide al administrador que te reenvíe el acceso.
                              </p>
                              <p style="margin:24px 0 0;color:#718096;font-size:12px;line-height:1.5;">
                                Si no solicitaste esta cuenta, ignora este mensaje o contacta al administrador del sistema.
                              </p>
                            </td>
                          </tr>
                          <tr>
                            <td style="padding:16px 32px 24px;border-top:1px solid #EDF1F7;text-align:center;">
                              <p style="margin:0;color:#9AA8BC;font-size:11px;">— Equipo NexaCore </p>
                            </td>
                          </tr>
                        </table>
                      </td>
                    </tr>
                  </table>
                </body>
                </html>
                """.formatted(nombre, correo, url, vence);
    }

    private static String construirHtmlReset(String nombreCompleto, String resetUrl, int expirationMinutes) {
        String nombre = escapar(nombreCompleto);
        String url = escapar(resetUrl);
        String minutos = String.valueOf(expirationMinutes);

        return """
                <!DOCTYPE html>
                <html lang="es">
                <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
                <body style="margin:0;padding:0;background:#F0F4FA;font-family:Arial,Helvetica,sans-serif;">
                  <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="background:#F0F4FA;padding:32px 16px;">
                    <tr>
                      <td align="center">
                        <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(1,17,64,0.08);">
                          <tr>
                            <td style="background:linear-gradient(135deg,#011140 0%%,#0439D9 100%%);padding:28px 32px;text-align:center;">
                              <p style="margin:0;color:#ffffff;font-size:22px;font-weight:700;letter-spacing:1px;">SIGEX</p>
                              <p style="margin:8px 0 0;color:rgba(255,255,255,0.85);font-size:13px;">Restablecer contraseña</p>
                            </td>
                          </tr>
                          <tr>
                            <td style="padding:32px;">
                              <p style="margin:0 0 8px;color:#011140;font-size:18px;font-weight:700;">Hola, %s</p>
                              <p style="margin:0 0 24px;color:#4A5568;font-size:14px;line-height:1.6;">
                                Recibimos una solicitud para restablecer tu contraseña.
                                El enlace es válido por <strong>%s minutos</strong>.
                              </p>
                              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 auto 24px;">
                                <tr>
                                  <td style="border-radius:12px;background:#0439D9;">
                                    <a href="%s" style="display:inline-block;padding:14px 28px;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;">
                                      Restablecer contraseña
                                    </a>
                                  </td>
                                </tr>
                              </table>
                              <p style="margin:0;color:#718096;font-size:12px;line-height:1.5;">
                                Si no solicitaste este cambio, ignora este correo. Tu contraseña no se modificará.
                              </p>
                            </td>
                          </tr>
                          <tr>
                            <td style="padding:16px 32px 24px;border-top:1px solid #EDF1F7;text-align:center;">
                              <p style="margin:0;color:#9AA8BC;font-size:11px;">— Equipo NexaCore</p>
                            </td>
                          </tr>
                        </table>
                      </td>
                    </tr>
                  </table>
                </body>
                </html>
                """.formatted(nombre, minutos, url);
    }

    private static String escapar(String valor) {
        if (valor == null) {
            return "";
        }
        return valor
                .replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;");
    }

    /**
     * Envía y, si falla por un corte o porque el servidor tardó en responder (Gmail analiza el mensaje antes de
     * aceptarlo), lo reintenta una vez tras una breve pausa. Un error de autenticación o de dirección no se reintenta.
     */
    private void enviarConReintento(MimeMessage mensaje) {
        try {
            mailSender.send(mensaje);
        } catch (MailException primero) {
            if (!esTransitorio(primero)) throw primero;
            log.warn("El servidor de correo no respondió a tiempo ({}); se reintenta una vez.", causaRaiz(primero).getMessage());
            try {
                Thread.sleep(1500);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw primero;
            }
            mailSender.send(mensaje);
        }
    }

    private static boolean esTransitorio(Throwable error) {
        Throwable c = causaRaiz(error);
        return c instanceof java.net.SocketTimeoutException || c instanceof java.net.SocketException
                || c instanceof java.net.UnknownHostException || c instanceof java.io.EOFException;
    }

    private static Throwable causaRaiz(Throwable error) {
        Throwable c = error;
        for (int i = 0; i < 10; i++) {
            Throwable siguiente = c instanceof MessagingException me && me.getNextException() != null ? me.getNextException() : c.getCause();
            if (siguiente == null || siguiente == c) break;
            c = siguiente;
        }
        return c;
    }
}
