import crypto from 'crypto';
import type { Express, Request, RequestHandler, Response } from 'express';

export interface CatalogRouteDeps {
  requirePortalAuth: RequestHandler;
  requireLeadTeacherAuth: RequestHandler;
  loadPortalState: () => any;
  savePortalState: (state: any) => void;
  getEducatorActorFromReq: (req: Request) => { username: string; fullName: string; isAssistant: boolean };
  sanitizeResourceHref: (raw: any) => string | null;
  sanitizeHttpUrl: (raw: any) => string | null;
  pushPortalNotification: (state: any, input: any) => any;
  recordAssistantActivity: (
    state: any,
    req: Request,
    action: string,
    target: string,
    details?: string,
    courseId?: string
  ) => void;
}

/** Register Revisions & Past Papers CRUD endpoints cleanly. */
export function registerCatalogRoutes(app: Express, deps: CatalogRouteDeps): void {
  const {
    requirePortalAuth,
    requireLeadTeacherAuth,
    loadPortalState,
    savePortalState,
    getEducatorActorFromReq,
    sanitizeResourceHref,
    sanitizeHttpUrl,
    pushPortalNotification,
    recordAssistantActivity,
  } = deps;

  app.get('/api/revisions', requirePortalAuth, (req: Request, res: Response) => {
    const actor = (req as any).portalActor;
    const state = loadPortalState();
    const courseId = req.query.courseId ? String(req.query.courseId) : null;
    let items = state.revisions || [];
    if (courseId) items = items.filter((r: any) => r.courseId === courseId);
    if (actor.role !== 'teacher') {
      items = items
        .filter((r: any) => !r.hiddenForStudents)
        .map((r: any) => {
          const {
            modelAnswerText: _ma,
            modelAnswerUrl: _mau,
            modelAnswerFileName: _maf,
            ...rest
          } = r;
          return rest;
        });
    }
    return res.json({ success: true, revisions: items });
  });

  app.post('/api/revisions', requireLeadTeacherAuth, (req: Request, res: Response) => {
    const b = req.body || {};
    const title = String(b.title || '').trim();
    const courseId = String(b.courseId || '').trim();
    if (!title || !courseId) {
      return res.status(400).json({ success: false, error: 'Revision title and course group are required.' });
    }
    const actor = getEducatorActorFromReq(req);
    const state = loadPortalState();
    const rec = {
      id: `rev_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      title,
      courseId,
      courseTitle: String(b.courseTitle || courseId).trim(),
      topic: String(b.topic || '').trim(),
      resourceUrl: sanitizeResourceHref(b.resourceUrl) || '',
      fileName: String(b.fileName || '').trim(),
      videoUrl: sanitizeHttpUrl(b.videoUrl) || '',
      notes: String(b.notes || '').trim(),
      modelAnswerText: String(b.modelAnswerText || '').trim(),
      modelAnswerUrl: sanitizeResourceHref(b.modelAnswerUrl) || '',
      modelAnswerFileName: String(b.modelAnswerFileName || '').trim(),
      hiddenForStudents: Boolean(b.hiddenForStudents),
      createdAt: new Date().toISOString(),
      createdBy: actor.fullName,
    };
    state.revisions = [rec, ...(state.revisions || [])];
    const revNotification =
      !rec.hiddenForStudents && b.sendNotifications !== false
        ? pushPortalNotification(state, {
            recipientRole: 'all',
            courseId: rec.courseId,
            targetView: 'dashboard',
            targetSection: 'revisions',
            targetItemId: rec.id,
            actionLabel: 'Open Revision →',
            title: `New Revision Pack: ${rec.title}`,
            message: `${rec.courseTitle}${rec.topic ? ` · Topic: ${rec.topic}` : ''}${
              rec.notes ? ` — ${rec.notes}` : ''
            }`,
            type: 'revision',
          })
        : null;
    recordAssistantActivity(state, req, 'Added Revision', rec.title, rec.courseTitle, rec.courseId);
    savePortalState(state);
    return res.json({ success: true, revision: rec, revisions: state.revisions, notification: revNotification });
  });

  app.put('/api/revisions/:id', requireLeadTeacherAuth, (req: Request, res: Response) => {
    const state = loadPortalState();
    const idx = (state.revisions || []).findIndex((r: any) => r.id === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, error: 'Revision not found.' });
    const prev = state.revisions[idx];
    const b = req.body || {};
    const updated = {
      ...prev,
      title: b.title !== undefined ? String(b.title).trim() || prev.title : prev.title,
      courseId: b.courseId !== undefined ? String(b.courseId).trim() || prev.courseId : prev.courseId,
      courseTitle: b.courseTitle !== undefined ? String(b.courseTitle).trim() || prev.courseTitle : prev.courseTitle,
      topic: b.topic !== undefined ? String(b.topic).trim() : prev.topic,
      resourceUrl: b.resourceUrl !== undefined ? (sanitizeResourceHref(b.resourceUrl) || '') : prev.resourceUrl,
      fileName: b.fileName !== undefined ? String(b.fileName).trim() : (prev.fileName || ''),
      videoUrl: b.videoUrl !== undefined ? (sanitizeHttpUrl(b.videoUrl) || '') : (prev.videoUrl || ''),
      notes: b.notes !== undefined ? String(b.notes).trim() : prev.notes,
      modelAnswerText: b.modelAnswerText !== undefined ? String(b.modelAnswerText).trim() : prev.modelAnswerText,
      modelAnswerUrl: b.modelAnswerUrl !== undefined ? (sanitizeResourceHref(b.modelAnswerUrl) || '') : (prev.modelAnswerUrl || ''),
      modelAnswerFileName: b.modelAnswerFileName !== undefined ? String(b.modelAnswerFileName).trim() : (prev.modelAnswerFileName || ''),
      hiddenForStudents: b.hiddenForStudents !== undefined ? Boolean(b.hiddenForStudents) : prev.hiddenForStudents,
      updatedAt: new Date().toISOString(),
    };
    state.revisions[idx] = updated;
    const becameVisible = Boolean(prev.hiddenForStudents && !updated.hiddenForStudents);
    const revNotification =
      becameVisible && b.sendNotifications !== false
        ? pushPortalNotification(state, {
            recipientRole: 'all',
            courseId: updated.courseId,
            targetView: 'dashboard',
            targetSection: 'revisions',
            targetItemId: updated.id,
            actionLabel: 'Open Revision →',
            title: `New Revision Pack: ${updated.title}`,
            message: `${updated.courseTitle}${updated.topic ? ` · Topic: ${updated.topic}` : ''}${
              updated.notes ? ` — ${updated.notes}` : ''
            }`,
            type: 'revision',
          })
        : null;
    recordAssistantActivity(state, req, 'Edited Revision', updated.title, undefined, updated.courseId);
    savePortalState(state);
    return res.json({ success: true, revision: updated, revisions: state.revisions, notification: revNotification });
  });

  app.delete('/api/revisions/:id', requireLeadTeacherAuth, (req: Request, res: Response) => {
    const state = loadPortalState();
    const target = (state.revisions || []).find((r: any) => r.id === req.params.id);
    const prevLen = (state.revisions || []).length;
    state.revisions = (state.revisions || []).filter((r: any) => r.id !== req.params.id);
    if (state.revisions.length === prevLen) return res.status(404).json({ success: false, error: 'Revision not found.' });
    recordAssistantActivity(state, req, 'Removed Revision', target?.title || req.params.id, undefined, target?.courseId);
    savePortalState(state);
    return res.json({ success: true, revisions: state.revisions });
  });

  app.get('/api/past-papers', requirePortalAuth, (req: Request, res: Response) => {
    const actor = (req as any).portalActor;
    const state = loadPortalState();
    const courseId = req.query.courseId ? String(req.query.courseId) : null;
    let items = state.pastPapers || [];
    if (courseId) items = items.filter((p: any) => p.courseId === courseId);
    if (actor.role !== 'teacher') {
      items = items.filter((p: any) => !p.hiddenForStudents);
    }
    return res.json({ success: true, pastPapers: items });
  });

  app.post('/api/past-papers', requireLeadTeacherAuth, (req: Request, res: Response) => {
    const b = req.body || {};
    const title = String(b.title || '').trim();
    const courseId = String(b.courseId || '').trim();
    if (!title || !courseId) {
      return res.status(400).json({ success: false, error: 'Past paper title and course group are required.' });
    }
    const actor = getEducatorActorFromReq(req);
    const state = loadPortalState();
    const paper = {
      id: `pp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      title,
      board: b.board === 'Cambridge' || b.board === 'Edexcel' ? b.board : 'Other',
      paperCode: String(b.paperCode || '').trim(),
      sessionYear: String(b.sessionYear || '').trim(),
      courseId,
      courseTitle: String(b.courseTitle || courseId).trim(),
      questionPaperUrl: sanitizeResourceHref(b.questionPaperUrl) || '',
      questionPaperFileName: String(b.questionPaperFileName || '').trim(),
      markSchemeUrl: sanitizeResourceHref(b.markSchemeUrl) || '',
      markSchemeFileName: String(b.markSchemeFileName || '').trim(),
      markSchemeText: String(b.markSchemeText || '').trim(),
      hiddenForStudents: Boolean(b.hiddenForStudents),
      createdAt: new Date().toISOString(),
      createdBy: actor.fullName,
    };
    state.pastPapers = [paper, ...(state.pastPapers || [])];
    const paperNotification =
      !paper.hiddenForStudents && b.sendNotifications !== false
        ? pushPortalNotification(state, {
            recipientRole: 'all',
            courseId: paper.courseId,
            targetView: 'dashboard',
            targetSection: 'past-papers',
            targetItemId: paper.id,
            actionLabel: 'Open Past Paper →',
            title: `New Past Paper: ${paper.title}`,
            message: `${paper.courseTitle} · ${paper.board}${paper.paperCode ? ` ${paper.paperCode}` : ''}${
              paper.sessionYear ? ` (${paper.sessionYear})` : ''
            }`,
            type: 'past_paper',
          })
        : null;
    recordAssistantActivity(state, req, 'Added Past Paper', paper.title, `${paper.board} ${paper.paperCode}`.trim(), paper.courseId);
    savePortalState(state);
    return res.json({ success: true, pastPaper: paper, pastPapers: state.pastPapers, notification: paperNotification });
  });

  app.put('/api/past-papers/:id', requireLeadTeacherAuth, (req: Request, res: Response) => {
    const state = loadPortalState();
    const idx = (state.pastPapers || []).findIndex((p: any) => p.id === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, error: 'Past paper not found.' });
    const prev = state.pastPapers[idx];
    const b = req.body || {};
    const updated = {
      ...prev,
      title: b.title !== undefined ? String(b.title).trim() || prev.title : prev.title,
      board: b.board === 'Cambridge' || b.board === 'Edexcel' || b.board === 'Other' ? b.board : prev.board,
      paperCode: b.paperCode !== undefined ? String(b.paperCode).trim() : prev.paperCode,
      sessionYear: b.sessionYear !== undefined ? String(b.sessionYear).trim() : prev.sessionYear,
      courseId: b.courseId !== undefined ? String(b.courseId).trim() || prev.courseId : prev.courseId,
      courseTitle: b.courseTitle !== undefined ? String(b.courseTitle).trim() || prev.courseTitle : prev.courseTitle,
      questionPaperUrl: b.questionPaperUrl !== undefined ? (sanitizeResourceHref(b.questionPaperUrl) || '') : prev.questionPaperUrl,
      questionPaperFileName: b.questionPaperFileName !== undefined ? String(b.questionPaperFileName).trim() : (prev.questionPaperFileName || ''),
      markSchemeUrl: b.markSchemeUrl !== undefined ? (sanitizeResourceHref(b.markSchemeUrl) || '') : prev.markSchemeUrl,
      markSchemeFileName: b.markSchemeFileName !== undefined ? String(b.markSchemeFileName).trim() : (prev.markSchemeFileName || ''),
      markSchemeText: b.markSchemeText !== undefined ? String(b.markSchemeText).trim() : prev.markSchemeText,
      hiddenForStudents: b.hiddenForStudents !== undefined ? Boolean(b.hiddenForStudents) : prev.hiddenForStudents,
      updatedAt: new Date().toISOString(),
    };
    state.pastPapers[idx] = updated;
    const paperBecameVisible = Boolean(prev.hiddenForStudents && !updated.hiddenForStudents);
    const paperNotification =
      paperBecameVisible && b.sendNotifications !== false
        ? pushPortalNotification(state, {
            recipientRole: 'all',
            courseId: updated.courseId,
            targetView: 'dashboard',
            targetSection: 'past-papers',
            targetItemId: updated.id,
            actionLabel: 'Open Past Paper →',
            title: `New Past Paper: ${updated.title}`,
            message: `${updated.courseTitle} · ${updated.board}${updated.paperCode ? ` ${updated.paperCode}` : ''}${
              updated.sessionYear ? ` (${updated.sessionYear})` : ''
            }`,
            type: 'past_paper',
          })
        : null;
    recordAssistantActivity(state, req, 'Edited Past Paper', updated.title, undefined, updated.courseId);
    savePortalState(state);
    return res.json({ success: true, pastPaper: updated, pastPapers: state.pastPapers, notification: paperNotification });
  });

  app.delete('/api/past-papers/:id', requireLeadTeacherAuth, (req: Request, res: Response) => {
    const state = loadPortalState();
    const target = (state.pastPapers || []).find((p: any) => p.id === req.params.id);
    const prevLen = (state.pastPapers || []).length;
    state.pastPapers = (state.pastPapers || []).filter((p: any) => p.id !== req.params.id);
    if (state.pastPapers.length === prevLen) return res.status(404).json({ success: false, error: 'Past paper not found.' });
    recordAssistantActivity(state, req, 'Removed Past Paper', target?.title || req.params.id, undefined, target?.courseId);
    savePortalState(state);
    return res.json({ success: true, pastPapers: state.pastPapers });
  });
}
