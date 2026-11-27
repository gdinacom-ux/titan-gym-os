/**
 * TITAN GYM OS — Lightweight Transactional Email Service
 * Sends HTML recovery emails via Resend HTTP API (RESEND_API_KEY) or compatible webhook (MAIL_WEBHOOK_URL),
 * with a safe development console fallback when no provider key is configured.
 */

export interface PasswordResetEmailParams {
  to: string;
  userName: string;
  brandName?: string;
  resetUrl: string;
  expiresMinutes?: number;
}

export interface MailDeliveryResult {
  delivered: boolean;
  provider: 'resend' | 'webhook' | 'dev-console';
  messageId?: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function validateSafeWebhookUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const isProd = process.env.NODE_ENV === 'production';
    if (parsed.protocol !== 'https:' && (isProd || parsed.protocol !== 'http:')) {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    // Block cloud metadata and private loopback targets
    if (
      host === '169.254.169.254' ||
      host === 'metadata.google.internal' ||
      (isProd && (host === 'localhost' || host === '127.0.0.1' || host === '::1'))
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function buildPasswordResetHtml(params: PasswordResetEmailParams): string {
  const safeName = escapeHtml(params.userName || 'Atleta');
  const safeBrand = escapeHtml(params.brandName || 'TITAN GYM OS');
  const safeUrl = escapeHtml(params.resetUrl);
  const expires = params.expiresMinutes ?? 15;

  return `<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Recupera tu contraseña · ${safeBrand}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#0A0B0E;color:#F4F4F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#0A0B0E;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#12141A;border:1px solid #27272A;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="padding:28px 32px;border-bottom:1px solid #27272A;background:linear-gradient(135deg,#181A22 0%,#12141A 100%);">
                <p style="margin:0;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#F59E0B;font-weight:700;">
                  TITAN GYM OS · SEGURIDAD DE ACCESO
                </p>
                <h1 style="margin:8px 0 0;font-size:22px;line-height:1.25;color:#FFFFFF;font-weight:800;">
                  Restablece tu contraseña en ${safeBrand}
                </h1>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 32px;">
                <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#E4E4E7;">
                  Hola <strong style="color:#FFFFFF;">${safeName}</strong>,
                </p>
                <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#A1A1AA;">
                  Recibimos una solicitud para restablecer la contraseña de tu cuenta. Haz clic en el siguiente botón para definir una nueva contraseña segura. Este enlace es de un solo uso y expira en <strong style="color:#FDE047;">${expires} minutos</strong>.
                </p>
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 24px;">
                  <tr>
                    <td style="border-radius:10px;background-color:#F59E0B;">
                      <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 26px;font-size:14px;font-weight:700;color:#09090B;text-decoration:none;border-radius:10px;">
                        Restablecer contraseña
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 8px;font-size:12px;color:#71717A;">
                  Si el botón no funciona, copia y pega este enlace en tu navegador:
                </p>
                <p style="margin:0 0 20px;font-size:12px;word-break:break-all;color:#F59E0B;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">
                  ${safeUrl}
                </p>
                <p style="margin:0;font-size:12px;line-height:1.5;color:#71717A;border-top:1px solid #27272A;padding-top:16px;">
                  Si tú no solicitaste este cambio, puedes ignorar este mensaje de forma segura. Tu contraseña actual permanecerá protegida.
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

export async function sendPasswordResetEmail(params: PasswordResetEmailParams): Promise<MailDeliveryResult> {
  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  const mailFrom = process.env.MAIL_FROM?.trim() || 'TITAN GYM OS <onboarding@resend.dev>';
  const webhookUrl = process.env.MAIL_WEBHOOK_URL?.trim();
  const subject = `Recupera tu contraseña · ${params.brandName || 'TITAN GYM OS'}`;
  const html = buildPasswordResetHtml(params);
  const text = `Hola ${params.userName}, usa este enlace de un solo uso (expira en ${params.expiresMinutes ?? 15} min) para restablecer tu contraseña: ${params.resetUrl}`;

  if (resendApiKey) {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: mailFrom,
        to: [params.to],
        subject,
        html,
        text,
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => response.statusText);
      throw new Error(`Resend API error (${response.status}): ${errText}`);
    }

    const data = (await response.json().catch(() => ({}))) as { id?: string };
    return {
      delivered: true,
      provider: 'resend',
      messageId: data.id,
    };
  }

  if (webhookUrl) {
    const safeTarget = validateSafeWebhookUrl(webhookUrl);
    if (!safeTarget) {
      throw new Error('MAIL_WEBHOOK_URL inválida o bloqueada por seguridad.');
    }
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (process.env.MAIL_WEBHOOK_SECRET) {
      headers['X-Mail-Webhook-Secret'] = process.env.MAIL_WEBHOOK_SECRET;
    }
    const response = await fetch(safeTarget, {
      method: 'POST',
      headers,
      body: JSON.stringify({ from: mailFrom, to: params.to, subject, html, text }),
    });
    if (!response.ok) {
      const errText = await response.text().catch(() => response.statusText);
      throw new Error(`Mail webhook error (${response.status}): ${errText}`);
    }
    return {
      delivered: true,
      provider: 'webhook',
    };
  }

  // Safe local/dev fallback when RESEND_API_KEY is not configured
  console.log('[DEV MAILER] Link:', params.resetUrl);
  return {
    delivered: false,
    provider: 'dev-console',
  };
}
