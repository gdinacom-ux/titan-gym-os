/**
 * TITAN GYM OS — Transactional Email Service (Resend SDK)
 *
 * Environment variables:
 *   - RESEND_API_KEY: Official Resend API key (server-side only)
 *   - EMAIL_FROM:     Default sender address (fallback: MAIL_FROM -> "Titan Gym <onboarding@resend.dev>")
 *   - APP_URL:        Public base URL of the app (fallback: "https://titan-gym-os.onrender.com")
 *
 * Safe Degraded Mode:
 *   If RESEND_API_KEY is not configured, the service NEVER crashes or returns HTTP 500;
 *   it logs `[MailService Mock]: Correo simulado a <destino>` and lets the workflow continue.
 */

import { Resend } from 'resend';

export interface MailDeliveryResult {
  delivered: boolean;
  mocked: boolean;
  provider: 'resend' | 'mock';
  messageId?: string;
  error?: string;
}

export interface AdminPasswordResetEmailParams {
  to: string;
  userName: string;
  brandName?: string;
  temporaryPassword: string;
  mustChangePassword: boolean;
  adminName?: string;
  tenantSlug?: string;
}

export interface WelcomeMemberEmailParams {
  to: string;
  userName: string;
  brandName?: string;
  membershipPlanName?: string;
  initialPassword: string;
  roleLabel?: string;
}

export interface PaymentReceiptEmailParams {
  to: string;
  userName: string;
  brandName?: string;
  transactionId: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  paidAt: Date | string;
  validUntil?: Date | string | null;
  planName?: string;
}

let cachedResendClient: Resend | null = null;
let cachedApiKey = '';

function getResendClient(): Resend | null {
  const apiKey = process.env.RESEND_API_KEY?.trim() || '';
  if (!apiKey) return null;
  if (!cachedResendClient || cachedApiKey !== apiKey) {
    cachedResendClient = new Resend(apiKey);
    cachedApiKey = apiKey;
  }
  return cachedResendClient;
}

function getEmailFrom(): string {
  return (
    process.env.EMAIL_FROM?.trim() ||
    process.env.MAIL_FROM?.trim() ||
    'Titan Gym <onboarding@resend.dev>'
  );
}

