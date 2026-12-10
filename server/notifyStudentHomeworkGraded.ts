import nodemailer, { type Transporter } from 'nodemailer';
import { wrapSmartWayEmail } from './emailTemplates';

export interface HomeworkGradedScoreSummary {
  studentName: string;
  studentEmail?: string | null;
  parentEmail?: string | null;
  lessonName: string;
  courseTitle: string;
  earnedMarks: number;
  totalMarks: number;
  percentage: number;
  grade: string;
  overallFeedback?: string;
  gradedBy: string;
  gradedByUsername: string;
  gradedByAssistant: boolean;
  gradedAt: string;
}

export interface HomeworkGradedHookOptions {
  alreadySentTo?: string[];
}

export interface HomeworkGradedHookResult {
  hookStatus:
    | 'sent_resend'
    | 'failed_resend'
    | 'sent_gmail'
    | 'skipped_already_sent'
    | 'failed_gmail'
    | 'placeholder_logged';
  provider: 'resend' | 'gmail-smtp' | 'resend-placeholder';
  messageId?: string;
  recipients?: string[];
  note?: string;
  payload: {
    studentId: number;
    homeworkId: string;
    scoreSummary: HomeworkGradedScoreSummary;
  };
}

const PLACEHOLDER_EMAIL_DOMAINS = new Set([
  'mrhaithamhusseinig.edu',
  'example.com',
  'example.org',
  'example.net',
]);

const PLACEHOLDER_TLD_SUFFIXES = ['.invalid', '.test', '.localhost', '.local'];

/** Return true for syntactically invalid or synthetic/reserved placeholder email addresses that must never hit live SMTP/Resend. */
export function isPlaceholderEmail(email: string | null | undefined): boolean {
  const cleaned = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) return true;
  const domain = cleaned.slice(cleaned.lastIndexOf('@') + 1);
  if (PLACEHOLDER_EMAIL_DOMAINS.has(domain)) return true;
  return PLACEHOLDER_TLD_SUFFIXES.some((suffix) => domain.endsWith(suffix));
}

export interface ResendConfig {
  apiKey: string;
  from: string;
  replyTo?: string;
  senderDomain: string;
  isSandboxSender: boolean;
}

