import crypto from 'crypto';
import type { Express, Request, RequestHandler, Response } from 'express';
import {
  DIAGNOSTIC_TRACKS,
  evaluateDiagnosticSubmission,
  type DiagnosticTrackId,
} from '../../src/data/diagnosticExams';
import { getResendConfig, isPlaceholderEmail, sendResendEmail } from '../notifyStudentHomeworkGraded';

export interface DiagnosticRouteDeps {
  requireLeadTeacherAuth: RequestHandler;
  checkAuthRateLimit: (key: string) => { allowed: true } | { allowed: false; waitSec: number };
  loadPortalState: () => any;
  savePortalState: (state: any) => void;
  escapeHtml: (text: any) => string;
}

export function registerDiagnosticRoutes(app: Express, deps: DiagnosticRouteDeps): void {
  const { requireLeadTeacherAuth, checkAuthRateLimit, loadPortalState, savePortalState, escapeHtml } =
    deps;

  app.get('/api/diagnostics/tracks', requireLeadTeacherAuth, (_req: Request, res: Response) => {
    const tracks = Object.values(DIAGNOSTIC_TRACKS).map((t) => ({
      id: t.id,
      title: t.title,
      shortLabel: t.shortLabel,
      paperSource: t.paperSource,
      targetGroup: t.targetGroup,
      calculatorAllowed: t.calculatorAllowed,
      questionCount: t.questions.length,
    }));
    return res.json({ success: true, tracks });
  });

  app.get('/api/diagnostics/sessions', requireLeadTeacherAuth, (_req: Request, res: Response) => {
    const state = loadPortalState();
    const sessions = Array.isArray(state.diagnosticSessions) ? state.diagnosticSessions : [];
    return res.json({ success: true, sessions });
  });

  app.post('/api/diagnostics/invites', requireLeadTeacherAuth, async (req: Request, res: Response) => {
    const trackId = String(req.body?.trackId || '').trim() as DiagnosticTrackId;
    const track = DIAGNOSTIC_TRACKS[trackId];
    if (!track) {
      return res.status(400).json({ success: false, error: 'Invalid diagnostic track selected.' });
    }

    const studentName = String(req.body?.studentName || '').trim().slice(0, 120) || 'Prospective Student';
    const parentEmail = String(req.body?.parentEmail || '').trim().slice(0, 160);
    const notes = String(req.body?.notes || '').trim().slice(0, 500);
    const sendEmail = Boolean(req.body?.sendEmail);

    const token = `diag_${crypto.randomBytes(6).toString('hex')}`;
    const session = {
      id: token,
      token,
      trackId: track.id,
      trackTitle: track.title,
      studentName,
      parentEmail,
      notes,
      status: 'pending' as const,
      createdAt: new Date().toISOString(),
      submittedAt: null as string | null,
      evaluation: null as any,
    };

    const state = loadPortalState();
    if (!Array.isArray(state.diagnosticSessions)) {
      state.diagnosticSessions = [];
    }
    state.diagnosticSessions.unshift(session);
    if (state.diagnosticSessions.length > 300) {
      state.diagnosticSessions = state.diagnosticSessions.slice(0, 300);
    }
    savePortalState(state);

    const baseUrl = String(process.env.APP_URL || 'https://mr-haithamhussein.com')
      .trim()
      .replace(/\/+$/, '');
    const invitePath = `/?diagnostic=${encodeURIComponent(token)}`;
    const inviteUrl = `${baseUrl}${invitePath}`;

    let emailSent = false;
    let emailError: string | null = null;
    if (sendEmail && parentEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parentEmail) && !isPlaceholderEmail(parentEmail)) {
      const resendCfg = getResendConfig();
      if (resendCfg) {
        const sent = await sendResendEmail({
          to: parentEmail,
          subject: `Mr. Haitham Hussien · Mathematics Placement Diagnostic (${track.shortLabel})`,
          html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #d3dfec;border-radius:16px;background:#ffffff;color:#13294b;">
            <p style="font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#2563eb;margin:0 0 8px;">SMART WAY · IGCSE Mathematics</p>
            <h2 style="margin:0 0 12px;font-size:20px;color:#13294b;">Your Private Placement Diagnostic</h2>
            <p style="font-size:14px;line-height:1.6;color:#355070;">Hello <strong>${escapeHtml(studentName)}</strong>, Mr. Haitham Hussien has opened a private mathematics placement diagnostic (<strong>${escapeHtml(track.title)}</strong>).</p>
            <p style="font-size:14px;line-height:1.6;color:#355070;">Simply enter your final answers — built-in virtual tools are included inside the test. Once submitted, Mr. Haitham will review your level placement directly.</p>
            <div style="margin:22px 0;"><a href="${escapeHtml(inviteUrl)}" style="display:inline-block;padding:12px 22px;background:#163252;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:14px;">Start Placement Diagnostic &rarr;</a></div>
            <p style="font-size:12px;color:#64748b;">Or enter invite code: <code>${escapeHtml(token)}</code></p>
          </div>`,
          text: `Hello ${studentName}, Mr. Haitham Hussien has sent you a private mathematics placement diagnostic (${track.title}). Open: ${inviteUrl} (Invite code: ${token}).`,
        });
        emailSent = sent.ok;
        if (sent.ok === false && 'error' in sent) emailError = sent.error || 'Failed to send invite email';
      } else {
        emailError = 'Resend is not configured';
      }
    }

    return res.json({
      success: true,
      session,
      invitePath,
      inviteUrl,
      emailSent,
      emailError,
    });
  });

  app.delete('/api/diagnostics/sessions/:id', requireLeadTeacherAuth, (req: Request, res: Response) => {
    const state = loadPortalState();
    const prev = Array.isArray(state.diagnosticSessions) ? state.diagnosticSessions : [];
    const next = prev.filter((s: any) => s?.id !== req.params.id);
    if (next.length === prev.length) {
      return res.status(404).json({ success: false, error: 'Diagnostic session not found.' });
    }
    state.diagnosticSessions = next;
    savePortalState(state);
    return res.json({ success: true, sessions: next });
  });

  // Public token-gated fetch: CLOSED unless Mr. Haitham issued a pending invite token.
  // Strips acceptedAnswers & numericTarget so students cannot inspect answers.
  app.get('/api/diagnostics/invite/:token', (req: Request, res: Response) => {
    const token = String(req.params.token || '').trim();
    const state = loadPortalState();
    const sessions = Array.isArray(state.diagnosticSessions) ? state.diagnosticSessions : [];
    const session = sessions.find((s: any) => s?.token === token);

    if (!session) {
      return res.status(404).json({
        success: false,
        error: 'Diagnostic invite not found. Please request an active diagnostic link from Mr. Haitham.',
      });
    }
    if (session.status === 'completed') {
      return res.status(410).json({
        success: false,
        error: 'This diagnostic has already been submitted to Mr. Haitham.',
      });
    }

    const track = DIAGNOSTIC_TRACKS[session.trackId as DiagnosticTrackId];
    if (!track) {
      return res.status(404).json({ success: false, error: 'Diagnostic track unavailable.' });
    }

    const safeQuestions = track.questions.map((q) => ({
      id: q.id,
      numberLabel: q.numberLabel,
      topic: q.topic,
      prompt: q.prompt,
      unit: q.unit,
      placeholder: q.placeholder,
      options: q.options,
      virtualTool: q.virtualTool,
      marks: q.marks,
    }));

    return res.json({
      success: true,
      invite: {
        token: session.token,
        studentName: session.studentName,
        trackId: track.id,
        title: track.title,
        shortLabel: track.shortLabel,
        paperSource: track.paperSource,
        calculatorAllowed: track.calculatorAllowed,
        questions: safeQuestions,
      },
    });
  });

  // Student submits final answers only. Returns confirmation ONLY — no score or right/wrong feedback.
  app.post('/api/diagnostics/invite/:token/submit', async (req: Request, res: Response) => {
    const rateKey = `diag-submit:${String(req.ip || 'local')}`;
    const rateCheck = checkAuthRateLimit(rateKey);
    if (rateCheck.allowed === false) {
      return res.status(429).json({
        success: false,
        error: `Too many requests. Please wait ${rateCheck.waitSec}s.`,
      });
    }

    const token = String(req.params.token || '').trim();
    const state = loadPortalState();
    const sessions = Array.isArray(state.diagnosticSessions) ? state.diagnosticSessions : [];
    const session = sessions.find((s: any) => s?.token === token);

    if (!session) {
      return res.status(404).json({ success: false, error: 'Invalid diagnostic invite.' });
    }
    if (session.status === 'completed') {
      return res.status(410).json({
        success: false,
        error: 'This diagnostic has already been submitted.',
      });
    }

    const trackId = session.trackId as DiagnosticTrackId;
    if (!DIAGNOSTIC_TRACKS[trackId]) {
      return res.status(400).json({ success: false, error: 'Diagnostic track not found.' });
    }

    const submittedName = String(req.body?.studentName || '').trim().slice(0, 120);
    if (submittedName.length >= 2) {
      session.studentName = submittedName;
    }
    const rawAnswers =
      req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};

    const evaluation = evaluateDiagnosticSubmission(trackId, rawAnswers);
    const submittedAt = new Date().toISOString();
    session.status = 'completed';
    session.submittedAt = submittedAt;
    session.evaluation = evaluation;
    savePortalState(state);

    // Optional private educator email notification (never sent to student)
    const educatorEmail = String(
      process.env.EDUCATOR_NOTIFICATION_EMAIL || process.env.RESEND_REPLY_TO || 'Ahmed.amin22@yahoo.com'
    ).trim();
    const resendCfg = getResendConfig();
    if (resendCfg && educatorEmail && !isPlaceholderEmail(educatorEmail)) {
      void sendResendEmail({
        to: educatorEmail,
        subject: `[Private Diagnostic] ${session.studentName} · ${evaluation.percentage}% · ${evaluation.recommendedLevel}`,
        html: `<div style="font-family:Arial,sans-serif;max-width:580px;margin:0 auto;padding:20px;border:1px solid #d3dfec;border-radius:14px;color:#13294b;">
          <p style="font-size:11px;font-weight:700;text-transform:uppercase;color:#2563eb;margin:0 0 6px;">Private Educator Diagnostic Report</p>
          <h2 style="margin:0 0 10px;">${escapeHtml(session.studentName)} — ${escapeHtml(evaluation.trackTitle)}</h2>
          <p style="font-size:14px;"><strong>Score:</strong> ${evaluation.earnedMarks} / ${evaluation.totalMarks} (${evaluation.percentage}%) · ${evaluation.correctCount}/${evaluation.totalQuestions} correct</p>
          <p style="font-size:14px;"><strong>Recommended Placement:</strong> ${escapeHtml(evaluation.recommendedLevel)}</p>
          <p style="font-size:12px;color:#475569;">Log into your Teacher Dashboard to inspect the full topic breakdown and question-by-question answers.</p>
        </div>`,
        text: `Private Diagnostic Report: ${session.studentName} (${evaluation.trackTitle}) scored ${evaluation.earnedMarks}/${evaluation.totalMarks} (${evaluation.percentage}%). Recommended Placement: ${evaluation.recommendedLevel}.`,
      }).catch(() => {});
    }

    // Intentionally return NO score, NO answers, NO placement to the student.
    return res.json({
      success: true,
      submittedAt,
      message: 'Thank you! Your diagnostic answers have been submitted securely to Mr. Haitham.',
    });
  });
}
