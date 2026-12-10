import type { Express, Request, Response, RequestHandler } from 'express';
import {
  getGmailSmtpConfig,
  getResendConfig,
  isPlaceholderEmail,
  sendGmailSmtpEmail,
  sendResendEmail,
} from '../notifyStudentHomeworkGraded';
import { buildEducatorTestEmailHtml } from '../emailTemplates';

export interface EmailAndDemoRouteDeps {
  requireLeadTeacherAuth: RequestHandler;
  checkAuthRateLimit: (key: string) => { allowed: true } | { allowed: false; waitSec: number };
  loadPortalState: () => any;
  savePortalState: (state: any) => void;
  escapeHtml: (text: any) => string;
  getStorageFootprint: () => {
    dataDir: string;
    stateBytes: number;
    mediaFiles: number;
    mediaBytes: number;
    totalTrackedBytes: number;
  };
}

/** Register email delivery diagnostics/testing, demo booking intake, and volume storage diagnostics routes. */
export function registerEmailAndDemoRoutes(app: Express, deps: EmailAndDemoRouteDeps): void {
  const {
    requireLeadTeacherAuth,
    checkAuthRateLimit,
    loadPortalState,
    savePortalState,
    escapeHtml,
    getStorageFootprint,
  } = deps;

  app.get('/api/email/status', requireLeadTeacherAuth, (_req: Request, res: Response) => {
    const resendCfg = getResendConfig();
    const gmailCfg = getGmailSmtpConfig();
    const defaultEducatorEmail =
      String(process.env.EDUCATOR_NOTIFICATION_EMAIL || process.env.RESEND_REPLY_TO || 'Ahmed.amin22@yahoo.com').trim();
    return res.json({
      success: true,
      provider: resendCfg ? 'resend' : gmailCfg ? 'gmail-smtp' : 'local-preview',
      configured: Boolean(resendCfg || gmailCfg),
      gmailConfigured: Boolean(gmailCfg),
      resendConfigured: Boolean(resendCfg),
      sender: resendCfg ? resendCfg.from : gmailCfg ? gmailCfg.from : null,
      senderDomain: resendCfg ? resendCfg.senderDomain : null,
      isSandboxSender: resendCfg ? resendCfg.isSandboxSender : false,
      replyTo: resendCfg?.replyTo || defaultEducatorEmail,
      defaultEducatorEmail,
    });
  });

  app.post('/api/email/test', requireLeadTeacherAuth, async (req: Request, res: Response) => {
    const defaultEducatorEmail =
      String(process.env.EDUCATOR_NOTIFICATION_EMAIL || process.env.RESEND_REPLY_TO || 'Ahmed.amin22@yahoo.com').trim();
    const to = String(req.body?.to || getGmailSmtpConfig()?.user || defaultEducatorEmail).trim();
    const requestedProvider = req.body?.provider === 'gmail-smtp' ? 'gmail-smtp' : 'resend';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || isPlaceholderEmail(to)) {
      return res.status(400).json({
        success: false,
        error: 'Please provide a real recipient email address.',
      });
    }

    const resendCfg = getResendConfig();
    const gmailCfg = getGmailSmtpConfig();
    const portalUrl = String(process.env.APP_URL || 'https://mr-haithamhussein.com').trim().replace(/\/+$/, '');

    if (resendCfg && (requestedProvider === 'resend' || !gmailCfg)) {
      const sent = await sendResendEmail({
        to,
        subject: 'Mr. Haitham Hussien · SMART WAY Resend Delivery Active',
        html: buildEducatorTestEmailHtml({
          sender: resendCfg.from,
          replyTo: resendCfg.replyTo || defaultEducatorEmail,
          portalUrl,
        }),
        text: `Resend Email Delivery is Active! Sending from ${resendCfg.from} for SMART WAY — Mr. Haitham Hussien (${portalUrl}).`,
      });
      if (sent.ok === false) {
        return res.status(502).json({
          success: false,
          provider: 'resend',
          sender: sent.from,
          error: sent.status > 0 ? `Resend API (${sent.status}): ${sent.error}` : sent.error,
        });
      }
      return res.json({
        success: true,
        provider: 'resend',
        sender: sent.from,
        to,
        messageId: sent.id,
        resendId: sent.id,
      });
    }

    if (gmailCfg) {
      const sent = await sendGmailSmtpEmail({
        to,
        subject: 'Mr. Haitham Portal — Gmail SMTP Connected!',
        html: '<div style="font-family:Arial,sans-serif;padding:18px;border:1px solid #dce5f0;border-radius:12px;"><h2 style="color:#163252;margin-top:0;">Gmail SMTP is Active</h2><p>Your IGCSE Mathematics Portal can now automatically send graded homework reports and parent notifications directly via Gmail SMTP.</p></div>',
        text: 'Gmail SMTP is Active! Your IGCSE Mathematics Portal can now automatically send graded homework reports and parent notifications.',
      });
      if (sent.ok === false) {
        return res.status(502).json({ success: false, provider: 'gmail-smtp', error: sent.error });
      }
      return res.json({
        success: true,
        provider: 'gmail-smtp',
        sender: sent.from,
        to,
        messageId: sent.messageId,
      });
    }

    return res.status(400).json({
      success: false,
      error: 'RESEND_API_KEY (with RESEND_FROM_EMAIL) or GMAIL_USER + GMAIL_APP_PASSWORD are not configured yet.',
    });
  });

  app.post('/api/demo-bookings', (req: Request, res: Response) => {
    const rateKey = `demo-booking:${String(req.ip || 'local')}`;
    const rateCheck = checkAuthRateLimit(rateKey);
    if (rateCheck.allowed === false) {
      return res.status(429).json({
        success: false,
        error: `Too many demo booking requests. Please wait ${rateCheck.waitSec}s.`,
      });
    }

    const name = String(req.body?.name || '').trim().slice(0, 120);
    const phone = String(req.body?.phone || '').trim().slice(0, 40);
    const level = String(req.body?.level || '').trim().slice(0, 100);
    const targetDate = String(req.body?.targetDate || '').trim().slice(0, 60);
    const targetDateIso = String(req.body?.targetDateIso || '').trim().slice(0, 20);
    const timeSlot = String(req.body?.timeSlot || '').trim().slice(0, 40);
    const attendeeType = req.body?.attendeeType === 'student' ? 'student' : 'student_parent';
    const notes = String(req.body?.notes || '').trim().slice(0, 800);

    if (name.length < 2 || phone.replace(/\D/g, '').length < 8) {
      return res.status(400).json({
        success: false,
        error: 'Valid student name and WhatsApp phone number are required.',
      });
    }

    const booking = {
      id: `demo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      phone,
      level,
      targetDate,
      targetDateIso,
      timeSlot,
      attendeeType,
      notes,
      createdAt: new Date().toISOString(),
    };

    const state = loadPortalState();
    if (!Array.isArray(state.demoBookings)) {
      state.demoBookings = [];
    }
    state.demoBookings.unshift(booking);
    if (state.demoBookings.length > 200) {
      state.demoBookings = state.demoBookings.slice(0, 200);
    }
    savePortalState(state);

    return res.json({ success: true, booking });
  });

  app.get('/api/demo-bookings', requireLeadTeacherAuth, (_req: Request, res: Response) => {
    const state = loadPortalState();
    return res.json({
      success: true,
      bookings: Array.isArray(state.demoBookings) ? state.demoBookings : [],
    });
  });

  app.delete('/api/demo-bookings/:id', requireLeadTeacherAuth, (req: Request, res: Response) => {
    const state = loadPortalState();
    const prev = Array.isArray(state.demoBookings) ? state.demoBookings : [];
    const next = prev.filter((b: any) => b?.id !== req.params.id);
    if (next.length === prev.length) {
      return res.status(404).json({ success: false, error: 'Demo booking not found.' });
    }
    state.demoBookings = next;
    savePortalState(state);
    return res.json({ success: true, bookings: next });
  });

  app.get('/api/system/storage', requireLeadTeacherAuth, (_req: Request, res: Response) => {
    const footprint = getStorageFootprint();
    return res.json({
      success: true,
      ...footprint,
      stateKB: Math.round(footprint.stateBytes / 1024),
      mediaMB: Number((footprint.mediaBytes / (1024 * 1024)).toFixed(2)),
      totalTrackedMB: Number((footprint.totalTrackedBytes / (1024 * 1024)).toFixed(2)),
    });
  });
}