function stripWrappingQuotes(value: string): string {
  const trimmed = String(value || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function getResendConfig(): ResendConfig | null {
  const apiKey = stripWrappingQuotes(process.env.RESEND_API_KEY || '');
  if (!apiKey || apiKey.includes('re_...') || apiKey.startsWith('MY_')) return null;

  const rawFrom = stripWrappingQuotes(process.env.RESEND_FROM_EMAIL || '');
  const from = rawFrom || 'Mr. Haitham Hussien <onboarding@resend.dev>';
  const angleMatch = from.match(/<([^>]+)>/);
  const senderAddress = (angleMatch ? angleMatch[1] : from).trim().toLowerCase();
  const atIdx = senderAddress.lastIndexOf('@');
  const senderDomain = atIdx >= 0 ? senderAddress.slice(atIdx + 1) : '';
  const isSandboxSender =
    senderDomain === 'resend.dev' || senderDomain.endsWith('.resend.dev') || !senderDomain;

  const replyTo = stripWrappingQuotes(process.env.RESEND_REPLY_TO || '') || undefined;

  return {
    apiKey,
    from,
    replyTo,
    senderDomain,
    isSandboxSender,
  };
}

export function isResendConfigured(): boolean {
  return getResendConfig() !== null;
}

export async function sendResendEmail(params: {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
}): Promise<{ ok: true; id: string; from: string } | { ok: false; status: number; error: string; from: string }> {
  const cfg = getResendConfig();
  if (!cfg) {
    return {
      ok: false,
      status: 0,
      from: 'Mr. Haitham Hussien <onboarding@resend.dev>',
      error: 'RESEND_API_KEY is not configured.',
    };
  }
  const recipients = (Array.isArray(params.to) ? params.to : [params.to])
    .map((e) => String(e || '').trim())
    .filter(Boolean);
  if (recipients.length === 0) {
    return { ok: false, status: 400, from: cfg.from, error: 'No recipient email addresses supplied.' };
  }

  try {
    const body: Record<string, any> = {
      from: cfg.from,
      to: recipients,
      subject: params.subject,
      html: params.html,
    };
    if (params.text) body.text = params.text;
    const replyTo = (params.replyTo || cfg.replyTo || '').trim();
    if (replyTo) body.reply_to = replyTo;

    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const data: any = await resp.json().catch(() => ({}));
    if (resp.ok && data?.id) {
      return { ok: true, id: String(data.id), from: cfg.from };
    }
    return {
      ok: false,
      status: resp.status,
      from: cfg.from,
      error: data?.message || `Resend API rejected request (HTTP ${resp.status}).`,
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      from: cfg.from,
      error: err?.message || 'Resend network request failed.',
    };
  }
}

export interface DispatchedEmailResult {
  from: string;
  provider: 'resend' | 'gmail-smtp' | 'local-preview';
  status: 'sent' | 'logged_locally' | 'failed';
  resendId?: string;
  note: string;
}

/** Shared portal email dispatcher: skips synthetic placeholder addresses, prefers Resend, falls back to Gmail SMTP or local preview. */
export async function dispatchPortalEmail(params: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
}): Promise<DispatchedEmailResult> {
  const resendCfg = getResendConfig();
  const gmailCfg = getGmailSmtpConfig();
  const defaultFrom = resendCfg ? resendCfg.from : gmailCfg ? gmailCfg.from : 'Mr. Haitham Hussien <onboarding@resend.dev>';

  if (isPlaceholderEmail(params.to)) {
    return {
      from: defaultFrom,
      provider: 'local-preview',
      status: 'logged_locally',
      note: 'No live email on file (placeholder address) — saved to Local Email Outbox preview.',
    };
  }

  if (resendCfg) {
    const res = await sendResendEmail({
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
      replyTo: params.replyTo,
    });
    if (res.ok) {
      return {
        from: res.from,
        provider: 'resend',
        status: 'sent',
        resendId: res.id,
        note: 'Delivered via Resend API',
      };
    }
    const resendErr = 'error' in res ? res.error : 'Unknown Resend error';
    const resendStatus = 'status' in res ? res.status : 0;
    return {
      from: res.from,
      provider: 'resend',
      status: 'failed',
      note: resendStatus > 0 ? `Resend API (${resendStatus}): ${resendErr}` : `Resend error: ${resendErr}`,
    };
  }

  if (gmailCfg) {
    const sent = await sendGmailSmtpEmail({
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
    });
    if (sent.ok) {
      return {
        from: sent.from,
        provider: 'gmail-smtp',
        status: 'sent',
        resendId: sent.messageId,
        note: `Delivered via Gmail SMTP (${gmailCfg.user})`,
      };
    }
    const gmailErr = 'error' in sent ? sent.error : 'Unknown Gmail SMTP error';
    return {
      from: gmailCfg.from,
      provider: 'gmail-smtp',
      status: 'failed',
      note: `Gmail SMTP error: ${gmailErr}`,
    };
  }

  return {
    from: defaultFrom,
    provider: 'local-preview',
    status: 'logged_locally',
    note: 'Set RESEND_API_KEY + RESEND_FROM_EMAIL (or GMAIL_USER + GMAIL_APP_PASSWORD) — saved to Local Email Outbox preview.',
  };
}

function escapeHtmlBasic(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getGmailSmtpConfig(): { user: string; pass: string; from: string } | null {
  const user = String(process.env.GMAIL_USER || '').trim();
  // Google displays App Passwords as 4 groups of 4 letters separated by spaces — strip whitespace cleanly
  const pass = String(process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '').trim();
  if (!user || !pass) return null;
  const fromName = String(
    process.env.GMAIL_FROM_NAME || 'Mr. Haitham Hussien — IGCSE Math Portal'
  ).trim();
  return {
    user,
    pass,
    from: `"${fromName.replace(/"/g, '')}" <${user}>`,
  };
}

export function isGmailSmtpConfigured(): boolean {
  return getGmailSmtpConfig() !== null;
}

let cachedTransporterKey = '';
let cachedTransporter: Transporter | null = null;

function getGmailTransporter(): { transporter: Transporter; from: string } | null {
  const cfg = getGmailSmtpConfig();
  if (!cfg) return null;
  const key = `${cfg.user}:${cfg.pass}`;
  if (!cachedTransporter || cachedTransporterKey !== key) {
    cachedTransporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: cfg.user,
        pass: cfg.pass,
      },
    });
    cachedTransporterKey = key;
  }
  return { transporter: cachedTransporter, from: cfg.from };
}

