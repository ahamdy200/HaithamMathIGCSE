import nodemailer, { type Transporter } from 'nodemailer';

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
  hookStatus: 'sent_gmail' | 'skipped_already_sent' | 'failed_gmail' | 'placeholder_logged';
  provider: 'gmail-smtp' | 'resend-placeholder';
  messageId?: string;
  recipients?: string[];
  note?: string;
  payload: {
    studentId: number;
    homeworkId: string;
    scoreSummary: HomeworkGradedScoreSummary;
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
  return `
  <div style="font-family:Inter,Arial,sans-serif;max-width:640px;margin:0 auto;border:1px solid #dce5f0;border-radius:14px;overflow:hidden;background:#ffffff;color:#13294B;">
    <div style="background:#163252;color:#ffffff;padding:22px 26px;">
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.12em;opacity:0.85;">Mr. Haitham Hussien &bull; IGCSE Mathematics Portal</div>
      <h2 style="margin:8px 0 0;font-size:20px;font-weight:700;">Homework Graded: ${escapeHtmlBasic(summary.lessonName)}</h2>
      <p style="margin:4px 0 0;font-size:13px;opacity:0.9;">Student: ${escapeHtmlBasic(summary.studentName)} &bull; ${escapeHtmlBasic(summary.courseTitle)}</p>
    </div>
    <div style="padding:22px 26px;font-size:14px;line-height:1.6;">
      <table style="width:100%;border-collapse:separate;border-spacing:8px;margin:0 -8px 16px;">
        <tr>
          <td style="background:#eef4fa;border:1px solid #c5d6e8;border-radius:10px;padding:12px;text-align:center;">
            <div style="font-size:11px;color:#5b7797;font-weight:600;">SCORE</div>
            <div style="font-size:20px;font-weight:800;color:#163252;margin-top:4px;">${summary.earnedMarks} / ${summary.totalMarks}</div>
          </td>
          <td style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;padding:12px;text-align:center;">
            <div style="font-size:11px;color:#047857;font-weight:600;">PERCENTAGE</div>
            <div style="font-size:20px;font-weight:800;color:#065f46;margin-top:4px;">${summary.percentage}%</div>
          </td>
          <td style="background:#eef2ff;border:1px solid #c7d2fe;border-radius:10px;padding:12px;text-align:center;">
            <div style="font-size:11px;color:#3730a3;font-weight:600;">GRADE</div>
            <div style="font-size:14px;font-weight:800;color:#1e1b4b;margin-top:6px;">${escapeHtmlBasic(summary.grade)}</div>
          </td>
        </tr>
      </table>
      ${
        summary.overallFeedback
          ? `<div style="background:#f8fafc;border-left:4px solid #163252;padding:12px 14px;border-radius:8px;margin-bottom:16px;">
              <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#163252;margin-bottom:4px;">Feedback &amp; Comments</div>
              <div style="font-size:13px;color:#334155;white-space:pre-wrap;">${escapeHtmlBasic(summary.overallFeedback)}</div>
            </div>`
          : ''
      }
      <p style="font-size:12px;color:#64748b;margin:0;">
        Reviewed by <strong>${escapeHtmlBasic(summary.gradedBy)}</strong> on ${escapeHtmlBasic(gradedDate)}.
        Log in to the Student Portal to view the full question-by-question breakdown.
      </p>
    </div>
  </div>`;
}

/**
 * Server-side notification hook triggered immediately after an assistant or teacher
 * submits a graded homework review.
 *
 * Uses Gmail SMTP (GMAIL_USER + GMAIL_APP_PASSWORD) when configured (zero custom domain required).
 * Falls back cleanly to a local dev payload log until Gmail SMTP or Resend is configured.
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
    .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
    .filter((e) => !alreadySent.has(e.toLowerCase()));
  const uniqueRecipients = Array.from(new Set(candidates.map((e) => e.toLowerCase())));

  if (isGmailSmtpConfigured()) {
    if (uniqueRecipients.length === 0) {
      return {
        hookStatus: 'skipped_already_sent',
        provider: 'gmail-smtp',
        recipients: [],
        note: 'No additional student/parent email recipients to notify via Gmail SMTP.',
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

    console.warn('[Email Hook: notifyStudentHomeworkGraded] Gmail SMTP error:', sent.error);
    return {
      hookStatus: 'failed_gmail',
      provider: 'gmail-smtp',
      recipients: uniqueRecipients,
      note: sent.error,
      payload,
    };
  }

  // TODO: Integrate Resend API when a custom domain is verified (or set GMAIL_USER + GMAIL_APP_PASSWORD for free Gmail SMTP)
  if (process.env.NODE_ENV !== 'production' || !process.env.RESEND_API_KEY) {
    console.log(
      '[Email Hook: notifyStudentHomeworkGraded]',
      JSON.stringify(payload, null, 2)
    );
  }

  return {
    hookStatus: 'placeholder_logged',
    provider: 'resend-placeholder',
    recipients: uniqueRecipients,
    note: 'Set GMAIL_USER and GMAIL_APP_PASSWORD in .env / Railway to send live emails without a custom domain.',
    payload,
  };
}