function getSafeAppBaseUrl(): string {
  const raw = (process.env.APP_URL || 'https://titan-gym-os.onrender.com').trim();
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().replace(/\/+$/, '');
    }
  } catch {
    // fallback below
  }
  return 'https://titan-gym-os.onrender.com';
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateEs(value: Date | string | null | undefined): string {
  if (!value) return 'No aplica';
  const dt = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(dt.getTime())) return 'No aplica';
  return dt.toLocaleDateString('es-ES', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function wrapEmailLayout(params: {
  eyebrow: string;
  title: string;
  brandName: string;
  bodyHtml: string;
  footerNote: string;
}): string {
  const safeBrand = escapeHtml(params.brandName);
  const safeEyebrow = escapeHtml(params.eyebrow);
  const safeTitle = escapeHtml(params.title);
  const safeFooter = escapeHtml(params.footerNote);

  return `<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle} · ${safeBrand}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#0A0B0E;color:#F4F4F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#0A0B0E;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#12141A;border:1px solid #27272A;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="padding:28px 32px;border-bottom:1px solid #27272A;background:linear-gradient(135deg,#181A22 0%,#12141A 100%);">
                <p style="margin:0;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#F59E0B;font-weight:700;">
                  ${safeBrand} · ${safeEyebrow}
                </p>
                <h1 style="margin:10px 0 0;font-size:22px;line-height:1.25;color:#FFFFFF;font-weight:800;">
                  ${safeTitle}
                </h1>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 32px;">
                ${params.bodyHtml}
                <p style="margin:24px 0 0;font-size:12px;line-height:1.5;color:#71717A;border-top:1px solid #27272A;padding-top:16px;">
                  ${safeFooter}
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

async function dispatchEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<MailDeliveryResult> {
  const client = getResendClient();
  if (!client) {
    console.log(`[MailService Mock]: Correo simulado a ${params.to} | Asunto: ${params.subject}`);
    return {
      delivered: false,
      mocked: true,
      provider: 'mock',
    };
  }

  try {
    const { data, error } = await client.emails.send({
      from: getEmailFrom(),
      to: [params.to],
      subject: params.subject,
      html: params.html,
      text: params.text,
    });

    if (error) {
      console.error('[MailService] Resend rejected email:', error.message);
      return {
        delivered: false,
        mocked: false,
        provider: 'resend',
        error: error.message,
      };
    }

    return {
      delivered: true,
      mocked: false,
      provider: 'resend',
      messageId: data?.id,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error enviando correo vía Resend.';
    console.error('[MailService] Unexpected delivery error:', message);
    return {
      delivered: false,
      mocked: false,
      provider: 'resend',
      error: message,
    };
  }
}

export class MailService {
  /**
   * 1. Notificación de Reset de Contraseña (Admin Triggered)
   */
  async sendAdminPasswordResetEmail(params: AdminPasswordResetEmailParams): Promise<MailDeliveryResult> {
    const brandName = params.brandName || 'TITAN GYM OS';
    const loginUrl = `${getSafeAppBaseUrl()}/login`;
    const safeName = escapeHtml(params.userName || 'Usuario');
    const safePassword = escapeHtml(params.temporaryPassword);
    const safeAdmin = escapeHtml(params.adminName || 'un administrador de tu sede');
    const safeLoginUrl = escapeHtml(loginUrl);

    const changeNote = params.mustChangePassword
      ? 'Al iniciar sesión, el sistema te solicitará definir una nueva contraseña personal de forma obligatoria.'
      : 'Te recomendamos cambiar esta contraseña desde tu perfil al ingresar.';

    const bodyHtml = `
      <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#E4E4E7;">
        Hola <strong style="color:#FFFFFF;">${safeName}</strong>,
      </p>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#A1A1AA;">
        Te informamos que <strong style="color:#FFFFFF;">${safeAdmin}</strong> ha restablecido la contraseña de acceso de tu cuenta en <strong style="color:#FFFFFF;">${escapeHtml(brandName)}</strong>.
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 20px;background-color:#0A0B0E;border:1px solid #3F3F46;border-radius:12px;">
        <tr>
          <td style="padding:18px 20px;">
            <p style="margin:0 0 6px;font-size:11px;text-transform:uppercase;letter-spacing:0.14em;color:#A1A1AA;font-weight:700;">
              Contraseña provisional
            </p>
            <p style="margin:0;font-size:22px;letter-spacing:0.08em;color:#F59E0B;font-weight:800;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">
              ${safePassword}
            </p>
          </td>
        </tr>
      </table>
      <p style="margin:0 0 22px;font-size:13px;line-height:1.6;color:#D4D4D8;">
        ${escapeHtml(changeNote)}
      </p>
      <table role="presentation" cellspacing="0" cellpadding="0">
        <tr>
          <td style="border-radius:10px;background-color:#F59E0B;">
            <a href="${safeLoginUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 26px;font-size:14px;font-weight:700;color:#09090B;text-decoration:none;border-radius:10px;">
              Iniciar sesión en ${escapeHtml(brandName)}
            </a>
          </td>
        </tr>
      </table>
    `;

    const html = wrapEmailLayout({
      eyebrow: 'SEGURIDAD ADMINISTRATIVA',
      title: 'Tu contraseña ha sido restablecida',
      brandName,
      bodyHtml,
      footerNote:
        'Si no solicitaste este restablecimiento con el equipo de tu gimnasio, comunícate de inmediato con recepción o administración.',
    });

    const text = `Hola ${params.userName}, tu contraseña en ${brandName} fue restablecida por ${params.adminName || 'un administrador'}. Contraseña provisional: ${params.temporaryPassword}. Ingresa en: ${loginUrl}`;

    return dispatchEmail({
      to: params.to,
      subject: `Tu contraseña fue restablecida · ${brandName}`,
      html,
      text,
    });
  }

  /**
   * 2. Bienvenida a Nuevo Miembro
   */
  async sendWelcomeMemberEmail(params: WelcomeMemberEmailParams): Promise<MailDeliveryResult> {
    const brandName = params.brandName || 'TITAN GYM OS';
    const loginUrl = `${getSafeAppBaseUrl()}/login`;
    const safeName = escapeHtml(params.userName || 'Atleta');
    const safeEmail = escapeHtml(params.to);
    const safePass = escapeHtml(params.initialPassword);
    const safePlan = escapeHtml(params.membershipPlanName || 'Membresía Activa');
    const safeRole = escapeHtml(params.roleLabel || 'Atleta');
    const safeLoginUrl = escapeHtml(loginUrl);

    const bodyHtml = `
      <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#E4E4E7;">
        ¡Bienvenido/a <strong style="color:#FFFFFF;">${safeName}</strong>!
      </p>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#A1A1AA;">
        Tu cuenta en <strong style="color:#FFFFFF;">${escapeHtml(brandName)}</strong> ya está activa. Desde nuestra app podrás consultar tus rutinas, registrar cargas, seguir tu progreso y chatear con tu coach.
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 22px;background-color:#0A0B0E;border:1px solid #27272A;border-radius:12px;">
        <tr>
          <td style="padding:18px 20px;">
            <p style="margin:0 0 8px;font-size:12px;color:#A1A1AA;">
              Perfil: <strong style="color:#FFFFFF;">${safeRole}</strong>
            </p>
            <p style="margin:0 0 8px;font-size:12px;color:#A1A1AA;">
              Plan asignado: <strong style="color:#F59E0B;">${safePlan}</strong>
            </p>
            <p style="margin:0 0 8px;font-size:12px;color:#A1A1AA;">
              Usuario / Correo: <strong style="color:#FFFFFF;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${safeEmail}</strong>
            </p>
            <p style="margin:0;font-size:12px;color:#A1A1AA;">
              Contraseña inicial: <strong style="color:#FDE047;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${safePass}</strong>
            </p>
          </td>
        </tr>
      </table>
      <table role="presentation" cellspacing="0" cellpadding="0">
        <tr>
          <td style="border-radius:10px;background-color:#F59E0B;">
            <a href="${safeLoginUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 26px;font-size:14px;font-weight:700;color:#09090B;text-decoration:none;border-radius:10px;">
              Acceder a mi cuenta
            </a>
          </td>
        </tr>
      </table>
    `;

    const html = wrapEmailLayout({
      eyebrow: 'BIENVENIDA',
      title: `Bienvenido a ${brandName}`,
      brandName,
      bodyHtml,
      footerNote:
        'Guarda tus credenciales de forma segura. Puedes instalar la aplicación directamente desde tu navegador móvil.',
    });

    const text = `Bienvenido a ${brandName}, ${params.userName}. Plan: ${params.membershipPlanName || 'Activo'}. Correo: ${params.to} | Contraseña inicial: ${params.initialPassword}. Accede en: ${loginUrl}`;

    return dispatchEmail({
      to: params.to,
      subject: `Bienvenido a ${brandName} · Tus credenciales de acceso`,
      html,
      text,
    });
  }

  /**
   * 3. Comprobante de Pago
   */
  async sendPaymentReceiptEmail(params: PaymentReceiptEmailParams): Promise<MailDeliveryResult> {
    const brandName = params.brandName || 'TITAN GYM OS';
    const safeName = escapeHtml(params.userName || 'Miembro');
    const safeTx = escapeHtml(params.transactionId);
    const safeCurrency = escapeHtml(params.currency || 'USD');
    const safeAmount = escapeHtml(params.amount.toFixed(2));
    const safeMethod = escapeHtml(params.paymentMethod);
    const safePlan = escapeHtml(params.planName || 'Membresía de Gimnasio');
    const paidAtFormatted = escapeHtml(formatDateEs(params.paidAt));
    const validUntilFormatted = escapeHtml(formatDateEs(params.validUntil));

    const bodyHtml = `
      <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#E4E4E7;">
        Hola <strong style="color:#FFFFFF;">${safeName}</strong>,
      </p>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#A1A1AA;">
        Hemos registrado correctamente tu pago en <strong style="color:#FFFFFF;">${escapeHtml(brandName)}</strong>. Aquí tienes el resumen oficial de tu transacción:
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 20px;background-color:#0A0B0E;border:1px solid #27272A;border-radius:12px;">
        <tr>
          <td style="padding:18px 20px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="6" style="font-size:13px;">
              <tr>
                <td style="color:#A1A1AA;">Referencia</td>
                <td align="right" style="color:#FFFFFF;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-weight:700;">${safeTx}</td>
              </tr>
              <tr>
                <td style="color:#A1A1AA;">Concepto</td>
                <td align="right" style="color:#FFFFFF;font-weight:600;">${safePlan}</td>
              </tr>
              <tr>
                <td style="color:#A1A1AA;">Monto pagado</td>
                <td align="right" style="color:#10B981;font-size:16px;font-weight:800;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${safeCurrency} ${safeAmount}</td>
              </tr>
              <tr>
                <td style="color:#A1A1AA;">Método de pago</td>
                <td align="right" style="color:#FFFFFF;">${safeMethod}</td>
              </tr>
              <tr>
                <td style="color:#A1A1AA;">Fecha de pago</td>
                <td align="right" style="color:#E4E4E7;">${paidAtFormatted}</td>
              </tr>
              <tr>
                <td style="color:#A1A1AA;">Vigente hasta</td>
                <td align="right" style="color:#F59E0B;font-weight:700;">${validUntilFormatted}</td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    `;

    const html = wrapEmailLayout({
      eyebrow: 'COMPROBANTE DE PAGO',
      title: `Pago confirmado · ${safeCurrency} ${safeAmount}`,
      brandName,
      bodyHtml,
      footerNote:
        'Conserva este comprobante para tu control personal. Si detectas alguna inconsistencia, contáctanos en recepción.',
    });

    const text = `Comprobante de pago ${brandName}: Ref ${params.transactionId} | Monto: ${params.currency} ${params.amount.toFixed(2)} | Método: ${params.paymentMethod} | Vence: ${formatDateEs(params.validUntil)}.`;

    return dispatchEmail({
      to: params.to,
      subject: `Comprobante de pago (${params.currency} ${params.amount.toFixed(2)}) · ${brandName}`,
      html,
      text,
    });
  }
}

export const mailService = new MailService();