export async function sendGmailSmtpEmail(params: {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
}): Promise<{ ok: true; messageId: string; from: string } | { ok: false; error: string }> {
  const client = getGmailTransporter();
  if (!client) {
    return { ok: false, error: 'GMAIL_USER or GMAIL_APP_PASSWORD is not configured.' };
  }
  try {
    const recipients = Array.isArray(params.to) ? params.to.join(', ') : params.to;
    const info = await client.transporter.sendMail({
      from: client.from,
      to: recipients,
      subject: params.subject,
      html: params.html,
      text: params.text,
    });
    return {
      ok: true,
      messageId: String(info.messageId || ''),
      from: client.from,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Gmail SMTP delivery failed.',
    };
  }
}

function renderGradedHomeworkEmailHtml(summary: HomeworkGradedScoreSummary): string {
  const gradedDate = new Date(summary.gradedAt).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const bodyHtml = `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:16px;">
      <tr>
        <td width="33%" style="padding-right:6px;">
          <div style="background:#EEF4FA;border:1px solid #C5D6E8;border-radius:12px;padding:12px;text-align:center;">
            <div style="font-size:10px;color:#475569;font-weight:700;text-transform:uppercase;">Score</div>
            <div style="font-size:20px;font-weight:900;color:#13294B;margin-top:4px;">${summary.earnedMarks} / ${summary.totalMarks}</div>
          </div>
        </td>
        <td width="33%" style="padding:0 3px;">
          <div style="background:#ECFDF5;border:1px solid #A7F3D0;border-radius:12px;padding:12px;text-align:center;">
            <div style="font-size:10px;color:#047857;font-weight:700;text-transform:uppercase;">Percentage</div>
            <div style="font-size:20px;font-weight:900;color:#065F46;margin-top:4px;">${summary.percentage}%</div>
          </div>
        </td>
        <td width="34%" style="padding-left:6px;">
          <div style="background:#FAF9F5;border:1px solid #DCE5F0;border-radius:12px;padding:12px;text-align:center;">
            <div style="font-size:10px;color:#475569;font-weight:700;text-transform:uppercase;">Grade</div>
            <div style="font-size:14px;font-weight:800;color:#13294B;margin-top:6px;">${escapeHtmlBasic(summary.grade)}</div>
          </div>
        </td>
      </tr>
    </table>
    ${
      summary.overallFeedback
        ? `<div style="background:#EEF4FA;border-left:4px solid #163252;padding:12px 14px;border-radius:8px;margin-bottom:16px;">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#163252;margin-bottom:4px;">Feedback &amp; Comments</div>
            <div style="font-size:13px;color:#1E293B;white-space:pre-wrap;">${escapeHtmlBasic(summary.overallFeedback)}</div>
          </div>`
        : ''
    }
    <p style="font-size:12px;color:#64748b;margin:0;">
      Reviewed by <strong style="color:#13294B;">${escapeHtmlBasic(summary.gradedBy)}</strong> on ${escapeHtmlBasic(gradedDate)}.
      Sign in to inspect every question&apos;s 3-phase breakdown.
    </p>
  `;

  return wrapSmartWayEmail({
    eyebrow: 'Homework Graded & Released',
    title: summary.lessonName,
    subtitle: `Student: ${summary.studentName} · ${summary.courseTitle}`,
    badgeText: '3-Phase Report',
    bodyHtml,
    ctaLabel: 'View Question Breakdown',
  });
}

/**
 * Server-side notification hook triggered immediately after an assistant or teacher
 * submits a graded homework review.
 *
 * Uses Resend (RESEND_API_KEY + RESEND_FROM_EMAIL) when configured, falls back to
 * Gmail SMTP (GMAIL_USER + GMAIL_APP_PASSWORD), or logs locally for placeholder/unconfigured setups.
 */
