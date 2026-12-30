/**
 * Branded email helper supporting Gmail SMTP (primary — sends directly from
 * gulistan.marriage.bureau@gmail.com to ANY recipient at $0) with optional
 * Resend fallback. Fails closed when neither provider is configured.
 * Never logs OTP codes, tokens, passwords, or recipient PII.
 */

import nodemailer from 'nodemailer';

export interface EmailSendResult {
  sent: boolean;
  reason?: string;
}

export function isEmailProviderConfigured(): boolean {
  const hasGmail = Boolean(
    process.env.GMAIL_USER?.trim() && process.env.GMAIL_APP_PASSWORD?.trim()
  );
  const hasResend = Boolean(process.env.RESEND_API_KEY?.trim());
  return hasGmail || hasResend;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapLayout(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#F7F3EA;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1e293b;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #E7E2D8;border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(24,40,72,0.08);">
    <div style="background:#182848;padding:20px 24px;border-bottom:3px solid #B69A62;">
      <div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#B69A62;font-weight:700;">Gulistan Marriage Bureau</div>
      <h1 style="margin:6px 0 0;font-size:20px;color:#F7F3EA;font-weight:700;">${escapeHtml(title)}</h1>
    </div>
    <div style="padding:24px;line-height:1.6;font-size:14px;color:#334155;">
      ${bodyHtml}
    </div>
    <div style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
      This is an automated message from Gulistan Marriage Bureau. Please do not reply with sensitive personal details.
    </div>
  </div>
</body>
</html>`;
}

export async function sendEmail(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<EmailSendResult> {
  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');

  // Primary: Gmail SMTP (sends from gulistan.marriage.bureau@gmail.com to ANY recipient)
  if (gmailUser && gmailPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        auth: {
          user: gmailUser,
          pass: gmailPass,
        },
      });

      await transporter.sendMail({
        from: `Gulistan Marriage Bureau <${gmailUser}>`,
        to: params.to,
        subject: params.subject,
        html: params.html,
      });

      return { sent: true };
    } catch {
      return { sent: false, reason: 'GMAIL_SMTP_ERROR' };
    }
  }

  // Fallback: Resend HTTP API (requires verified custom domain for arbitrary recipients)
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { sent: false, reason: 'EMAIL_PROVIDER_NOT_CONFIGURED' };
  }

  const from = process.env.EMAIL_FROM || 'Gulistan Marriage Bureau <onboarding@resend.dev>';

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: params.subject,
        html: params.html,
      }),
    });

    if (!response.ok) {
      return { sent: false, reason: `PROVIDER_HTTP_${response.status}` };
    }
    return { sent: true };
  } catch {
    return { sent: false, reason: 'PROVIDER_NETWORK_ERROR' };
  }
}

export function buildOtpEmailHtml(applicantName: string, otpCode: string): string {
  return wrapLayout(
    'Email Verification Code',
    `<p>Assalam-o-Alaikum <strong>${escapeHtml(applicantName)}</strong>,</p>
     <p>Please use the verification code below to submit your external matchmaker application:</p>
     <div style="margin:20px 0;padding:16px;text-align:center;background:#f1f5f9;border:1px solid #cbd5e1;border-radius:12px;">
       <span style="font-size:28px;font-weight:800;letter-spacing:8px;color:#182848;font-family:monospace;">${escapeHtml(otpCode)}</span>
     </div>
     <p style="font-size:13px;color:#64748b;">This code expires in <strong>10 minutes</strong>. If you did not request this, you may safely ignore this email.</p>`
  );
}

export function buildNadeemNewApplicationHtml(app: {
  referenceCode: string;
  applicantName: string;
  agencyName: string | null;
  phone: string;
  email: string;
  city: string;
  experienceSummary: string | null;
}): string {
  const agencyRow = app.agencyName
    ? `<tr><td style="padding:8px 0;color:#64748b;width:130px;">Agency</td><td style="padding:8px 0;font-weight:600;color:#0f172a;">${escapeHtml(app.agencyName)}</td></tr>`
    : '';
  const expRow = app.experienceSummary
    ? `<div style="margin-top:16px;padding:12px;background:#f8fafc;border-radius:10px;border:1px solid #e2e8f0;">
         <div style="font-size:12px;color:#64748b;margin-bottom:4px;font-weight:600;">Experience Summary</div>
         <div style="font-size:13px;color:#1e293b;">${escapeHtml(app.experienceSummary)}</div>
       </div>`
    : '';

  return wrapLayout(
    'New Partner Application Received',
    `<p>Assalam-o-Alaikum Nadeem,</p>
     <p>A verified external matchmaker has submitted a new partner application for your review:</p>
     <table style="width:100%;border-collapse:collapse;margin-top:12px;font-size:14px;">
       <tr><td style="padding:8px 0;color:#64748b;width:130px;">Reference</td><td style="padding:8px 0;font-family:monospace;font-weight:700;color:#182848;">${escapeHtml(app.referenceCode)}</td></tr>
       <tr><td style="padding:8px 0;color:#64748b;">Full Name</td><td style="padding:8px 0;font-weight:600;color:#0f172a;">${escapeHtml(app.applicantName)}</td></tr>
       ${agencyRow}
       <tr><td style="padding:8px 0;color:#64748b;">Phone</td><td style="padding:8px 0;font-weight:600;color:#0f172a;">${escapeHtml(app.phone)}</td></tr>
       <tr><td style="padding:8px 0;color:#64748b;">Email</td><td style="padding:8px 0;font-weight:600;color:#0f172a;">${escapeHtml(app.email)}</td></tr>
       <tr><td style="padding:8px 0;color:#64748b;">City</td><td style="padding:8px 0;font-weight:600;color:#0f172a;">${escapeHtml(app.city)}</td></tr>
     </table>
     ${expRow}
     <p style="margin-top:18px;font-size:13px;color:#475569;">Please sign in to your <strong>Notifications</strong> panel to review and approve or reject this application.</p>`
  );
}

export function buildPartnerDecisionEmailHtml(params: {
  applicantName: string;
  referenceCode: string;
  decision: 'approve' | 'reject';
  loginEmail?: string;
  temporaryPassword?: string;
  loginUrl?: string;
}): string {
  if (params.decision === 'approve') {
    const credentialsBlock =
      params.loginEmail && params.temporaryPassword
        ? `<div style="margin:18px 0;padding:16px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;">
             <div style="font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#64748b;font-weight:700;margin-bottom:8px;">Your Login Credentials</div>
             <div style="font-size:13px;margin-bottom:6px;"><strong>Email:</strong> <span style="font-family:monospace;color:#182848;">${escapeHtml(params.loginEmail)}</span></div>
             <div style="font-size:13px;margin-bottom:10px;"><strong>Temporary Password:</strong> <span style="font-family:monospace;font-weight:700;color:#182848;background:#e2e8f0;padding:2px 6px;border-radius:4px;">${escapeHtml(params.temporaryPassword)}</span></div>
             ${params.loginUrl ? `<div style="font-size:13px;"><a href="${escapeHtml(params.loginUrl)}" style="display:inline-block;background:#182848;color:#ffffff;text-decoration:none;padding:8px 16px;border-radius:8px;font-weight:600;">Sign In to Partner Dashboard</a></div>` : ''}
           </div>
           <p style="font-size:12px;color:#b45309;background:#fffbeb;border:1px solid #fcd34d;padding:10px 12px;border-radius:8px;">
             <strong>Security reminder:</strong> After signing in, please go to <strong>Account → Settings</strong> and change this temporary password to a strong password of your own choice.
           </p>`
        : `<p>Your account activation invitation will be sent separately once your partner profile is provisioned.</p>`;

    return wrapLayout(
      'Application Approved — Welcome!',
      `<p>Assalam-o-Alaikum <strong>${escapeHtml(params.applicantName)}</strong>,</p>
       <p>We are pleased to inform you that your partner application (<span style="font-family:monospace;font-weight:700;">${escapeHtml(params.referenceCode)}</span>) has been <strong>approved</strong> by Gulistan Marriage Bureau, and your partner account is now ready.</p>
       ${credentialsBlock}
       <p style="margin-top:16px;">Warm regards,<br/><strong>Rao Nadeem Iqbal</strong><br/>Gulistan Marriage Bureau</p>`
    );
  }

  return wrapLayout(
    'Application Update',
    `<p>Assalam-o-Alaikum <strong>${escapeHtml(params.applicantName)}</strong>,</p>
     <p>Thank you for your interest in joining the Gulistan Marriage Bureau partner network.</p>
     <p>After careful review, we are unable to approve your partner application (<span style="font-family:monospace;font-weight:700;">${escapeHtml(params.referenceCode)}</span>) at this time.</p>
     <p>If you believe additional details may help or would like to discuss this decision, please feel free to contact Gulistan Marriage Bureau directly.</p>
     <p style="margin-top:16px;">Warm regards,<br/><strong>Rao Nadeem Iqbal</strong><br/>Gulistan Marriage Bureau</p>`
  );
}