export async function notifyStudentHomeworkGraded(
  studentId: number,
  homeworkId: string,
  scoreSummary: HomeworkGradedScoreSummary,
  options?: HomeworkGradedHookOptions
): Promise<HomeworkGradedHookResult> {
  const payload = {
    studentId,
    homeworkId,
    scoreSummary,
  };

  const alreadySent = new Set(
    (options?.alreadySentTo || []).map((e) => String(e || '').trim().toLowerCase()).filter(Boolean)
  );
  const candidates = [scoreSummary.studentEmail, scoreSummary.parentEmail]
    .map((e) => String(e || '').trim())
    .filter((e) => !isPlaceholderEmail(e))
    .filter((e) => !alreadySent.has(e.toLowerCase()));
  const uniqueRecipients = Array.from(new Set(candidates.map((e) => e.toLowerCase())));

  const resendCfg = getResendConfig();
  const gmailConfigured = isGmailSmtpConfigured();

  if (resendCfg && uniqueRecipients.length > 0) {
    const portalUrl = String(process.env.APP_URL || 'https://mr-haithamhussein.com').trim().replace(/\/+$/, '');
    const subject = `Homework Graded: ${scoreSummary.lessonName} — ${scoreSummary.earnedMarks}/${scoreSummary.totalMarks} (${scoreSummary.percentage}%)`;
    const html = renderGradedHomeworkEmailHtml(scoreSummary);
    const text = `Homework Graded: ${scoreSummary.lessonName}\nStudent: ${scoreSummary.studentName} (${scoreSummary.courseTitle})\nScore: ${scoreSummary.earnedMarks}/${scoreSummary.totalMarks} (${scoreSummary.percentage}%)\nGrade: ${scoreSummary.grade}\nFeedback: ${scoreSummary.overallFeedback || 'Check portal for details.'}\nReviewed by: ${scoreSummary.gradedBy}\nPortal: ${portalUrl}`;

    const sent = await sendResendEmail({
      to: uniqueRecipients,
      subject,
      html,
      text,
    });

    if (sent.ok) {
      return {
        hookStatus: 'sent_resend',
        provider: 'resend',
        messageId: sent.id,
        recipients: uniqueRecipients,
        note: `Delivered via Resend (${sent.from})`,
        payload,
      };
    }

    const sentErr = 'error' in sent ? sent.error : 'Unknown Resend error';
    const sentStatus = 'status' in sent ? sent.status : 0;
    console.warn('[Email Hook: notifyStudentHomeworkGraded] Resend error:', sentErr);
    return {
      hookStatus: 'failed_resend',
      provider: 'resend',
      recipients: uniqueRecipients,
      note: sentStatus > 0 ? `Resend API (${sentStatus}): ${sentErr}` : sentErr,
      payload,
    };
  }

  if (!resendCfg && gmailConfigured) {
    if (uniqueRecipients.length === 0) {
      return {
        hookStatus: 'skipped_already_sent',
        provider: 'gmail-smtp',
        recipients: [],
        note: 'No additional live student/parent email recipients to notify via Gmail SMTP.',
        payload,
      };
    }

    const subject = `Homework Graded: ${scoreSummary.lessonName} — ${scoreSummary.earnedMarks}/${scoreSummary.totalMarks} (${scoreSummary.percentage}%)`;
    const html = renderGradedHomeworkEmailHtml(scoreSummary);
    const text = `Homework Graded: ${scoreSummary.lessonName}\nStudent: ${scoreSummary.studentName} (${scoreSummary.courseTitle})\nScore: ${scoreSummary.earnedMarks}/${scoreSummary.totalMarks} (${scoreSummary.percentage}%)\nGrade: ${scoreSummary.grade}\nFeedback: ${scoreSummary.overallFeedback || 'Check portal for details.'}\nReviewed by: ${scoreSummary.gradedBy}`;

    const sent = await sendGmailSmtpEmail({
      to: uniqueRecipients,
      subject,
      html,
      text,
    });

    if (sent.ok) {
      return {
        hookStatus: 'sent_gmail',
        provider: 'gmail-smtp',
        messageId: sent.messageId,
        recipients: uniqueRecipients,
        note: `Delivered via Gmail SMTP (${sent.from})`,
        payload,
      };
    }

    const gmailErr = 'error' in sent ? sent.error : 'Unknown Gmail SMTP error';
    console.warn('[Email Hook: notifyStudentHomeworkGraded] Gmail SMTP error:', gmailErr);
    return {
      hookStatus: 'failed_gmail',
      provider: 'gmail-smtp',
      recipients: uniqueRecipients,
      note: gmailErr,
      payload,
    };
  }

  if (resendCfg && uniqueRecipients.length === 0 && alreadySent.size > 0) {
    return {
      hookStatus: 'skipped_already_sent',
      provider: 'resend',
      recipients: [],
      note: 'All real student/parent recipients were already notified for this report.',
      payload,
    };
  }

  if (process.env.NODE_ENV !== 'production' || !resendCfg) {
    console.log(
      '[Email Hook: notifyStudentHomeworkGraded]',
      JSON.stringify(payload, null, 2)
    );
  }

  return {
    hookStatus: 'placeholder_logged',
    provider: 'resend-placeholder',
    recipients: uniqueRecipients,
    note: resendCfg
      ? 'No deliverable real student/parent email address on file (placeholder address skipped).'
      : 'Set RESEND_API_KEY + RESEND_FROM_EMAIL (or GMAIL_USER + GMAIL_APP_PASSWORD) to send live emails.',
    payload,
  };
}
