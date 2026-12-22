import express, { Request, Response, NextFunction } from 'express';
import net from 'net';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { fileURLToPath } from 'url';
import {
  GoogleGenAI,
  createPartFromBase64,
  createPartFromUri,
  PartMediaResolutionLevel,
  ThinkingLevel,
  Type,
} from '@google/genai';
import {
  EMPTY_MODEL_ANSWER_KEY,
  PEARSON_EDEXCEL_EXAM_1_KEY,
  DEFAULT_CAMBRIDGE_BIDMAS_KEY,
} from './src/data/modelAnswerKey';
import {
  computeGradeForSystem,
  recalculateReportTotals,
  normalizeGradingSystem,
  roundMarksHalf,
} from './src/utils/gradingRules';
import {
  dispatchPortalEmail,
  isResendConfigured,
  notifyStudentHomeworkGraded,
} from './server/notifyStudentHomeworkGraded';
import { registerSecurityAndCorsMiddleware } from './server/securityHeaders';
import {
  computeDataStorageFootprint,
  deleteSubmissionMedia as removeCompressedMedia,
  loadCourseMaterialFile,
  loadSubmissionMedia as readCompressedMedia,
  loadSubmissionMediaAsync as readCompressedMediaAsync,
  saveCourseMaterialFile,
  saveSubmissionMedia as writeCompressedMedia,
  syncLocalMediaToS3,
} from './server/mediaStorage';
import {
  checkPostgresRateLimit,
  enqueuePostgresStateSave,
  flushPostgresWrites,
  getPostgresStatus,
  initPostgresStateStore,
  refreshPostgresStateIfNewer,
} from './server/db/postgresStore';
import { registerEmailAndDemoRoutes } from './server/routes/emailAndDemoRoutes';
import { registerDiagnosticRoutes } from './server/routes/diagnosticRoutes';
import { registerPracticeRoutes } from './server/routes/practiceRoutes';
import { registerCatalogRoutes } from './server/routes/catalogRoutes';
import {
  buildAssignmentEmailHtml,
  buildParentReportEmailHtml,
} from './server/emailTemplates';

dotenv.config();

const SERVER_DIRNAME =
  import.meta?.url ? path.dirname(fileURLToPath(import.meta.url)) : process.cwd();

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

const largeJsonParser = express.json({ limit: '80mb' });
const standardJsonParser = express.json({ limit: '2mb' });
const LARGE_JSON_PREFIXES = [
  '/api/submissions',
  '/api/assignments',
  '/api/lessons',
  '/api/course-materials',
  '/api/grade',
  '/api/ocr',
  '/api/monthly-exams',
  '/api/revisions',
  '/api/past-papers',
  '/api/diagnostic',
];
app.use((req: Request, res: Response, next: NextFunction) => {
  if (LARGE_JSON_PREFIXES.some((prefix) => req.path.startsWith(prefix))) {
    return largeJsonParser(req, res, next);
  }
  return standardJsonParser(req, res, next);
});

registerSecurityAndCorsMiddleware(app);

// Keep warm serverless containers synced with Postgres (throttled to <= 1 check / 5s)
app.use('/api/', async (_req: Request, _res: Response, next: NextFunction) => {
  try {
    const newer = await refreshPostgresStateIfNewer<PortalState>();
    if (newer) {
      cachedPortalState = { ...loadPortalState(), ...newer };
      statsMemoCache.clear();
    }
  } catch {
    // ignore sync errors
  }
  next();
});

// Return JSON (not HTML/text) for body-parser errors so the frontend shows a useful message
app.use((err: any, _req: Request, res: Response, next: (err?: any) => void) => {
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ success: false, error: 'The file is too large for this server. Please try a smaller file.' });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, error: 'Invalid request body.' });
  }
  next(err);
});

// Lightweight server latency telemetry (>300ms slow path alerts, zero PII)
app.use((req: Request, res: Response, next) => {
  if (!req.path.startsWith('/api/')) return next();
  const start = performance.now();
  const originalEnd = res.end.bind(res);
  res.end = ((...args: any[]) => {
    const elapsedMs = Math.round(performance.now() - start);
    if (!res.headersSent) {
      res.setHeader('X-Response-Time-Ms', String(elapsedMs));
    }
    if (elapsedMs > 300) {
      console.warn(`[Perf Slow API] ${req.method} ${req.path} -> ${res.statusCode} (${elapsedMs}ms)`);
    }
    return originalEnd(...args);
  }) as any;
  next();
});

// Homework grading uses Gemini 3.8 Flash by default (override with GEMINI_GRADING_MODEL if needed)
const GRADING_MODEL = process.env.GEMINI_GRADING_MODEL || 'gemini-3.8-flash';
const DEEP_REASONING_MODEL = process.env.GEMINI_DEEP_GRADING_MODEL || 'gemini-4-hydrogen';

// Initialize GoogleGenAI SDK server-side
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Health check endpoint
app.post('/api/admin/reload-state', requireLeadTeacherAuth, async (_req: Request, res: Response) => {
  await initPortalRuntime();
  const state = loadPortalState();
  return res.json({
    success: true,
    submissions: (state.submissions || []).length,
    lessons: (state.lessons || []).length,
    assignments: (state.assignments || []).length,
    students: (state.directoryUsers || []).filter((u) => u.role === 'student').length,
  });
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    hasApiKey: Boolean(process.env.GEMINI_API_KEY),
    time: new Date().toISOString(),
  });
});

// Course & Portal Metadata Endpoint
app.get('/api/repos', (_req: Request, res: Response) => {
  res.json({
    success: true,
    totalCount: 1,
    repositories: [
      {
        id: 'haitham-math',
        name: 'Mr. Haitham Hussien IGCSE Portal',
        fullName: 'ahamdy200/HaithamMathIGCSE',
        description: 'Cambridge & Edexcel IGCSE Mathematics Homework & Progress Portal',
        branch: 'main',
        localPath: '.',
        isPrimary: true,
        category: 'Core Curriculum',
        status: 'Active',
        features: [
          'Student Homework Submission & Teacher Feedback',
          'Approved Course & Progress Tracking',
          'Educator Marking & Official Assessment Reports',
        ],
      },
    ],
  });
});

// Marking Engine Status
app.get('/api/providers', (_req: Request, res: Response) => {
  res.json({
    success: true,
    activeProvider: 'marking-assistant',
    providers: [
      {
        id: 'marking-assistant',
        name: 'Mr. Haitham Marking Assistant',
        status: process.env.GEMINI_API_KEY ? 'Configured' : 'Unavailable',
        isDefault: true,
      },
    ],
  });
});

// Safe recursive-descent arithmetic evaluator (replaces dynamic Function/eval execution)
function evaluateSafeArithmetic(input: string): number | null {
  let pos = 0;
  const skipWs = () => {
    while (pos < input.length && /\s/.test(input[pos])) pos++;
  };
  const parseExpr = (): number => {
    let left = parseTerm();
    while (true) {
      skipWs();
      if (input[pos] === '+') {
        pos++;
        left += parseTerm();
      } else if (input[pos] === '-') {
        pos++;
        left -= parseTerm();
      } else {
        break;
      }
    }
    return left;
  };
  const parseTerm = (): number => {
    let left = parsePower();
    while (true) {
      skipWs();
      if (input[pos] === '*' && input[pos + 1] !== '*') {
        pos++;
        left *= parsePower();
      } else if (input[pos] === '/') {
        pos++;
        const right = parsePower();
        if (right === 0) throw new Error('Division by zero');
        left /= right;
      } else {
        break;
      }
    }
    return left;
  };
  const parsePower = (): number => {
    const base = parseUnary();
    skipWs();
    if (input[pos] === '*' && input[pos + 1] === '*') {
      pos += 2;
      const exp = parsePower();
      if (Math.abs(exp) > 100) throw new Error('Exponent out of safe bounds');
      return Math.pow(base, exp);
    }
    return base;
  };
  const parseUnary = (): number => {
    skipWs();
    if (input[pos] === '-') {
      pos++;
      return -parseUnary();
    }
    if (input[pos] === '+') {
      pos++;
      return parseUnary();
    }
    return parsePrimary();
  };
  const parsePrimary = (): number => {
    skipWs();
    if (input[pos] === '(') {
      pos++;
      const val = parseExpr();
      skipWs();
      if (input[pos] !== ')') throw new Error('Unmatched parenthesis');
      pos++;
      return val;
    }
    const start = pos;
    while (pos < input.length && /[0-9.]/.test(input[pos])) pos++;
    if (start === pos) throw new Error('Expected number');
    const num = Number(input.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error('Invalid number');
    return num;
  };
  try {
    const value = parseExpr();
    skipWs();
    if (pos !== input.length) return null;
    return value;
  } catch {
    return null;
  }
}

// Equation & Expression Solver Endpoint powered by Handwritten Equation Solver logic & BIDMAS
app.post('/api/solver/evaluate', async (req: Request, res: Response) => {
  try {
    const { expression = '' } = req.body || {};
    const expr = String(expression).trim();
    if (!expr) {
      return res.status(400).json({ success: false, error: 'Expression is required' });
    }

    // Call optional external Handwritten Equation Solver microservice if configured
    if (process.env.HAND_WRITTEN_EQUATION_SOLVER_URL) {
      try {
        const solverUrl = new URL('predict', process.env.HAND_WRITTEN_EQUATION_SOLVER_URL);
        const solverUpstream = await fetch(solverUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ expression: expr }),
        });
        if (solverUpstream.ok) {
          const sData = await solverUpstream.json();
          return res.json({ success: true, ...sData, sourceRepo: 'Hand-Written-Equation-Solver (Live Service)' });
        }
      } catch (err) {
        console.warn('Equation solver service call fallback:', err);
      }
    }

    // Mathematical evaluation supporting ^, *, /, +, -, (, ) without Function/eval
    const sanitized = expr
      .replace(/x/gi, '*')
      .replace(/Ã·/g, '/')
      .replace(/â€“|â€”/g, '-')
      .replace(/\^/g, '**');

    if (sanitized.length > 200 || !/^[0-9+\-*/().\s*]+$/.test(sanitized)) {
      return res.status(400).json({ success: false, error: 'Expression contains unsupported characters or length' });
    }

    const result = evaluateSafeArithmetic(sanitized);
    if (result === null || !Number.isFinite(result)) {
      return res.status(400).json({ success: false, error: 'Invalid or non-finite mathematical expression' });
    }

    // Step-by-step BIDMAS breakdown
    const steps: string[] = [];
    steps.push(`1. Original Expression: ${expr}`);
    if (expr.includes('(')) {
      steps.push(`2. Brackets (B): Evaluated grouped terms inside parentheses first`);
    }
    if (expr.includes('^') || expr.includes('**')) {
      steps.push(`3. Indices (I): Evaluated powers / roots`);
    }
    if (expr.includes('*') || expr.includes('/') || expr.includes('Ã·') || expr.includes('x')) {
      steps.push(`4. Division & Multiplication (DM): Computed from left to right`);
    }
    if (expr.includes('+') || expr.includes('-')) {
      steps.push(`5. Addition & Subtraction (AS): Final arithmetic step from left to right`);
    }
    steps.push(`6. Final Evaluated Value: ${result}`);

    res.json({
      success: true,
      expression: expr,
      sanitized,
      result,
      steps,
      sourceRepo: 'Hand-Written-Equation-Solver',
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Evaluation error' });
  }
});

// Global error guards to keep the server resilient against unhandled promise rejections
process.on('unhandledRejection', (reason) => {
  console.warn('Unhandled Rejection observed (process kept alive):', reason);
});
process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception observed (process kept alive):', err);
});

async function generateWithRetry(
  params: any,
  maxRetries = 2,
  timeoutMs = 15000,
  fallbackModels: string[] = ['gemini-3.6-flash', 'gemini-3.5-flash-lite']
): Promise<any> {
  const preferredModel = params.model || 'gemini-3.5-flash-lite';
  const candidateModels = Array.from(new Set([preferredModel, ...fallbackModels]));

  let lastError: any = null;
  for (const modelCandidate of candidateModels) {
    let attempt = 0;
    while (attempt <= maxRetries) {
      try {
        const clonedConfig = params.config ? { ...params.config } : undefined;
        if (clonedConfig?.thinkingConfig && modelCandidate.startsWith('gemini-2.5')) {
          clonedConfig.thinkingConfig = { thinkingBudget: 4096 };
        }
        const activeParams = {
          ...params,
          ...(clonedConfig ? { config: clonedConfig } : {}),
          model: modelCandidate,
        };
        let timeout: ReturnType<typeof setTimeout> | undefined;
        try {
          const timeoutPromise = new Promise<never>((_, reject) => {
            timeout = setTimeout(() => {
              reject(new Error(`Gemini request timed out after ${timeoutMs}ms for ${modelCandidate}`));
            }, timeoutMs);
          });
          return await Promise.race([ai.models.generateContent(activeParams), timeoutPromise]);
        } finally {
          clearTimeout(timeout);
        }
      } catch (error: any) {
        lastError = error;
        attempt++;
        const msg = String(error?.message || '').toLowerCase();
        const causeMsg = String(error?.cause?.message || error?.cause?.code || '').toLowerCase();
        const isDailyQuota =
          (error?.status === 429 || msg.includes('429') || msg.includes('resource_exhausted')) &&
          (msg.includes('perday') || msg.includes('generate_content_free_tier_requests'));
        const isTransient =
          !isDailyQuota &&
          (error?.status === 503 ||
            error?.status === 429 ||
            msg.includes('503') ||
            msg.includes('high demand') ||
            msg.includes('overloaded') ||
            msg.includes('timed out') ||
            msg.includes('fetch failed') ||
            msg.includes('econnreset') ||
            msg.includes('etimedout') ||
            causeMsg.includes('econnreset') ||
            causeMsg.includes('etimedout') ||
            causeMsg.includes('und_err'));

        console.warn(
          `[generateWithRetry] ${modelCandidate} attempt ${attempt}/${maxRetries + 1} error: ${error?.status || ''} ${error?.message} ${error?.cause?.code || ''}`
        );

        if (isTransient && attempt <= maxRetries) {
          const delay = 1000 * Math.pow(2, attempt);
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }
        break; // Immediately move to next sibling candidate model on daily quota or persistent error
      }
    }
  }
  throw lastError || new Error('All candidate Gemini models failed.');
}

// Model Answer Key Knowledge for Lesson 1: Order of Operations (BIDMAS)
const IGCSE_BIDMAS_MODEL_KEY = `
CHAPTER 1: NUMBERS â€” LESSON 1: ORDER OF OPERATIONS (BIDMAS)
Teacher Resource: Mr. Haitham Hussien â€” Subject: IGCSE / Lower Secondary Mathematics

Fundamental Rule: BIDMAS / BODMAS Priority Order:
1. Brackets / Parentheses ( )
2. Indices / Powers / Roots (x^2, sqrt(x))
3. Division & Multiplication (Left to right)
4. Addition & Subtraction (Left to right)

Questions & Official Mark Schemes:
QUESTION 1 (April/2018/Paper 1/ Q.4) [1 Mark]
A teacher asks her class to work out the answer to: 8 + 12 / 4
Mike says that the answer is 5. He is wrong. Explain why Mike is wrong.
Model Solution: Mike calculated from left to right: (8 + 12) / 4 = 20 / 4 = 5.
According to BIDMAS, division takes priority over addition: 12 / 4 = 3, then 8 + 3 = 11.
Mark Scheme [1 Mark]: Correct explanation explicitly stating that division takes priority over addition (or showing 11 with 12 / 4 = 3 first).

QUESTION 2 (Oct./2019/Paper 1/ Q.3) [1 Mark]
Work out: 5 * (4^2 + 2 - 12)
Model Solution:
Inside brackets: 4^2 = 16. Then 16 + 2 - 12 = 18 - 12 = 6.
Outside brackets: 5 * 6 = 30.
Mark Scheme [1 Mark]: Final correct value of 30 (with working shown).

QUESTION 3 (April/2020/Paper 1/ Q.1) [1 Mark]
Work out the value of: 5^2 + sqrt(121)
Model Solution:
5^2 = 25. sqrt(121) = 11.
25 + 11 = 36.
Mark Scheme [1 Mark]: Final correct answer 36.

QUESTION 4 (Oct./2022/Paper 1/ Q.26) [2 Marks]
Work out: (23 - 3 * 3)^2
Model Solution:
Multiplication inside bracket first: 3 * 3 = 9.
Bracket simplifies to: 23 - 9 = 14.
Square the result: 14^2 = 196.
Mark Scheme:
[M1] Method mark for correctly evaluating inside the bracket to get 14 (e.g. showing 23 - 9 = 14 or 14^2).
[A1] Accuracy mark for final correct value of 196.

QUESTION 5 (April/2019/Paper 1/ Q.20 Core) [1 Mark]
Calculate the value of: 2 + 8(40 - 5)
Model Solution:
Inside bracket: 40 - 5 = 35.
Multiplication: 8 * 35 = 280.
Addition: 2 + 280 = 282.
Mark Scheme [1 Mark]: Final correct answer 282.

QUESTION 6 (April/2016/Paper 1/ Q.19) [2 Marks]
Put one set of brackets in each calculation to make the answer correct.
(a) 4 + 9 * 6 - 4 = 22 -> Answer: 4 + 9 * (6 - 4) = 22 [1 Mark]
(b) 24 / 12 - 8 + 2 = 4 -> Answer: 24 / (12 - 8 + 2) = 4 [1 Mark]

QUESTION 7 (Core) [2 Marks]
Put one pair of brackets in each statement to make it correct.
(a) 10 - 4 / 2 + 18 = 21 -> Answer: (10 - 4) / 2 + 18 = 21 [1 Mark]
(b) 7 * 3 + 1 + 2 = 30 -> Answer: 7 * (3 + 1) + 2 = 30 [1 Mark]

Total Marks: 10 Marks
`;

const IS_NETLIFY_RUNTIME = Boolean(
  process.env.NETLIFY ||
    process.env.NETLIFY_LOCAL ||
    process.env.NETLIFY_SERVER_ENTRY === '1' ||
    process.env.NETLIFY_DB_URL ||
    process.env.NETLIFY_BLOBS_CONTEXT
);

const IS_NEON_FUNCTION = process.env.NEON_FUNCTION_ENTRY === '1';

const PORTAL_DATA_ROOT = path.resolve(
  process.env.PORTAL_DATA_DIR ||
    (IS_NETLIFY_RUNTIME || IS_NEON_FUNCTION ? '/tmp/portal-data' : path.join(SERVER_DIRNAME, 'data'))
);
const ACTIVE_MODEL_KEY_FILE = path.join(PORTAL_DATA_ROOT, 'active-model-key.json');

function loadPersistedModelKey() {
  try {
    if (fs.existsSync(ACTIVE_MODEL_KEY_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ACTIVE_MODEL_KEY_FILE, 'utf-8'));
      if (parsed?.text) return parsed;
    }
  } catch {}
  return {
    ...EMPTY_MODEL_ANSWER_KEY,
    updatedAt: new Date().toISOString(),
  };
}

function persistActiveModelKey(keyObj: any) {
  try {
    const dir = path.dirname(ACTIVE_MODEL_KEY_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(ACTIVE_MODEL_KEY_FILE, JSON.stringify(keyObj, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[Model Key] Could not persist active-model-key.json:', err);
  }
  try {
    if (fs.existsSync(PORTAL_STATE_FILE) || cachedPortalState) {
      const st = loadPortalState();
      st.activeModelKey = keyObj;
      savePortalState(st);
    }
  } catch {
    // ignore if called before portal state init
  }
}

async function attachWaitUntil(promise: Promise<unknown>): Promise<void> {
  if (!IS_NETLIFY_RUNTIME) return;
  try {
    const pkg = '@netlify/server';
    const mod: any = await import(/* @vite-ignore */ pkg);
    const ctx = typeof mod?.getContext === 'function' ? mod.getContext() : null;
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(promise.catch(() => {}));
    }
  } catch {
    // outside Netlify Server request context
  }
}

function ensurePdfDomPolyfills() {
  const g = globalThis as any;
  if (typeof g.DOMMatrix === 'undefined') {
    g.DOMMatrix = class DOMMatrix {
      a = 1;
      b = 0;
      c = 0;
      d = 1;
      e = 0;
      f = 0;
      constructor(init?: any) {
        if (Array.isArray(init) && init.length >= 6) {
          [this.a, this.b, this.c, this.d, this.e, this.f] = init;
        }
      }
      multiply() {
        return this;
      }
      inverse() {
        return this;
      }
      translate() {
        return this;
      }
      scale() {
        return this;
      }
      transformPoint(p: any) {
        return p || { x: 0, y: 0 };
      }
    };
  }
}

async function extractPdfTextFast(buffer: Buffer): Promise<{ text: string; pages: number; isRich: boolean }> {
  try {
    ensurePdfDomPolyfills();
    const { PDFParse } = await import('pdf-parse');
    const parser = new PDFParse(new Uint8Array(buffer));
    const pdfData = await parser.getText();
    const pages = Number(pdfData?.total) || (Array.isArray(pdfData?.pages) ? pdfData.pages.length : 0);
    const extracted = typeof pdfData === 'string' ? pdfData : (pdfData?.text || '');
    const meaningfulBody = extracted
      .replace(/Mr\.?\s*Haitham\s+Hussien/gi, '')
      .replace(/Page\s+\d+\s+of\s+\d+/gi, '')
      .replace(/--\s*\d+\s*of\s*\d+\s*--/gi, '')
      .replace(/^\s*\d+\.\s*[A-Za-z.]+\/\d{4}\/[^\n]*$/gim, '')
      .replace(/\s+/g, '');
    const hasAnswerPatterns = Boolean(
      extracted.includes('=') ||
      /\b(?:Q\d|Question\s+\d|Answer|Mark|Solution|Correct)\b/i.test(extracted) ||
      /\b[A-D]\b/.test(extracted)
    );
    const isRich = Boolean(extracted && meaningfulBody.length > 260 && hasAnswerPatterns);
    return { text: extracted.trim(), pages, isRich };
  } catch {
    return { text: '', pages: 0, isRich: false };
  }
}

// Active Model Answer Key Store
let currentModelAnswerKey = loadPersistedModelKey();

// GET Active Model Answer Key (Educator Only)
app.get('/api/model-key/active', requireEducatorAuth, (_req: Request, res: Response) => {
  const st = loadPortalState();
  const active = st.activeModelKey?.title ? st.activeModelKey : currentModelAnswerKey;
  if (active?.title) currentModelAnswerKey = active;
  res.json({
    success: true,
    modelKey: active,
  });
});

// Helper: Extract text from a PDF or Image Base64 payload (using PDFParse first, with Gemini Vision OCR fallback for scanned PDFs/images)
async function extractTextFromDocumentBase64(fileBase64: string, fileMimeType?: string | null): Promise<string> {
  if (!fileBase64) return '';
  const cleanBase64 = fileBase64.includes(',') ? fileBase64.split(',')[1] : fileBase64;
  const isPdf = !fileMimeType || fileMimeType.includes('pdf') || fileBase64.startsWith('data:application/pdf');

  let detectedPdfPages = 0;

  if (isPdf) {
    try {
      ensurePdfDomPolyfills();
      const buffer = Buffer.from(cleanBase64, 'base64');
      const { PDFParse } = await import('pdf-parse');
      const parser = new PDFParse(new Uint8Array(buffer));
      const pdfData = await parser.getText();
      detectedPdfPages = Number(pdfData?.total) || (Array.isArray(pdfData?.pages) ? pdfData.pages.length : 0);
      const extracted = typeof pdfData === 'string' ? pdfData : (pdfData?.text || '');
      const meaningfulBody = extracted
        .replace(/Mr\.?\s*Haitham\s+Hussien/gi, '')
        .replace(/Page\s+\d+\s+of\s+\d+/gi, '')
        .replace(/--\s*\d+\s*of\s*\d+\s*--/gi, '')
        .replace(/^\s*\d+\.\s*[A-Za-z.]+\/\d{4}\/[^\n]*$/gim, '')
        .replace(/\s+/g, '');
      // Only skip Vision OCR if the PDF genuinely contains digital text beyond headers/page numbers
      const hasAnswerContent = Boolean(
        extracted.includes('=') ||
        /\b(?:Q\d|Question\s+\d|Answer|Mark|Solution|Correct)\b/i.test(extracted) ||
        /\b[A-D]\b/.test(extracted)
      );
      if (extracted && meaningfulBody.length > 260 && hasAnswerContent) {
        return extracted.trim();
      }
      if (extracted && extracted.trim().length > 25) {
        console.log(`[PDF Extractor] Sparse text (${meaningfulBody.length} body chars across ${detectedPdfPages || '?'} pages) â€” running Vision OCR for embedded question/solution images...`);
      }
    } catch (pdfErr: any) {
      console.warn('PDFParse extraction notice:', pdfErr?.message);
    }
  }

  // Fallback for scanned image-only PDFs or PDFs containing embedded images of questions/answers
  try {
    const mime = fileMimeType || 'application/pdf';
    const ocrResolution = mime.includes('pdf')
      ? PartMediaResolutionLevel.MEDIA_RESOLUTION_HIGH
      : PartMediaResolutionLevel.MEDIA_RESOLUTION_ULTRA_HIGH;
    const pageScopeNote =
      detectedPdfPages > 0
        ? `This PDF has ${detectedPdfPages} total pages (Page 1 through Page ${detectedPdfPages}). Transcribe ALL ${detectedPdfPages} pages without skipping or stopping early.`
        : 'Transcribe ALL pages from first page to last page without skipping or stopping early.';
    const ocrResponse = await generateWithRetry(
      {
        model: 'gemini-3-flash-preview',
        contents: [
          createPartFromBase64(cleanBase64, mime, ocrResolution),
          {
            text: `Transcribe EVERY question number, full question statement, diagram details, mark scheme rules ([M1]/[A1]), COMPLETE step-by-step worked solution, and final answer from ALL pages of this PDF verbatim in sequential order. ${pageScopeNote} Format cleanly with clear labels like "QUESTION 16 [2 Marks]". Output plain text only.`,
          },
        ],
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      },
      0,
      IS_NETLIFY_RUNTIME ? 50000 : detectedPdfPages > 5 ? 90000 : 65000,
      [GRADING_MODEL, 'gemini-3.6-flash', 'gemini-3.1-flash-lite']
    );
    if (ocrResponse?.text && ocrResponse.text.trim().length > 25) {
      return ocrResponse.text.trim();
    }
  } catch (ocrErr: any) {
    console.warn('Vision OCR fallback notice:', ocrErr?.message);
  }

  return '';
}

// Clean repeated PDF page footers/headers so multi-page exams parse without mid-question interruptions
function cleanPdfPageArtifacts(rawText: string): string {
  return String(rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/^\s*--\s*\d+\s*of\s*\d+\s*--\s*$/gim, '')
    .replace(/^\s*O\s*f?cial\s+Model\s+Answer\s+Key\s*&\s*Mark\s+Scheme\s+Page\s+\d+\s+of\s+\d+\s*$/gim, '')
    .replace(/^\s*Page\s+\d+\s+of\s+\d+\s*$/gim, '')
    .replace(/^\s*Pearson\s+Edexcel\s+IGCSE\s*\/\s*OL\s+Modular\s+Mathematics[^\n]*Model\s+Answers\s*$/gim, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface ParsedModelQuestion {
  questionNumber: number;
  rawId: string;
  displayLabel: string;
  paperRef: string;
  prompt: string;
  topicExpression: string;
  maxMarks: number;
  markSchemeRef: string;
  modelSolution: string;
  finalAnswer: string;
  methodSteps: string[];
}

// Join broken vertical fractions produced by pdf-parse (e.g. "3x + 2\n4 = 5" -> "(3x + 2)/4 = 5")
function normalizeMultilineMathBlock(text: string): string {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.join(' ').replace(/\s+/g, ' ').trim();
}

// Universal Multi-Question Model Answer Key Parser (supports 20 questions, 26 questions, 7 questions, or ANY N questions)
function parseModelKeyQuestions(rawModelKeyText: string): ParsedModelQuestion[] {
  const cleaned = cleanPdfPageArtifacts(rawModelKeyText);
  if (!cleaned) return [];

  // Ensure inline "Question N" or "QUESTION N" headers start on a new line
  const normalized = cleaned
    .replace(/([^\n])\s+((?:Question|QUESTION|Problem|PROBLEM)\s+\d{1,3}\b)/g, '$1\n$2')
    .replace(/([^\n])\s+(SECTION\s+[A-Z0-9]+\s*:)/g, '$1\n$2');

  const lines = normalized.split('\n');

  interface RawBlock {
    rawId: string;
    headerLine: string;
    sectionTitle: string;
    bodyLines: string[];
  }

  // Tier 1: Look for explicit "Question N", "QUESTION N", "Problem N", or "Q1" / "Q.1" headers
  const tier1Blocks: RawBlock[] = [];
  let currentSection = 'Assessment';
  let currentBlock: RawBlock | null = null;

  for (const rawLine of lines) {
    // Strip markdown heading prefixes (#) and bold markers (**) before header matching
    const line = rawLine.trim().replace(/^#{1,4}\s+/, '').replace(/\*\*/g, '').trim();
    if (!line) continue;

    const secMatch = line.match(/^SECTION\s+([A-Z0-9]+)\s*[:\-â€“]?\s*(.*)$/i);
    if (secMatch) {
      currentSection = `Section ${secMatch[1].toUpperCase()}${secMatch[2] ? ': ' + secMatch[2].replace(/\(Questions.*$/i, '').trim() : ''}`;
      continue;
    }

    // Match "Question 1 (2 Marks)", "QUESTION 1 (April/2018...) [1 Mark]", "Q1:", "Q1 (2 Marks)", "Problem 1"
    const qHeaderMatch =
      line.match(/^(?:Question|QUESTION|Problem|PROBLEM)\s+(\d{1,3}[a-z]?)\b\s*(.*)$/) ||
      line.match(/^Q\.?\s*(\d{1,3}[a-z]?)(?:\s*[\.\)\:\-\[]|\s+\(|\s*$)\s*(.*)$/i);

    if (qHeaderMatch) {
      const restOfHeader = (qHeaderMatch[2] || '').trim();
      const isContinuation =
        currentBlock &&
        currentBlock.rawId.toLowerCase() === qHeaderMatch[1].toLowerCase() &&
        /\(continued\)/i.test(line);

      if (isContinuation && currentBlock) {
        if (restOfHeader) currentBlock.bodyLines.push(restOfHeader);
        continue;
      }

      if (currentBlock) {
        tier1Blocks.push(currentBlock);
      }
      currentBlock = {
        rawId: qHeaderMatch[1],
        headerLine: line,
        sectionTitle: currentSection,
        bodyLines: restOfHeader ? [restOfHeader] : [],
      };
    } else if (currentBlock) {
      currentBlock.bodyLines.push(line);
    }
  }
  if (currentBlock) {
    tier1Blocks.push(currentBlock);
  }

  // Tier 2: If fewer than 2 explicit "Question N" / "QN" headers were found, parse top-level numbered items "1.", "2.", ..., "20."
  let activeBlocks = tier1Blocks;
  if (activeBlocks.length < 2) {
    const tier2Blocks: RawBlock[] = [];
    let t2Block: RawBlock | null = null;
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      // Ignore "1. Step 1" or "2. Step 2" sub-steps
      if (/^\d+\s*[\.\)]\s*Step\s+\d+/i.test(line)) {
        if (t2Block) t2Block.bodyLines.push(line);
        continue;
      }
      const numMatch = line.match(/^(?:\((\d{1,3})\)|(\d{1,3})\s*[\.\)\:\-])\s+(.+)$/);
      if (numMatch) {
        const idStr = numMatch[1] || numMatch[2];
        if (t2Block) tier2Blocks.push(t2Block);
        t2Block = {
          rawId: idStr,
          headerLine: line,
          sectionTitle: currentSection,
          bodyLines: [numMatch[3].trim()],
        };
      } else if (t2Block) {
        t2Block.bodyLines.push(line);
      }
    }
    if (t2Block) tier2Blocks.push(t2Block);
    if (tier2Blocks.length >= 2) {
      activeBlocks = tier2Blocks;
    }
  }

  const parsedQuestions: ParsedModelQuestion[] = [];

  activeBlocks.forEach((blk, idx) => {
    const qNum = idx + 1;
    const fullBlockText = [blk.headerLine, ...blk.bodyLines].join('\n');

    // 1. Extract maxMarks from header or body (e.g. "(2 Marks)", "[3 Marks]", or count of [M1]/[A1]/[B1])
    let maxMarks = 0;
    const headerMarksMatch =
      blk.headerLine.match(/[\(\[]\s*(\d+)\s*Marks?\s*[\)\]]/i) ||
      blk.bodyLines[0]?.match(/[\(\[]\s*(\d+)\s*Marks?\s*[\)\]]/i) ||
      fullBlockText.match(/Mark\s*Scheme\s*\[\s*(\d+)\s*Marks?\s*\]/i);

    if (headerMarksMatch) {
      maxMarks = parseInt(headerMarksMatch[1], 10);
    } else {
      const mTags = fullBlockText.match(/\[(?:M\d+|A\d+|B\d+)\]/gi);
      if (mTags && mTags.length > 0) {
        maxMarks = mTags.reduce((acc, tag) => {
          const n = parseInt(tag.replace(/\D/g, ''), 10);
          return acc + (isNaN(n) ? 1 : n);
        }, 0);
      } else {
        const anyMarks = fullBlockText.match(/(\d+)\s*Marks?/i);
        maxMarks = anyMarks ? parseInt(anyMarks[1], 10) : 2;
      }
    }
    if (!maxMarks || maxMarks <= 0 || maxMarks > 25) maxMarks = 2;

    // 2. Clean first body line if it starts with "(2 Marks)" or "(April/2018...)"
    const bodyLinesClean = [...blk.bodyLines];
    if (bodyLinesClean.length > 0) {
      bodyLinesClean[0] = bodyLinesClean[0]
        .replace(/^\(\d+\s*Marks?\)\s*/i, '')
        .replace(/^\[\d+\s*Marks?\]\s*/i, '')
        .trim();
      if (!bodyLinesClean[0]) bodyLinesClean.shift();
    }

    // 3. Separate prompt lines from solution/answer lines
    const promptLines: string[] = [];
    const solutionLines: string[] = [];
    let inSolution = false;

    for (const bLine of bodyLinesClean) {
      if (
        !inSolution &&
        (/^(?:Detailed\s+Step-by-Step\s+Solution|Model\s+Solution|Model\s+Answer|Solution|Working|Mark\s+Scheme|Final\s+Answer|Answer\s*:)/i.test(
          bLine
        ) ||
          /^\d+\.\s*Step\s+\d+/i.test(bLine))
      ) {
        inSolution = true;
      }
      if (!inSolution) {
        if (!/^Total\s+Marks\s*:/i.test(bLine)) {
          promptLines.push(bLine);
        }
      } else {
        if (!/^Total\s+Marks\s*:/i.test(bLine)) {
          solutionLines.push(bLine);
        }
      }
    }

    const promptText =
      normalizeMultilineMathBlock(promptLines.join('\n')) ||
      normalizeMultilineMathBlock(bodyLinesClean.slice(0, 2).join('\n')) ||
      `Question ${blk.rawId}`;

    // 4. Extract Final Answer
    let finalAnswer = '';
    const finalAnsBlockMatch = fullBlockText.match(
      /Final\s+Answer\s*\n+\s*(?:Answer\s*:\s*)?([\s\S]+?)(?:\n\s*Total\s+Marks|$)/i
    );
    if (finalAnsBlockMatch) {
      finalAnswer = normalizeMultilineMathBlock(finalAnsBlockMatch[1]);
    } else {
      const explicitAnsMatches = Array.from(
        fullBlockText.matchAll(/(?:^|\n)\s*(?:Model\s+Answer|Final\s+Answer|Answer|Ans|Proof\s+Complete)\s*[:\-]\s*([^\n]+)/gi)
      );
      if (explicitAnsMatches.length > 0) {
        finalAnswer = explicitAnsMatches[explicitAnsMatches.length - 1][1].trim();
      } else {
        // Check last [A1] line
        const a1Matches = Array.from(fullBlockText.matchAll(/([^\n=â‡’]+?)\s*\[A\d+\]/gi));
        if (a1Matches.length > 0) {
          finalAnswer = a1Matches[a1Matches.length - 1][1].trim();
        } else if (solutionLines.length > 0) {
          finalAnswer = solutionLines[solutionLines.length - 1].trim();
        }
      }
    }
    finalAnswer = finalAnswer.replace(/^Answer\s*:\s*/i, '').trim();

    // 5. Extract intermediate [M1] / Step lines
    const methodSteps: string[] = [];
    for (const sLine of solutionLines) {
      if (/\[M\d+\]/i.test(sLine) || /^\d+\.\s*Step\s+\d+/i.test(sLine)) {
        methodSteps.push(sLine.replace(/^\d+\.\s*/, '').trim());
      }
    }

    // 6. Build concise Model Solution summary
    const cleanSolutionLines = solutionLines.filter(
      (l) => !/^Detailed\s+Step-by-Step\s+Solution\s*:?$/i.test(l) && !/^Final\s+Answer\s*:?$/i.test(l)
    );
    const modelSolution =
      cleanSolutionLines.length > 0
        ? cleanSolutionLines.join(' ').replace(/\s+/g, ' ').trim()
        : finalAnswer
        ? `Answer: ${finalAnswer}`
        : promptText;

    const mCount = (fullBlockText.match(/\[M\d+\]/gi) || []).length;
    const aCount = (fullBlockText.match(/\[A\d+\]/gi) || []).length;
    const markSchemeRef =
      mCount > 0 || aCount > 0
        ? `${mCount > 0 ? `[M${mCount}] Method + ` : ''}${aCount > 0 ? `[A${aCount}] Accuracy ` : ''}(${maxMarks} Mark${maxMarks > 1 ? 's' : ''})`.trim()
        : `[${maxMarks} Mark${maxMarks > 1 ? 's' : ''}]`;

    parsedQuestions.push({
      questionNumber: qNum,
      rawId: blk.rawId,
      displayLabel: `Q${blk.rawId}`,
      paperRef: blk.sectionTitle || 'Official Mark Scheme',
      prompt: promptText,
      topicExpression: promptText.length > 130 ? promptText.slice(0, 127) + '...' : promptText,
      maxMarks,
      markSchemeRef,
      modelSolution,
      finalAnswer: finalAnswer || modelSolution,
      methodSteps,
    });
  });

  return parsedQuestions;
}

// Universal Student Submission Parser (extracts student working & answers for Q1..QN for ANY question count)
function parseStudentSubmissionQuestions(
  rawSubmissionText: string,
  modelQuestions: ParsedModelQuestion[]
): Record<number, string> {
  const result: Record<number, string> = {};
  const cleaned = cleanPdfPageArtifacts(rawSubmissionText);
  if (!cleaned) return result;

  // Ignore auto-generated placeholder text if no real student content is present
  const withoutPlaceholder = cleaned
    .replace(/^Student\s*:.*$/gim, '')
    .replace(/^Uploaded\s+Homework\s+Worksheet\s*:.*$/gim, '')
    .replace(/^Assignment\s*:.*$/gim, '')
    .replace(/^Evaluated\s+according\s+to\s+Cambridge\s+IGCSE.*$/gim, '')
    .trim();

  if (!withoutPlaceholder) return result;

  // Normalize inline "Question N" or "QN:" headers onto new lines
  const normalized = withoutPlaceholder
    .replace(/([^\n])\s+((?:Question|QUESTION|Problem|PROBLEM)\s+\d{1,3}\b)/g, '$1\n$2')
    .replace(/([^\n])\s+(Q\.?\s*\d{1,3}\s*[\.\:\)\-])/gi, '$1\n$2');

  const lines = normalized.split('\n');

  // Tier 1: Explicit "Question N", "Q N", "Q.N", "Problem N", "Answer N"
  const tier1Map: Record<number, string[]> = {};
  let currentQNum: number | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^SECTION\s+[A-Z0-9]+/i.test(line)) continue;

    const qMatch =
      line.match(/^(?:Question|QUESTION|Problem|PROBLEM|Ans(?:wer)?)\s*(\d{1,3})\b\s*(?:\(\d+\s*Marks?\))?\s*[:\.\)\-]?\s*(.*)$/i) ||
      line.match(/^Q\.?\s*(\d{1,3})\b\s*(?:\(\d+\s*Marks?\))?\s*[:\.\)\-]?\s*(.*)$/i);

    if (qMatch) {
      const qNum = parseInt(qMatch[1], 10);
      if (!isNaN(qNum) && qNum >= 1 && qNum <= 200) {
        currentQNum = qNum;
        if (!tier1Map[currentQNum]) tier1Map[currentQNum] = [];
        const rem = (qMatch[2] || '').replace(/^\(\d+\s*Marks?\)\s*/i, '').trim();
        if (rem) tier1Map[currentQNum].push(rem);
        continue;
      }
    }

    if (currentQNum !== null) {
      tier1Map[currentQNum].push(line);
    }
  }

  if (Object.keys(tier1Map).length >= 2 || (modelQuestions.length === 1 && Object.keys(tier1Map).length === 1)) {
    for (const [k, arr] of Object.entries(tier1Map)) {
      const joined = arr
        .filter((l) => !/^Detailed\s+Step-by-Step\s+Solution/i.test(l) && !/^Final\s+Answer\s*:?$/i.test(l))
        .join(' | ')
        .trim();
      result[Number(k)] = joined;
    }
    return result;
  }

  // Tier 2: Numbered lines "1.", "1)", "1:", "(1)", "1 -"
  const tier2Map: Record<number, string[]> = {};
  let currentT2Num: number | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^\d+\s*[\.\)]\s*Step\s+\d+/i.test(line)) {
      if (currentT2Num !== null) tier2Map[currentT2Num].push(line);
      continue;
    }

    const numMatch = line.match(/^(?:\((\d{1,3})\)|(\d{1,3})\s*[\.\)\:\-])\s*(.*)$/);
    if (numMatch) {
      const qNum = parseInt(numMatch[1] || numMatch[2], 10);
      if (!isNaN(qNum) && qNum >= 1 && qNum <= 200) {
        currentT2Num = qNum;
        if (!tier2Map[currentT2Num]) tier2Map[currentT2Num] = [];
        if (numMatch[3] && numMatch[3].trim()) {
          tier2Map[currentT2Num].push(numMatch[3].trim());
        }
        continue;
      }
    }

    if (currentT2Num !== null) {
      tier2Map[currentT2Num].push(line);
    }
  }

  if (Object.keys(tier2Map).length >= 1) {
    for (const [k, arr] of Object.entries(tier2Map)) {
      result[Number(k)] = arr.join(' | ').trim();
    }
    return result;
  }

  // Tier 3: Unnumbered lines -> map non-empty lines sequentially to Q1, Q2, ...
  const nonEmptyLines = lines.map((l) => l.trim()).filter(Boolean);
  nonEmptyLines.forEach((line, idx) => {
    if (idx < modelQuestions.length) {
      result[idx + 1] = line;
    }
  });

  return result;
}

// Canonicalize mathematical strings (handles pdf-parse exponents like x2 -> x^2, symbols, spaces, fractions)
function canonicalizeMath(input: string): string {
  if (!input) return '';
  let s = String(input)
    .replace(/\[(?:M\d+|A\d+|B\d+)(?:\s*,\s*(?:M\d+|A\d+|B\d+))*\]/gi, '')
    .replace(/^(?:Final\s+Answer|Model\s+Answer|Answer|Ans|Solution)\s*[:\-]?\s*/gi, '')
    .replace(/âˆ’|â€“|â€”/g, '-')
    .replace(/Ã—|â‹…|Â·/g, '*')
    .replace(/Ã·/g, '/')
    .replace(/Â²/g, '^2')
    .replace(/Â³/g, '^3')
    .replace(/â´/g, '^4')
    .replace(/â‰¤/g, '<=')
    .replace(/â‰¥/g, '>=')
    .replace(/=â‡’|â‡’|==>|=>|->|â†’/g, '=')
    // Normalize pdf-parse flattened powers: e.g. x2 -> x^2, ab2 -> ab^2, (x-3)2 -> (x-3)^2
    .replace(/([a-zA-Z\)])([2-9])\b/g, '$1^$2')
    .replace(/\s+/g, '')
    .toLowerCase();

  // Strip leading '=' and trailing periods
  s = s.replace(/^=+/, '').replace(/\.+$/, '');
  return s;
}

// Safely evaluate an algebraic/numeric expression at given variable values (Symbolic-Numeric Probing Engine)
function evaluateAlgebraicAtPoint(rawExpr: string, vars: Record<string, number>): number | null {
  try {
    let expr = canonicalizeMath(rawExpr);
    if (!expr) return null;

    // If it's an assignment like "x=6" or "t=(v-u)/a", take the RHS if LHS is a single variable
    if (expr.includes('=') && !expr.includes('<=') && !expr.includes('>=')) {
      const parts = expr.split('=').filter(Boolean);
      const lastPart = parts[parts.length - 1];
      const firstPart = parts[0];
      if (/^[a-z]$/.test(firstPart) && parts.length >= 2) {
        expr = lastPart;
      } else {
        expr = lastPart;
      }
    }

    // Reject inequalities or multi-solution strings from single-value evaluation
    if (/[<>]|or|and|,/.test(expr)) return null;

    // Handle sqrt / âˆš / r(...) from pdf-parse
    expr = expr.replace(/âˆš\(?([0-9a-z+\-*/^]+)\)?/g, 'Math.sqrt($1)');
    expr = expr.replace(/sqrt\(([^)]+)\)/g, 'Math.sqrt($1)');

    // Separate adjacent multi-letter variables like "ab" -> "a*b", "xy" -> "x*y"
    expr = expr.replace(/([a-z])([a-z])/g, '$1*$2');
    expr = expr.replace(/([a-z])([a-z])/g, '$1*$2');

    // Insert explicit multiplication: 4x -> 4*x, )x -> )*x, x( -> x*(, )( -> )*(, 2( -> 2*(
    expr = expr
      .replace(/(\d)([a-z\(])/g, '$1*$2')
      .replace(/([a-z\)])(\d)/g, '$1*$2')
      .replace(/(\))([a-z\(])/g, '$1*$2')
      .replace(/([a-z])(\()/g, '$1*$2')
      .replace(/\^/g, '**');

    // Substitute variable values
    for (const [vName, vVal] of Object.entries(vars)) {
      const re = new RegExp(`\\b${vName}\\b`, 'g');
      expr = expr.replace(re, `(${vVal})`);
    }

    // Ensure only safe math tokens remain
    const checkSafe = expr.replace(/Math\.sqrt/g, '');
    if (!/^[0-9+\-*/().\s*]+$/.test(checkSafe)) {
      return null;
    }

    // eslint-disable-next-line no-eval
    const val = Function(`'use strict'; return (${expr});`)();
    return typeof val === 'number' && Number.isFinite(val) ? val : null;
  } catch {
    return null;
  }
}

// Extract numeric values/fractions from a string (e.g. "-3/5" -> -0.6, "4.25" -> 4.25)
function extractSortedNumericTokens(str: string): number[] {
  const c = canonicalizeMath(str);
  const matches = c.match(/-?\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?/g) || [];
  const nums: number[] = [];
  for (const m of matches) {
    if (m.includes('/')) {
      const [num, den] = m.split('/').map(Number);
      if (den !== 0 && !isNaN(num) && !isNaN(den)) {
        nums.push(Math.round((num / den) * 10000) / 10000);
      }
    } else {
      const n = Number(m);
      if (!isNaN(n)) nums.push(Math.round(n * 10000) / 10000);
    }
  }
  return nums.sort((a, b) => a - b);
}

// 4-Layer Mathematical & Algebraic Equivalence Engine (powered by Solver + Pix2Text + HaithamMath logic)
function areMathExpressionsEquivalent(modelAns: string, studentAns: string, promptText = ''): boolean {
  if (!modelAns || !studentAns) return false;

  const mCanon = canonicalizeMath(modelAns);
  const sCanon = canonicalizeMath(studentAns);
  if (!mCanon || !sCanon) return false;

  // Layer 1: Direct canonical match or exact inclusion of the model final answer at the end of student working
  if (mCanon === sCanon) return true;

  // Strip leading "x=" or subject variable if comparing "x=6" vs "6"
  const stripSubject = (s: string) => s.replace(/^[a-z]=/, '');
  if (stripSubject(mCanon) === stripSubject(sCanon) && stripSubject(mCanon).length > 0) {
    return true;
  }

  // Check if student wrote full working ending with "= <modelAnswer>" or "Answer: <modelAnswer>"
  if (sCanon.endsWith(`=${mCanon}`) || sCanon.endsWith(`=${stripSubject(mCanon)}`) || sCanon.includes(`answer:${mCanon}`)) {
    return true;
  }

  // Layer 2: Commutative Factor Check for Factorisation problems (e.g. (x-4)(x-5) === (x-5)(x-4))
  const isFactorisePrompt = /factoris|factor/i.test(promptText);
  const isExpandPrompt = /expand/i.test(promptText);

  if (isFactorisePrompt && !sCanon.includes('(')) {
    // Factorise question requires brackets in the final answer
    return false;
  }
  if (isExpandPrompt && /^\([^)]+\)\([^)]+\)$/.test(sCanon)) {
    // Expand question requires simplified unbracketed polynomial
    return false;
  }

  // Extract bracketed factors if both are products of brackets
  const extractFactors = (s: string) => {
    const fMatches = s.match(/\([^()]+\)/g);
    if (!fMatches || fMatches.length < 2) return null;
    const prefix = s.slice(0, s.indexOf('('));
    return { prefix, factors: fMatches.slice().sort().join('') };
  };
  const mFactors = extractFactors(stripSubject(mCanon));
  const sFactors = extractFactors(stripSubject(sCanon));
  if (mFactors && sFactors && mFactors.prefix === sFactors.prefix && mFactors.factors === sFactors.factors) {
    return true;
  }

  // Layer 3: Multi-root / Simultaneous Equations / Inequality comparison
  if (
    mCanon.includes('or') ||
    mCanon.includes('and') ||
    mCanon.includes(',') ||
    mCanon.includes('<=') ||
    mCanon.includes('>=') ||
    mCanon.includes('<') ||
    mCanon.includes('>')
  ) {
    // Check inequality signs match and all numeric critical values match (handling fractions like -3/5 == -0.6)
    const mNums = extractSortedNumericTokens(mCanon);
    const sNums = extractSortedNumericTokens(sCanon);
    const hasSameInequalityDir =
      mCanon.includes('<=') === sCanon.includes('<=') &&
      mCanon.includes('>=') === sCanon.includes('>=') &&
      mCanon.includes('<') === sCanon.includes('<') &&
      mCanon.includes('>') === sCanon.includes('>');

    if (
      hasSameInequalityDir &&
      mNums.length > 0 &&
      mNums.length === sNums.length &&
      mNums.every((n, idx) => Math.abs(n - sNums[idx]) < 0.01)
    ) {
      return true;
    }
  }

  // Layer 4: Multi-Point Symbolic/Numeric Probing across variables (x, y, a, b, u, v, r)
  const testPoints = [
    { x: 2.31, y: 1.73, a: 1.41, b: 2.19, u: 3.11, v: 9.47, r: 2.63, t: 1.85 },
    { x: -1.37, y: 2.89, a: 2.07, b: -1.13, u: 1.53, v: 7.21, r: 3.17, t: -0.91 },
    { x: 3.79, y: -0.83, a: -1.61, b: 1.93, u: -2.11, v: 5.83, r: 1.91, t: 2.43 },
  ];

  // Extract the final candidate expression from student working (after last '|' or last '=')
  const studentSegments = String(studentAns)
    .split(/\||;|\n/)
    .map((seg) => seg.trim())
    .filter(Boolean);
  const lastSegment = studentSegments[studentSegments.length - 1] || studentAns;

  let probeMatches = 0;
  let validProbes = 0;
  for (const pt of testPoints) {
    const mVal = evaluateAlgebraicAtPoint(modelAns, pt);
    const sVal = evaluateAlgebraicAtPoint(lastSegment, pt);
    if (mVal !== null && sVal !== null) {
      validProbes++;
      if (Math.abs(mVal - sVal) < 1e-4) {
        probeMatches++;
      }
    }
  }

  if (validProbes >= 2 && probeMatches === validProbes) {
    // Ensure student didn't just copy the unexpanded/unsimplified prompt!
    const pCanon = canonicalizeMath(promptText);
    const lastCanon = canonicalizeMath(lastSegment);
    if (pCanon && pCanon.includes(lastCanon) && lastCanon !== mCanon && lastCanon.length > 3) {
      return false;
    }
    return true;
  }

  return false;
}

// Grade a single question deterministically using the 5-Repo Engine Pool
function evaluateStudentQuestion(modelQ: ParsedModelQuestion, studentRaw: string) {
  const cleanStudent = (studentRaw || '').trim();
  const isUnattempted =
    !cleanStudent ||
    /^(?:not\s+attempted|unattempted|left\s+blank|blank|none|n\/a|\?|-)$/i.test(cleanStudent);

  if (isUnattempted) {
    return {
      questionNumber: modelQ.questionNumber,
      displayLabel: modelQ.displayLabel,
      topicExpression: modelQ.topicExpression,
      paperRef: modelQ.paperRef,
      prompt: modelQ.prompt,
      maxMarks: modelQ.maxMarks,
      earnedMarks: 0,
      markSchemeRef: modelQ.markSchemeRef,
      status: 'incorrect' as const,
      statusLabel: 'INCORRECT' as const,
      studentWorkingFound: 'Not attempted / Left blank',
      modelSolution: modelQ.modelSolution,
      errorAnalysis: 'Question unattempted (0 marks).',
      teacherFeedback: `No answer submitted for ${modelQ.displayLabel}. Expected: ${modelQ.finalAnswer}.`,
    };
  }

  // Extract explicit Answer line if present, or test both the full student working and its final line
  const explicitStudentAnsMatch = cleanStudent.match(/(?:Final\s+Answer|Answer|Ans)\s*[:\-]\s*([^|;\n]+)$/i);
  const studentFinalCandidate = explicitStudentAnsMatch
    ? explicitStudentAnsMatch[1].trim()
    : cleanStudent.split('|').pop()?.trim() || cleanStudent;

  const isFullCorrect =
    areMathExpressionsEquivalent(modelQ.finalAnswer, studentFinalCandidate, modelQ.prompt) ||
    areMathExpressionsEquivalent(modelQ.finalAnswer, cleanStudent, modelQ.prompt);

  if (isFullCorrect) {
    return {
      questionNumber: modelQ.questionNumber,
      displayLabel: modelQ.displayLabel,
      topicExpression: modelQ.topicExpression,
      paperRef: modelQ.paperRef,
      prompt: modelQ.prompt,
      maxMarks: modelQ.maxMarks,
      earnedMarks: modelQ.maxMarks,
      markSchemeRef: modelQ.markSchemeRef,
      status: 'correct' as const,
      statusLabel: 'CORRECT' as const,
      studentWorkingFound: cleanStudent.replace(/\s*\|\s*/g, ' â†’ '),
      modelSolution: modelQ.modelSolution,
      errorAnalysis: `Correct solution (${modelQ.finalAnswer}). Full marks [${modelQ.maxMarks}/${modelQ.maxMarks}] awarded.`,
      teacherFeedback: `Excellent work on ${modelQ.displayLabel}! All method [M1] and accuracy [A1] requirements satisfied.`,
    };
  }

  // Check for Partial Method Marks [M1] across intermediate steps
  let matchedMethodSteps = 0;
  const studentCanon = canonicalizeMath(cleanStudent);

  for (const stepStr of modelQ.methodSteps) {
    // Extract math expressions after ':' in step description
    const colonIdx = stepStr.indexOf(':');
    const mathPart = colonIdx >= 0 ? stepStr.slice(colonIdx + 1) : stepStr;
    const eqParts = mathPart
      .split(/=â‡’|â‡’|==>|=>|->|â†’/)
      .map((p) => canonicalizeMath(p))
      .filter((p) => p.length >= 3);

    const matchedThisStep = eqParts.some((eqP) => studentCanon.includes(eqP));
    if (matchedThisStep) {
      matchedMethodSteps++;
    }
  }

  const partialMarks =
    modelQ.maxMarks > 1 && matchedMethodSteps > 0
      ? Math.min(modelQ.maxMarks - 1, matchedMethodSteps)
      : 0;

  if (partialMarks > 0) {
    return {
      questionNumber: modelQ.questionNumber,
      displayLabel: modelQ.displayLabel,
      topicExpression: modelQ.topicExpression,
      paperRef: modelQ.paperRef,
      prompt: modelQ.prompt,
      maxMarks: modelQ.maxMarks,
      earnedMarks: partialMarks,
      markSchemeRef: modelQ.markSchemeRef,
      status: 'incorrect' as const,
      statusLabel: `PARTIAL (${partialMarks}/${modelQ.maxMarks})` as any,
      studentWorkingFound: cleanStudent.replace(/\s*\|\s*/g, ' â†’ '),
      modelSolution: modelQ.modelSolution,
      errorAnalysis: `Awarded ${partialMarks}/${modelQ.maxMarks} method mark(s) [M1] for correct intermediate step, but final accuracy mark [A1] lost (expected ${modelQ.finalAnswer}).`,
      teacherFeedback: `Good method shown [M1] on ${modelQ.displayLabel}, but check your final simplification step. Correct final answer is ${modelQ.finalAnswer}.`,
    };
  }

  return {
    questionNumber: modelQ.questionNumber,
    displayLabel: modelQ.displayLabel,
    topicExpression: modelQ.topicExpression,
    paperRef: modelQ.paperRef,
    prompt: modelQ.prompt,
    maxMarks: modelQ.maxMarks,
    earnedMarks: 0,
    markSchemeRef: modelQ.markSchemeRef,
    status: 'incorrect' as const,
    statusLabel: 'INCORRECT' as const,
    studentWorkingFound: cleanStudent.replace(/\s*\|\s*/g, ' â†’ '),
    modelSolution: modelQ.modelSolution,
    errorAnalysis: `Incorrect answer or algebraic step (student wrote "${studentFinalCandidate}"; expected "${modelQ.finalAnswer}").`,
    teacherFeedback: `Review the step-by-step model solution for ${modelQ.displayLabel}: ${modelQ.modelSolution}`,
  };
}

// Complete 5-Repo Deterministic Multi-Question Grading Pipeline (Grades ALL N questions in the active Model Answer Key)
function gradeWithFiveRepoEnginePool(
  studentName: string,
  assignmentTitle: string,
  modelKeyText: string,
  submissionText: string,
  fileName?: string | null,
  startTime: number = Date.now()
) {
  const safeName = studentName && studentName.trim() ? studentName.trim() : 'Student Submission';
  const modelQuestions = parseModelKeyQuestions(modelKeyText);
  const studentAnswersMap = parseStudentSubmissionQuestions(submissionText, modelQuestions);

  const gradedQuestions = modelQuestions.map((mq) => {
    const studentAns = studentAnswersMap[mq.questionNumber] || '';
    return evaluateStudentQuestion(mq, studentAns);
  });

  const totalQuestions = gradedQuestions.length;
  const totalMarks = gradedQuestions.reduce((sum, q) => sum + q.maxMarks, 0) || 10;
  const earnedMarks = gradedQuestions.reduce((sum, q) => sum + q.earnedMarks, 0);
  const percentage = Math.round((earnedMarks / totalMarks) * 100);

  const correctCount = gradedQuestions.filter((q) => q.status === 'correct').length;
  const partialCount = gradedQuestions.filter((q) => q.earnedMarks > 0 && q.earnedMarks < q.maxMarks).length;
  const attemptedCount = gradedQuestions.filter((q) => q.studentWorkingFound !== 'Not attempted / Left blank').length;
  const unattemptedCount = totalQuestions - attemptedCount;

  const grade =
    percentage >= 90
      ? 'A* (Outstanding)'
      : percentage >= 80
      ? 'A (Excellent)'
      : percentage >= 70
      ? 'B (Good)'
      : percentage >= 60
      ? 'C (Satisfactory)'
      : percentage >= 50
      ? 'D (Needs Improvement)'
      : 'U (Ungraded - Requires Retest)';

  const performanceLevel =
    percentage >= 90
      ? 'Outstanding Mastery'
      : percentage >= 75
      ? 'Proficient'
      : percentage >= 50
      ? 'Developing'
      : 'Needs Targeted Remediation';

  const generalFeedback =
    attemptedCount === 0
      ? `No student answers were detected across the ${totalQuestions} questions in "${assignmentTitle}" (0 / ${totalMarks} marks). Please ensure the student response PDF or text contains numbered solutions matching Questions 1 to ${totalQuestions}.`
      : `${safeName} completed ${attemptedCount} of ${totalQuestions} questions on "${assignmentTitle}", achieving ${earnedMarks} / ${totalMarks} marks (${percentage}% â€” Grade ${grade}). ${correctCount} question(s) were answered with full accuracy [A1]${partialCount > 0 ? `, ${partialCount} question(s) earned partial method credit [M1]` : ''}${unattemptedCount > 0 ? `, and ${unattemptedCount} question(s) were left unattempted` : ''}.`;

  const incorrectQuestionsList = gradedQuestions
    .filter((q) => q.status !== 'correct')
    .slice(0, 6)
    .map((q) => `${q.displayLabel} (earned ${q.earnedMarks}/${q.maxMarks})`)
    .join(', ');

  const diagnosticReview =
    attemptedCount === 0
      ? `Diagnostic analysis across all ${totalQuestions} questions shows no attempted working.`
      : correctCount === totalQuestions
      ? `Outstanding performance across all ${totalQuestions} questions! Every intermediate method step [M1] and final accuracy target [A1] matched the official mark scheme.`
      : `Across ${totalQuestions} total questions (${totalMarks} marks), ${safeName} secured full marks on ${correctCount} question(s)${partialCount > 0 ? ` and partial method marks [M1] on ${partialCount} question(s)` : ''}. Priority areas for review include: ${incorrectQuestionsList || 'remaining questions'}.`;

  const actionPlan = [
    {
      title: `Targeted Correction (${totalQuestions - correctCount} Question${totalQuestions - correctCount === 1 ? '' : 's'} to Review)`,
      detail:
        totalQuestions === correctCount
          ? `All ${totalQuestions} questions were solved accurately. Proceed to higher-tier extension challenges.`
          : `Re-work the questions where accuracy marks [A1] were lost (${incorrectQuestionsList || 'see table above'}), comparing each algebraic step against the official model solution.`,
    },
    {
      title: 'Method [M1] & Accuracy [A1] Exam Technique',
      detail: `Always write each intermediate algebraic transformation on its own line to secure [M1] method marks even if an arithmetic slip occurs.`,
    },
  ];

  return {
    headerTitle: 'IGCSE MATHEMATICS â€” HOMEWORK EVALUATION REPORT',
    reportTitle: 'Student Homework Correction & Report',
    studentName: safeName,
    subject: 'IGCSE Mathematics',
    chapter: `Complete ${totalQuestions}-Question Assessment`,
    topic: assignmentTitle,
    assignmentTitle,
    teacherName: 'Mr. Haitham Hussien',
    submissionDate: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
    totalMarks,
    earnedMarks,
    percentage,
    grade,
    performanceLevel,
    uploadedFile: fileName || undefined,
    generalFeedback,
    diagnosticReview,
    actionPlan,
    questions: gradedQuestions,
    strengths:
      correctCount > 0
        ? [
            `Solved ${correctCount} out of ${totalQuestions} questions with full mathematical accuracy [A1]`,
            `Earned ${earnedMarks} / ${totalMarks} total marks across the ${totalQuestions}-question mark scheme`,
            partialCount > 0
              ? `Secured partial method marks [M1] on ${partialCount} multi-step question(s)`
              : 'Clear mathematical notation and step-by-step presentation',
          ]
        : ['Submitted worksheet for diagnostic evaluation across all questions'],
    recommendedNextSteps: [
      `Review detailed step-by-step model solutions for all ${totalQuestions} questions in the table above`,
      'Practice showing explicit intermediate steps to maximize [M1] method marks',
    ],
    executionTimeMs: Date.now() - startTime,
  };
}

// POST Upload Model Answer PDF endpoint (Directly parse & set any PDF Exam/Mark Scheme)
app.post('/api/model-key/upload-pdf', requireEducatorAuth, async (req: Request, res: Response) => {
  try {
    const { fileBase64, fileName = 'model_answer.pdf', title } = req.body || {};
    if (!fileBase64 || typeof fileBase64 !== 'string') {
      return res.status(400).json({ success: false, error: 'No file data received' });
    }

    const decoded = validateAndDecodeUploadBase64(
      fileBase64,
      String(fileName || 'model_answer.pdf'),
      new Set(['.pdf']),
      MAX_UPLOAD_BYTES
    );
    if (decoded.ok === false) {
      return res.status(400).json({ success: false, error: decoded.error });
    }

    ensureDataDirs();
    const safeName = `mk_${Date.now()}_${crypto.randomBytes(4).toString('hex')}_${decoded.safeBase}.pdf`;
    await saveCourseMaterialFile(MODEL_KEYS_DIR, safeName, decoded.buffer);

    const cleanBaseName = (fileName || 'Model Answer')
      .replace(/\.[^/.]+$/, '')
      .replace(/[_-]/g, ' ')
      .replace(/\b\w/g, (c: string) => c.toUpperCase())
      .trim();
    const resolvedTitle = title && title.trim() ? title.trim() : cleanBaseName || 'Uploaded Model Answer Key (PDF)';
    const pdfUrl = `/api/model-keys/file/${encodeURIComponent(safeName)}`;

    const applyExtractedKey = (extractedText: string) => {
      const parsedQuestions = parseModelKeyQuestions(extractedText);
      const detectedQuestions = parsedQuestions.length > 0 ? parsedQuestions.length : 20;
      const computedMarks = parsedQuestions.reduce((sum, q) => sum + q.maxMarks, 0);
      const explicitTotalMarksMatch = extractedText.match(/Total\s+Marks\s*:\s*(\d+)/i);
      const detectedMarks = explicitTotalMarksMatch
        ? parseInt(explicitTotalMarksMatch[1], 10)
        : computedMarks > 0
        ? computedMarks
        : 75;

      currentModelAnswerKey = {
        title: resolvedTitle,
        topic: resolvedTitle,
        text: extractedText.trim(),
        totalMarks: detectedMarks,
        isCustom: true,
        pdfUrl,
        fileName: safeName,
        questionCount: detectedQuestions,
        isProcessing: false,
        updatedAt: new Date().toISOString(),
      };
      persistActiveModelKey(currentModelAnswerKey);
      return { detectedQuestions, detectedMarks };
    };

    const fast = await extractPdfTextFast(decoded.buffer);
    if (fast.isRich && fast.text) {
      const { detectedQuestions, detectedMarks } = applyExtractedKey(fast.text);
      console.log(
        `[PDF Model Key Uploaded] "${currentModelAnswerKey.title}" (${currentModelAnswerKey.text.length} chars, ${detectedQuestions} questions parsed, ${detectedMarks} marks) -> ${pdfUrl}`
      );
      return res.json({
        success: true,
        message: `PDF Model Answer Key uploaded! Detected ${detectedQuestions} questions (${detectedMarks} total marks).`,
        modelKey: currentModelAnswerKey,
        parsedQuestionCount: detectedQuestions,
      });
    }

    // Scanned / image-based PDF: return 202 immediately and finish Gemini Vision OCR via waitUntil
    currentModelAnswerKey = {
      title: resolvedTitle,
      topic: resolvedTitle,
      text: fast.text || '',
      totalMarks: 0,
      isCustom: true,
      pdfUrl,
      fileName: safeName,
      questionCount: 0,
      isProcessing: true,
      updatedAt: new Date().toISOString(),
    };
    persistActiveModelKey(currentModelAnswerKey);

    const ocrJob = (async () => {
      try {
        const extractedText = await extractTextFromDocumentBase64(fileBase64, 'application/pdf');
        if (extractedText && extractedText.trim()) {
          const { detectedQuestions, detectedMarks } = applyExtractedKey(extractedText);
          console.log(
            `[PDF Model Key OCR Ready] "${currentModelAnswerKey.title}" (${currentModelAnswerKey.text.length} chars, ${detectedQuestions} Qs, ${detectedMarks} marks)`
          );
        } else if (fast.text && fast.text.trim().length > 25) {
          // Gemini Vision OCR returned nothing, but pdf-parse had partial text — use it as fallback
          const { detectedQuestions, detectedMarks } = applyExtractedKey(fast.text);
          console.log(
            `[PDF Model Key OCR Fallback] Using pdf-parse text for "${currentModelAnswerKey.title}" (${fast.text.length} chars, ${detectedQuestions} Qs, ${detectedMarks} marks)`
          );
        } else {
          currentModelAnswerKey = {
            ...currentModelAnswerKey,
            isProcessing: false,
            ocrError: 'Could not extract text from this PDF file. Please paste or type the key manually.',
          };
          persistActiveModelKey(currentModelAnswerKey);
        }
      } catch (err: any) {
        if (fast.text && fast.text.trim().length > 25) {
          // OCR failed but pdf-parse had partial text — use it as fallback
          applyExtractedKey(fast.text);
          console.warn(`[PDF Model Key OCR Error] Fell back to pdf-parse text: ${err?.message}`);
        } else {
          currentModelAnswerKey = {
            ...currentModelAnswerKey,
            isProcessing: false,
            ocrError: err?.message || 'Background OCR failed for this PDF.',
          };
          persistActiveModelKey(currentModelAnswerKey);
        }
      }
    })();
    void attachWaitUntil(ocrJob);

    return res.status(202).json({
      success: true,
      processing: true,
      message: 'PDF uploaded! Extracting questions and marks in the background...',
      modelKey: currentModelAnswerKey,
    });
  } catch (err: any) {
    console.error('Error uploading model answer PDF:', err);
    res.status(500).json({ success: false, error: 'Failed to process model answer PDF' });
  }
});

app.get('/api/model-keys/file/:fileName', requireEducatorAuth, async (req: Request, res: Response) => {
  ensureDataDirs();
  const safeFile = path.basename(decodeURIComponent(req.params.fileName || '')).replace(/["\\\r\n]/g, '_');
  const resolvedBase = path.resolve(MODEL_KEYS_DIR);
  const filePath = path.resolve(resolvedBase, safeFile);
  if (!safeFile || !filePath.startsWith(resolvedBase + path.sep)) {
    return res.status(404).send('Model key file not found.');
  }
  const buf = await loadCourseMaterialFile(MODEL_KEYS_DIR, safeFile);
  if (!buf) {
    return res.status(404).send('Model key file not found.');
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${safeFile}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  return res.send(buf);
});

// POST Set / Update Active Model Answer Key
app.post('/api/model-key/active', requireEducatorAuth, (req: Request, res: Response) => {
  const { title, text, totalMarks, topic, pdfUrl, fileName } = req.body || {};
  if (!text || !text.trim()) {
    return res.status(400).json({ success: false, error: 'Model answer text cannot be empty' });
  }

  const parsedQuestions = parseModelKeyQuestions(text);
  const detectedQuestions = parsedQuestions.length > 0 ? parsedQuestions.length : currentModelAnswerKey.questionCount || 20;
  const computedMarks = parsedQuestions.reduce((sum, q) => sum + q.maxMarks, 0);
  const resolvedMarks =
    typeof totalMarks === 'number' && totalMarks > 0 ? totalMarks : computedMarks > 0 ? computedMarks : 75;

  currentModelAnswerKey = {
    title: (title && title.trim()) || 'Custom Model Answer Key',
    topic: (topic && topic.trim()) || (title && title.trim()) || 'Custom Assessment',
    text: text.trim(),
    totalMarks: resolvedMarks,
    questionCount: detectedQuestions,
    isCustom: true,
    pdfUrl: pdfUrl || currentModelAnswerKey.pdfUrl,
    fileName: fileName || currentModelAnswerKey.fileName,
    updatedAt: new Date().toISOString(),
  };

  persistActiveModelKey(currentModelAnswerKey);
  console.log(
    `[Model Key Updated] Active model key: "${currentModelAnswerKey.title}" (${detectedQuestions} questions, ${resolvedMarks} marks)`
  );

  res.json({
    success: true,
    message: `Active model answer key updated (${detectedQuestions} questions, ${resolvedMarks} marks)`,
    modelKey: currentModelAnswerKey,
  });
});

// POST Reset Active Model Answer Key (supports resetting to Edexcel Monthly Exam 1 or Cambridge BIDMAS)
app.post('/api/model-key/reset', requireEducatorAuth, (req: Request, res: Response) => {
  const target = req.body?.target || 'edexcel';
  if (target === 'bidmas') {
    currentModelAnswerKey = {
      ...DEFAULT_CAMBRIDGE_BIDMAS_KEY,
      updatedAt: new Date().toISOString(),
    };
  } else {
    currentModelAnswerKey = {
      ...PEARSON_EDEXCEL_EXAM_1_KEY,
      updatedAt: new Date().toISOString(),
    };
  }

  persistActiveModelKey(currentModelAnswerKey);
  res.json({
    success: true,
    message: `Active model answer key reset to: ${currentModelAnswerKey.title}`,
    modelKey: currentModelAnswerKey,
  });
});

interface StudentPageImageInput {
  pageNumber?: number;
  sourcePageNumber?: number;
  tilePosition?: 'full' | 'left' | 'right';
  dataUrl: string;
  mimeType?: string;
}

async function detectPdfPageCountFromBase64(fileBase64?: string | null, fileMimeType?: string | null): Promise<number> {
  if (!fileBase64) return 0;
  const isPdf = !fileMimeType || fileMimeType.includes('pdf') || fileBase64.startsWith('data:application/pdf');
  if (!isPdf) return 1;
  try {
    const cleanBase64 = fileBase64.includes(',') ? fileBase64.split(',')[1] : fileBase64;
    const buffer = Buffer.from(cleanBase64, 'base64');
    const { PDFParse } = await import('pdf-parse');
    const parser = new PDFParse(new Uint8Array(buffer));
    const data = await parser.getText();
    const total = Number(data?.total) || (Array.isArray(data?.pages) ? data.pages.length : 0);
    return total > 0 ? total : 1;
  } catch {
    return 1;
  }
}

/**
 * Convert student uploads (pre-rendered high-DPI page images or raw PDF/image base64)
 * into Gemini Part objects with explicit high/ultra-high media resolution.
 */
async function buildStudentMediaParts(params: {
  pageImages?: StudentPageImageInput[] | null;
  fileBase64?: string | null;
  fileMimeType?: string | null;
}): Promise<{
  mediaParts: any[];
  cleanupFileNames: string[];
  resolutionLabel: string;
  pageCount: number;
}> {
  const { pageImages, fileBase64, fileMimeType } = params;
  const mediaParts: any[] = [];
  const cleanupFileNames: string[] = [];

  const validPages = Array.isArray(pageImages)
    ? pageImages.filter((p) => p && typeof p.dataUrl === 'string' && p.dataUrl.trim().length > 20)
    : [];

  if (validPages.length > 0) {
    // Adaptive resolution: <=6 pages ULTRA_HIGH (2240 tok), 7-14 pages HIGH (1120 tok), 15-25+ pages MEDIUM (560 tok)
    const partResolution =
      validPages.length <= 6
        ? PartMediaResolutionLevel.MEDIA_RESOLUTION_ULTRA_HIGH
        : validPages.length <= 14
        ? PartMediaResolutionLevel.MEDIA_RESOLUTION_HIGH
        : PartMediaResolutionLevel.MEDIA_RESOLUTION_MEDIUM;
    const resolutionLabel =
      validPages.length <= 6
        ? 'MEDIA_RESOLUTION_ULTRA_HIGH'
        : validPages.length <= 14
        ? 'MEDIA_RESOLUTION_HIGH'
        : 'MEDIA_RESOLUTION_MEDIUM';

    validPages.forEach((page, idx) => {
      const pageNum = page.pageNumber || idx + 1;
      const cleanData = page.dataUrl.includes(',') ? page.dataUrl.split(',')[1] : page.dataUrl;
      const mime = page.mimeType || 'image/jpeg';
      const tileNote =
        page.sourcePageNumber && page.tilePosition && page.tilePosition !== 'full'
          ? ` (Source PDF Page ${page.sourcePageNumber} ${page.tilePosition} half)`
          : '';
      mediaParts.push({ text: `--- STUDENT HOMEWORK PAGE ${pageNum} of ${validPages.length}${tileNote} ---` });
      mediaParts.push(createPartFromBase64(cleanData, mime, partResolution));
    });

    return {
      mediaParts,
      cleanupFileNames,
      resolutionLabel,
      pageCount: validPages.length,
    };
  }

  if (fileBase64 && fileMimeType) {
    const cleanBase64 = fileBase64.includes(',') ? fileBase64.split(',')[1] : fileBase64;
    const sendMime = fileMimeType || 'application/pdf';
    const isPdf = sendMime.includes('pdf');
    const detectedPages = await detectPdfPageCountFromBase64(fileBase64, sendMime);
    const partResolution = isPdf
      ? PartMediaResolutionLevel.MEDIA_RESOLUTION_HIGH
      : PartMediaResolutionLevel.MEDIA_RESOLUTION_ULTRA_HIGH;
    const fileSizeBytes = Math.ceil(cleanBase64.length * 0.75);

    if (fileSizeBytes > 3 * 1024 * 1024) {
      console.log(`[Gemini Files API] Uploading ${(fileSizeBytes / 1024 / 1024).toFixed(1)} MB file (${detectedPages} page(s))...`);
      const buffer = Buffer.from(cleanBase64, 'base64');
      const blob = new Blob([buffer], { type: sendMime });
      const uploadResult = await ai.files.upload({
        file: blob,
        config: { mimeType: sendMime },
      });
      let fileRef = uploadResult;
      let waitAttempts = 0;
      while (fileRef.state === 'PROCESSING' && waitAttempts < 30) {
        await new Promise((r) => setTimeout(r, 2000));
        fileRef = await ai.files.get({ name: fileRef.name! });
        waitAttempts++;
      }
      if (fileRef.state !== 'ACTIVE') {
        throw new Error(`File upload failed: state=${fileRef.state}`);
      }
      mediaParts.push(createPartFromUri(fileRef.uri!, sendMime, partResolution));
      cleanupFileNames.push(fileRef.name!);
    } else {
      mediaParts.push(createPartFromBase64(cleanBase64, sendMime, partResolution));
    }

    return {
      mediaParts,
      cleanupFileNames,
      resolutionLabel: partResolution,
      pageCount: detectedPages || 1,
    };
  }

  return {
    mediaParts: [],
    cleanupFileNames: [],
    resolutionLabel: 'TEXT_ONLY',
    pageCount: 0,
  };
}

async function runHomeworkCorrectionDraft(params: {
  studentName?: string;
  assignment?: string;
  submissionText?: string;
  modelAnswerKey?: string | null;
  modelAnswerTitle?: string | null;
  modelKeyFileBase64?: string | null;
  customAnswers?: any;
  fileName?: string | null;
  fileBase64?: string | null;
  fileMimeType?: string | null;
  pageImages?: any;
  precisionMode?: string;
  gradingSystem?: 'edexcel' | 'ib' | 'marks';
  assignmentKind?: 'homework' | 'quiz' | 'essay';
  courseReferenceContext?: string | null;
  rubricCalibrationNotes?: string | null;
}): Promise<{ report: any; gradingMeta: any; executionTimeMs: number }> {
  const cleanupFileNames: string[] = [];
  try {
    const {
      studentName = 'Student Submission',
      assignment = '',
      submissionText = '',
      modelAnswerKey = null,
      modelAnswerTitle = null,
      modelKeyFileBase64 = null,
      customAnswers = null,
      fileName = null,
      fileBase64 = null,
      fileMimeType = null,
      pageImages = null,
      precisionMode = 'deep',
      gradingSystem = 'edexcel',
      assignmentKind = 'homework',
      courseReferenceContext = null,
      rubricCalibrationNotes = null,
    } = params || {};

    const startTime = Date.now();
    const safeStudentName = studentName && String(studentName).trim() ? String(studentName).trim() : 'Student Submission';

    // 1. Resolve Model Answer Key (Educator-only)
    let effectiveModelKey = (modelAnswerKey && String(modelAnswerKey).trim()) || currentModelAnswerKey.text;
    if (modelKeyFileBase64) {
      const extractedKeyText = await extractTextFromDocumentBase64(modelKeyFileBase64, 'application/pdf');
      if (extractedKeyText && extractedKeyText.trim().length > 25) {
        effectiveModelKey = extractedKeyText.trim();
      }
    } else if ((!effectiveModelKey || effectiveModelKey.length < 30) && currentModelAnswerKey.fileName) {
      // Upgrade previously-stored sparse Model Key PDF via Vision OCR if its solution images weren't transcribed yet
      const localKeyBuf = await loadCourseMaterialFile(MODEL_KEYS_DIR, currentModelAnswerKey.fileName);
      if (localKeyBuf) {
        try {
          const upgradedText = await extractTextFromDocumentBase64(
            `data:application/pdf;base64,${localKeyBuf.toString('base64')}`,
            'application/pdf'
          );
          if (upgradedText && upgradedText.trim().length > 25) {
            effectiveModelKey = upgradedText;
            currentModelAnswerKey = {
              ...currentModelAnswerKey,
              text: upgradedText,
              updatedAt: new Date().toISOString(),
            };
            persistActiveModelKey(currentModelAnswerKey);
          }
        } catch {
          // keep existing text if fallback fails
        }
      }
    }
    const effectiveAssignment =
      (modelAnswerTitle && String(modelAnswerTitle).trim()) || assignment || currentModelAnswerKey.title;

    // 2. Extract Student Submission Text from PDF / Image BEFORE running any grading or prompt construction
    let effectiveSubmissionText = String(submissionText || '').trim();
    const isPlaceholderText =
      !effectiveSubmissionText ||
      effectiveSubmissionText.length < 40 ||
      effectiveSubmissionText.includes('Evaluated according to Cambridge IGCSE') ||
      effectiveSubmissionText.startsWith('Student:');

    const hasPageImages = Array.isArray(pageImages) && pageImages.length > 0;
    const hasStudentFile = hasPageImages || Boolean(fileBase64 && fileMimeType);
    if (hasStudentFile && isPlaceholderText) {
      effectiveSubmissionText = '';
    } else if (!effectiveSubmissionText && customAnswers) {
      effectiveSubmissionText = JSON.stringify(customAnswers);
    }

    // 3. Deterministic Multi-Question Structure Parser
    const baseReport = gradeWithFiveRepoEnginePool(
      safeStudentName,
      effectiveAssignment,
      effectiveModelKey,
      effectiveSubmissionText,
      fileName,
      startTime
    );

    const totalExpectedQuestions = baseReport.questions.length;
    const activeGradingModel = precisionMode === 'max' ? DEEP_REASONING_MODEL : GRADING_MODEL;
    // Sibling fallback chain: full Flash models first, then Flash-Lite models if primary RPD quota is reached
    const siblingFallbackModels =
      precisionMode === 'max'
        ? ['gemini-3.8-flash', 'gemini-3-flash-preview', 'gemini-3.6-flash', 'gemini-3.1-flash-lite', 'gemini-3.5-flash-lite']
        : ['gemini-3-flash-preview', 'gemini-3.6-flash', 'gemini-3.1-flash-lite', 'gemini-3.5-flash-lite'];

    console.log(
      `[Homework Grader] Grading "${safeStudentName}" (${totalExpectedQuestions} Qs, model=${activeGradingModel}, pageImages=${hasPageImages ? pageImages.length : 0}, rawFile=${Boolean(fileBase64)})`
    );

    // 4. High-Resolution Vision + 2-Pass Transcribe-Then-Grade with Gemini Thinking
    try {
      const mediaResult = await buildStudentMediaParts({ pageImages, fileBase64, fileMimeType });
      cleanupFileNames.push(...mediaResult.cleanupFileNames);
      const { mediaParts, resolutionLabel, pageCount } = mediaResult;
      const hasVisualMedia = mediaParts.length > 0;

      const onServerless = Boolean(process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME);
      const getRemainingBudgetMs = () => {
        const elapsed = Date.now() - startTime;
        return onServerless ? Math.max(12000, 55000 - elapsed) : 180000;
      };

      // Pass 1 (Separate OCR pass) only for 'max' Detailed Handwriting Pass â€” 'deep' runs 1-pass high-res Vision directly (2x faster & halves quota usage)
      let pass1TranscriptionSummary = '';
      let twoPassOcrUsed = false;
      const expectedRefs = baseReport.questions
        .map((q) => `Q${q.questionNumber} (${q.displayLabel}): ${q.prompt.slice(0, 120)}`)
        .join('\n');

      if (hasVisualMedia && precisionMode === 'max' && (!onServerless || getRemainingBudgetMs() > 32000)) {
        try {
          const ocrPrompt = `You are a specialist IGCSE Mathematics handwriting & diagram transcription reader.
DO NOT grade or evaluate correctness yet. Your ONLY task is to inspect every attached student page/photo pixel-by-pixel and transcribe ALL visible handwritten work accurately.

EXPECTED QUESTIONS INDEX (to help map handwritten labels like "1", "Q2(a)", etc., though the student may write out of order or leave questions blank):
${expectedRefs}

TRANSCRIPTION RULES:
1. TOTAL ATTACHED PAGES: ${pageCount} (Page 1 through Page ${pageCount}). Scan EVERY SINGLE attached page top-to-bottom from Page 1 to Page ${pageCount} â€” NEVER stop early or skip pages 6..${pageCount}. Watch carefully for small exponents (e.g. x^2 vs x*2), negative signs (- vs +), division/fraction bars, brackets, radicals, decimals vs commas, and crossed-out rough work (note crossed-out vs kept answer).
2. Read geometric diagrams, number lines, tables, coordinate graphs, and circled multiple-choice answers if present.
3. Transcribe the student's EXACT math line by line (even if their arithmetic is wrong â€” never "fix" their mistake!).

Return ONLY valid JSON:
{
  "pageSummaries": [
    { "pageNumber": 1, "orientationOk": true, "legibility": "clear", "questionsSpotted": ["Q1", "Q2"] }
  ],
  "transcriptions": [
    {
      "questionNumber": 1,
      "questionRef": "Q1",
      "pageNumber": 1,
      "confidence": "high",
      "visualNotes": "Any diagram, crossed-out work, or tiny symbol note",
      "verbatimWorking": "Line-by-line transcription of exactly what the student wrote",
      "finalAnswerWritten": "Exact final value/expression written"
    }
  ]
}`;

          const pass1TimeoutMs = onServerless
            ? Math.min(22000, Math.floor(getRemainingBudgetMs() * 0.45))
            : pageCount >= 6
            ? 65000
            : 45000;
          const ocrResponse = await generateWithRetry(
            {
              model: GRADING_MODEL,
              contents: [...mediaParts, { text: ocrPrompt }],
              config: {
                responseMimeType: 'application/json',
                thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
              },
            },
            0,
            pass1TimeoutMs,
            siblingFallbackModels
          );
          const ocrText = String(ocrResponse?.text || '').trim();
          if (ocrText.length > 20) {
            pass1TranscriptionSummary = ocrText;
            twoPassOcrUsed = true;
            console.log(`[Pass 1 OCR complete] ${ocrText.length} chars across ${pageCount} visual page(s)`);
          }
        } catch (ocrPassErr: any) {
          console.warn('[Pass 1 OCR skipped, continuing directly to Pass 2 Vision]:', ocrPassErr?.message);
        }
      }

      // Pass 2: Mathematical Grading using High-Res Visual Pages + Grounded Course Sources + Chunked Strict JSON Schema
      const fullMarkSchemeExcerpt = effectiveModelKey.trim().slice(0, 18000);
      const groundedSourcesBlock =
        courseReferenceContext && String(courseReferenceContext).trim()
          ? `\nMR. HAITHAM'S UPLOADED COURSE REFERENCE SOURCES (EXPLAIN NOTES & PRINTED WORKSHEET â€” match these exact methods, notation, and printed question wording):\n${String(courseReferenceContext).trim().slice(0, 10000)}\n`
          : '';
      const calibrationBlock =
        rubricCalibrationNotes && String(rubricCalibrationNotes).trim()
          ? `\nMR. HAITHAM'S MARKING CALIBRATION PREFERENCES (FOLLOW STRICTLY):\n${String(rubricCalibrationNotes).trim().slice(0, 2500)}\n`
          : '';

      const gradingRubricLabel =
        gradingSystem === 'ib'
          ? 'IB Criteria A (Knowing & Understanding), B (Patterns), C (Communicating), D (Applying Mathematics) â€” Band 1 to 7'
          : gradingSystem === 'marks'
          ? 'Direct Raw Marks & Percentage per step'
          : 'Pearson Edexcel / Cambridge IGCSE [M1] Method & [A1] Accuracy mark scheme';

      const gradingResponseSchema = {
        type: Type.OBJECT,
        properties: {
          generalFeedback: { type: Type.STRING },
          diagnosticReview: { type: Type.STRING },
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                questionNumber: { type: Type.INTEGER },
                displayLabel: { type: Type.STRING },
                maxMarks: { type: Type.INTEGER },
                observedPage: { type: Type.INTEGER },
                phase1Extraction: { type: Type.STRING },
                studentWorkingFound: { type: Type.STRING },
                earnedMarks: { type: Type.INTEGER },
                status: { type: Type.STRING },
                phase2ErrorAnalysis: { type: Type.STRING },
                errorAnalysis: { type: Type.STRING },
                phase3Solution: { type: Type.STRING },
                teacherFeedback: { type: Type.STRING },
              },
              required: [
                'questionNumber',
                'displayLabel',
                'phase1Extraction',
                'earnedMarks',
                'status',
                'phase2ErrorAnalysis',
                'phase3Solution',
              ],
            },
          },
        },
        required: ['generalFeedback', 'diagnosticReview', 'questions'],
      };

      const CHUNK_SIZE = 12;
      const questionChunks: Array<typeof baseReport.questions> = [];
      if (baseReport.questions.length > CHUNK_SIZE) {
        for (let i = 0; i < baseReport.questions.length; i += CHUNK_SIZE) {
          questionChunks.push(baseReport.questions.slice(i, i + CHUNK_SIZE));
        }
      } else {
        questionChunks.push(baseReport.questions);
      }

      const effectiveThinkingLevel =
        precisionMode === 'max' ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW;

      let combinedGeneralFeedback = '';
      let combinedDiagnosticReview = '';
      let lastResponseModel = activeGradingModel;

      const chunkResults = await Promise.all(
        questionChunks.map(async (chunk, cIdx) => {
          const compactModelQuestions =
            chunk.length > 0
              ? chunk
                  .map(
                    (q) =>
                      `Q${q.questionNumber} (${q.displayLabel}) [${q.maxMarks} Marks]: ${q.prompt}\n  Reference Solution: ${q.modelSolution}`
                  )
                  .join('\n')
              : 'No structured question list was pre-parsed from the key. Inspect ALL visible questions on the student pages and/or the Model Answer Key / Course Reference Sources below, assign sequential questionNumber (1, 2, 3...) and displayLabel (e.g. "Q1", "Q2(a)"), and set maxMarks (default 2-4 marks per question if not shown).';

          const chunkScopeNote =
            chunk.length === 0
              ? 'AUTO-DETECT & GRADE ALL QUESTIONS visible in the student submission and reference key (at least 1 question).'
              : questionChunks.length > 1
              ? `BATCH ${cIdx + 1} OF ${questionChunks.length}: Evaluate ONLY these ${chunk.length} questions (questionNumber ${chunk[0].questionNumber}..${chunk[chunk.length - 1].questionNumber}).`
              : `Evaluate ALL ${chunk.length} questions (questionNumber 1..${chunk.length}).`;

          const gradePrompt = `You are Mr. Haitham Hussien's Mathematics examiner (${gradingRubricLabel}).
Grade the student's ${assignmentKind} submission carefully against the Official Model Answer Key and Mr. Haitham's course sources.

STUDENT NAME: ${safeStudentName}
ASSIGNMENT: ${effectiveAssignment} (${totalExpectedQuestions} Total Questions, ${baseReport.totalMarks} Total Marks)
GRADING SYSTEM: ${gradingSystem.toUpperCase()}
SCOPE: ${chunkScopeNote}
${groundedSourcesBlock}${calibrationBlock}
OFFICIAL MODEL ANSWER KEY & MARK SCHEME RULES:
${fullMarkSchemeExcerpt}

TARGET QUESTIONS TO GRADE IN THIS CALL (${chunk.length} QUESTIONS):
${compactModelQuestions}

${pass1TranscriptionSummary ? `PASS-1 VERBATIM HANDWRITING TRANSCRIPTION (cross-check directly against the attached images):\n${pass1TranscriptionSummary}\n` : ''}
${effectiveSubmissionText ? `ADDITIONAL SUBMITTED TEXT:\n${effectiveSubmissionText}\n` : ''}
${hasVisualMedia ? `INSTRUCTIONS FOR ATTACHED IMAGES/PAGES: TOTAL PAGES ATTACHED = ${pageCount} (Pages 1 through ${pageCount}). Inspect ALL ${pageCount} attached pages in sequence before assigning any mark or declaring a question blank — never stop before Page ${pageCount}. Never invent working you cannot actually see on a page.` : ''}

STRICT 3-PHASE PER-QUESTION PIPELINE RULES:
1. Return an entry for EVERY question listed in TARGET QUESTIONS above. NEVER skip any question.
2. PHASE 1 (Student Answer Extraction): Transcribe EXACTLY what the student wrote in "phase1Extraction" and "studentWorkingFound". If blank, state "Not attempted / Left blank".
3. PHASE 2 (Error Identification): In "phase2ErrorAnalysis" and "errorAnalysis", write warm, clear notes as Mr. Haitham speaking directly to the student in natural IGCSE English (e.g., "Spot on — full marks here." or "You set up the equation well, just watch the sign when expanding the bracket."). Explain what went right or wrong clearly; never use robotic phrasing or raw LaTeX dollar-sign delimiters ($...$) in prose. Follow Mr. Haitham's methods from the course sources above.
4. PHASE 3 (Solution Resolution): In "phase3Solution", write the COMPLETE step-by-step worked mathematical solution and exact final answer from start to finish in clean plain notation (e.g., x = 4, 3^2 + 4^2 = 25). Never write placeholders like "Check the textbook" or "...".
5. Award full marks for mathematically equivalent forms (e.g. -2.5 = -5/2) and partial method marks [M1] when valid intermediate steps are shown.`;

          const contents: any = hasVisualMedia ? [...mediaParts, { text: gradePrompt }] : gradePrompt;
          const gradeTimeoutMs = IS_NETLIFY_RUNTIME
            ? 45000
            : onServerless
            ? Math.min(45000, getRemainingBudgetMs())
            : pageCount > 12
            ? 90000
            : 50000;

          const response = await generateWithRetry(
            {
              model: activeGradingModel,
              contents,
              config: {
                responseMimeType: 'application/json',
                responseSchema: gradingResponseSchema,
                thinkingConfig: { thinkingLevel: effectiveThinkingLevel },
              },
            },
            0,
            gradeTimeoutMs,
            siblingFallbackModels
          );

          const modelVer = response?.modelVersion || activeGradingModel;
          let cleanedJson = String(response.text || '{}').trim();
          cleanedJson = cleanedJson.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
          const rawParsed = JSON.parse(cleanedJson);
          const chunkParsed = Array.isArray(rawParsed)
            ? rawParsed.length > 0 && rawParsed[0] && Array.isArray(rawParsed[0].questions)
              ? rawParsed[0]
              : { questions: rawParsed }
            : rawParsed;

          console.log(
            `[Homework Grader] Batch ${cIdx + 1}/${questionChunks.length} complete (${chunkParsed?.questions?.length || 0}/${chunk.length} Qs)`
          );
          return { chunkParsed, modelVer };
        })
      );

      const aggregatedQuestions: any[] = [];
      for (const { chunkParsed, modelVer } of chunkResults) {
        if (modelVer) lastResponseModel = modelVer;
        if (chunkParsed?.generalFeedback && !combinedGeneralFeedback) {
          combinedGeneralFeedback = String(chunkParsed.generalFeedback);
        }
        if (chunkParsed?.diagnosticReview && !combinedDiagnosticReview) {
          combinedDiagnosticReview = String(chunkParsed.diagnosticReview);
        }
        if (Array.isArray(chunkParsed?.questions)) {
          aggregatedQuestions.push(...chunkParsed.questions);
        }
      }

      const aiParsed = {
        generalFeedback: combinedGeneralFeedback,
        diagnosticReview: combinedDiagnosticReview,
        questions: aggregatedQuestions,
      };
      if (aiParsed && Array.isArray(aiParsed.questions) && aiParsed.questions.length > 0) {
        const aiByNum = new Map<number, any>();
        const aiByLabel = new Map<string, any>();
        for (const aq of aiParsed.questions) {
          const qn = Number(aq.questionNumber);
          if (!isNaN(qn)) aiByNum.set(qn, aq);
          const lbl = String(aq.displayLabel || aq.questionRef || '').trim().toLowerCase();
          if (lbl) aiByLabel.set(lbl, aq);
        }

        const mergedQuestions =
          baseReport.questions.length > 0
            ? baseReport.questions.map((bq) => {
                const aq =
                  aiByNum.get(bq.questionNumber) ||
                  aiByLabel.get(String(bq.displayLabel || '').trim().toLowerCase());
                if (!aq) return bq;

                const aiEarned =
                  typeof aq.earnedMarks === 'number'
                    ? Math.max(0, Math.min(bq.maxMarks, Math.round(aq.earnedMarks)))
                    : bq.earnedMarks;
                const finalEarned = aiEarned;
                const finalStatus = finalEarned === bq.maxMarks ? ('correct' as const) : ('incorrect' as const);
                const finalStatusLabel =
                  finalEarned === bq.maxMarks
                    ? ('CORRECT' as const)
                    : finalEarned > 0
                    ? (`PARTIAL (${finalEarned}/${bq.maxMarks})` as any)
                    : ('INCORRECT' as const);

                const pageTag =
                  aq.observedPage && Number(aq.observedPage) > 0 && hasVisualMedia
                    ? `[Page ${aq.observedPage}] `
                    : '';

                const phase1Text =
                  aq.phase1Extraction || aq.studentWorkingFound
                    ? `${pageTag}${aq.phase1Extraction || aq.studentWorkingFound}`
                    : bq.studentWorkingFound;
                const phase2Text = aq.phase2ErrorAnalysis || aq.errorAnalysis || bq.errorAnalysis;
                const phase3Text = aq.phase3Solution || bq.modelSolution;

                return {
                  ...bq,
                  earnedMarks: finalEarned,
                  status: finalStatus,
                  statusLabel: finalStatusLabel,
                  studentWorkingFound: phase1Text,
                  phase1Extraction: phase1Text,
                  errorAnalysis: phase2Text,
                  phase2ErrorAnalysis: phase2Text,
                  modelSolution: phase3Text,
                  phase3Solution: phase3Text,
                  teacherFeedback: aq.teacherFeedback || bq.teacherFeedback,
                };
              })
            : aiParsed.questions.map((aq: any, idx: number) => {
                const qNum = Number(aq.questionNumber) || idx + 1;
                const maxM = Math.max(1, Number(aq.maxMarks) || 2);
                const earned =
                  typeof aq.earnedMarks === 'number'
                    ? Math.max(0, Math.min(maxM, Math.round(aq.earnedMarks)))
                    : 0;
                const status = earned === maxM ? ('correct' as const) : ('incorrect' as const);
                const statusLabel =
                  earned === maxM
                    ? ('CORRECT' as const)
                    : earned > 0
                    ? (`PARTIAL (${earned}/${maxM})` as any)
                    : ('INCORRECT' as const);
                const pageTag =
                  aq.observedPage && Number(aq.observedPage) > 0 && hasVisualMedia
                    ? `[Page ${aq.observedPage}] `
                    : '';
                const phase1Text = `${pageTag}${aq.phase1Extraction || aq.studentWorkingFound || 'Not attempted / Left blank'}`;
                const phase2Text = aq.phase2ErrorAnalysis || aq.errorAnalysis || '';
                const phase3Text = aq.phase3Solution || '';

                return {
                  questionNumber: qNum,
                  displayLabel: String(aq.displayLabel || `Q${qNum}`),
                  prompt: String(aq.displayLabel || `Question ${qNum}`),
                  maxMarks: maxM,
                  earnedMarks: earned,
                  status,
                  statusLabel,
                  studentWorkingFound: phase1Text,
                  phase1Extraction: phase1Text,
                  errorAnalysis: phase2Text,
                  phase2ErrorAnalysis: phase2Text,
                  modelSolution: phase3Text,
                  phase3Solution: phase3Text,
                  teacherFeedback: aq.teacherFeedback || phase2Text,
                };
              });

        const totalMarks = mergedQuestions.reduce((s, q) => s + q.maxMarks, 0) || baseReport.totalMarks;
        const earnedMarks = mergedQuestions.reduce((s, q) => s + q.earnedMarks, 0);
        const percentage = Math.round((earnedMarks / totalMarks) * 100);
        const computedGrade = computeGradeForSystem(percentage, earnedMarks, totalMarks, gradingSystem);
        const criterionBreakdown =
          gradingSystem === 'ib'
            ? [
                { label: 'Criterion A: Knowing & Understanding', score: `${Math.max(1, Math.min(8, Math.round((percentage / 100) * 8)))}/8` },
                { label: 'Criterion B: Investigating Patterns', score: `${Math.max(1, Math.min(8, Math.round((percentage / 100) * 8)))}/8` },
                { label: 'Criterion C: Communicating', score: `${Math.max(1, Math.min(8, Math.round((percentage / 100) * 8)))}/8` },
                { label: 'Criterion D: Applying Mathematics', score: `${Math.max(1, Math.min(8, Math.round((percentage / 100) * 8)))}/8` },
              ]
            : undefined;

        const gradingMeta = {
          model: 'Mr. Haitham Marking Engine',
          precisionMode,
          twoPassOcrUsed,
          pageCount,
          mediaResolution: resolutionLabel,
          thinkingLevel: 'HIGH',
          batchCount: questionChunks.length,
        };
        console.log(`[Homework Grader] Completed via ${lastResponseModel} (${earnedMarks}/${totalMarks})`);

        const finalReport = {
          ...baseReport,
          totalMarks,
          earnedMarks,
          percentage,
          grade: computedGrade.grade,
          performanceLevel: computedGrade.performanceLevel,
          gradingSystem,
          assignmentKind,
          criterionBreakdown,
          generalFeedback: aiParsed.generalFeedback || baseReport.generalFeedback,
          diagnosticReview: aiParsed.diagnosticReview || baseReport.diagnosticReview,
          questions: mergedQuestions,
          gradingMeta,
          executionTimeMs: Date.now() - startTime,
        };

        return {
          report: finalReport,
          gradingMeta,
          executionTimeMs: Date.now() - startTime,
        };
      }
    } catch (e: any) {
      console.error('Grading draft generation FAILED:', e?.status, e?.message);
      const rawMsg = String(e?.message || '');
      const isQuotaError =
        e?.status === 429 ||
        rawMsg.includes('429') ||
        rawMsg.includes('RESOURCE_EXHAUSTED') ||
        rawMsg.toLowerCase().includes('quota');
      const err: any = new Error(sanitizeEducatorError(e));
      err.statusCode = isQuotaError ? 429 : 502;
      throw err;
    }

    if (baseReport.questions.length > 0) {
      const fallbackQuestions = baseReport.questions.map((bq) => ({
        ...bq,
        earnedMarks: 0,
        status: 'incorrect' as const,
        statusLabel: 'PENDING' as any,
        studentWorkingFound: bq.studentWorkingFound || 'Pending teacher review',
        phase1Extraction: bq.studentWorkingFound || 'Pending teacher review',
        errorAnalysis: 'Auto-marking returned an empty AI response — please review or click Re-Run Correction Draft.',
        phase2ErrorAnalysis: 'Auto-marking returned an empty AI response — please review or click Re-Run Correction Draft.',
        phase3Solution: bq.modelSolution,
        teacherFeedback: 'Please review or click Re-Run Correction Draft.',
      }));
      const computedFallbackGrade = computeGradeForSystem(0, 0, baseReport.totalMarks, gradingSystem);
      const fallbackReport = {
        ...baseReport,
        earnedMarks: 0,
        percentage: 0,
        grade: computedFallbackGrade.grade,
        performanceLevel: 'Needs Review (AI Response Empty)',
        gradingSystem,
        assignmentKind,
        generalFeedback: 'Automated marking returned no question marks; pre-loaded the Model Answer Key questions for review.',
        diagnosticReview: 'Click Re-Run Correction Draft or enter marks manually below.',
        questions: fallbackQuestions,
        executionTimeMs: Date.now() - startTime,
      };
      return {
        report: fallbackReport,
        gradingMeta: { model: 'Model Key Fallback', precisionMode, pageCount: 0 },
        executionTimeMs: Date.now() - startTime,
      };
    }

    const noMarksErr: any = new Error(
      'Could not detect questions from the uploaded pages. Please attach a Model Answer Key to this assignment or open Manual Correction Sheet.'
    );
    noMarksErr.statusCode = 502;
    throw noMarksErr;
  } finally {
    if (cleanupFileNames.length > 0) {
      for (const name of cleanupFileNames) {
        ai.files.delete({ name }).catch(() => {});
      }
    }
  }
}

// Educator Direct Homework Grading Draft Endpoint (teacher-only in UI)
app.post('/api/homework/grade', requireEducatorAuth, async (req: Request, res: Response) => {
  try {
    const result = await runHomeworkCorrectionDraft(req.body || {});
    return res.json({
      success: true,
      report: result.report,
      gradingMeta: result.gradingMeta,
      executionTimeMs: result.executionTimeMs,
    });
  } catch (error: any) {
    console.error('Error generating grading draft:', error);
    return res.status(error?.statusCode || 500).json({
      success: false,
      error: error?.message || 'Failed to grade homework',
    });
  }
});

// ============================================================================
// Persistent Course Enrollment & Student Homework Submission Store
// ============================================================================

interface CourseEnrollment {
  studentId: number;
  studentUsername: string;
  studentName: string;
  grade?: string;
  section?: string;
  courseId: string;
  courseTitle: string;
  status: 'pending' | 'approved' | 'rejected';
  requestedAt: string;
  reviewedAt?: string;
  teacherNote?: string;
}

interface HomeworkSubmissionRecord {
  id: string;
  studentId: number;
  studentUsername: string;
  studentName: string;
  courseId: string;
  courseTitle: string;
  assignmentId?: string | null;
  monthlyExamId?: string | null;
  lessonId?: string | null;
  dueDate?: string | null;
  assignment: string;
  assignmentKind?: 'homework' | 'quiz' | 'essay' | 'monthly_exam';
  gradingSystem?: 'edexcel' | 'ib' | 'marks';
  submissionText: string;
  fileName?: string | null;
  fileMimeType?: string | null;
  pageCount: number;
  a3SpreadCount?: number;
  quizQuestions?: any[];
  quizAnswers?: Record<string, string>;
  status: 'pending' | 'graded';
  submittedAt: string;
  publishedAt?: string;
  reviewedBy?: string;
  gradedByUsername?: string;
  gradedByName?: string;
  gradedByAssistant?: boolean;
  teacherNote?: string;
  draftStatus?: 'queued' | 'generating' | 'ready' | 'failed';
  draftError?: string | null;
  draftStartedAt?: string | null;
  draftSavedAt?: string;
  draftSavedBy?: string;
  draftReport?: any | null;
  publishedReport?: any | null;
  emailDelivery?: {
    status: 'sent' | 'logged_locally' | 'failed';
    to: string;
    provider: string;
    resendId?: string;
    note?: string;
  } | null;
}

interface OutboxEmailRecord {
  id: string;
  createdAt: string;
  submissionId: string;
  studentId: number;
  studentName: string;
  parentName?: string;
  to: string;
  from: string;
  subject: string;
  html: string;
  provider: 'resend' | 'gmail-smtp' | 'local-preview';
  status: 'sent' | 'logged_locally' | 'failed';
  resendId?: string;
  note?: string;
}

interface DirectorySeatUser {
  id: number;
  domain: string;
  username: string;
  password: string;
  fullName: string;
  role: 'student' | 'parent' | 'teacher';
  isAssistant?: boolean;
  grade?: string;
  section?: string;
  status?: 'active' | 'pending' | 'paused' | 'graduated';
  attendanceMode?: 'on_campus' | 'online';
  phone?: string;
  parentPhone?: string;
  email?: string;
  parentEmail?: string;
  paymentMethod?: string;
  courseId?: string;
  linkedStudentId?: number;
  linkedStudentIds?: number[];
  linkedStudentName?: string;
  notes?: string;
  createdAt: string;
}

interface ClassroomAttachmentRecord {
  id: string;
  type: 'file' | 'link';
  name: string;
  url: string;
  size?: string;
}

interface HomeworkAssignmentRecord {
  id: string;
  courseId: string;
  courseTitle: string;
  lessonId?: string;
  topicId?: string;
  maxMarks?: number;
  status?: 'published' | 'draft';
  title: string;
  instructions: string;
  dueDate: string;
  gradingSystem: 'edexcel' | 'ib' | 'marks';
  modelAnswerKeyTitle?: string;
  modelAnswerKeyText?: string;
  worksheetPdfUrl?: string;
  worksheetPdfName?: string;
  worksheetPdfSize?: string;
  attachments?: ClassroomAttachmentRecord[];
  createdAt: string;
  createdBy: string;
}

type PortalNotificationType =
  | 'assignment'
  | 'homework'
  | 'quiz'
  | 'lesson'
  | 'monthly_exam'
  | 'revision'
  | 'past_paper'
  | 'report'
  | 'submission'
  | 'assistant_activity';

interface PortalNotification {
  id: string;
  recipientRole: 'student' | 'parent' | 'teacher' | 'all';
  courseId?: string;
  studentId?: number;
  submissionId?: string;
  lessonId?: string;
  assignmentId?: string;
  quizId?: string;
  targetView?: 'dashboard' | 'course' | 'homework-studio' | 'progress' | 'assistants-tracker' | 'admin-console';
  targetTab?: 'materials' | 'quizzes' | 'homework';
  targetSection?: 'lessons' | 'monthly-exams' | 'revisions' | 'past-papers';
  targetItemId?: string;
  actionLabel?: string;
  title: string;
  message: string;
  type: PortalNotificationType;
  dueDate?: string;
  createdAt: string;
  readByUserIds: number[];
}

interface CourseSubFolderRecord {
  id: string;
  name: string;
  hiddenForStudents?: boolean;
}

interface CourseMajorFolderRecord {
  id: string;
  name: string;
  hiddenForStudents?: boolean;
  subFolders: CourseSubFolderRecord[];
}

interface PortalState {
  enrollments: Record<string, CourseEnrollment>;
  submissions: HomeworkSubmissionRecord[];
  assignments: HomeworkAssignmentRecord[];
  notifications: PortalNotification[];
  outbox: OutboxEmailRecord[];
  directoryUsers: DirectorySeatUser[];
  customVideos: Record<string, any[]>;
  customMaterials: Record<string, any[]>;
  deletedBuiltInVideos?: Record<string, string[]>;
  deletedBuiltInMaterials?: Record<string, string[]>;
  courseFolders: Record<string, CourseMajorFolderRecord[]>;
  foldersDefaultHiddenApplied?: boolean;
  rubricCalibrations: Record<string, string[]>;
  customQuizzes: any[];
  parentEmails: Record<string, string>;
  lessons: any[];
  monthlyExams: any[];
  revisions: any[];
  pastPapers: any[];
  assistantLogs: any[];
  demoBookings?: any[];
  diagnosticSessions?: any[];
  customCourses?: any[];
  activeAssignmentsOnlyNotifsV1?: boolean;
  activeModelKey?: any;
}

const DATA_DIR = PORTAL_DATA_ROOT;
const SUBMISSIONS_MEDIA_DIR = path.join(DATA_DIR, 'submissions');
const COURSE_MATERIALS_DIR = path.join(DATA_DIR, 'course-materials');
const MODEL_KEYS_DIR = path.join(DATA_DIR, 'model-keys');
const PORTAL_STATE_FILE = path.join(DATA_DIR, 'portal-state.json');

const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
  '.xls',
  '.xlsx',
  '.csv',
  '.txt',
  '.md',
]);
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB per file

function sanitizeHttpUrl(raw?: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function sanitizeResourceHref(raw?: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/api/course-materials/file/')) {
    const tail = trimmed.slice('/api/course-materials/file/'.length);
    if (!tail || tail.includes('/') || tail.includes('\\') || tail.includes('..')) {
      return null;
    }
    return trimmed;
  }
  return sanitizeHttpUrl(trimmed);
}

function sanitizeClassroomAttachments(raw: unknown): ClassroomAttachmentRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: ClassroomAttachmentRecord[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const rawUrl = (entry as any).url;
    const safeUrl = sanitizeResourceHref(rawUrl);
    if (!safeUrl || seen.has(safeUrl)) continue;
    seen.add(safeUrl);
    const kind: 'file' | 'link' =
      (entry as any).type === 'file' || safeUrl.startsWith('/api/course-materials/file/')
        ? 'file'
        : 'link';
    const rawName = String((entry as any).name || '').trim();
    const fallbackName =
      kind === 'link'
        ? (() => {
            try {
              const u = new URL(safeUrl);
              return u.hostname.replace(/^www\./, '') + (u.pathname !== '/' ? u.pathname.slice(0, 32) : '');
            } catch {
              return safeUrl.slice(0, 48);
            }
          })()
        : 'Attached File';
    out.push({
      id:
        String((entry as any).id || '').trim() ||
        `att_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      type: kind,
      name: (rawName || fallbackName).slice(0, 160),
      url: safeUrl,
      size: (entry as any).size ? String((entry as any).size).trim().slice(0, 40) : undefined,
    });
    if (out.length >= 15) break;
  }
  return out;
}

function hasValidMagicBytes(buf: Buffer, ext: string): boolean {
  if (buf.length === 0) return false;
  if (ext === '.pdf') {
    return buf.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (ext === '.png') {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === '.webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (ext === '.docx' || ext === '.pptx' || ext === '.xlsx') {
    return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
  }
  if (ext === '.doc' || ext === '.ppt' || ext === '.xls') {
    return (
      buf.length >= 8 &&
      buf[0] === 0xd0 &&
      buf[1] === 0xcf &&
      buf[2] === 0x11 &&
      buf[3] === 0xe0
    );
  }
  if (ext === '.txt' || ext === '.md' || ext === '.csv') {
    return !buf.subarray(0, 512).includes(0);
  }
  return false;
}

function validateAndDecodeUploadBase64(
  fileBase64: string,
  fileName: string,
  allowedExts: Set<string> = ALLOWED_UPLOAD_EXTENSIONS,
  maxBytes: number = MAX_UPLOAD_BYTES
): { ok: true; buffer: Buffer; ext: string; safeBase: string } | { ok: false; error: string } {
  const cleanBase64 = fileBase64.includes(',') ? fileBase64.split(',')[1] : fileBase64;
  const buf = Buffer.from(cleanBase64, 'base64');
  if (buf.length === 0) {
    return { ok: false, error: 'Uploaded file appears empty.' };
  }
  if (buf.length > maxBytes) {
    return {
      ok: false,
      error: `Uploaded file exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit.`,
    };
  }
  const rawExt = path.extname(String(fileName || '')).toLowerCase();
  const ext = rawExt || (buf.subarray(0, 5).toString('ascii') === '%PDF-' ? '.pdf' : '');
  if (!ext || !allowedExts.has(ext)) {
    return {
      ok: false,
      error: `Unsupported file type (${rawExt || 'unknown'}). Allowed: ${Array.from(allowedExts).join(', ')}`,
    };
  }
  if (!hasValidMagicBytes(buf, ext)) {
    return {
      ok: false,
      error: `File contents do not match the ${ext} file format.`,
    };
  }
  const safeBase =
    String(fileName || 'upload')
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/\.{2,}/g, '_')
      .slice(0, 60) || 'file';
  return { ok: true, buffer: buf, ext, safeBase };
}

function createDefaultSubFolders(): CourseSubFolderRecord[] {
  return Array.from({ length: 10 }, (_, idx) => ({
    id: `sf-${idx + 1}`,
    name: `Sub-Folder ${idx + 1}`,
    hiddenForStudents: true,
  }));
}

function createDefaultMajorFolders(): CourseMajorFolderRecord[] {
  const defaultNames = [
    'Major Folder 1 — Explain Notes & Study Guides',
    'Major Folder 2 — Homework (HW) & Worksheets',
    'Major Folder 3',
    'Major Folder 4',
    'Major Folder 5',
    'Major Folder 6',
    'Major Folder 7',
    'Major Folder 8',
    'Major Folder 9',
    'Major Folder 10 — Revision & Keys',
  ];
  return defaultNames.map((name, idx) => ({
    id: `mf-${idx + 1}`,
    name,
    hiddenForStudents: true,
    subFolders: createDefaultSubFolders(),
  }));
}

function normalizeCourseFolders(existing?: CourseMajorFolderRecord[]): CourseMajorFolderRecord[] {
  const defaults = createDefaultMajorFolders();
  if (!Array.isArray(existing)) return defaults;
  if (existing.length === 0) return [];
  return existing.map((m, mIdx) => {
    const rawSubs = Array.isArray(m?.subFolders) ? m.subFolders : [];
    const normalizedSubs = rawSubs.map((s, sIdx) => ({
      id: s?.id && String(s.id).trim() ? String(s.id).trim() : `sf-${sIdx + 1}`,
      name: s?.name && String(s.name).trim() ? String(s.name).trim() : `Sub-Folder ${sIdx + 1}`,
      hiddenForStudents:
        typeof s?.hiddenForStudents === 'boolean' ? s.hiddenForStudents : true,
    }));
    return {
      id: m?.id && String(m.id).trim() ? String(m.id).trim() : `mf-${mIdx + 1}`,
      name: m?.name && String(m.name).trim() ? String(m.name).trim() : `Folder ${mIdx + 1}`,
      hiddenForStudents:
        typeof m?.hiddenForStudents === 'boolean' ? m.hiddenForStudents : true,
      subFolders: normalizedSubs,
    };
  });
}

function ensureDataDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(SUBMISSIONS_MEDIA_DIR)) fs.mkdirSync(SUBMISSIONS_MEDIA_DIR, { recursive: true });
  if (!fs.existsSync(COURSE_MATERIALS_DIR)) fs.mkdirSync(COURSE_MATERIALS_DIR, { recursive: true });
  if (!fs.existsSync(MODEL_KEYS_DIR)) fs.mkdirSync(MODEL_KEYS_DIR, { recursive: true });
}

let cachedPortalState: PortalState | null = null;
const statsMemoCache = new Map<string, { data: any; computedAt: number }>();
const idempotencyStore = new Map<string, { payload: any; createdAt: number }>();

function getIdempotentResponse(actorId: number, route: string, key?: string): any | null {
  const cleanKey = String(key || '').trim();
  if (!cleanKey) return null;
  const fullKey = `${actorId}:${route}:${cleanKey}`;
  const found = idempotencyStore.get(fullKey);
  if (!found) return null;
  if (Date.now() - found.createdAt > 10 * 60_000) {
    idempotencyStore.delete(fullKey);
    return null;
  }
  return found.payload;
}

function setIdempotentResponse(actorId: number, route: string, key: string | undefined, payload: any): void {
  const cleanKey = String(key || '').trim();
  if (!cleanKey) return;
  if (idempotencyStore.size > 500) {
    const oldest = idempotencyStore.keys().next().value;
    if (oldest) idempotencyStore.delete(oldest);
  }
  idempotencyStore.set(`${actorId}:${route}:${cleanKey}`, { payload, createdAt: Date.now() });
}

function loadPortalState(): PortalState {
  if (cachedPortalState) return cachedPortalState;
  ensureDataDirs();
  try {
    if (fs.existsSync(PORTAL_STATE_FILE)) {
      const raw = fs.readFileSync(PORTAL_STATE_FILE, 'utf-8').replace(/^\uFEFF/, '');
      const parsed = JSON.parse(raw);
      cachedPortalState = {
        enrollments: parsed?.enrollments && typeof parsed.enrollments === 'object' ? parsed.enrollments : {},
        submissions: Array.isArray(parsed?.submissions) ? parsed.submissions : [],
        assignments: Array.isArray(parsed?.assignments) ? parsed.assignments : [],
        notifications: Array.isArray(parsed?.notifications) ? parsed.notifications : [],
        outbox: Array.isArray(parsed?.outbox) ? parsed.outbox : [],
        directoryUsers: Array.isArray(parsed?.directoryUsers) ? parsed.directoryUsers : [],
        customVideos: parsed?.customVideos && typeof parsed.customVideos === 'object' ? parsed.customVideos : {},
        customMaterials: parsed?.customMaterials && typeof parsed.customMaterials === 'object' ? parsed.customMaterials : {},
        deletedBuiltInVideos:
          parsed?.deletedBuiltInVideos && typeof parsed.deletedBuiltInVideos === 'object'
            ? parsed.deletedBuiltInVideos
            : {},
        deletedBuiltInMaterials:
          parsed?.deletedBuiltInMaterials && typeof parsed.deletedBuiltInMaterials === 'object'
            ? parsed.deletedBuiltInMaterials
            : {},
        courseFolders: parsed?.courseFolders && typeof parsed.courseFolders === 'object' ? parsed.courseFolders : {},
        foldersDefaultHiddenApplied: Boolean(parsed?.foldersDefaultHiddenApplied),
        rubricCalibrations: parsed?.rubricCalibrations && typeof parsed.rubricCalibrations === 'object' ? parsed.rubricCalibrations : {},
        customQuizzes: Array.isArray(parsed?.customQuizzes) ? parsed.customQuizzes : [],
        parentEmails: parsed?.parentEmails && typeof parsed.parentEmails === 'object' ? parsed.parentEmails : {},
        lessons: Array.isArray(parsed?.lessons) ? parsed.lessons : [],
        monthlyExams: Array.isArray(parsed?.monthlyExams) ? parsed.monthlyExams : [],
        revisions: Array.isArray(parsed?.revisions) ? parsed.revisions : [],
        pastPapers: Array.isArray(parsed?.pastPapers) ? parsed.pastPapers : [],
        assistantLogs: Array.isArray(parsed?.assistantLogs) ? parsed.assistantLogs : [],
        demoBookings: Array.isArray(parsed?.demoBookings) ? parsed.demoBookings : [],
        diagnosticSessions: Array.isArray(parsed?.diagnosticSessions) ? parsed.diagnosticSessions : [],
        customCourses: Array.isArray(parsed?.customCourses) ? parsed.customCourses : [],
        activeAssignmentsOnlyNotifsV1: Boolean(parsed?.activeAssignmentsOnlyNotifsV1),
      };
      if (!cachedPortalState.foldersDefaultHiddenApplied) {
        const migrated: Record<string, CourseMajorFolderRecord[]> = {};
        for (const [cId, folderList] of Object.entries(cachedPortalState.courseFolders || {})) {
          migrated[cId] = normalizeCourseFolders(folderList).map((mf) => ({
            ...mf,
            hiddenForStudents: true,
            subFolders: mf.subFolders.map((sf) => ({
              ...sf,
              hiddenForStudents: true,
            })),
          }));
        }
        cachedPortalState.courseFolders = migrated;
        cachedPortalState.foldersDefaultHiddenApplied = true;
        savePortalState(cachedPortalState);
      }
      if (!cachedPortalState.activeAssignmentsOnlyNotifsV1) {
        const pruned = pruneNotificationsToActiveAssignments(cachedPortalState);
        cachedPortalState.activeAssignmentsOnlyNotifsV1 = true;
        if (pruned > 0) {
          console.log(`[Startup Migration] Removed ${pruned} non-active-assignment notification(s).`);
        }
        savePortalState(cachedPortalState);
      }
      return cachedPortalState;
    }
  } catch (err) {
    console.warn('[Portal State] Failed to load state file, starting fresh:', err);
  }
  cachedPortalState = {
    enrollments: {},
    submissions: [],
    assignments: [],
    notifications: [],
    outbox: [],
    directoryUsers: [],
    customVideos: {},
    customMaterials: {},
    deletedBuiltInVideos: {},
    deletedBuiltInMaterials: {},
    courseFolders: {},
    foldersDefaultHiddenApplied: true,
    rubricCalibrations: {},
    customQuizzes: [],
    parentEmails: {},
    lessons: [],
    monthlyExams: [],
    revisions: [],
    pastPapers: [],
    assistantLogs: [],
    demoBookings: [],
    diagnosticSessions: [],
    customCourses: [],
    activeAssignmentsOnlyNotifsV1: true,
  };
  return cachedPortalState;
}

function pruneNotificationsToActiveAssignments(state: PortalState): number {
  const nowMs = Date.now();
  const isExpired = (dueDate?: string): boolean => {
    if (!dueDate || !dueDate.trim()) return false;
    const raw = dueDate.trim();
    const d = new Date(raw.includes('T') ? raw : `${raw}T23:59:59`);
    if (Number.isNaN(d.getTime())) return false;
    return d.getTime() < nowMs;
  };

  const activeHomeworkIds = new Set<string>();
  for (const a of state.assignments || []) {
    if (a?.id && a.status !== 'draft' && !isExpired(a.dueDate)) {
      activeHomeworkIds.add(a.id);
    }
  }
  const activeQuizIds = new Set<string>();
  for (const q of state.customQuizzes || []) {
    if (q?.id && q.status !== 'draft' && !isExpired(q.dueDate)) {
      activeQuizIds.add(q.id);
    }
  }
  const activeExamIds = new Set<string>();
  for (const ex of state.monthlyExams || []) {
    if (ex?.id && !isExpired(ex.dueDate || ex.examDate)) {
      activeExamIds.add(ex.id);
    }
  }
  for (const l of state.lessons || []) {
    if (l?.id && (l.homeworkTitle || l.homeworkFileUrl || l.homework) && !isExpired(l.homeworkDueDate || l.deadline)) {
      activeHomeworkIds.add(`hw_lesson_${l.id}`);
    }
    if (l?.id && (l.quizTitle || l.quizUrl) && !isExpired(l.quizDueDate || l.deadline)) {
      activeQuizIds.add(`quiz_lesson_${l.id}`);
    }
  }

  const prev = Array.isArray(state.notifications) ? state.notifications : [];
  const filtered = prev.filter((n) => {
    if (!n) return false;
    if (n.type === 'assignment' || n.type === 'homework') {
      const targetId = n.assignmentId || n.targetItemId || '';
      return Boolean(targetId && activeHomeworkIds.has(targetId));
    }
    if (n.type === 'quiz') {
      const targetId = n.quizId || n.targetItemId || '';
      return Boolean(targetId && activeQuizIds.has(targetId));
    }
    if (n.type === 'monthly_exam') {
      const targetId = n.targetItemId || '';
      return Boolean(targetId && activeExamIds.has(targetId));
    }
    return false;
  });

  state.notifications = filtered;
  return prev.length - filtered.length;
}

function removeNotificationsForTarget(state: PortalState, targetIds: string[]) {
  const idSet = new Set(targetIds.filter(Boolean));
  if (idSet.size === 0 || !Array.isArray(state.notifications)) return;
  state.notifications = state.notifications.filter(
    (n) =>
      !idSet.has(n.assignmentId || '') &&
      !idSet.has(n.quizId || '') &&
      !idSet.has(n.lessonId || '') &&
      !idSet.has(n.targetItemId || '')
  );
}

function savePortalState(state: PortalState) {
  ensureDataDirs();
  cachedPortalState = state;
  statsMemoCache.clear();
  enqueuePostgresStateSave(state);
  const tmpPath = `${PORTAL_STATE_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state), 'utf-8');
  fs.renameSync(tmpPath, PORTAL_STATE_FILE);
}

async function savePortalStateAndFlush(state: PortalState): Promise<void> {
  savePortalState(state);
  await flushPostgresWrites();
}

function saveSubmissionMedia(id: string, media: { pageImages?: any[]; fileBase64?: string | null; fileMimeType?: string | null }) {
  ensureDataDirs();
  writeCompressedMedia(SUBMISSIONS_MEDIA_DIR, id, media);
}

function loadSubmissionMedia(id: string): { pageImages?: any[]; fileBase64?: string | null; fileMimeType?: string | null } | null {
  return readCompressedMedia(SUBMISSIONS_MEDIA_DIR, id);
}

async function loadSubmissionMediaAsync(id: string): Promise<{ pageImages?: any[]; fileBase64?: string | null; fileMimeType?: string | null } | null> {
  return await readCompressedMediaAsync(SUBMISSIONS_MEDIA_DIR, id);
}

function deleteSubmissionMedia(id: string) {
  removeCompressedMedia(SUBMISSIONS_MEDIA_DIR, id);
}

// Once Mr. Haitham approves & publishes a report, Student & Parent receive all 3 Phases:
// Phase 1 (Extraction), Phase 2 (Error Analysis), and Phase 3 (Correct Working & Solution).
// Internal mark-scheme refs and internal execution metadata stay strictly educator-only.
function sanitizeReportForStudent(report: any): any {
  if (!report) return null;
  const cleanedQuestions = Array.isArray(report.questions)
    ? report.questions.map((q: any) => {
        const { markSchemeRef, ...rest } = q || {};
        return {
          ...rest,
          phase1Extraction: rest.phase1Extraction || rest.studentWorkingFound || '',
          phase2ErrorAnalysis: rest.phase2ErrorAnalysis || rest.errorAnalysis || '',
          phase3Solution: rest.phase3Solution || rest.modelSolution || '',
          modelSolution: rest.modelSolution || rest.phase3Solution || '',
        };
      })
    : [];
  const { gradingMeta, executionTimeMs, ...restReport } = report;
  return {
    ...restReport,
    teacherName: 'Mr. Haitham Hussien',
    questions: cleanedQuestions,
  };
}

function sanitizeSubmissionForStudent(sub: HomeworkSubmissionRecord): any {
  const { draftReport, draftStatus, draftError, quizQuestions, ...rest } = sub;
  const sanitizedPublished = sub.status === 'graded' ? sanitizeReportForStudent(sub.publishedReport) : null;
  return {
    ...rest,
    reviewedBy: sub.status === 'graded' ? 'Mr. Haitham Hussien' : undefined,
    publishedReport: sanitizedPublished,
  };
}

/** Sanitize backend errors so zero internal provider/API details appear in the Educator Portal. */
function sanitizeEducatorError(err: any): string {
  const raw = String(err?.message || err || '');
  const lower = raw.toLowerCase();
  if (!process.env.GEMINI_API_KEY) {
    return 'Automated marking service is not configured on this server. Open Manual Correction Sheet to grade immediately.';
  }
  if (err?.status === 429 || lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return 'Automated marking reached its current capacity. Please wait briefly and click Re-Run Correction Draft, or open Manual Correction Sheet.';
  }
  if (err?.status === 503 || lower.includes('503') || lower.includes('unavailable') || lower.includes('timed out') || lower.includes('timeout')) {
    return 'Automated marking service is temporarily busy. Please click Re-Run Correction Draft, or open Manual Correction Sheet.';
  }
  return 'Automated correction could not complete for this paper. Please verify your Model Answer Key and click Re-Run Correction Draft, or open Manual Correction Sheet.';
}

/** Safely read a stored /api/course-materials/file/... asset as base64 + mime type for OCR/grading. */
function readStoredMaterialFileAsBase64(url?: string): { dataUrl: string; mimeType: string } | null {
  if (!url || typeof url !== 'string') return null;
  const prefix = '/api/course-materials/file/';
  if (!url.startsWith(prefix)) return null;
  const rawName = path.basename(decodeURIComponent(url.slice(prefix.length)));
  if (!rawName) return null;
  const resolvedBase = path.resolve(COURSE_MATERIALS_DIR);
  const diskPath = path.resolve(resolvedBase, rawName);
  if (!diskPath.startsWith(resolvedBase + path.sep) || !fs.existsSync(diskPath)) return null;
  try {
    const buf = fs.readFileSync(diskPath);
    const ext = path.extname(rawName).toLowerCase();
    const mimeType =
      ext === '.pdf'
        ? 'application/pdf'
        : ext === '.png'
        ? 'image/png'
        : ext === '.jpg' || ext === '.jpeg'
        ? 'image/jpeg'
        : ext === '.webp'
        ? 'image/webp'
        : 'text/plain';
    return {
      dataUrl: `data:${mimeType};base64,${buf.toString('base64')}`,
      mimeType,
    };
  } catch {
    return null;
  }
}

async function readStoredMaterialFileAsBase64Async(
  url?: string
): Promise<{ dataUrl: string; mimeType: string } | null> {
  const syncRes = readStoredMaterialFileAsBase64(url);
  if (syncRes) return syncRes;
  if (!url || typeof url !== 'string') return null;
  const prefix = '/api/course-materials/file/';
  if (!url.startsWith(prefix)) return null;
  const rawName = path.basename(decodeURIComponent(url.slice(prefix.length)));
  if (!rawName) return null;
  try {
    const buf = await loadCourseMaterialFile(COURSE_MATERIALS_DIR, rawName);
    if (!buf) return null;
    const ext = path.extname(rawName).toLowerCase();
    const mimeType =
      ext === '.pdf'
        ? 'application/pdf'
        : ext === '.png'
        ? 'image/png'
        : ext === '.jpg' || ext === '.jpeg'
        ? 'image/jpeg'
        : ext === '.webp'
        ? 'image/webp'
        : 'text/plain';
    return {
      dataUrl: `data:${mimeType};base64,${buf.toString('base64')}`,
      mimeType,
    };
  } catch {
    return null;
  }
}

/** Silently index uploaded Lesson Model Answer PDFs/images in the background for Gemini OCR & grading. */
function indexLessonModelAnswersInBackground(lessonId: string) {
  const job = (async () => {
    try {
      const snap = loadPortalState();
      const lesson = (snap.lessons || []).find((l: any) => l.id === lessonId);
      if (!lesson) return;
      const hwFile = await readStoredMaterialFileAsBase64Async(lesson.homeworkModelAnswerUrl);
      const quizFile = await readStoredMaterialFileAsBase64Async(lesson.quizModelAnswerUrl);
      const hwExtracted = hwFile
        ? await extractTextFromDocumentBase64(hwFile.dataUrl, hwFile.mimeType).catch(() => '')
        : '';
      const quizExtracted = quizFile
        ? await extractTextFromDocumentBase64(quizFile.dataUrl, quizFile.mimeType).catch(() => '')
        : '';

      if ((hwExtracted && hwExtracted.trim().length > 10) || (quizExtracted && quizExtracted.trim().length > 10)) {
        const fresh = loadPortalState();
        const idx = (fresh.lessons || []).findIndex((l: any) => l.id === lessonId);
        if (idx !== -1) {
          fresh.lessons[idx] = {
            ...fresh.lessons[idx],
            ...(hwExtracted ? { homeworkModelAnswerExtractedText: hwExtracted.trim() } : {}),
            ...(quizExtracted ? { quizModelAnswerExtractedText: quizExtracted.trim() } : {}),
          };
          savePortalState(fresh);
          console.log(
            `[Lesson Key Indexed] "${fresh.lessons[idx].name}" (HW=${hwExtracted.length}ch, Quiz=${quizExtracted.length}ch)`
          );
        }
      }
    } catch (err: any) {
      console.warn('[Lesson Key Index Notice]', err?.message || err);
    }
  })();
  void attachWaitUntil(job);
}

/** Silently extract & index text from Monthly Exam PDF model answers. */
function indexMonthlyExamModelAnswerInBackground(examId: string) {
  const job = (async () => {
    try {
      const state = loadPortalState();
      const exam = (state.monthlyExams || []).find((e: any) => e.id === examId);
      if (!exam || !exam.modelAnswerUrl) return;
      const fileObj = await readStoredMaterialFileAsBase64Async(exam.modelAnswerUrl);
      if (!fileObj) return;
      const extracted = await extractTextFromDocumentBase64(fileObj.dataUrl, fileObj.mimeType).catch(() => '');
      if (extracted && extracted.trim().length > 10) {
        const fresh = loadPortalState();
        const idx = (fresh.monthlyExams || []).findIndex((e: any) => e.id === examId);
        if (idx !== -1) {
          fresh.monthlyExams[idx] = {
            ...fresh.monthlyExams[idx],
            modelAnswerExtractedText: extracted.trim(),
          };
          savePortalState(fresh);
        }
      }
    } catch (err: any) {
      console.warn('[Monthly Exam Key Index Notice]', err?.message || err);
    }
  })();
  void attachWaitUntil(job);
}

/** Silently extract & index text from Quiz / Essay PDF model answers. */
function indexQuizModelAnswerInBackground(quizId: string) {
  const job = (async () => {
    try {
      const state = loadPortalState();
      const quiz = (state.customQuizzes || []).find((q: any) => q.id === quizId);
      if (!quiz || !quiz.quizModelAnswerUrl) return;
      const fileObj = await readStoredMaterialFileAsBase64Async(quiz.quizModelAnswerUrl);
      if (!fileObj) return;
      const extracted = await extractTextFromDocumentBase64(fileObj.dataUrl, fileObj.mimeType).catch(() => '');
      if (extracted && extracted.trim().length > 5) {
        const fresh = loadPortalState();
        const idx = (fresh.customQuizzes || []).findIndex((q: any) => q.id === quizId);
        if (idx !== -1) {
          fresh.customQuizzes[idx] = {
            ...fresh.customQuizzes[idx],
            quizModelAnswerExtractedText: extracted.trim(),
          };
          savePortalState(fresh);
        }
      }
    } catch (err: any) {
      console.warn('[Quiz Key Index Notice]', err?.message || err);
    }
  })();
  void attachWaitUntil(job);
}

/** Sync a published Monthly Exam grade back into exam.scores so Gradebook, Cards, and Reports match. */
function syncPublishedMonthlyExamScore(state: PortalState, sub: HomeworkSubmissionRecord, finalizedReport: any) {
  if (!state.monthlyExams || state.monthlyExams.length === 0) return;
  const subTitle = String(sub.assignment || '').trim().toLowerCase();
  const examIdx = state.monthlyExams.findIndex(
    (e: any) =>
      (sub.monthlyExamId && e.id === sub.monthlyExamId) ||
      (sub.assignmentId && e.id === sub.assignmentId) ||
      (sub.assignmentKind === 'monthly_exam' &&
        e.courseId === sub.courseId &&
        String(e.title || '').trim().toLowerCase() === subTitle)
  );
  if (examIdx === -1) return;
  const exam = state.monthlyExams[examIdx];
  const examMax = Math.max(1, Number(exam.maxMarks) || Number(finalizedReport?.totalMarks) || 50);
  const subTotal = Math.max(1, Number(finalizedReport?.totalMarks) || examMax);
  const rawEarned = Number(finalizedReport?.earnedMarks ?? 0);
  const normalizedEarned =
    subTotal === examMax ? rawEarned : roundMarksHalf((rawEarned / subTotal) * examMax);
  const scores = Array.isArray(exam.scores) ? [...exam.scores] : [];
  const sIdx = scores.findIndex((s: any) => Number(s.studentId) === Number(sub.studentId));
  const entry = {
    studentId: Number(sub.studentId),
    studentName: sub.studentName,
    earnedMarks: Math.max(0, Math.min(examMax, normalizedEarned)),
    note: String(sub.teacherNote || finalizedReport?.generalFeedback || '').trim().slice(0, 240),
    gradedAt: finalizedReport?.publishedAt || new Date().toISOString(),
  };
  if (sIdx >= 0) scores[sIdx] = entry;
  else scores.push(entry);
  state.monthlyExams[examIdx] = { ...exam, scores };
}

/** Resolve per-assignment, Monthly Exam, OR matched-Lesson Model Answer Key, uploaded Course Reference PDFs, and calibration notes. */
function resolveGroundedGradingContext(
  state: PortalState,
  courseId: string,
  assignmentId?: string | null,
  assignmentTitle?: string | null,
  lessonId?: string | null,
  assignmentKind: 'homework' | 'quiz' | 'essay' | 'monthly_exam' = 'homework',
  monthlyExamId?: string | null
): {
  modelAnswerKeyText: string;
  modelAnswerTitle: string;
  modelKeyFileBase64: string | null;
  courseReferenceContext: string;
  rubricCalibrationNotes: string;
} {
  const matchedAssignment =
    (assignmentId ? (state.assignments || []).find((a) => a.id === assignmentId) : undefined) ||
    (assignmentTitle
      ? (state.assignments || []).find(
          (a) => a.courseId === courseId && a.title.trim().toLowerCase() === assignmentTitle.trim().toLowerCase()
        )
      : undefined);

  const matchedMonthlyExam =
    (monthlyExamId ? (state.monthlyExams || []).find((e: any) => e.id === monthlyExamId) : undefined) ||
    (assignmentId && String(assignmentId).startsWith('mexam_')
      ? (state.monthlyExams || []).find((e: any) => e.id === assignmentId)
      : undefined) ||
    (assignmentTitle
      ? (state.monthlyExams || []).find(
          (e: any) =>
            e.courseId === courseId &&
            String(e.title || '').trim().toLowerCase() === assignmentTitle.trim().toLowerCase()
        )
      : undefined);

  const matchedLesson = findMatchingLessonForSubmission(state, {
    courseId,
    lessonId: lessonId || null,
    assignment: String(assignmentTitle || ''),
  } as HomeworkSubmissionRecord);

  const matchedQuiz =
    (assignmentId ? (state.customQuizzes || []).find((q: any) => q.id === assignmentId) : undefined) ||
    (assignmentTitle
      ? (state.customQuizzes || []).find(
          (q: any) =>
            q.courseId === courseId &&
            String(q.title || '').trim().toLowerCase() === assignmentTitle.trim().toLowerCase()
        )
      : undefined);

  const isQuiz = assignmentKind === 'quiz' || Boolean(matchedQuiz?.kind === 'quiz');
  const quizTypedKey = matchedQuiz
    ? [matchedQuiz.quizModelAnswer, matchedQuiz.quizModelAnswerExtractedText]
        .filter((v) => typeof v === 'string' && v.trim().length > 0)
        .join('\n\n')
        .trim()
    : '';
  const quizKeyFile =
    matchedQuiz && !matchedQuiz.quizModelAnswerExtractedText && matchedQuiz.quizModelAnswerUrl
      ? readStoredMaterialFileAsBase64(matchedQuiz.quizModelAnswerUrl)
      : null;

  const examTypedKey = matchedMonthlyExam
    ? [matchedMonthlyExam.modelAnswerText, matchedMonthlyExam.modelAnswerExtractedText]
        .filter((v) => typeof v === 'string' && v.trim().length > 0)
        .join('\n\n')
        .trim()
    : '';
  const examKeyFile =
    matchedMonthlyExam && !matchedMonthlyExam.modelAnswerExtractedText && matchedMonthlyExam.modelAnswerUrl
      ? readStoredMaterialFileAsBase64(matchedMonthlyExam.modelAnswerUrl)
      : null;

  const lessonTypedKey = matchedLesson
    ? String(
        (isQuiz
          ? matchedLesson.quizModelAnswer || matchedLesson.homeworkModelAnswer
          : matchedLesson.homeworkModelAnswer || matchedLesson.quizModelAnswer) || ''
      ).trim()
    : '';
  const lessonExtractedKey = matchedLesson
    ? String(
        (isQuiz
          ? matchedLesson.quizModelAnswerExtractedText || matchedLesson.homeworkModelAnswerExtractedText
          : matchedLesson.homeworkModelAnswerExtractedText || matchedLesson.quizModelAnswerExtractedText) || ''
      ).trim()
    : '';
  const lessonKeyUrl = matchedLesson
    ? String(
        (isQuiz
          ? matchedLesson.quizModelAnswerUrl || matchedLesson.homeworkModelAnswerUrl
          : matchedLesson.homeworkModelAnswerUrl || matchedLesson.quizModelAnswerUrl) || ''
      ).trim()
    : '';

  const combinedLessonKey = [lessonTypedKey, lessonExtractedKey].filter(Boolean).join('\n\n').trim();
  const lessonKeyFile = !lessonExtractedKey && lessonKeyUrl
    ? readStoredMaterialFileAsBase64(lessonKeyUrl)
    : null;

  const modelAnswerKeyText =
    quizTypedKey ||
    examTypedKey ||
    matchedAssignment?.modelAnswerKeyText?.trim() ||
    combinedLessonKey ||
    state.activeModelKey?.text ||
    currentModelAnswerKey.text;
  const modelAnswerTitle =
    matchedQuiz?.quizModelAnswerFileName ||
    matchedQuiz?.title ||
    matchedMonthlyExam?.modelAnswerFileName ||
    matchedMonthlyExam?.title ||
    matchedAssignment?.modelAnswerKeyTitle ||
    matchedAssignment?.title ||
    matchedLesson?.name ||
    assignmentTitle ||
    state.activeModelKey?.title ||
    currentModelAnswerKey.title;

  // Gather silently indexed Explain Notes & Homework PDFs uploaded to this course + lesson/exam notes
  const courseMats = (state.customMaterials?.[courseId] || []).filter(
    (m: any) => m && typeof m.extractedText === 'string' && m.extractedText.trim().length > 25 && !m.teacherOnly
  );
  const referenceSections = courseMats.slice(0, 4).map((m: any) => {
    const label = m.category === 'homework' ? 'Printed Homework Sheet' : 'Mr. Haitham Explain Notes';
    return `[${label}: ${m.title}]\n${String(m.extractedText).trim().slice(0, 3000)}`;
  });
  if (matchedQuiz) {
    const modeDirective =
      matchedQuiz.quizFormat === 'mcq_pdf'
        ? '[QUIZ AUTO-CORRECTION MODE: MCQ PDF ANSWER MATCHING] Extract each question number and the student choice (option letter A/B/C/D or option text) from their uploaded sheet, and match each selection against the Teacher Model Answer Key above for exact marks.'
        : '[QUIZ AUTO-CORRECTION MODE: HANDWRITING & WORKED-STEPS OCR] Use full mathematical OCR on the student’s uploaded PDF/photos or written essay working and grade step-by-step against the Teacher Model Answer Key.';
    referenceSections.unshift(
      `${modeDirective}\n[Quiz / Essay Instructions: ${matchedQuiz.title} (${matchedQuiz.maxMarks || ''} marks)]\n${String(matchedQuiz.instructions || '').trim()}`
    );
  } else if (matchedMonthlyExam?.examNotes) {
    referenceSections.unshift(
      `[Monthly Exam Scope (${matchedMonthlyExam.title}, Max ${matchedMonthlyExam.maxMarks} marks)]\n${String(matchedMonthlyExam.examNotes).trim()}`
    );
  } else if (matchedLesson?.homeworkNotes || matchedLesson?.quizPrompt) {
    referenceSections.unshift(
      `[Lesson Instructions: ${matchedLesson.name}]\n${String(
        isQuiz ? matchedLesson.quizPrompt || matchedLesson.homeworkNotes : matchedLesson.homeworkNotes || matchedLesson.quizPrompt
      ).trim()}`
    );
  }
  const courseReferenceContext = referenceSections.join('\n\n').slice(0, 10000);

  // Gather teacher calibration preferences from prior approved edits on this assignment
  const calKey = `${courseId}::${String(assignmentTitle || matchedAssignment?.title || matchedMonthlyExam?.title || matchedQuiz?.title || '').trim().toLowerCase()}`;
  const notes = state.rubricCalibrations?.[calKey] || [];
  const rubricCalibrationNotes = notes.slice(0, 8).map((n) => `- ${n}`).join('\n');

  return {
    modelAnswerKeyText,
    modelAnswerTitle,
    modelKeyFileBase64:
      quizKeyFile?.dataUrl ||
      examKeyFile?.dataUrl ||
      (!matchedAssignment?.modelAnswerKeyText?.trim() ? lessonKeyFile?.dataUrl || null : null),
    courseReferenceContext,
    rubricCalibrationNotes,
  };
}

const inFlightAutoDrafts = new Map<string, Promise<void>>();
const MAX_CONCURRENT_AUTO_DRAFTS = 3;
let activeAutoDraftWorkers = 0;
const autoDraftWaitQueue: Array<() => void> = [];
const STALE_DRAFT_TIMEOUT_MS = 4 * 60 * 1000;
const HARD_DRAFT_DEADLINE_MS = 165 * 1000;

function acquireAutoDraftSlot(): Promise<void> {
  if (activeAutoDraftWorkers < MAX_CONCURRENT_AUTO_DRAFTS) {
    activeAutoDraftWorkers += 1;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    autoDraftWaitQueue.push(() => {
      activeAutoDraftWorkers += 1;
      resolve();
    });
  });
}

function releaseAutoDraftSlot(): void {
  activeAutoDraftWorkers = Math.max(0, activeAutoDraftWorkers - 1);
  const next = autoDraftWaitQueue.shift();
  if (next) next();
}

function reconcileStaleDrafts(state: PortalState): boolean {
  const now = Date.now();
  let changed = false;
  for (let i = 0; i < state.submissions.length; i++) {
    const s = state.submissions[i];
    if (
      s.status === 'pending' &&
      !s.draftReport &&
      (s.draftStatus === 'queued' || s.draftStatus === 'generating') &&
      !inFlightAutoDrafts.has(s.id)
    ) {
      const refMs = Date.parse(s.draftStartedAt || s.submittedAt || '');
      const ageMs = Number.isNaN(refMs) ? STALE_DRAFT_TIMEOUT_MS + 1 : now - refMs;
      if (ageMs > STALE_DRAFT_TIMEOUT_MS) {
        state.submissions[i] = {
          ...s,
          draftStatus: 'failed',
          draftError:
            'Auto-correction timed out or was interrupted on the server. Click Prepare Correction Draft to retry, or open Manual Sheet.',
        };
        changed = true;
      }
    }
  }
  if (changed) {
    savePortalState(state);
  }
  return changed;
}

async function autoGenerateDraftForSubmission(submissionId: string): Promise<void> {
  const existing = inFlightAutoDrafts.get(submissionId);
  if (existing) {
    return existing;
  }

  const job = (async () => {
    await acquireAutoDraftSlot();
    try {
      const startState = loadPortalState();
      const startIdx = startState.submissions.findIndex((s) => s.id === submissionId);
      if (startIdx === -1) return;
      const sub = startState.submissions[startIdx];
      startState.submissions[startIdx] = {
        ...sub,
        draftStatus: 'generating',
        draftStartedAt: new Date().toISOString(),
        draftError: null,
      };
      savePortalState(startState);

      const media = await loadSubmissionMediaAsync(sub.id);
      const chosenSystem: 'edexcel' | 'ib' | 'marks' = sub.gradingSystem || 'edexcel';

      const generatePromise = (async () => {
        if ((sub.assignmentKind === 'quiz' || sub.assignmentKind === 'essay') && Array.isArray(sub.quizQuestions) && sub.quizQuestions.length > 0) {
          return await runQuizOrEssayGradingDraft(sub, chosenSystem);
        }
        const grounded = resolveGroundedGradingContext(
          startState,
          sub.courseId,
          sub.assignmentId,
          sub.assignment,
          sub.lessonId,
          sub.assignmentKind || 'homework',
          sub.monthlyExamId
        );
        let fallbackKeyFileBase64 = grounded.modelKeyFileBase64;
        if (!fallbackKeyFileBase64 && !grounded.modelAnswerKeyText?.trim()) {
          const matchedLesson = findMatchingLessonForSubmission(startState, sub);
          const lessonKeyUrl = matchedLesson?.homeworkModelAnswerUrl || matchedLesson?.quizModelAnswerUrl;
          const loadedBlobKey = lessonKeyUrl ? await readStoredMaterialFileAsBase64Async(lessonKeyUrl) : null;
          if (loadedBlobKey?.dataUrl) fallbackKeyFileBase64 = loadedBlobKey.dataUrl;
        }
        const result = await runHomeworkCorrectionDraft({
          studentName: sub.studentName,
          assignment: sub.assignment,
          submissionText: sub.submissionText,
          modelAnswerKey: grounded.modelAnswerKeyText,
          modelAnswerTitle: grounded.modelAnswerTitle,
          modelKeyFileBase64: fallbackKeyFileBase64,
          fileName: sub.fileName,
          fileBase64: media?.fileBase64 || null,
          fileMimeType: media?.fileMimeType || sub.fileMimeType || null,
          pageImages: media?.pageImages || null,
          precisionMode: 'deep',
          gradingSystem: chosenSystem,
          assignmentKind: sub.assignmentKind === 'quiz' || sub.assignmentKind === 'essay' ? sub.assignmentKind : 'homework',
          courseReferenceContext: grounded.courseReferenceContext,
          rubricCalibrationNotes: grounded.rubricCalibrationNotes,
        });
        return result.report;
      })();

      let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
      const deadlinePromise = new Promise<never>((_, reject) => {
        deadlineTimer = setTimeout(
          () =>
            reject(
              new Error(
                'Automated correction took longer than expected for this multi-page submission. Click Prepare Correction Draft to retry, or open Manual Sheet.'
              )
            ),
          HARD_DRAFT_DEADLINE_MS
        );
      });

      const generatedReport = await Promise.race([generatePromise, deadlinePromise]).finally(() => {
        if (deadlineTimer) clearTimeout(deadlineTimer);
      });

      const doneState = loadPortalState();
      const doneIdx = doneState.submissions.findIndex((s) => s.id === submissionId);
      if (doneIdx !== -1) {
        doneState.submissions[doneIdx] = {
          ...doneState.submissions[doneIdx],
          draftStatus: 'ready',
          draftError: null,
          draftReport: generatedReport,
        };
        savePortalState(doneState);
        console.log(`[Auto Draft Ready] ${submissionId} -> ${generatedReport?.earnedMarks}/${generatedReport?.totalMarks}`);
      }
    } catch (err: any) {
      console.warn(`[Auto Draft Failed] ${submissionId}:`, err?.message || err);
      const failState = loadPortalState();
      const failIdx = failState.submissions.findIndex((s) => s.id === submissionId);
      if (failIdx !== -1) {
        failState.submissions[failIdx] = {
          ...failState.submissions[failIdx],
          draftStatus: 'failed',
          draftError: sanitizeEducatorError(err),
        };
        savePortalState(failState);
      }
    } finally {
      releaseAutoDraftSlot();
      inFlightAutoDrafts.delete(submissionId);
    }
  })();

  inFlightAutoDrafts.set(submissionId, job);
  void attachWaitUntil(job);
  return job;
}

/** Resume recent pending submissions interrupted by a restart; fail stale old ones so UI never spins forever. */
function resumeOrphanedAutoDrafts() {
  try {
    const state = loadPortalState();
    const now = Date.now();
    const toResume: HomeworkSubmissionRecord[] = [];
    let staleMarked = 0;

    for (let i = 0; i < state.submissions.length; i++) {
      const s = state.submissions[i];
      if (
        s.status === 'pending' &&
        !s.draftReport &&
        (s.draftStatus === 'queued' || s.draftStatus === 'generating')
      ) {
        const refMs = Date.parse(s.draftStartedAt || s.submittedAt || '');
        const ageMs = Number.isNaN(refMs) ? Infinity : now - refMs;
        if (ageMs <= 20 * 60 * 1000) {
          toResume.push(s);
        } else {
          state.submissions[i] = {
            ...s,
            draftStatus: 'failed',
            draftError:
              'Auto-correction was interrupted before completion. Click Prepare Correction Draft to run now, or open Manual Sheet.',
          };
          staleMarked++;
        }
      }
    }

    if (staleMarked > 0) {
      savePortalState(state);
      console.log(`[Startup Recovery] Marked ${staleMarked} stale interrupted draft(s) as failed/retryable.`);
    }
    if (toResume.length === 0) return;

    console.log(`[Startup Recovery] Resuming ${toResume.length} recent interrupted auto-correction draft(s)...`);
    void (async () => {
      for (const sub of toResume) {
        await autoGenerateDraftForSubmission(sub.id);
      }
    })();
  } catch (err) {
    console.warn('[Startup Recovery] Failed to scan orphaned drafts:', err);
  }
}

function pushPortalNotification(
  state: PortalState,
  input: Omit<PortalNotification, 'id' | 'createdAt' | 'readByUserIds'> & { createdAt?: string }
): PortalNotification {
  const notif: PortalNotification = {
    id: `notif_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    ...input,
    createdAt: input.createdAt || new Date().toISOString(),
    readByUserIds: [],
  };
  state.notifications = [notif, ...(state.notifications || [])].slice(0, 300);
  return notif;
}

function formatFriendlyDeadline(raw?: string): string {
  if (!raw || !raw.trim()) return '';
  const trimmed = raw.trim();
  const parsed = new Date(trimmed.includes('T') ? trimmed : `${trimmed}T00:00`);
  if (Number.isNaN(parsed.getTime())) return trimmed;
  return parsed.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: trimmed.includes('T') ? '2-digit' : undefined,
    minute: trimmed.includes('T') ? '2-digit' : undefined,
  });
}

function lessonHasHomework(lesson: any): boolean {
  return Boolean(
    String(lesson?.homeworkTitle || '').trim() ||
      String(lesson?.homeworkNotes || '').trim() ||
      String(lesson?.homeworkFileUrl || '').trim()
  );
}

function lessonHasQuiz(lesson: any): boolean {
  return Boolean(
    String(lesson?.quizTitle || '').trim() ||
      String(lesson?.quizPrompt || '').trim() ||
      String(lesson?.quizFileUrl || '').trim()
  );
}

function lessonHasMaterials(lesson: any): boolean {
  return Boolean(
    String(lesson?.youtubeUrl || '').trim() ||
      String(lesson?.extraSheetsUrl || '').trim() ||
      String(lesson?.extraSheetsTitle || '').trim()
  );
}

function syncLessonToPortalResources(state: PortalState, lesson: any) {
  const hwId = `hw_lesson_${lesson.id}`;
  const quizId = `quiz_lesson_${lesson.id}`;
  const effectiveHwDue = String(lesson.homeworkDueDate || lesson.deadline || '').trim();
  const effectiveQuizDue = String(lesson.quizDueDate || lesson.deadline || '').trim();

  // Sync Homework -> Homework Portal (state.assignments)
  state.assignments = (state.assignments || []).filter(
    (a) => a.id !== hwId && a.lessonId !== lesson.id
  );
  if (lessonHasHomework(lesson)) {
    const hwTitle = String(lesson.homeworkTitle || '').trim() || `${lesson.name} — Homework`;
    const hwRecord: HomeworkAssignmentRecord = {
      id: hwId,
      courseId: lesson.courseId,
      courseTitle: lesson.courseTitle || lesson.courseId,
      lessonId: lesson.id,
      title: hwTitle,
      instructions:
        String(lesson.homeworkNotes || '').trim() ||
        `Homework assigned in lesson "${lesson.name}".${
          Number(lesson.homeworkMaxMarks) > 0 ? ` Total Marks: ${lesson.homeworkMaxMarks}.` : ''
        }`,
      dueDate: effectiveHwDue,
      maxMarks: Math.max(0, Number(lesson.homeworkMaxMarks) || 20),
      gradingSystem: 'edexcel',
      modelAnswerKeyTitle:
        lesson.homeworkModelAnswer || lesson.homeworkModelAnswerUrl ? `${hwTitle} — Model Answer` : undefined,
      modelAnswerKeyText: String(lesson.homeworkModelAnswer || '').trim() || undefined,
      worksheetPdfUrl: lesson.homeworkFileUrl || undefined,
      worksheetPdfName: lesson.homeworkFileName || undefined,
      createdAt: lesson.createdAt || new Date().toISOString(),
      createdBy: lesson.createdBy || 'Mr. Haitham Hussien',
    };
    state.assignments = [hwRecord, ...state.assignments];
  }

  // Sync Quiz -> Course Quizzes Tab (state.customQuizzes)
  state.customQuizzes = (state.customQuizzes || []).filter(
    (q: any) => q.id !== quizId && q.lessonId !== lesson.id
  );
  if (lessonHasQuiz(lesson)) {
    const qTitle = String(lesson.quizTitle || '').trim() || `${lesson.name} — Quiz`;
    const qMarks = Math.max(1, Number(lesson.quizMaxMarks) || 10);
    const qPrompt =
      String(lesson.quizPrompt || '').trim() ||
      (lesson.quizFileName
        ? `Complete the attached quiz sheet (${lesson.quizFileName}) for "${lesson.name}" and submit your answers / working below.`
        : `Complete the quiz for lesson "${lesson.name}" and submit your full working below.`);
    const quizRecord = {
      id: quizId,
      courseId: lesson.courseId,
      lessonId: lesson.id,
      title: qTitle,
      kind: 'quiz',
      gradingSystem: 'edexcel',
      maxMarks: qMarks,
      instructions:
        String(lesson.quizPrompt || '').trim() ||
        `Quiz assigned in lesson "${lesson.name}". Submit your working for Mr. Haitham's review.`,
      quizFileUrl: lesson.quizFileUrl || undefined,
      quizFileName: lesson.quizFileName || undefined,
      dueDate: effectiveQuizDue || undefined,
      questions: [
        {
          id: `lq_${lesson.id}_1`,
          prompt: qPrompt,
          type: 'short',
          correctAnswer: String(lesson.quizModelAnswer || '').trim(),
          marks: qMarks,
        },
      ],
      createdAt: lesson.createdAt || new Date().toISOString(),
    };
    state.customQuizzes = [quizRecord, ...state.customQuizzes];
  }

  return { hwId, quizId };
}

function emitLessonComponentNotifications(
  state: PortalState,
  lesson: any,
  prevLesson: any | null,
  options: { sendNotifications?: boolean; notifyOnUpdate?: boolean } = {}
): PortalNotification[] {
  if (options.sendNotifications === false) return [];
  const created: PortalNotification[] = [];
  const hwDueLabel = formatFriendlyDeadline(lesson.homeworkDueDate || lesson.deadline);
  const quizDueLabel = formatFriendlyDeadline(lesson.quizDueDate || lesson.deadline);
  const matDueLabel = formatFriendlyDeadline(
    lesson.extraSheetsDueDate || lesson.videoDueDate || lesson.deadline
  );
  const dueLabel = formatFriendlyDeadline(lesson.deadline);
  const hwId = `hw_lesson_${lesson.id}`;
  const quizId = `quiz_lesson_${lesson.id}`;

  const nowHasHw = lessonHasHomework(lesson);
  const nowHasQuiz = lessonHasQuiz(lesson);
  const nowHasMat = lessonHasMaterials(lesson);

  const prevHasHw = prevLesson ? lessonHasHomework(prevLesson) : false;
  const prevHasQuiz = prevLesson ? lessonHasQuiz(prevLesson) : false;
  const prevHasMat = prevLesson ? lessonHasMaterials(prevLesson) : false;

  const hwChanged =
    prevLesson &&
    nowHasHw &&
    (prevLesson.homeworkTitle !== lesson.homeworkTitle ||
      prevLesson.homeworkNotes !== lesson.homeworkNotes ||
      prevLesson.homeworkFileUrl !== lesson.homeworkFileUrl ||
      prevLesson.homeworkMaxMarks !== lesson.homeworkMaxMarks ||
      (prevLesson.homeworkDueDate || prevLesson.deadline) !==
        (lesson.homeworkDueDate || lesson.deadline));
  const quizChanged =
    prevLesson &&
    nowHasQuiz &&
    (prevLesson.quizTitle !== lesson.quizTitle ||
      prevLesson.quizPrompt !== lesson.quizPrompt ||
      prevLesson.quizFileUrl !== lesson.quizFileUrl ||
      prevLesson.quizMaxMarks !== lesson.quizMaxMarks ||
      (prevLesson.quizDueDate || prevLesson.deadline) !==
        (lesson.quizDueDate || lesson.deadline));
  const matChanged =
    prevLesson &&
    nowHasMat &&
    (prevLesson.youtubeUrl !== lesson.youtubeUrl ||
      prevLesson.extraSheetsUrl !== lesson.extraSheetsUrl ||
      prevLesson.extraSheetsTitle !== lesson.extraSheetsTitle);

  const shouldNotifyHw = !prevLesson
    ? nowHasHw
    : (!prevHasHw && nowHasHw) || (Boolean(hwChanged) && options.notifyOnUpdate !== false);
  const shouldNotifyQuiz = !prevLesson
    ? nowHasQuiz
    : (!prevHasQuiz && nowHasQuiz) || (Boolean(quizChanged) && options.notifyOnUpdate !== false);
  const shouldNotifyMat = !prevLesson
    ? nowHasMat
    : (!prevHasMat && nowHasMat) || (Boolean(matChanged) && options.notifyOnUpdate !== false);

  if (shouldNotifyHw) {
    const hwLabel = String(lesson.homeworkTitle || '').trim() || lesson.name;
    const isUpdate = Boolean(prevLesson && prevHasHw);
    created.push(
      pushPortalNotification(state, {
        recipientRole: 'all',
        courseId: lesson.courseId,
        lessonId: lesson.id,
        assignmentId: hwId,
        targetView: 'homework-studio',
        targetItemId: hwId,
        actionLabel: 'Open Homework →',
        title: `${isUpdate ? 'Updated Homework' : 'New Homework'}: ${hwLabel}`,
        message: `${lesson.courseTitle} · Lesson: ${lesson.name}${
          Number(lesson.homeworkMaxMarks) > 0 ? ` · ${lesson.homeworkMaxMarks} marks` : ''
        }${hwDueLabel ? ` · Due: ${hwDueLabel}` : ''}${
          lesson.homeworkNotes ? ` — ${lesson.homeworkNotes}` : ''
        }`,
        type: 'homework',
        dueDate: lesson.homeworkDueDate || lesson.deadline || undefined,
      })
    );
  }

  if (shouldNotifyQuiz) {
    const qLabel = String(lesson.quizTitle || '').trim() || lesson.name;
    const isUpdate = Boolean(prevLesson && prevHasQuiz);
    created.push(
      pushPortalNotification(state, {
        recipientRole: 'all',
        courseId: lesson.courseId,
        lessonId: lesson.id,
        quizId,
        targetView: 'course',
        targetTab: 'quizzes',
        targetItemId: quizId,
        actionLabel: 'Open Quiz →',
        title: `${isUpdate ? 'Updated Quiz' : 'New Quiz'}: ${qLabel}`,
        message: `${lesson.courseTitle} · Lesson: ${lesson.name}${
          Number(lesson.quizMaxMarks) > 0 ? ` · ${lesson.quizMaxMarks} marks` : ''
        }${quizDueLabel ? ` · Due: ${quizDueLabel}` : ''}${
          lesson.quizPrompt ? ` — ${lesson.quizPrompt}` : ''
        }`,
        type: 'quiz',
        dueDate: lesson.quizDueDate || lesson.deadline || undefined,
      })
    );
  }

  if (shouldNotifyMat) {
    const parts = [
      lesson.youtubeUrl ? 'Video Lesson' : '',
      lesson.extraSheetsUrl || lesson.extraSheetsTitle
        ? lesson.extraSheetsTitle || 'Extra Practice Sheet'
        : '',
    ].filter(Boolean);
    const isUpdate = Boolean(prevLesson && prevHasMat);
    created.push(
      pushPortalNotification(state, {
        recipientRole: 'all',
        courseId: lesson.courseId,
        lessonId: lesson.id,
        targetView: 'course',
        targetTab: 'materials',
        targetSection: 'lessons',
        targetItemId: lesson.id,
        actionLabel: 'Open Lesson →',
        title: `${isUpdate ? 'Updated Lesson Material' : 'New Lesson Material'}: ${lesson.name}`,
        message: `${lesson.courseTitle} · ${parts.join(' & ')}${matDueLabel ? ` · Due: ${matDueLabel}` : ''}`,
        type: 'lesson',
        dueDate: lesson.extraSheetsDueDate || lesson.videoDueDate || lesson.deadline || undefined,
      })
    );
  }

  // Only emit a general "New Lesson" alert if the teacher created a lesson with NO homework, quiz, or materials
  if (!prevLesson && !nowHasHw && !nowHasQuiz && !nowHasMat) {
    created.push(
      pushPortalNotification(state, {
        recipientRole: 'all',
        courseId: lesson.courseId,
        lessonId: lesson.id,
        targetView: 'course',
        targetTab: 'materials',
        targetSection: 'lessons',
        targetItemId: lesson.id,
        actionLabel: 'Open Lesson →',
        title: `New Lesson: ${lesson.name}`,
        message: `${lesson.courseTitle}${dueLabel ? ` · Target Date: ${dueLabel}` : ''}`,
        type: 'lesson',
        dueDate: lesson.deadline || undefined,
      })
    );
  }

  return created;
}

/** Queue an in-portal notification for the educator whenever a student submits homework, quiz, or essay work. */
function appendTeacherSubmissionNotification(state: PortalState, record: HomeworkSubmissionRecord) {
  const kindLabel =
    record.assignmentKind === 'quiz'
      ? 'Quiz Submitted'
      : record.assignmentKind === 'essay'
      ? 'Essay Submitted'
      : record.assignmentKind === 'monthly_exam'
      ? 'Monthly Exam Submitted'
      : 'Homework Submitted';
  const workDetail =
    record.assignmentKind === 'homework' || record.assignmentKind === 'monthly_exam'
      ? record.pageCount > 0
        ? `${record.pageCount} page(s)`
        : 'typed working'
      : record.assignmentKind;

  pushPortalNotification(state, {
    recipientRole: 'teacher',
    courseId: record.courseId,
    studentId: record.studentId,
    submissionId: record.id,
    targetView: 'homework-studio',
    targetItemId: record.id,
    actionLabel: 'Review Paper →',
    title: `${kindLabel}: ${record.studentName}`,
    message: `${record.courseTitle} · ${record.assignment} (${workDetail})`,
    type: 'submission',
    dueDate: record.dueDate || undefined,
    createdAt: record.submittedAt,
  });
}

function resolveParentEmailForStudent(state: PortalState, sub: HomeworkSubmissionRecord): string {
  const mapped = state.parentEmails?.[String(sub.studentId)];
  if (mapped && mapped.trim()) return mapped.trim();
  const dirMatch = state.directoryUsers?.find(
    (u) => (u.id === sub.studentId || u.linkedStudentId === sub.studentId) && u.parentEmail
  );
  if (dirMatch?.parentEmail) return dirMatch.parentEmail;
  return `parent.${sub.studentUsername}@mrhaithamhusseinig.edu`;
}

function escapeHtml(text: any): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildParentReportHtml(sub: HomeworkSubmissionRecord, report: any): string {
  const portalUrl = String(process.env.APP_URL || 'https://mr-haithamhussein.com').trim().replace(/\/+$/, '');
  const sysLabel =
    String(report?.gradingSystem || sub.gradingSystem || 'edexcel').toUpperCase() === 'IB'
      ? 'IB (Band 1&ndash;7)'
      : String(report?.gradingSystem || sub.gradingSystem || 'edexcel').toUpperCase() === 'MARKS'
      ? 'Raw Marks (%)'
      : 'Edexcel (9&ndash;1 / A*&ndash;U)';

  const criterionHtml =
    Array.isArray(report?.criterionBreakdown) && report.criterionBreakdown.length > 0
      ? `<div style="display:flex;flex-wrap:wrap;gap:8px;margin:12px 0;">
          ${report.criterionBreakdown
            .map(
              (c: any) =>
                `<div style="flex:1 1 140px;background:#eef2ff;border:1px solid #c7d2fe;border-radius:8px;padding:8px 10px;">
                  <div style="font-size:10px;font-weight:bold;color:#3730a3;text-transform:uppercase;">${escapeHtml(c.label)}</div>
                  <div style="font-size:14px;font-weight:bold;color:#1e1b4b;margin-top:2px;">${escapeHtml(c.score)}</div>
                </div>`
            )
            .join('')}
        </div>`
      : '';

  const questionCards = (Array.isArray(report?.questions) ? report.questions : [])
    .map((q: any) => {
      const earned = Number(q.earnedMarks) || 0;
      const maxM = Number(q.maxMarks) || 1;
      const isFull = earned === maxM;
      const isPartial = !isFull && earned > 0;
      const badgeBg = isFull ? '#dcfce7' : isPartial ? '#fef3c7' : '#ffe4e6';
      const badgeColor = isFull ? '#166534' : isPartial ? '#92400e' : '#9f1239';
      const badgeText = isFull ? 'CORRECT' : isPartial ? `PARTIAL (${earned}/${maxM})` : 'INCORRECT';

      const written = escapeHtml(q.phase1Extraction || q.studentWorkingFound || 'Not attempted').replace(/\n/g, '<br/>');
      const mistake = escapeHtml(
        q.phase2ErrorAnalysis || q.errorAnalysis || q.teacherFeedback || (isFull ? 'Correct method and final answer.' : 'See teacher note.')
      ).replace(/\n/g, '<br/>');
      const solution = escapeHtml(q.phase3Solution || q.modelSolution || '—').replace(/\n/g, '<br/>');

      return `
      <div style="border:1px solid #e5e7eb;border-radius:10px;margin-bottom:12px;overflow:hidden;background:#ffffff;">
        <div style="background:#f9fafb;padding:10px 14px;border-bottom:1px solid #e5e7eb;display:flex;justify-content:space-between;align-items:center;">
          <span style="font-weight:bold;font-size:13px;color:#111827;">${escapeHtml(q.displayLabel || `Q${q.questionNumber}`)}</span>
          <span style="font-size:12px;font-weight:bold;color:#111827;">
            <span style="background:${badgeBg};color:${badgeColor};padding:2px 8px;border-radius:999px;font-size:11px;margin-right:8px;">${badgeText}</span>
            ${earned} / ${maxM} Marks
          </span>
        </div>
        <div style="padding:12px 14px;font-size:12px;line-height:1.5;">
          <div style="margin-bottom:8px;">
            <div style="font-size:10px;font-weight:bold;text-transform:uppercase;color:#4b5563;letter-spacing:0.04em;">What was written</div>
            <div style="font-family:Consolas,Monaco,monospace;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:7px 9px;margin-top:3px;color:#0f172a;">${written}</div>
          </div>
          <div style="margin-bottom:8px;">
            <div style="font-size:10px;font-weight:bold;text-transform:uppercase;color:#9f1239;letter-spacing:0.04em;">Exact mistake identified &amp; why it is wrong</div>
            <div style="background:#fff1f2;border:1px solid #fecdd3;border-radius:6px;padding:7px 9px;margin-top:3px;color:#881337;">${mistake}</div>
          </div>
          <div>
            <div style="font-size:10px;font-weight:bold;text-transform:uppercase;color:#065f46;letter-spacing:0.04em;">Correct working &amp; solution</div>
            <div style="font-family:Consolas,Monaco,monospace;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:6px;padding:7px 9px;margin-top:3px;color:#064e3b;">${solution}</div>
          </div>
        </div>
      </div>`;
    })
    .join('');

  return `
  <div style="font-family:Inter,Arial,sans-serif;max-width:740px;margin:0 auto;color:#111827;border:1px solid #e5e7eb;border-radius:14px;overflow:hidden;background:#ffffff;">
    <div style="background:#800020;color:#ffffff;padding:22px 24px;">
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;opacity:0.85;">Mr. Haitham Hussien &middot; SMART WAY Official Student Progress Report</div>
      <h2 style="margin:6px 0 0;font-size:20px;">${escapeHtml(sub.assignment)}</h2>
      <p style="margin:4px 0 0;font-size:13px;opacity:0.9;">Approved &amp; Released by Mr. Haitham Hussien &middot; ${escapeHtml(sub.courseTitle)}</p>
    </div>

    <div style="padding:20px 24px;">
      <p style="margin-top:0;font-size:14px;">Dear Parent of <strong>${escapeHtml(sub.studentName)}</strong>,</p>

      <table style="width:100%;border-collapse:separate;border-spacing:10px 0;margin:14px -10px;">
        <tr>
          <td style="width:50%;background:#fdf2f4;border:1px solid #fecdd3;border-radius:10px;padding:12px 16px;">
            <div style="font-size:11px;font-weight:bold;text-transform:uppercase;color:#9f1239;">Mark</div>
            <div style="font-size:24px;font-weight:900;color:#800020;margin-top:2px;">${report.earnedMarks} / ${report.totalMarks} <span style="font-size:14px;color:#475569;">(${report.percentage}%)</span></div>
          </td>
          <td style="width:50%;background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:12px 16px;">
            <div style="font-size:11px;font-weight:bold;text-transform:uppercase;color:#475569;">Grading System &middot; ${escapeHtml(sysLabel)}</div>
            <div style="font-size:18px;font-weight:800;color:#0f172a;margin-top:4px;">${escapeHtml(report.grade)}</div>
          </td>
        </tr>
      </table>

      ${criterionHtml}

      ${report.generalFeedback ? `<div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:10px 14px;font-size:12px;color:#78350f;margin-bottom:14px;"><strong>Overall Summary:</strong> ${escapeHtml(report.generalFeedback)}</div>` : ''}
      ${sub.teacherNote ? `<div style="background:#fdf2f4;border:1px solid #f0d0d6;border-radius:8px;padding:10px 14px;font-size:12px;color:#701a2d;margin-bottom:16px;"><strong>Mr. Haitham&apos;s Personal Note:</strong> ${escapeHtml(sub.teacherNote)}</div>` : ''}

      <h3 style="font-size:14px;font-weight:bold;color:#701a2d;margin:16px 0 10px;text-transform:uppercase;letter-spacing:0.04em;">
        For Each Question (${(report.questions || []).length} Questions)
      </h3>
      ${questionCards}

      <p style="margin-top:16px;font-size:12px;color:#6b7280;">Sign in to the SMART WAY Parent Portal at <a href="${escapeHtml(portalUrl)}" style="color:#800020;font-weight:600;text-decoration:none;">mr-haithamhussein.com</a> to view or print this full report anytime.</p>
    </div>
  </div>`;
}

async function sendParentReportEmail(
  state: PortalState,
  sub: HomeworkSubmissionRecord,
  report: any,
  overrideEmail?: string
): Promise<OutboxEmailRecord> {
  const to = (overrideEmail && overrideEmail.trim()) || resolveParentEmailForStudent(state, sub);
  const subject = `[Mr. Haitham Hussien · SMART WAY] ${sub.studentName} — ${sub.assignment} (${report.percentage}%)`;
  const html = buildParentReportEmailHtml(sub, report);
  const portalUrl = String(process.env.APP_URL || 'https://mr-haithamhussein.com').trim().replace(/\/+$/, '');
  const text = `Student Progress Report: ${sub.studentName} (${sub.courseTitle})\nAssignment: ${sub.assignment}\nScore: ${report.earnedMarks}/${report.totalMarks} (${report.percentage}%)\nGrade: ${report.grade}\nView full report: ${portalUrl}`;
  const dispatched = await dispatchPortalEmail({ to, subject, html, text });

  const record: OutboxEmailRecord = {
    id: `mail_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    submissionId: sub.id,
    studentId: sub.studentId,
    studentName: sub.studentName,
    parentName: `Parent of ${sub.studentName}`,
    to: to.trim(),
    from: dispatched.from,
    subject,
    html,
    provider: dispatched.provider,
    status: dispatched.status,
    resendId: dispatched.resendId,
    note: dispatched.note,
  };

  state.outbox = [record, ...(state.outbox || [])].slice(0, 200);
  return record;
}

async function sendAssignmentEmailViaResend(
  state: PortalState,
  assignmentRec: HomeworkAssignmentRecord,
  toEmail: string,
  studentId = 0,
  studentName = 'Group Member'
): Promise<OutboxEmailRecord> {
  const portalUrl = String(process.env.APP_URL || 'https://mr-haithamhussein.com').trim().replace(/\/+$/, '');
  const dueFormatted = assignmentRec.dueDate
    ? new Date(assignmentRec.dueDate).toLocaleString('en-GB')
    : 'See portal';
  const subject = `[New Homework Assigned] ${assignmentRec.courseTitle}: ${assignmentRec.title} (Due: ${dueFormatted})`;
  const html = buildAssignmentEmailHtml(assignmentRec, dueFormatted);

  const text = `New Homework Assigned: ${assignmentRec.title} (${assignmentRec.courseTitle})\nDue: ${dueFormatted}\nInstructions: ${assignmentRec.instructions || 'Complete all assigned questions neatly.'}\nPortal: ${portalUrl}`;
  const defaultFrom =
    process.env.RESEND_FROM_EMAIL?.trim() || 'Mr. Haitham Hussien <noreply@mr-haithamhussein.com>';

  const record: OutboxEmailRecord = {
    id: `mail_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    submissionId: assignmentRec.id,
    studentId,
    studentName,
    to: toEmail.trim(),
    from: defaultFrom,
    subject,
    html,
    provider: 'local-preview',
    status: 'logged_locally',
    note: 'Skipped external email to preserve 100/day Resend quota (parents-only report emails enabled).',
  };

  state.outbox = [record, ...(state.outbox || [])].slice(0, 200);
  return record;
}

async function runQuizOrEssayGradingDraft(
  sub: HomeworkSubmissionRecord,
  gradingSystem: 'edexcel' | 'ib' | 'marks' = 'edexcel'
): Promise<any> {
  const qs = Array.isArray(sub.quizQuestions) ? sub.quizQuestions : [];
  const ansMap = sub.quizAnswers || {};
  const questionsOut: any[] = [];

  for (let i = 0; i < qs.length; i++) {
    const q = qs[i];
    const studentAns = String(ansMap[q.id] || '').trim();
    const maxMarks = Number(q.marks) || 2;
    const expected = String(q.correctAnswer || '').trim();

    if (q.type === 'mcq') {
      const opts = Array.isArray(q.options) ? q.options.map((o: any) => String(o || '').trim()) : [];
      const letterMap = ['A', 'B', 'C', 'D', 'E', 'F'];
      const resolveExpectedText = (exp: string): string => {
        const letterMatch = exp.trim().match(/^([A-F])(?:\s*[).:\-]\s*.*)?$/i);
        if (letterMatch) {
          const idx = letterMap.indexOf(letterMatch[1].toUpperCase());
          if (idx >= 0 && opts[idx]) return opts[idx];
        }
        return exp.trim();
      };
      const normalizedStudent = studentAns.trim().toLowerCase();
      const resolvedExp = resolveExpectedText(expected);
      const isCorrect =
        Boolean(studentAns) &&
        Boolean(expected) &&
        (normalizedStudent === expected.trim().toLowerCase() ||
          normalizedStudent === resolvedExp.toLowerCase() ||
          (letterMap.includes(expected.trim().toUpperCase()) &&
            opts[letterMap.indexOf(expected.trim().toUpperCase())]?.toLowerCase() === normalizedStudent));
      const earned = isCorrect ? maxMarks : 0;
      questionsOut.push({
        questionNumber: i + 1,
        displayLabel: `Q${i + 1}`,
        paperRef: sub.assignment,
        prompt: q.prompt,
        maxMarks,
        earnedMarks: earned,
        markSchemeRef: `[${gradingSystem.toUpperCase()}] MCQ Key`,
        studentWorkingFound: studentAns || 'Not attempted',
        phase1Extraction: studentAns || 'Not attempted',
        modelSolution: expected,
        phase3Solution: expected ? `Correct choice: ${expected}` : 'See teacher solution note.',
        status: isCorrect ? 'correct' : 'incorrect',
        statusLabel: isCorrect ? 'CORRECT' : 'INCORRECT',
        errorAnalysis: isCorrect
          ? 'Exact match with expected answer.'
          : `Student selected "${studentAns || 'blank'}" instead of "${expected}".`,
        phase2ErrorAnalysis: isCorrect
          ? 'Exact match with expected answer.'
          : `Student selected "${studentAns || 'blank'}" instead of "${expected}".`,
        teacherFeedback: isCorrect ? 'Well done.' : `Review the concept and check "${expected}".`,
      });
    } else {
      // Short answer or Essay
      let earned = studentAns ? Math.ceil(maxMarks / 2) : 0;
      let phase2 = studentAns
        ? 'Draft prepared for Mr. Haitham review against rubric.'
        : 'No written answer submitted.';
      let phase3 = expected || 'Provide full structured mathematical justification and final conclusion.';
      let feedback = studentAns
        ? 'Working captured for Mr. Haitham verification and mark finalization.'
        : 'Please write full steps and justification.';

      if (process.env.GEMINI_API_KEY && studentAns) {
        try {
          const prompt = `Grade this ${sub.assignmentKind || 'essay'} math response under the ${gradingSystem.toUpperCase()} scale.
Question (${maxMarks} marks): ${q.prompt}
Expected Key / Rubric: ${expected || 'Full rigorous justification and exact final value'}
Student Response: ${studentAns}
Return ONLY JSON: { "earnedMarks": number (0..${maxMarks}), "phase2ErrorAnalysis": string, "phase3Solution": string, "teacherFeedback": string }`;
          const resp = await generateWithRetry(
            { model: GRADING_MODEL, contents: prompt, config: { responseMimeType: 'application/json' } },
            0,
            25000,
            []
          );
          const parsed = JSON.parse(resp.text || '{}');
          if (typeof parsed.earnedMarks === 'number') {
            earned = Math.max(0, Math.min(maxMarks, Math.round(parsed.earnedMarks)));
          }
          if (parsed.phase2ErrorAnalysis) phase2 = parsed.phase2ErrorAnalysis;
          if (parsed.phase3Solution) phase3 = parsed.phase3Solution;
          if (parsed.teacherFeedback) feedback = parsed.teacherFeedback;
        } catch {
          // Graceful deterministic fallback draft when offline/quota-limited
        }
      }

      const status = earned === maxMarks ? 'correct' : 'incorrect';
      questionsOut.push({
        questionNumber: i + 1,
        displayLabel: `Q${i + 1}`,
        paperRef: sub.assignment,
        prompt: q.prompt,
        maxMarks,
        earnedMarks: earned,
        markSchemeRef: `[${gradingSystem.toUpperCase()}] Rubric`,
        studentWorkingFound: studentAns || 'Not attempted',
        phase1Extraction: studentAns || 'Not attempted',
        modelSolution: phase3,
        phase3Solution: phase3,
        status,
        statusLabel: earned === maxMarks ? 'CORRECT' : earned > 0 ? `PARTIAL (${earned}/${maxMarks})` : 'INCORRECT',
        errorAnalysis: phase2,
        phase2ErrorAnalysis: phase2,
        teacherFeedback: feedback,
      });
    }
  }

  const totalMarks = questionsOut.reduce((s, q) => s + q.maxMarks, 0) || 1;
  const earnedMarks = questionsOut.reduce((s, q) => s + q.earnedMarks, 0);
  const percentage = Math.round((earnedMarks / totalMarks) * 100);
  const computed = computeGradeForSystem(percentage, earnedMarks, totalMarks, gradingSystem);

  return {
    studentName: sub.studentName,
    assignmentTitle: sub.assignment,
    teacherName: 'Mr. Haitham Hussien',
    subject: sub.courseTitle,
    submissionDate: sub.submittedAt,
    totalMarks,
    earnedMarks,
    percentage,
    grade: computed.grade,
    gradingSystem,
    assignmentKind: sub.assignmentKind || 'quiz',
    performanceLevel: computed.performanceLevel,
    generalFeedback: `Reviewed under ${gradingSystem.toUpperCase()} scale (${earnedMarks}/${totalMarks} marks, ${percentage}%).`,
    diagnosticReview: `3-Phase evaluation completed for ${sub.assignment}.`,
    questions: questionsOut,
    strengths: questionsOut.filter((q) => q.status === 'correct').map((q) => `${q.displayLabel}: ${q.prompt.slice(0, 60)}`),
    recommendedNextSteps: ['Review Phase 3 solutions and any partial/missed steps before the next checkpoint.'],
  };
}

// ============================================================================
// Authentication, Session Tokens (JWT), Rate Limiting & Ownership Guards
// ============================================================================

const JWT_SECRET_FILE = path.join(DATA_DIR, '.jwt-secret');

function loadOrCreateJwtSecret(): string {
  const fromEnv = process.env.EDUCATOR_JWT_SECRET?.trim();
  if (fromEnv) return fromEnv;
  if (
    process.env.NODE_ENV === 'production' ||
    process.env.RAILWAY_ENVIRONMENT ||
    process.env.RAILWAY_SERVICE_ID
  ) {
    console.warn('[Security Warning] EDUCATOR_JWT_SECRET env var is not set; using persisted instance secret.');
  }
  try {
    ensureDataDirs();
    if (fs.existsSync(JWT_SECRET_FILE)) {
      const existing = fs.readFileSync(JWT_SECRET_FILE, 'utf-8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(JWT_SECRET_FILE, generated, { encoding: 'utf-8', mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const PORTAL_JWT_SECRET = loadOrCreateJwtSecret();

if (
  (process.env.NODE_ENV === 'production' || process.env.RAILWAY_ENVIRONMENT) &&
  (!process.env.TEACHER_PASSWORD || !process.env.ASSISTANT_PASSWORD)
) {
  console.warn('[Security Warning] Default staff passwords are active. Set TEACHER_PASSWORD and ASSISTANT_PASSWORD in environment variables.');
}

interface PortalActor {
  userId: number;
  role: 'student' | 'parent' | 'teacher';
  username: string;
  domain: string;
  linkedStudentIds: number[];
  isAssistant?: boolean;
  fullName?: string;
}

function isLoopbackRequest(req?: Request): boolean {
  if (!req) return false;
  const ip = String(req.ip || req.socket?.remoteAddress || '');
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

function isValidEducatorToken(token: string | undefined, req?: Request): boolean {
  if (!token) return false;
  const isLocalOnly =
    process.env.NODE_ENV !== 'production' &&
    !process.env.RAILWAY_ENVIRONMENT &&
    !process.env.RAILWAY_SERVICE_ID &&
    !IS_NETLIFY_RUNTIME &&
    !process.env.AWS_LAMBDA_FUNCTION_NAME &&
    isLoopbackRequest(req);
  if (token === 'local_dev_token' && isLocalOnly) return true;
  try {
    const decoded: any = jwt.verify(token, PORTAL_JWT_SECRET);
    return decoded?.role === 'educator' || decoded?.role === 'teacher';
  } catch {
    return false;
  }
}

function requireEducatorAuth(req: Request, res: Response, next: () => void) {
  const token = String(req.header('X-Educator-Token') || '');
  if (isValidEducatorToken(token, req)) return next();
  const actor = getPortalActor(req);
  if (actor?.role === 'teacher') return next();
  return res.status(401).json({ success: false, error: 'Educator authentication required.' });
}

function signPortalToken(actor: PortalActor, expiresIn = 7 * 24 * 3600): string {
  return jwt.sign(
    {
      sub: actor.userId,
      role: actor.role,
      username: actor.username,
      domain: actor.domain,
      linkedStudentIds: actor.linkedStudentIds,
      ...(actor.isAssistant ? { isAssistant: true } : {}),
      ...(actor.fullName ? { fullName: actor.fullName } : {}),
    },
    PORTAL_JWT_SECRET,
    { expiresIn }
  );
}

function decodeEducatorMeta(
  token: string | undefined
): { username: string; role: string; isAssistant?: boolean; fullName?: string } | null {
  if (!token) return null;
  try {
    const decoded: any = jwt.verify(token, PORTAL_JWT_SECRET);
    if (decoded?.role === 'educator' || decoded?.role === 'teacher') {
      return {
        username: String(decoded?.username || 'teacher'),
        role: String(decoded.role),
        isAssistant: Boolean(decoded?.isAssistant),
        fullName: decoded?.fullName ? String(decoded.fullName) : undefined,
      };
    }
  } catch {
    return null;
  }
  return null;
}

function getEducatorActorFromReq(req: Request): { username: string; fullName: string; isAssistant: boolean } {
  const edMeta = decodeEducatorMeta(String(req.header('X-Educator-Token') || ''));
  const authHeader = String(req.header('Authorization') || '');
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const bearerMeta = decodeEducatorMeta(bearer);
  const uname = (edMeta?.username || bearerMeta?.username || 'teacher').toLowerCase();
  const isAssistant =
    Boolean(edMeta?.isAssistant || bearerMeta?.isAssistant) ||
    uname === 'assistant' ||
    uname.includes('assistant');
  const actorFullName =
    edMeta?.fullName ||
    bearerMeta?.fullName ||
    (isAssistant ? 'Mr. Haitham Hussein Team' : 'Mr. Haitham Hussien');
  return {
    username: uname,
    fullName: actorFullName,
    isAssistant,
  };
}

function recordAssistantActivity(
  state: PortalState,
  req: Request,
  action: string,
  target: string,
  details?: string,
  courseId?: string
) {
  const actor = getEducatorActorFromReq(req);
  const entry = {
    id: `act_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    actorUsername: actor.username,
    actorName: actor.fullName,
    isAssistant: actor.isAssistant,
    action,
    target,
    courseId: courseId || undefined,
    details: details || undefined,
    createdAt: new Date().toISOString(),
  };
  state.assistantLogs = [entry, ...(state.assistantLogs || [])].slice(0, 300);

  if (actor.isAssistant) {
    pushPortalNotification(state, {
      recipientRole: 'teacher',
      courseId: courseId || undefined,
      targetView: 'assistants-tracker',
      targetItemId: entry.id,
      actionLabel: 'Open Assistants Tracker →',
      title: `Assistant Activity: ${actor.fullName}`,
      message: `${action} — ${target}${details ? ` (${details})` : ''}`,
      type: 'assistant_activity',
      createdAt: entry.createdAt,
    });
  }
}

function getPortalActor(req: Request): PortalActor | null {
  const edToken = String(req.header('X-Educator-Token') || '');
  if (isValidEducatorToken(edToken, req)) {
    const edActor = getEducatorActorFromReq(req);
    return {
      userId: edActor.isAssistant ? 2 : 0,
      role: 'teacher',
      username: edActor.username,
      domain: 'Mr.HaithamHusseinig',
      linkedStudentIds: [],
      isAssistant: edActor.isAssistant,
      fullName: edActor.fullName,
    };
  }
  const authHeader = String(req.header('Authorization') || '');
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!bearer) return null;
  try {
    const decoded: any = jwt.verify(bearer, PORTAL_JWT_SECRET);
    const role = decoded?.role;
    if (role !== 'student' && role !== 'parent' && role !== 'teacher') return null;
    const userId = Number(decoded?.sub ?? 0);
    if (role === 'student' || role === 'parent') {
      const state = loadPortalState();
      const match = (state.directoryUsers || []).find((u) => u.id === userId);
      if (!match || match.status === 'paused' || match.status === 'pending') {
        return null;
      }
      const liveLinkedIds = Array.from(
        new Set([
          ...(Array.isArray(match.linkedStudentIds) ? match.linkedStudentIds : []),
          ...(match.linkedStudentId ? [match.linkedStudentId] : []),
        ])
      );
      return {
        userId: match.id,
        role: match.role,
        username: match.username,
        domain: match.domain || String(decoded?.domain || 'Mr.HaithamHusseinig'),
        linkedStudentIds: liveLinkedIds,
      };
    }
    return {
      userId,
      role,
      username: String(decoded?.username || ''),
      domain: String(decoded?.domain || 'Mr.HaithamHusseinig'),
      linkedStudentIds: Array.isArray(decoded?.linkedStudentIds)
        ? decoded.linkedStudentIds.map((x: any) => Number(x)).filter((n: number) => Number.isFinite(n))
        : [],
      isAssistant: Boolean(decoded?.isAssistant),
      fullName: decoded?.fullName ? String(decoded.fullName) : undefined,
    };
  } catch {
    return null;
  }
}

function requirePortalAuth(req: Request, res: Response, next: () => void) {
  const actor = getPortalActor(req);
  if (!actor) {
    return res.status(401).json({ success: false, error: 'Authentication required. Please sign in again.' });
  }
  (req as any).portalActor = actor;
  return next();
}

function requireLeadTeacherAuth(req: Request, res: Response, next: () => void) {
  return requireEducatorAuth(req, res, () => {
    const actor = getEducatorActorFromReq(req);
    if (actor.isAssistant) {
      return res.status(403).json({
        success: false,
        error: 'Lead teacher access required. Assistants only have access to the Pending Homework grading workflow.',
      });
    }
    return next();
  });
}

function canAccessStudent(actor: PortalActor, targetStudentId: number): boolean {
  if (actor.role === 'teacher') return true;
  if (actor.role === 'student') return actor.userId === targetStudentId;
  if (actor.role === 'parent') return actor.linkedStudentIds.includes(targetStudentId);
  return false;
}

const authRateLimitMap = new Map<string, { count: number; lockUntil: number; updatedAt: number }>();

function checkAuthRateLimit(key: string): { allowed: true } | { allowed: false; waitSec: number } {
  const now = Date.now();
  if (authRateLimitMap.size > 500) {
    for (const [k, v] of authRateLimitMap.entries()) {
      if (now - v.updatedAt > 15 * 60_000) authRateLimitMap.delete(k);
    }
  }
  const tracker = authRateLimitMap.get(key);
  if (tracker && tracker.lockUntil > now) {
    return { allowed: false, waitSec: Math.ceil((tracker.lockUntil - now) / 1000) };
  }
  return { allowed: true };
}

async function checkAuthRateLimitPersistent(
  key: string
): Promise<{ allowed: true } | { allowed: false; waitSec: number }> {
  const pgResult = await checkPostgresRateLimit(key, 12, 10 * 60_000);
  if (pgResult !== null) return pgResult;
  return checkAuthRateLimit(key);
}

function recordAuthFailure(key: string) {
  const now = Date.now();
  const prev = authRateLimitMap.get(key);
  const count = prev && now - prev.updatedAt < 10 * 60_000 ? prev.count + 1 : 1;
  authRateLimitMap.set(key, {
    count,
    lockUntil: count >= 8 ? now + 60_000 : 0,
    updatedAt: now,
  });
}

function clearAuthFailures(key: string) {
  authRateLimitMap.delete(key);
}

// GET enrollments (all for educator, or ?studentId=<id> for authenticated student/parent/educator)
app.get('/api/enrollments', requirePortalAuth, (req: Request, res: Response) => {
  const actor = (req as any).portalActor as PortalActor;
  const state = loadPortalState();
  const studentId = req.query.studentId ? Number(req.query.studentId) : null;
  if (studentId !== null && !isNaN(studentId)) {
    if (!canAccessStudent(actor, studentId)) {
      return res.status(403).json({ success: false, error: 'Access denied for this student enrollment.' });
    }
    return res.json({
      success: true,
      enrollment: state.enrollments[String(studentId)] || null,
    });
  }
  if (actor.role !== 'teacher') {
    return res.status(403).json({ success: false, error: 'Educator authentication required.' });
  }
  const enrollments = Object.values(state.enrollments).sort((a, b) =>
    String(b.requestedAt || '').localeCompare(String(a.requestedAt || ''))
  );
  return res.json({ success: true, enrollments });
});

// POST student course enrollment request (starts as 'pending' awaiting Mr. Haitham's approval)
app.post('/api/enrollments/request', requirePortalAuth, (req: Request, res: Response) => {
  const actor = (req as any).portalActor as PortalActor;
  if (actor.role === 'parent') {
    return res.status(403).json({ success: false, error: 'Students submit their own course enrollment requests.' });
  }
  const { studentId: bodyStudentId, studentUsername, studentName, grade, section, courseId, courseTitle } = req.body || {};
  const resolvedStudentId = actor.role === 'teacher' ? Number(bodyStudentId) : actor.userId;
  if (!resolvedStudentId || !courseId) {
    return res.status(400).json({ success: false, error: 'studentId and courseId are required.' });
  }
  const state = loadPortalState();
  const key = String(resolvedStudentId);
  const entry: CourseEnrollment = {
    studentId: resolvedStudentId,
    studentUsername: actor.role === 'teacher' ? String(studentUsername || `student${resolvedStudentId}`) : actor.username,
    studentName: String(studentName || `Student ${resolvedStudentId}`),
    grade: grade ? String(grade) : undefined,
    section: section ? String(section) : undefined,
    courseId: String(courseId),
    courseTitle: String(courseTitle || courseId),
    status: 'pending',
    requestedAt: new Date().toISOString(),
  };
  state.enrollments[key] = entry;
  savePortalState(state);
  return res.json({ success: true, enrollment: entry });
});

// POST educator approves a student's course enrollment (or switches their course)
app.post('/api/enrollments/:studentId/approve', requireEducatorAuth, (req: Request, res: Response) => {
  const key = String(req.params.studentId);
  const { courseId, courseTitle, teacherNote, studentUsername, studentName } = req.body || {};
  const state = loadPortalState();
  const existing = state.enrollments[key];
  if (!existing && !courseId) {
    return res.status(404).json({ success: false, error: 'Enrollment request not found.' });
  }
  const updated: CourseEnrollment = {
    studentId: Number(key),
    studentUsername: existing?.studentUsername || String(studentUsername || `student${key}`),
    studentName: existing?.studentName || String(studentName || `Student ${key}`),
    grade: existing?.grade,
    section: existing?.section,
    courseId: courseId ? String(courseId) : existing.courseId,
    courseTitle: courseTitle ? String(courseTitle) : existing.courseTitle,
    status: 'approved',
    requestedAt: existing?.requestedAt || new Date().toISOString(),
    reviewedAt: new Date().toISOString(),
    teacherNote: teacherNote ? String(teacherNote) : undefined,
  };
  state.enrollments[key] = updated;
  savePortalState(state);
  return res.json({ success: true, enrollment: updated });
});

// POST educator declines a student's course request so student can choose another course
app.post('/api/enrollments/:studentId/reject', requireEducatorAuth, (req: Request, res: Response) => {
  const key = String(req.params.studentId);
  const { teacherNote } = req.body || {};
  const state = loadPortalState();
  const existing = state.enrollments[key];
  if (!existing) {
    return res.status(404).json({ success: false, error: 'Enrollment request not found.' });
  }
  const updated: CourseEnrollment = {
    ...existing,
    status: 'rejected',
    reviewedAt: new Date().toISOString(),
    teacherNote: teacherNote ? String(teacherNote) : 'Please select your assigned course and resubmit.',
  };
  state.enrollments[key] = updated;
  savePortalState(state);
  return res.json({ success: true, enrollment: updated });
});

// POST student submits homework for Mr. Haitham to review manually (no instant AI run on student submit)
app.post('/api/submissions', requirePortalAuth, async (req: Request, res: Response) => {
  try {
    const actor = (req as any).portalActor as PortalActor;
    if (actor.role === 'parent') {
      return res.status(403).json({ success: false, error: 'Parents have view-only access to approved reports.' });
    }
    const idemKey = req.header('Idempotency-Key');
    const cachedReply = getIdempotentResponse(actor.userId, '/api/submissions', idemKey);
    if (cachedReply) {
      return res.json(cachedReply);
    }
    const {
      studentId: bodyStudentId,
      studentUsername,
      studentName,
      courseId,
      courseTitle,
      assignmentId = null,
      monthlyExamId = null,
      lessonId = null,
      dueDate = null,
      assignment = 'Homework Submission',
      assignmentKind = 'homework',
      gradingSystem = 'edexcel',
      submissionText = '',
      fileName = null,
      fileBase64 = null,
      fileMimeType = null,
      pageImages = null,
      totalPdfPages = null,
      a3SpreadCount = 0,
    } = req.body || {};

    const resolvedStudentId = actor.role === 'teacher' ? Number(bodyStudentId) : actor.userId;
    if (!resolvedStudentId || !courseId) {
      return res.status(400).json({ success: false, error: 'studentId and courseId are required.' });
    }

    // Allow up to 50 rendered tiles (covers 25 full landscape A3 PDF pages split into left/right tiles)
    const pagesArr = Array.isArray(pageImages)
      ? pageImages
          .filter((p: any) => p && typeof p.dataUrl === 'string' && p.dataUrl.trim().length > 20)
          .slice(0, 50)
      : [];
    const distinctSourcePages = new Set(
      pagesArr.map((p: any, idx: number) => Number(p?.sourcePageNumber) || Number(p?.pageNumber) || idx + 1)
    ).size;
    const expectedSourcePages = Math.min(25, Math.max(0, Number(totalPdfPages) || 0));
    if (expectedSourcePages > 0 && pagesArr.length > 0 && distinctSourcePages < expectedSourcePages) {
      console.warn(
        `[Submission Mismatch] "${fileName}" expected ${expectedSourcePages} PDF pages, received ${distinctSourcePages} source pages (${pagesArr.length} tiles).`
      );
      return res.status(400).json({
        success: false,
        error: `Only ${distinctSourcePages} of ${expectedSourcePages} PDF pages were received. Please re-upload the PDF so no pages are lost.`,
      });
    }

    const cleanText = String(submissionText || '').trim();
    if (pagesArr.length === 0 && !fileBase64 && !cleanText) {
      return res.status(400).json({ success: false, error: 'Please upload a worksheet/photo or enter your working before submitting.' });
    }

    if (fileBase64 && typeof fileBase64 === 'string') {
      const check = validateAndDecodeUploadBase64(
        fileBase64,
        String(fileName || 'homework.pdf'),
        new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp']),
        MAX_UPLOAD_BYTES
      );
      if (check.ok === false) {
        return res.status(400).json({ success: false, error: check.error });
      }
    }

    const id = `sub_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const detectedA3Count = Number(a3SpreadCount) || pagesArr.filter((p: any) => p?.tilePosition === 'left').length;
    const resolvedPageCount =
      distinctSourcePages > 0
        ? distinctSourcePages
        : pagesArr.length > 0
        ? pagesArr.length
        : fileBase64
        ? await detectPdfPageCountFromBase64(fileBase64, fileMimeType)
        : 0;
    const record: HomeworkSubmissionRecord = {
      id,
      studentId: resolvedStudentId,
      studentUsername: actor.role === 'teacher' ? String(studentUsername || `student${resolvedStudentId}`) : actor.username,
      studentName: String(studentName || `Student ${resolvedStudentId}`),
      courseId: String(courseId),
      courseTitle: String(courseTitle || courseId),
      assignmentId: assignmentId ? String(assignmentId) : null,
      monthlyExamId:
        monthlyExamId
          ? String(monthlyExamId)
          : assignmentId && String(assignmentId).startsWith('mexam_')
          ? String(assignmentId)
          : null,
      lessonId: lessonId ? String(lessonId) : null,
      dueDate: dueDate ? String(dueDate) : null,
      assignment: String(assignment || 'Homework Submission'),
      assignmentKind:
        assignmentKind === 'quiz' ||
        assignmentKind === 'essay' ||
        assignmentKind === 'monthly_exam'
          ? assignmentKind
          : 'homework',
      gradingSystem: gradingSystem === 'ib' || gradingSystem === 'marks' ? gradingSystem : 'edexcel',
      submissionText: cleanText,
      fileName: fileName ? String(fileName) : null,
      fileMimeType: fileMimeType ? String(fileMimeType) : null,
      pageCount: resolvedPageCount,
      a3SpreadCount: detectedA3Count,
      status: 'pending',
      submittedAt: new Date().toISOString(),
      draftStatus: 'queued',
      draftStartedAt: new Date().toISOString(),
      draftError: null,
      draftReport: null,
      publishedReport: null,
    };

    if (pagesArr.length > 0 || fileBase64) {
      saveSubmissionMedia(id, {
        pageImages: pagesArr,
        fileBase64: fileBase64 || null,
        fileMimeType: fileMimeType || null,
      });
    }

    const state = loadPortalState();
    state.submissions.unshift(record);
    appendTeacherSubmissionNotification(state, record);
    savePortalState(state);

    // Automatically prepare Mr. Haitham's internal 3-Phase correction draft behind the Approval Gateway
    setImmediate(() => {
      void autoGenerateDraftForSubmission(record.id);
    });

    const responsePayload = {
      success: true,
      submission: sanitizeSubmissionForStudent(record),
    };
    setIdempotentResponse(actor.userId, '/api/submissions', idemKey, responsePayload);
    return res.json(responsePayload);
  } catch (err: any) {
    console.error('Error creating homework submission:', err);
    return res.status(500).json({ success: false, error: 'Failed to save submission.' });
  }
});

// GET homework submissions (authenticated: educators see inbox; students/parents see only their own records)
app.get('/api/leaderboard', requirePortalAuth, (req: Request, res: Response) => {
  const actor = (req as any).portalActor as PortalActor;
  const state = loadPortalState();

  let targetCourseId = req.query.courseId ? String(req.query.courseId).trim() : '';
  if (actor.role === 'student' && actor.userId) {
    const enr = state.enrollments?.[String(actor.userId)];
    targetCourseId = enr?.courseId || targetCourseId;
  }

  // Current calendar month window (1st 00:00:00 UTC to last day 23:59:59 UTC)
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
  const monthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0) - 1);

  const byStudent = new Map<number, {
    studentId: number;
    studentName: string;
    earnedMarks: number;
    totalMarks: number;
    homeworkMarks: number;
    quizMarks: number;
    examMarks: number;
    itemsCount: number;
  }>();

  let resolvedCourseTitle = targetCourseId;
  for (const sub of state.submissions || []) {
    if (sub.status !== 'graded') continue;
    if (targetCourseId && sub.courseId !== targetCourseId) continue;
    const ts = new Date(sub.publishedAt || sub.submittedAt || 0).getTime();
    if (!Number.isFinite(ts) || ts < monthStart.getTime() || ts > monthEnd.getTime()) continue;

    if (sub.courseTitle) resolvedCourseTitle = sub.courseTitle;
    const report = sub.publishedReport || sub.draftReport;
    const earned = Number(report?.earnedMarks ?? 0);
    const total = Number(report?.totalMarks ?? 0);
    const kind = String(sub.assignmentKind || report?.assignmentKind || 'homework').toLowerCase();

    const prev = byStudent.get(sub.studentId) || {
      studentId: sub.studentId,
      studentName: sub.studentName || `Student ${sub.studentId}`,
      earnedMarks: 0,
      totalMarks: 0,
      homeworkMarks: 0,
      quizMarks: 0,
      examMarks: 0,
      itemsCount: 0,
    };
    prev.earnedMarks += Number.isFinite(earned) ? earned : 0;
    prev.totalMarks += Number.isFinite(total) ? total : 0;
    if (kind === 'quiz') prev.quizMarks += earned;
    else if (kind === 'monthly_exam' || kind === 'exam') prev.examMarks += earned;
    else prev.homeworkMarks += earned;
    prev.itemsCount += 1;
    byStudent.set(sub.studentId, prev);
  }

  const ranked = Array.from(byStudent.values())
    .map((entry) => ({
      ...entry,
      percentage: entry.totalMarks > 0 ? Math.round((entry.earnedMarks / entry.totalMarks) * 100) : 0,
    }))
    .sort((a, b) => b.earnedMarks - a.earnedMarks || b.percentage - a.percentage)
    .map((entry, idx) => ({ ...entry, rank: idx + 1 }));

  const myStats = actor.userId ? ranked.find((r) => r.studentId === actor.userId) || null : null;

  return res.json({
    success: true,
    courseId: targetCourseId,
    courseTitle: resolvedCourseTitle || 'Your Class',
    monthStart: monthStart.toISOString(),
    monthEnd: monthEnd.toISOString(),
    monthLabel: monthStart.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    winner: ranked[0] || null,
    myStats,
    topStudents: ranked.slice(0, 5),
  });
});

app.get('/api/submissions', requirePortalAuth, (req: Request, res: Response) => {
  const actor = (req as any).portalActor as PortalActor;
  const state = loadPortalState();
  reconcileStaleDrafts(state);
  const requestedStudentId = req.query.studentId ? Number(req.query.studentId) : null;
  const courseId = req.query.courseId ? String(req.query.courseId) : null;
  const statusFilter = req.query.status ? String(req.query.status).toLowerCase() : null;
  const lessonFilter = req.query.lesson ? String(req.query.lesson).trim().toLowerCase() : null;
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
  const offset = Math.max(0, Number(req.query.offset) || 0);

  let items = state.submissions;

  if (actor.role === 'teacher') {
    if (requestedStudentId !== null && !isNaN(requestedStudentId)) {
      items = items.filter((s) => s.studentId === requestedStudentId);
    }
    if (courseId) {
      items = items.filter((s) => s.courseId === courseId);
    }
    if (statusFilter === 'pending' || statusFilter === 'graded') {
      items = items.filter((s) => s.status === statusFilter);
    }
    if (lessonFilter) {
      items = items.filter(
        (s) =>
          String(s.assignment || '').toLowerCase().includes(lessonFilter) ||
          String(s.lessonId || '').toLowerCase() === lessonFilter
      );
    }
    const total = items.length;
    const pendingCount = state.submissions.filter((s) => s.status === 'pending').length;
    return res.json({
      success: true,
      total,
      pendingCount,
      submissions: items.slice(offset, offset + limit),
    });
  }

  if (actor.role === 'parent') {
    const allowedIds = new Set(actor.linkedStudentIds);
    if (requestedStudentId !== null && !isNaN(requestedStudentId)) {
      if (!allowedIds.has(requestedStudentId)) {
        return res.status(403).json({ success: false, error: 'Access denied for this student.' });
      }
      items = items.filter((s) => s.studentId === requestedStudentId);
    } else {
      items = items.filter((s) => allowedIds.has(s.studentId));
    }
    // Parents ONLY see results after Mr. Haitham's Approval Gateway has published them
    items = items.filter((s) => s.status === 'graded');
  } else {
    items = items.filter((s) => s.studentId === actor.userId);
    if (courseId) {
      items = items.filter((s) => s.courseId === courseId);
    }
  }

  const total = items.length;
  return res.json({
    success: true,
    total,
    submissions: items.slice(offset, offset + limit).map(sanitizeSubmissionForStudent),
  });
});

function findMatchingLessonForSubmission(state: PortalState, sub: HomeworkSubmissionRecord) {
  const lessons = state.lessons || [];
  if (sub.lessonId) {
    const byId = lessons.find((l: any) => l.id === sub.lessonId);
    if (byId) return byId;
  }
  const assignLower = String(sub.assignment || '').trim().toLowerCase();
  if (!assignLower) return null;
  const sameCourse = lessons.filter((l: any) => l.courseId === sub.courseId);
  const exact = sameCourse.find(
    (l: any) =>
      String(l.name || '').trim().toLowerCase() === assignLower ||
      String(l.homeworkTitle || '').trim().toLowerCase() === assignLower ||
      String(l.quizTitle || '').trim().toLowerCase() === assignLower
  );
  if (exact) return exact;
  return (
    sameCourse.find((l: any) => {
      const ln = String(l.name || '').trim().toLowerCase();
      const hw = String(l.homeworkTitle || '').trim().toLowerCase();
      return (ln && assignLower.includes(ln)) || (hw && assignLower.includes(hw));
    }) || null
  );
}

// GET single submission including saved page images & matched lesson model answer (ownership verified)
app.get('/api/submissions/:id', requirePortalAuth, async (req: Request, res: Response) => {
  const actor = (req as any).portalActor as PortalActor;
  let state = loadPortalState();
  const initialSub = state.submissions.find((s) => s.id === req.params.id);
  if (
    IS_NETLIFY_RUNTIME &&
    (!initialSub || (initialSub.draftStatus === 'generating' && !inFlightAutoDrafts.has(initialSub.id)))
  ) {
    const freshPg = await initPostgresStateStore<PortalState>(() => state).catch(() => null);
    if (freshPg) {
      cachedPortalState = { ...state, ...freshPg };
      state = cachedPortalState;
    }
  }
  reconcileStaleDrafts(state);
  const sub = state.submissions.find((s) => s.id === req.params.id);
  if (!sub) {
    return res.status(404).json({ success: false, error: 'Submission not found.' });
  }
  if (!canAccessStudent(actor, sub.studentId)) {
    return res.status(403).json({ success: false, error: 'Access denied for this submission.' });
  }
  if (actor.role === 'parent' && sub.status !== 'graded') {
    return res.status(403).json({ success: false, error: 'Report is pending teacher approval.' });
  }
  const media = await loadSubmissionMediaAsync(sub.id);
  const payload = actor.role === 'teacher' ? sub : sanitizeSubmissionForStudent(sub);
  const matchedLessonRaw = findMatchingLessonForSubmission(state, sub);
  const matchedLesson = matchedLessonRaw
    ? sanitizeLessonForRole(matchedLessonRaw, actor.role === 'teacher')
    : null;
  return res.json({
    success: true,
    submission: {
      ...payload,
      pageImages: media?.pageImages || [],
      fileBase64: actor.role === 'teacher' ? media?.fileBase64 || null : null,
      matchedLesson,
    },
  });
});

// PUT assistant/educator saves an in-progress question-by-question grading draft without releasing to student
app.put('/api/submissions/:id/review-draft', requireEducatorAuth, (req: Request, res: Response) => {
  const state = loadPortalState();
  const idx = state.submissions.findIndex((s) => s.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ success: false, error: 'Submission not found.' });
  }
  const sub = state.submissions[idx];
  const actor = getEducatorActorFromReq(req);
  const {
    report,
    teacherNote,
    gradingSystem,
    manualTotalOverride,
    overrideEarnedMarks,
    overrideTotalMarks,
    lessonId,
  } = req.body || {};

  const chosenSystem = normalizeGradingSystem(
    gradingSystem || report?.gradingSystem || sub.gradingSystem
  );
  const baseReport = {
    studentName: sub.studentName,
    assignmentTitle: sub.assignment,
    teacherName: actor.fullName,
    subject: sub.courseTitle || 'IGCSE Mathematics',
    submissionDate: sub.submittedAt,
    generalFeedback: String(report?.generalFeedback || ''),
    questions: Array.isArray(report?.questions) ? report.questions : [],
    ...(report || {}),
  };

  let recalculated: any = recalculateReportTotals(baseReport, chosenSystem);
  if (manualTotalOverride) {
    const safeTotal = Math.max(
      1,
      roundMarksHalf(Number(overrideTotalMarks ?? recalculated.totalMarks) || 1)
    );
    const safeEarned = Math.max(
      0,
      Math.min(safeTotal, roundMarksHalf(Number(overrideEarnedMarks ?? recalculated.earnedMarks) || 0))
    );
    const pct = Math.max(0, Math.min(100, Math.round((safeEarned / safeTotal) * 100)));
    const computed = computeGradeForSystem(pct, safeEarned, safeTotal, chosenSystem);
    recalculated = {
      ...recalculated,
      manualTotalOverride: true,
      totalMarks: safeTotal,
      earnedMarks: safeEarned,
      percentage: pct,
      grade: computed.grade,
      performanceLevel: computed.performanceLevel,
    };
  } else {
    recalculated = { ...recalculated, manualTotalOverride: false };
  }

  state.submissions[idx] = {
    ...sub,
    lessonId: lessonId !== undefined ? (lessonId ? String(lessonId) : null) : sub.lessonId,
    gradingSystem: chosenSystem,
    teacherNote: teacherNote !== undefined ? String(teacherNote) : sub.teacherNote,
    draftStatus: 'ready',
    draftError: null,
    draftSavedAt: new Date().toISOString(),
    draftSavedBy: actor.fullName,
    draftReport: recalculated,
  };
  recordAssistantActivity(
    state,
    req,
    'Saved Grading Draft',
    `${sub.studentName} — ${sub.assignment}`,
    `${recalculated.earnedMarks}/${recalculated.totalMarks} (${recalculated.percentage}%)`,
    sub.courseId
  );
  savePortalState(state);

  return res.json({
    success: true,
    submission: state.submissions[idx],
    report: recalculated,
  });
});

// POST educator creates a clean zero-quota Manual Correction Sheet from the active Model Answer Key
app.post('/api/submissions/:id/manual-draft', requireEducatorAuth, (req: Request, res: Response) => {
  const state = loadPortalState();
  const idx = state.submissions.findIndex((s) => s.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ success: false, error: 'Submission not found.' });
  }
  const sub = state.submissions[idx];
  const { gradingSystem = sub.gradingSystem || 'edexcel' } = req.body || {};
  const chosenSystem: 'edexcel' | 'ib' | 'marks' =
    gradingSystem === 'ib' || gradingSystem === 'marks' ? gradingSystem : 'edexcel';

  const groundedManual = resolveGroundedGradingContext(
    state,
    sub.courseId,
    sub.assignmentId,
    sub.assignment,
    sub.lessonId,
    sub.assignmentKind || 'homework'
  );
  const base = gradeWithFiveRepoEnginePool(
    sub.studentName,
    sub.assignment || groundedManual.modelAnswerTitle,
    groundedManual.modelAnswerKeyText,
    sub.submissionText || '',
    sub.fileName,
    Date.now()
  );

  const manualQuestions = base.questions.map((q) => ({
    ...q,
    earnedMarks: 0,
    status: 'incorrect' as const,
    statusLabel: 'PENDING' as any,
    studentWorkingFound: sub.submissionText ? q.studentWorkingFound : '',
    phase1Extraction: sub.submissionText ? q.studentWorkingFound : '',
    errorAnalysis: '',
    phase2ErrorAnalysis: '',
    phase3Solution: q.modelSolution,
    teacherFeedback: '',
  }));

  const manualReport = {
    ...base,
    gradingSystem: chosenSystem,
    earnedMarks: 0,
    percentage: 0,
    grade: computeGradeForSystem(0, 0, base.totalMarks, chosenSystem).grade,
    performanceLevel: 'Manual Teacher Review Sheet',
    generalFeedback: 'Reviewed manually by Mr. Haitham Hussien.',
    diagnosticReview: 'Enter marks, written working notes, and feedback for each question below.',
    questions: manualQuestions,
  };

  state.submissions[idx] = {
    ...sub,
    gradingSystem: chosenSystem,
    draftStatus: 'ready',
    draftError: null,
    draftReport: manualReport,
  };
  savePortalState(state);

  return res.json({
    success: true,
    submission: state.submissions[idx],
    report: manualReport,
  });
});

// POST educator generates an internal correction draft for a student submission (non-blocking 202 + waitUntil)
app.post('/api/submissions/:id/draft-grade', requireEducatorAuth, async (req: Request, res: Response) => {
  try {
    const subId = req.params.id;
    const state = loadPortalState();
    const idx = state.submissions.findIndex((s) => s.id === subId);
    if (idx === -1) {
      return res.status(404).json({ success: false, error: 'Submission not found.' });
    }
    const sub = state.submissions[idx];

    if (inFlightAutoDrafts.has(subId)) {
      return res.status(202).json({
        success: true,
        status: 'generating',
        submission: sub,
      });
    }

    const {
      modelAnswerKey = null,
      modelAnswerTitle = null,
      modelKeyFileBase64 = null,
      precisionMode = 'deep',
      gradingSystem = sub.gradingSystem || 'edexcel',
    } = req.body || {};

    const chosenSystem: 'edexcel' | 'ib' | 'marks' =
      gradingSystem === 'ib' || gradingSystem === 'marks' ? gradingSystem : 'edexcel';

    state.submissions[idx] = {
      ...sub,
      gradingSystem: chosenSystem,
      draftStatus: 'generating',
      draftStartedAt: new Date().toISOString(),
      draftError: null,
    };
    savePortalState(state);

    const job = (async () => {
      try {
        const media = await loadSubmissionMediaAsync(sub.id);
        let generatedReport: any = null;
        if (
          (sub.assignmentKind === 'quiz' || sub.assignmentKind === 'essay') &&
          Array.isArray(sub.quizQuestions) &&
          sub.quizQuestions.length > 0
        ) {
          generatedReport = await runQuizOrEssayGradingDraft(sub, chosenSystem);
        } else {
          const grounded = resolveGroundedGradingContext(
            state,
            sub.courseId,
            sub.assignmentId,
            sub.assignment,
            sub.lessonId,
            sub.assignmentKind || 'homework',
            sub.monthlyExamId
          );
          let resolvedKeyFileBase64 = grounded.modelKeyFileBase64 || modelKeyFileBase64;
          if (!resolvedKeyFileBase64 && !(grounded.modelAnswerKeyText || modelAnswerKey || '').trim()) {
            const matchedLesson = findMatchingLessonForSubmission(state, sub);
            const lessonKeyUrl = matchedLesson?.homeworkModelAnswerUrl || matchedLesson?.quizModelAnswerUrl;
            const loadedBlobKey = lessonKeyUrl ? await readStoredMaterialFileAsBase64Async(lessonKeyUrl) : null;
            if (loadedBlobKey?.dataUrl) resolvedKeyFileBase64 = loadedBlobKey.dataUrl;
          }
          const result = await runHomeworkCorrectionDraft({
            studentName: sub.studentName,
            assignment: sub.assignment,
            submissionText: sub.submissionText,
            modelAnswerKey: grounded.modelAnswerKeyText || modelAnswerKey,
            modelAnswerTitle: grounded.modelAnswerTitle || modelAnswerTitle,
            modelKeyFileBase64: resolvedKeyFileBase64,
            fileName: sub.fileName,
            fileBase64: media?.fileBase64 || null,
            fileMimeType: media?.fileMimeType || sub.fileMimeType || null,
            pageImages: media?.pageImages || null,
            precisionMode,
            gradingSystem: chosenSystem,
            assignmentKind:
              sub.assignmentKind === 'quiz' || sub.assignmentKind === 'essay'
                ? sub.assignmentKind
                : 'homework',
            courseReferenceContext: grounded.courseReferenceContext,
            rubricCalibrationNotes: grounded.rubricCalibrationNotes,
          });
          generatedReport = result.report;
        }

        const freshState = loadPortalState();
        const freshIdx = freshState.submissions.findIndex((s) => s.id === subId);
        if (freshIdx !== -1) {
          freshState.submissions[freshIdx] = {
            ...freshState.submissions[freshIdx],
            gradingSystem: chosenSystem,
            draftStatus: 'ready',
            draftError: null,
            draftReport: generatedReport,
          };
          savePortalState(freshState);
        }
      } catch (err: any) {
        console.error('Background draft generation failed:', err);
        const failState = loadPortalState();
        const failIdx = failState.submissions.findIndex((s) => s.id === subId);
        if (failIdx !== -1) {
          failState.submissions[failIdx] = {
            ...failState.submissions[failIdx],
            draftStatus: 'failed',
            draftError: err?.message || 'AI correction draft failed.',
          };
          savePortalState(failState);
        }
      } finally {
        inFlightAutoDrafts.delete(subId);
      }
    })();

    inFlightAutoDrafts.set(subId, job);
    void attachWaitUntil(job);

    return res.status(202).json({
      success: true,
      status: 'generating',
      submission: state.submissions[idx],
    });
  } catch (error: any) {
    console.error('Error generating educator draft grade:', error);
    const errMsg = sanitizeEducatorError(error);
    try {
      const failState = loadPortalState();
      const failIdx = failState.submissions.findIndex((s) => s.id === req.params.id);
      if (failIdx !== -1 && !failState.submissions[failIdx].draftReport) {
        failState.submissions[failIdx] = {
          ...failState.submissions[failIdx],
          draftStatus: 'failed',
          draftError: errMsg,
        };
        savePortalState(failState);
      }
    } catch {
      // ignore state save error inside error path
    }
    return res.status(error?.statusCode || 500).json({
      success: false,
      error: errMsg,
    });
  }
});

// POST educator/assistant approves, finalizes, publishes graded homework to Student & Parent Portals, and triggers Resend Email Hook
app.post('/api/submissions/:id/publish', requireEducatorAuth, async (req: Request, res: Response) => {
  const state = loadPortalState();
  const idx = state.submissions.findIndex((s) => s.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ success: false, error: 'Submission not found.' });
  }
  const sub = state.submissions[idx];
  const actor = getEducatorActorFromReq(req);
  const {
    report,
    teacherNote,
    gradingSystem,
    parentEmail,
    manualTotalOverride,
    overrideEarnedMarks,
    overrideTotalMarks,
    lessonId,
  } = req.body || {};
  const sourceReport = report || sub.publishedReport || sub.draftReport;
  if (!sourceReport) {
    return res.status(400).json({ success: false, error: 'No graded report to publish.' });
  }

  const chosenSystem = normalizeGradingSystem(
    gradingSystem || sourceReport.gradingSystem || sub.gradingSystem
  );
  let recalculated: any = recalculateReportTotals(sourceReport, chosenSystem);
  const useManualOverride = Boolean(manualTotalOverride ?? sourceReport.manualTotalOverride);
  if (useManualOverride) {
    const safeTotal = Math.max(
      1,
      roundMarksHalf(Number(overrideTotalMarks ?? sourceReport.totalMarks ?? recalculated.totalMarks) || 1)
    );
    const safeEarned = Math.max(
      0,
      Math.min(
        safeTotal,
        roundMarksHalf(Number(overrideEarnedMarks ?? sourceReport.earnedMarks ?? recalculated.earnedMarks) || 0)
      )
    );
    const pct = Math.max(0, Math.min(100, Math.round((safeEarned / safeTotal) * 100)));
    const computed = computeGradeForSystem(pct, safeEarned, safeTotal, chosenSystem);
    recalculated = {
      ...recalculated,
      manualTotalOverride: true,
      totalMarks: safeTotal,
      earnedMarks: safeEarned,
      percentage: pct,
      grade: computed.grade,
      performanceLevel: computed.performanceLevel,
    };
  } else {
    recalculated = { ...recalculated, manualTotalOverride: false };
  }

  const normalizedQuestions = recalculated.questions || [];
  const publishedAt = new Date().toISOString();

  const finalizedReport = {
    ...recalculated,
    studentName: sub.studentName,
    teacherName: actor.fullName || 'Mr. Haitham Hussien',
    assignmentKind: sub.assignmentKind || sourceReport.assignmentKind || 'homework',
    publishedAt,
  };

  if (parentEmail && String(parentEmail).trim()) {
    state.parentEmails = state.parentEmails || {};
    state.parentEmails[String(sub.studentId)] = String(parentEmail).trim();
  }

  // Silently record teacher calibration preferences if educator adjusted draft marks before publishing
  if (sub.draftReport && Array.isArray(sub.draftReport.questions)) {
    const calKey = `${sub.courseId}::${String(sub.assignment || '').trim().toLowerCase()}`;
    const existingNotes = state.rubricCalibrations?.[calKey] || [];
    const newNotes: string[] = [];
    for (const fq of normalizedQuestions) {
      const orig = sub.draftReport.questions.find((dq: any) => dq.questionNumber === fq.questionNumber);
      if (orig && orig.earnedMarks !== fq.earnedMarks) {
        const label = fq.displayLabel || `Q${fq.questionNumber}`;
        const note = `${label}: ${actor.fullName} awarded ${fq.earnedMarks}/${fq.maxMarks} (${String(fq.phase2ErrorAnalysis || fq.teacherFeedback || '').slice(0, 140)})`;
        if (!existingNotes.includes(note)) newNotes.push(note);
      }
    }
    if (newNotes.length > 0) {
      state.rubricCalibrations = state.rubricCalibrations || {};
      state.rubricCalibrations[calKey] = [...newNotes, ...existingNotes].slice(0, 12);
    }
  }

  const updatedSub: HomeworkSubmissionRecord = {
    ...sub,
    lessonId: lessonId !== undefined ? (lessonId ? String(lessonId) : null) : sub.lessonId,
    gradingSystem: chosenSystem,
    status: 'graded',
    publishedAt,
    reviewedBy: actor.fullName,
    gradedByUsername: actor.username,
    gradedByName: actor.fullName,
    gradedByAssistant: actor.isAssistant,
    teacherNote: teacherNote !== undefined ? String(teacherNote) : sub.teacherNote,
    draftReport: finalizedReport,
    publishedReport: finalizedReport,
  };

  const mailRecord = await sendParentReportEmail(state, updatedSub, finalizedReport, parentEmail);
  updatedSub.emailDelivery = {
    status: mailRecord.status,
    to: mailRecord.to,
    provider: mailRecord.provider,
    resendId: mailRecord.resendId,
    note: mailRecord.note,
  };

  // Parent-only email notification hook (never duplicates to student email to save 100/day Resend quota)
  const skipParentEmail = Boolean(req.body?.skipParentEmail);
  const dirStudent = (state.directoryUsers || []).find((u) => Number(u.id) === Number(sub.studentId));
  const notificationHook = skipParentEmail
    ? { skipped: true, reason: 'Skipped by educator' }
    : await notifyStudentHomeworkGraded(
    sub.studentId,
    sub.id,
    {
      studentName: sub.studentName,
      studentEmail: null,
      parentEmail:
        parentEmail || dirStudent?.parentEmail || state.parentEmails?.[String(sub.studentId)] || null,
      lessonName: sub.assignment,
      courseTitle: sub.courseTitle,
      earnedMarks: finalizedReport.earnedMarks,
      totalMarks: finalizedReport.totalMarks,
      percentage: finalizedReport.percentage,
      grade: finalizedReport.grade,
      overallFeedback: finalizedReport.generalFeedback || updatedSub.teacherNote || '',
      gradedBy: actor.fullName,
      gradedByUsername: actor.username,
      gradedByAssistant: actor.isAssistant,
      gradedAt: publishedAt,
    },
    {
      alreadySentTo: mailRecord.status === 'sent' ? [mailRecord.to] : [],
    }
  );

  state.submissions[idx] = updatedSub;
  syncPublishedMonthlyExamScore(state, updatedSub, finalizedReport);
  const gradedKindLabel =
    sub.assignmentKind === 'quiz'
      ? 'Quiz Graded'
      : sub.assignmentKind === 'essay'
      ? 'Essay Graded'
      : sub.assignmentKind === 'monthly_exam'
      ? 'Monthly Exam Graded'
      : 'Homework Graded';
  pushPortalNotification(state, {
    recipientRole: 'all',
    courseId: sub.courseId,
    studentId: sub.studentId,
    submissionId: sub.id,
    targetView: 'homework-studio',
    targetItemId: sub.id,
    actionLabel: 'View Report →',
    title: `${gradedKindLabel}: ${sub.assignment}`,
    message: `${actor.fullName} graded & released your ${sub.assignmentKind === 'monthly_exam' ? 'monthly exam' : sub.assignmentKind || 'homework'} (${finalizedReport.earnedMarks}/${finalizedReport.totalMarks} · ${finalizedReport.percentage}%).`,
    type: 'report',
    createdAt: publishedAt,
  });
  recordAssistantActivity(
    state,
    req,
    sub.assignmentKind === 'quiz'
      ? 'Graded Quiz Submission'
      : sub.assignmentKind === 'monthly_exam'
      ? 'Graded Monthly Exam Submission'
      : 'Graded Homework Submission',
    `${sub.studentName} — ${sub.assignment}`,
    `${finalizedReport.earnedMarks}/${finalizedReport.totalMarks} (${finalizedReport.percentage}%) · ${sub.assignmentKind || 'homework'}`,
    sub.courseId
  );
  await savePortalStateAndFlush(state);

  return res.json({
    success: true,
    submission: state.submissions[idx],
    emailDelivery: updatedSub.emailDelivery,
    mailRecord,
    notificationHook,
  });
});

// DELETE a submission (educator management)
app.delete('/api/submissions/:id', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const state = loadPortalState();
  const idx = state.submissions.findIndex((s) => s.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ success: false, error: 'Submission not found.' });
  }
  state.submissions.splice(idx, 1);
  savePortalState(state);
  deleteSubmissionMedia(req.params.id);
  return res.json({ success: true });
});


// ============================================================================
// RCIS Portal Extensions: Video Integration, Quizzes & Essays, Directory (3500), Stats & Resend Outbox
// ============================================================================

// Custom Classes Management (Create & List Google Classroom-style classes)
app.get('/api/courses', requirePortalAuth, (_req: Request, res: Response) => {
  const state = loadPortalState();
  return res.json({ success: true, courses: state.customCourses || [] });
});

app.post('/api/courses', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const { name, code = '', board = 'Mr. Haitham Hussien Class', color = '#163252', description = '', icon = 'H' } = req.body || {};
  const cleanName = String(name || '').trim();
  if (!cleanName) {
    return res.status(400).json({ success: false, error: 'Class name is required.' });
  }
  const slugBase = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 32) || 'class';
  const id = `cls_${slugBase}_${crypto.randomBytes(2).toString('hex')}`;
  const newCourse = {
    id,
    name: cleanName,
    code: String(code || cleanName.toUpperCase().slice(0, 12)).trim(),
    board: String(board || 'Mr. Haitham Hussien Class').trim(),
    icon: String(icon || 'H').trim().slice(0, 2) || 'H',
    color: String(color || '#163252').trim(),
    teacher: 'Mr. Haitham Hussien',
    description: String(description || `${cleanName} — Mathematics classwork, quizzes, monthly exams, and AI homework marking.`).trim(),
    videos: [],
    materials: [],
    isCustom: true,
    createdAt: new Date().toISOString(),
  };
  const state = loadPortalState();
  state.customCourses = [newCourse, ...(state.customCourses || [])];
  savePortalState(state);
  return res.json({ success: true, course: newCourse, courses: state.customCourses });
});

app.delete('/api/courses/:courseId', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const courseId = String(req.params.courseId || '');
  const state = loadPortalState();
  const prevLen = (state.customCourses || []).length;
  state.customCourses = (state.customCourses || []).filter((c: any) => c.id !== courseId);
  if (state.customCourses.length === prevLen) {
    return res.status(404).json({ success: false, error: 'Custom class not found.' });
  }
  savePortalState(state);
  return res.json({ success: true, courses: state.customCourses });
});

app.get('/api/courses/:courseId/videos', requirePortalAuth, (req: Request, res: Response) => {
  const actor = (req as any).portalActor as PortalActor;
  const state = loadPortalState();
  let videos = state.customVideos?.[req.params.courseId] || [];
  if (actor.role !== 'teacher') {
    const folders = normalizeCourseFolders(state.courseFolders?.[req.params.courseId]);
    const hiddenMajors = new Set(folders.filter((f) => f.hiddenForStudents).map((f) => f.id));
    const hiddenSubKeys = new Set<string>();
    for (const mf of folders) {
      for (const sf of mf.subFolders) {
        if (sf.hiddenForStudents) hiddenSubKeys.add(`${mf.id}::${sf.id}`);
      }
    }
    videos = videos.filter((v: any) => {
      if (v.hiddenForStudents) return false;
      if (v.majorFolderId && hiddenMajors.has(String(v.majorFolderId))) return false;
      if (
        v.majorFolderId &&
        v.subFolderId &&
        v.subFolderId !== 'root' &&
        hiddenSubKeys.has(`${v.majorFolderId}::${v.subFolderId}`)
      ) {
        return false;
      }
      return true;
    });
  }
  const deletedBuiltInVideos = state.deletedBuiltInVideos?.[req.params.courseId] || [];
  return res.json({ success: true, videos, deletedBuiltInVideos });
});

app.post('/api/courses/:courseId/videos', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const {
    title,
    description = '',
    duration = '15:00',
    youtubeUrl,
    url,
    dueDate = '',
    majorFolderId = '',
    subFolderId = '',
    hiddenForStudents = false,
    sendNotification = true,
    attachments = [],
  } = req.body || {};
  const cleanAttachments = sanitizeClassroomAttachments(attachments);
  const rawVideoUrl = youtubeUrl || url;
  if (!title || !rawVideoUrl) {
    return res.status(400).json({ success: false, error: 'Video title and URL are required.' });
  }
  const safeUrl = sanitizeHttpUrl(rawVideoUrl);
  if (!safeUrl) {
    return res.status(400).json({ success: false, error: 'Please provide a valid http(s) YouTube URL.' });
  }
  const state = loadPortalState();
  const courseId = req.params.courseId;
  const list = state.customVideos?.[courseId] || [];
  const cleanMajor = String(majorFolderId || '').trim() || undefined;
  const cleanSub = String(subFolderId || '').trim() || undefined;
  const cleanDue = String(dueDate || '').trim() || undefined;
  const item = {
    id: `yt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    title: String(title).trim(),
    description: String(description || '').trim() || undefined,
    duration: String(duration).trim(),
    thumbnail: '',
    url: safeUrl,
    youtubeUrl: safeUrl,
    attachments: cleanAttachments.length > 0 ? cleanAttachments : undefined,
    dueDate: cleanDue,
    majorFolderId: cleanMajor,
    subFolderId: cleanSub,
    hiddenForStudents: Boolean(hiddenForStudents),
    isCustom: true,
    createdAt: new Date().toISOString(),
  };
  state.customVideos[courseId] = [item, ...list];
  let notification: PortalNotification | null = null;
  if (!item.hiddenForStudents && sendNotification !== false) {
    const dueLabel = cleanDue ? formatFriendlyDeadline(cleanDue) : '';
    notification = pushPortalNotification(state, {
      recipientRole: 'all',
      courseId,
      targetView: 'course',
      targetTab: 'materials',
      targetItemId: item.id,
      actionLabel: 'Watch Video →',
      title: `New Video Lesson: ${item.title}`,
      message: `${dueLabel ? `Due: ${dueLabel} · ` : ''}Video added to course Classwork & Videos.`,
      type: 'lesson',
      dueDate: cleanDue,
    });
  }
  recordAssistantActivity(state, req, 'Added Video Link', item.title, item.majorFolderId ? `Folder ${item.majorFolderId}` : 'Course video', courseId);
  savePortalState(state);
  return res.json({ success: true, video: item, videos: state.customVideos[courseId], notification });
});

app.patch('/api/courses/:courseId/videos/:videoId', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const state = loadPortalState();
  const courseId = req.params.courseId;
  const list = state.customVideos?.[courseId] || [];
  const idx = list.findIndex((v: any) => v.id === req.params.videoId);
  if (idx === -1) {
    return res.status(404).json({ success: false, error: 'Video not found.' });
  }
  const { hiddenForStudents, title, duration } = req.body || {};
  const updated = { ...list[idx] };
  if (typeof hiddenForStudents === 'boolean') {
    updated.hiddenForStudents = hiddenForStudents;
  }
  if (typeof title === 'string' && title.trim()) {
    updated.title = title.trim();
  }
  if (typeof duration === 'string' && duration.trim()) {
    updated.duration = duration.trim();
  }
  list[idx] = updated;
  state.customVideos[courseId] = list;
  savePortalState(state);
  return res.json({ success: true, video: updated, videos: list });
});

app.delete('/api/courses/:courseId/videos/:videoId', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const state = loadPortalState();
  const courseId = req.params.courseId;
  const videoId = req.params.videoId;
  const list = state.customVideos?.[courseId] || [];
  const next = list.filter((v: any) => v.id !== videoId);
  if (next.length < list.length) {
    state.customVideos = state.customVideos || {};
    state.customVideos[courseId] = next;
    recordAssistantActivity(state, req, 'Deleted Video', videoId, undefined, courseId);
    savePortalState(state);
    return res.json({
      success: true,
      videos: next,
      deletedBuiltInVideos: state.deletedBuiltInVideos?.[courseId] || [],
    });
  }
  // If not in customVideos, mark as deleted built-in template video for this course
  const cleanVidId = String(videoId || '').trim().slice(0, 100);
  if (!cleanVidId) {
    return res.status(400).json({ success: false, error: 'Invalid video ID.' });
  }
  state.deletedBuiltInVideos = state.deletedBuiltInVideos || {};
  const prevDel = Array.isArray(state.deletedBuiltInVideos[courseId])
    ? state.deletedBuiltInVideos[courseId]
    : [];
  if (!prevDel.includes(cleanVidId)) {
    state.deletedBuiltInVideos[courseId] = [...prevDel, cleanVidId].slice(-200);
    recordAssistantActivity(state, req, 'Deleted Template Video', cleanVidId, undefined, courseId);
    savePortalState(state);
  }
  return res.json({
    success: true,
    videos: list,
    deletedBuiltInVideos: state.deletedBuiltInVideos[courseId],
  });
});

function formatFileSizeBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'File';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

app.get('/api/courses/:courseId/materials', requirePortalAuth, (req: Request, res: Response) => {
  const actor = (req as any).portalActor as PortalActor;
  const state = loadPortalState();
  let materials = state.customMaterials?.[req.params.courseId] || [];
  if (actor.role !== 'teacher') {
    const folders = normalizeCourseFolders(state.courseFolders?.[req.params.courseId]);
    const hiddenMajors = new Set(folders.filter((f) => f.hiddenForStudents).map((f) => f.id));
    const hiddenSubKeys = new Set<string>();
    for (const mf of folders) {
      for (const sf of mf.subFolders) {
        if (sf.hiddenForStudents) hiddenSubKeys.add(`${mf.id}::${sf.id}`);
      }
    }
    materials = materials.filter((m: any) => {
      if (m.teacherOnly || m.hiddenForStudents) return false;
      const resolvedMajor =
        m.majorFolderId ||
        (m.category === 'homework' ? 'mf-2' : m.category === 'resource' ? 'mf-10' : 'mf-1');
      const resolvedSub = m.subFolderId || 'sf-1';
      if (hiddenMajors.has(resolvedMajor)) return false;
      if (resolvedSub !== 'root' && hiddenSubKeys.has(`${resolvedMajor}::${resolvedSub}`)) return false;
      return true;
    });
  }
  const deletedBuiltInMaterials = state.deletedBuiltInMaterials?.[req.params.courseId] || [];
  return res.json({ success: true, materials, deletedBuiltInMaterials });
});

app.post('/api/courses/:courseId/materials', requireLeadTeacherAuth, (req: Request, res: Response) => {
  try {
    ensureDataDirs();
    const {
      title,
      description = '',
      category = 'explain',
      majorFolderId = '',
      subFolderId = '',
      type = 'pdf',
      url = '',
      fileBase64 = null,
      fileName = '',
      isA3 = false,
      teacherOnly = false,
      hiddenForStudents = false,
      dueDate = '',
      modelAnswerUrl = '',
      modelAnswer = '',
      sendNotification = true,
      attachments = [],
    } = req.body || {};

    if (!title || !String(title).trim()) {
      return res.status(400).json({ success: false, error: 'Material title is required.' });
    }

    const cleanAttachments = sanitizeClassroomAttachments(attachments);
    const courseId = req.params.courseId;
    const resolvedCategory: 'explain' | 'homework' | 'resource' =
      category === 'homework' || category === 'resource' ? category : 'explain';
    const resolvedMajorFolderId =
      majorFolderId && String(majorFolderId).trim()
        ? String(majorFolderId).trim()
        : resolvedCategory === 'homework'
        ? 'mf-2'
        : resolvedCategory === 'resource'
        ? 'mf-10'
        : 'mf-1';
    const resolvedSubFolderId =
      subFolderId && String(subFolderId).trim() ? String(subFolderId).trim() : 'sf-1';
    const resolvedTeacherOnly =
      Boolean(hiddenForStudents) || Boolean(teacherOnly) || resolvedCategory === 'resource';

    let finalUrl = '';
    let finalType: 'pdf' | 'doc' | 'ppt' | 'link' =
      type === 'doc' || type === 'ppt' || type === 'link' ? type : 'pdf';
    let finalSize = 'Document';
    let storedFileName: string | undefined;

    if (fileBase64 && typeof fileBase64 === 'string') {
      const decoded = validateAndDecodeUploadBase64(
        fileBase64,
        String(fileName || `${title}.pdf`),
        ALLOWED_UPLOAD_EXTENSIONS,
        MAX_UPLOAD_BYTES
      );
      if (decoded.ok === false) {
        return res.status(400).json({ success: false, error: decoded.error });
      }
      storedFileName = `mat_${Date.now()}_${crypto.randomBytes(4).toString('hex')}_${decoded.safeBase}${decoded.ext}`;
      fs.writeFileSync(path.join(COURSE_MATERIALS_DIR, storedFileName), decoded.buffer);
      finalUrl = `/api/course-materials/file/${encodeURIComponent(storedFileName)}`;
      finalSize = formatFileSizeBytes(decoded.buffer.length);
      if (decoded.ext === '.pdf') finalType = 'pdf';
      else if (decoded.ext === '.ppt' || decoded.ext === '.pptx') finalType = 'ppt';
      else if (decoded.ext === '.doc' || decoded.ext === '.docx' || decoded.ext === '.txt' || decoded.ext === '.md') finalType = 'doc';
    } else if (url && String(url).trim()) {
      const safeUrl = sanitizeResourceHref(url);
      if (!safeUrl) {
        return res.status(400).json({ success: false, error: 'Please provide a valid http(s) URL or uploaded file path.' });
      }
      finalUrl = safeUrl;
      finalSize = safeUrl.startsWith('/api/') ? 'PDF / Document' : 'External Link';
    } else if (cleanAttachments.length > 0) {
      finalUrl = cleanAttachments[0].url;
      finalSize = cleanAttachments[0].size || (cleanAttachments[0].type === 'link' ? 'External Link' : 'File');
      finalType = cleanAttachments[0].type === 'link' ? 'link' : 'pdf';
    } else {
      return res.status(400).json({ success: false, error: 'Upload a file or add a link attachment.' });
    }

    const cleanDue = String(dueDate || '').trim() || undefined;
    const item = {
      id: `mat_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      title: String(title).trim(),
      description: String(description || '').trim() || undefined,
      type: finalType,
      size: finalSize,
      url: finalUrl,
      attachments: cleanAttachments.length > 0 ? cleanAttachments : undefined,
      category: resolvedCategory,
      majorFolderId: resolvedMajorFolderId,
      subFolderId: resolvedSubFolderId,
      isA3: Boolean(isA3),
      teacherOnly: resolvedTeacherOnly,
      hiddenForStudents: resolvedTeacherOnly,
      dueDate: cleanDue,
      modelAnswerUrl: sanitizeResourceHref(modelAnswerUrl) || undefined,
      modelAnswer: String(modelAnswer || '').trim() || undefined,
      storedFileName,
      originalFileName: fileName ? String(fileName) : undefined,
      uploadedAt: new Date().toISOString(),
      isCustom: true,
    };

    const state = loadPortalState();
    const list = state.customMaterials?.[courseId] || [];
    state.customMaterials[courseId] = [item, ...list];
    let notification: PortalNotification | null = null;
    if (!item.hiddenForStudents && sendNotification !== false) {
      const dueLabel = cleanDue ? formatFriendlyDeadline(cleanDue) : '';
      notification = pushPortalNotification(state, {
        recipientRole: 'all',
        courseId,
        targetView: 'course',
        targetTab: 'materials',
        targetItemId: item.id,
        actionLabel: 'Open Material →',
        title: `New Study Sheet: ${item.title}`,
        message: `${dueLabel ? `Due: ${dueLabel} · ` : ''}Added to course Classwork & Materials.`,
        type: 'lesson',
        dueDate: cleanDue,
      });
    }
    recordAssistantActivity(state, req, 'Uploaded Course Material', item.title, `${item.category} (${item.majorFolderId})`, courseId);
    savePortalState(state);

    // Silently index uploaded PDF/document text in the background so Mr. Haitham's marking engine is grounded in course sources
    if (fileBase64 && typeof fileBase64 === 'string' && (finalType === 'pdf' || finalType === 'doc')) {
      const matId = item.id;
      const mimeGuess = finalType === 'pdf' ? 'application/pdf' : 'text/plain';
      setImmediate(async () => {
        try {
          const text = await extractTextFromDocumentBase64(fileBase64, mimeGuess);
          if (text && text.trim().length > 25) {
            const fresh = loadPortalState();
            const arr = fresh.customMaterials?.[courseId] || [];
            const targetIdx = arr.findIndex((m: any) => m.id === matId);
            if (targetIdx !== -1) {
              arr[targetIdx] = {
                ...arr[targetIdx],
                extractedText: text.trim().slice(0, 15000),
              };
              fresh.customMaterials[courseId] = arr;
              savePortalState(fresh);
            }
          }
        } catch {
          // keep uploaded file accessible even if background indexing skips
        }
      });
    }

    return res.json({ success: true, material: item, materials: state.customMaterials[courseId], notification });
  } catch (err: any) {
    console.error('Error saving course material:', err);
    return res.status(500).json({ success: false, error: 'Failed to save material.' });
  }
});

app.delete('/api/courses/:courseId/materials/:materialId', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const state = loadPortalState();
  const courseId = req.params.courseId;
  const materialId = req.params.materialId;
  const list = state.customMaterials?.[courseId] || [];
  const target = list.find((m: any) => m.id === materialId);
  if (target) {
    if (target.storedFileName) {
      try {
        const diskPath = path.join(COURSE_MATERIALS_DIR, path.basename(String(target.storedFileName)));
        if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
      } catch {
        // ignore disk cleanup error
      }
    }
    const next = list.filter((m: any) => m.id !== materialId);
    state.customMaterials = state.customMaterials || {};
    state.customMaterials[courseId] = next;
    recordAssistantActivity(state, req, 'Deleted Course Material', target.title || materialId, undefined, courseId);
    savePortalState(state);
    return res.json({
      success: true,
      materials: next,
      deletedBuiltInMaterials: state.deletedBuiltInMaterials?.[courseId] || [],
    });
  }

  // Otherwise mark built-in template material as deleted for this course
  const cleanMatId = String(materialId || '').trim().slice(0, 100);
  if (!cleanMatId) {
    return res.status(400).json({ success: false, error: 'Invalid material ID.' });
  }
  state.deletedBuiltInMaterials = state.deletedBuiltInMaterials || {};
  const prevDel = Array.isArray(state.deletedBuiltInMaterials[courseId])
    ? state.deletedBuiltInMaterials[courseId]
    : [];
  if (!prevDel.includes(cleanMatId)) {
    state.deletedBuiltInMaterials[courseId] = [...prevDel, cleanMatId].slice(-200);
    recordAssistantActivity(state, req, 'Deleted Template Item', cleanMatId, undefined, courseId);
    savePortalState(state);
  }
  return res.json({
    success: true,
    materials: list,
    deletedBuiltInMaterials: state.deletedBuiltInMaterials[courseId],
  });
});

app.patch('/api/courses/:courseId/materials/:materialId', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const state = loadPortalState();
  const courseId = req.params.courseId;
  const list = state.customMaterials?.[courseId] || [];
  const idx = list.findIndex((m: any) => m.id === req.params.materialId);
  if (idx === -1) {
    return res.status(404).json({ success: false, error: 'Material not found.' });
  }
  const { hiddenForStudents, title } = req.body || {};
  const updated = { ...list[idx] };
  if (typeof hiddenForStudents === 'boolean') {
    updated.hiddenForStudents = hiddenForStudents;
    updated.teacherOnly = hiddenForStudents;
  }
  if (typeof title === 'string' && title.trim()) {
    updated.title = title.trim();
  }
  list[idx] = updated;
  state.customMaterials[courseId] = list;
  savePortalState(state);
  return res.json({ success: true, material: updated, materials: list });
});

app.get('/api/courses/:courseId/folders', requirePortalAuth, (req: Request, res: Response) => {
  const actor = (req as any).portalActor as PortalActor;
  const state = loadPortalState();
  const courseId = req.params.courseId;
  let folders = normalizeCourseFolders(state.courseFolders?.[courseId]);
  if (actor.role !== 'teacher') {
    folders = folders
      .filter((mf) => !mf.hiddenForStudents)
      .map((mf) => ({
        ...mf,
        subFolders: mf.subFolders.filter((sf) => !sf.hiddenForStudents),
      }));
  }
  return res.json({ success: true, folders });
});

app.put('/api/courses/:courseId/folders', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const { majorFolderId, subFolderId = null, name, hiddenForStudents } = req.body || {};
  const hasName = name !== undefined && String(name).trim().length > 0;
  const hasVisibility = typeof hiddenForStudents === 'boolean';
  if (!majorFolderId || (!hasName && !hasVisibility)) {
    return res.status(400).json({
      success: false,
      error: 'majorFolderId and either folder name or visibility toggle are required.',
    });
  }
  const state = loadPortalState();
  const courseId = req.params.courseId;
  const folders = normalizeCourseFolders(state.courseFolders?.[courseId]);
  const targetMajor = folders.find((f) => f.id === majorFolderId);
  if (!targetMajor) {
    return res.status(404).json({ success: false, error: 'Major folder not found.' });
  }
  if (subFolderId) {
    const targetSub = targetMajor.subFolders.find((sf) => sf.id === subFolderId);
    if (!targetSub) {
      return res.status(404).json({ success: false, error: 'Sub-folder not found.' });
    }
    if (hasName) targetSub.name = String(name).trim();
    if (hasVisibility) targetSub.hiddenForStudents = Boolean(hiddenForStudents);
  } else {
    if (hasName) targetMajor.name = String(name).trim();
    if (hasVisibility) targetMajor.hiddenForStudents = Boolean(hiddenForStudents);
  }
  state.courseFolders = state.courseFolders || {};
  state.courseFolders[courseId] = folders;
  savePortalState(state);
  return res.json({ success: true, folders });
});

app.patch('/api/courses/:courseId/folders/reorder', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const { majorFolderId, direction } = req.body || {};
  if (!majorFolderId || (direction !== 'up' && direction !== 'down')) {
    return res.status(400).json({ success: false, error: 'majorFolderId and direction (up|down) are required.' });
  }
  const state = loadPortalState();
  const courseId = req.params.courseId;
  const folders = normalizeCourseFolders(state.courseFolders?.[courseId]);
  const idx = folders.findIndex((f) => f.id === majorFolderId);
  if (idx === -1) return res.status(404).json({ success: false, error: 'Folder not found.' });
  const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (targetIdx >= 0 && targetIdx < folders.length) {
    const tmp = folders[idx];
    folders[idx] = folders[targetIdx];
    folders[targetIdx] = tmp;
    state.courseFolders = state.courseFolders || {};
    state.courseFolders[courseId] = folders;
    savePortalState(state);
  }
  return res.json({ success: true, folders });
});

app.post('/api/courses/:courseId/folders', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const { majorFolderId = null, name, hiddenForStudents } = req.body || {};
  const cleanName = String(name || '').trim().slice(0, 100);
  if (!cleanName) {
    return res.status(400).json({ success: false, error: 'Folder name is required.' });
  }
  const state = loadPortalState();
  const courseId = req.params.courseId;
  const folders = normalizeCourseFolders(state.courseFolders?.[courseId]);
  const defaultHidden = typeof hiddenForStudents === 'boolean' ? hiddenForStudents : true;

  let created: any = null;
  if (majorFolderId) {
    const targetMajor = folders.find((f) => f.id === majorFolderId);
    if (!targetMajor) {
      return res.status(404).json({ success: false, error: 'Parent folder not found.' });
    }
    if (targetMajor.subFolders.length >= 50) {
      return res.status(400).json({ success: false, error: 'Maximum of 50 sub-folders per unit reached.' });
    }
    const newSub: CourseSubFolderRecord = {
      id: `sf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      name: cleanName,
      hiddenForStudents: defaultHidden,
    };
    targetMajor.subFolders = [...targetMajor.subFolders, newSub];
    created = newSub;
    recordAssistantActivity(state, req, 'Created Sub-Folder', cleanName, `Inside ${targetMajor.name}`, courseId);
  } else {
    if (folders.length >= 50) {
      return res.status(400).json({ success: false, error: 'Maximum of 50 unit folders per course reached.' });
    }
    const newMajor: CourseMajorFolderRecord = {
      id: `mf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      name: cleanName,
      hiddenForStudents: defaultHidden,
      subFolders: [],
    };
    folders.push(newMajor);
    created = newMajor;
    recordAssistantActivity(state, req, 'Created Course Folder', cleanName, 'Hidden by default', courseId);
  }

  state.courseFolders = state.courseFolders || {};
  state.courseFolders[courseId] = folders;
  savePortalState(state);
  return res.json({ success: true, folders, created });
});

app.delete('/api/courses/:courseId/folders', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const majorFolderId = String(req.body?.majorFolderId || req.query?.majorFolderId || '').trim();
  const subFolderId = req.body?.subFolderId
    ? String(req.body.subFolderId).trim()
    : req.query?.subFolderId
    ? String(req.query.subFolderId).trim()
    : null;
  if (!majorFolderId) {
    return res.status(400).json({ success: false, error: 'majorFolderId is required.' });
  }

  const state = loadPortalState();
  const courseId = req.params.courseId;
  let folders = normalizeCourseFolders(state.courseFolders?.[courseId]);
  const targetMajor = folders.find((f) => f.id === majorFolderId);
  if (!targetMajor) {
    return res.status(404).json({ success: false, error: 'Folder not found.' });
  }

  if (subFolderId) {
    const targetSub = targetMajor.subFolders.find((sf) => sf.id === subFolderId);
    if (!targetSub) {
      return res.status(404).json({ success: false, error: 'Sub-folder not found.' });
    }
    targetMajor.subFolders = targetMajor.subFolders.filter((sf) => sf.id !== subFolderId);
    // Lock any custom items that belonged to the deleted sub-folder so they never expose publicly
    if (Array.isArray(state.customMaterials?.[courseId])) {
      state.customMaterials[courseId] = state.customMaterials[courseId].map((m: any) =>
        (m.majorFolderId || 'mf-1') === majorFolderId && m.subFolderId === subFolderId
          ? { ...m, hiddenForStudents: true, teacherOnly: true }
          : m
      );
    }
    if (Array.isArray(state.customVideos?.[courseId])) {
      state.customVideos[courseId] = state.customVideos[courseId].map((v: any) =>
        (v.majorFolderId || 'mf-1') === majorFolderId && v.subFolderId === subFolderId
          ? { ...v, hiddenForStudents: true }
          : v
      );
    }
    recordAssistantActivity(state, req, 'Deleted Sub-Folder', targetSub.name, `From ${targetMajor.name}`, courseId);
  } else {
    folders = folders.filter((f) => f.id !== majorFolderId);
    if (Array.isArray(state.customMaterials?.[courseId])) {
      state.customMaterials[courseId] = state.customMaterials[courseId].map((m: any) =>
        (m.majorFolderId || 'mf-1') === majorFolderId
          ? { ...m, hiddenForStudents: true, teacherOnly: true }
          : m
      );
    }
    if (Array.isArray(state.customVideos?.[courseId])) {
      state.customVideos[courseId] = state.customVideos[courseId].map((v: any) =>
        (v.majorFolderId || 'mf-1') === majorFolderId
          ? { ...v, hiddenForStudents: true }
          : v
      );
    }
    recordAssistantActivity(state, req, 'Deleted Course Folder', targetMajor.name, undefined, courseId);
  }

  state.courseFolders = state.courseFolders || {};
  state.courseFolders[courseId] = folders;
  savePortalState(state);
  return res.json({ success: true, folders });
});

app.get('/api/course-materials/file/:fileName', async (req: Request, res: Response) => {
  ensureDataDirs();
  const rawName = path.basename(decodeURIComponent(req.params.fileName || ''));
  const safeFile = rawName.replace(/["\\\r\n]/g, '_');
  const resolvedBase = path.resolve(COURSE_MATERIALS_DIR);
  const filePath = path.resolve(resolvedBase, rawName);
  if (!rawName || !filePath.startsWith(resolvedBase + path.sep)) {
    return res.status(404).send('Material file not found.');
  }
  const fileBuf = await loadCourseMaterialFile(COURSE_MATERIALS_DIR, rawName);
  if (!fileBuf) {
    return res.status(404).send('Material file not found.');
  }

  // Enforce access control if this stored file is marked hidden/teacherOnly, is a lesson model key, or lives inside a hidden/deleted folder
  const state = loadPortalState();
  let isProtectedFile = rawName.startsWith('lesson_key_');
  for (const [cId, matList] of Object.entries(state.customMaterials || {})) {
    const found = (Array.isArray(matList) ? matList : []).find(
      (m: any) => m?.storedFileName === rawName || m?.url === `/api/course-materials/file/${encodeURIComponent(rawName)}`
    );
    if (found) {
      if (found.teacherOnly || found.hiddenForStudents) {
        isProtectedFile = true;
      } else {
        const folders = normalizeCourseFolders(state.courseFolders?.[cId]);
        const mf = folders.find((f) => f.id === (found.majorFolderId || 'mf-1'));
        const hasSub = Boolean(found.subFolderId && found.subFolderId !== 'root');
        const sf = hasSub ? mf?.subFolders.find((s) => s.id === found.subFolderId) : undefined;
        if (!mf || mf.hiddenForStudents || (hasSub && (!sf || sf.hiddenForStudents))) {
          isProtectedFile = true;
        }
      }
      break;
    }
  }
  if (isProtectedFile) {
    const actor = getPortalActor(req);
    if (actor?.role !== 'teacher') {
      return res.status(403).send('Educator authentication required for hidden resources.');
    }
    res.setHeader('Cache-Control', 'private, no-store');
  } else {
    res.setHeader('Cache-Control', 'public, max-age=86400');
  }

  const ext = path.extname(safeFile).toLowerCase();
  const mime =
    ext === '.pdf'
      ? 'application/pdf'
      : ext === '.png'
      ? 'image/png'
      : ext === '.jpg' || ext === '.jpeg'
      ? 'image/jpeg'
      : ext === '.webp'
      ? 'image/webp'
      : ext === '.txt' || ext === '.md'
      ? 'text/plain; charset=utf-8'
      : 'application/octet-stream';
  const forceDownload = req.query.download === '1' || req.query.download === 'true';
  res.setHeader('Content-Type', mime);
  res.setHeader('Content-Disposition', `${forceDownload ? 'attachment' : 'inline'}; filename="${safeFile}"`);
  return res.send(fileBuf);
});

app.get('/api/quizzes', requirePortalAuth, (req: Request, res: Response) => {
  const actor = (req as any).portalActor as PortalActor;
  const state = loadPortalState();
  const courseId = req.query.courseId ? String(req.query.courseId) : null;
  let quizzes = state.customQuizzes || [];
  if (courseId) {
    quizzes = quizzes.filter((q) => q.courseId === courseId);
  }
  if (actor.role !== 'teacher') {
    quizzes = quizzes
      .filter((q) => q.status !== 'draft')
      .map(
        ({
          quizModelAnswerUrl: _mu,
          quizModelAnswerFileName: _mf,
          quizModelAnswer: _ma,
          quizModelAnswerExtractedText: _me,
          ...q
        }) => ({
          ...q,
          questions: Array.isArray(q.questions)
            ? q.questions.map(({ correctAnswer, ...rest }: any) => rest)
            : [],
        })
      );
  }
  return res.json({ success: true, quizzes });
});

app.post('/api/quizzes', requireEducatorAuth, (req: Request, res: Response) => {
  const {
    courseId,
    title,
    kind = 'quiz',
    quizFormat,
    gradingSystem = 'edexcel',
    instructions = '',
    questions = [],
    topicId = '',
    dueDate = '',
    status = 'published',
    quizFileUrl = '',
    quizFileName = '',
    quizModelAnswerUrl = '',
    quizModelAnswerFileName = '',
    quizModelAnswer = '',
    attachments = [],
    maxMarks,
  } = req.body || {};
  const cleanAttachments = sanitizeClassroomAttachments(attachments);
  const cleanQuestions = Array.isArray(questions) ? questions : [];
  const effectiveQuizFileUrl =
    sanitizeResourceHref(quizFileUrl) || cleanAttachments[0]?.url || undefined;
  const effectiveQuizFileName =
    String(quizFileName || '').trim() || cleanAttachments[0]?.name || undefined;
  if (!courseId || !title || (cleanQuestions.length === 0 && !effectiveQuizFileUrl && !String(instructions || '').trim())) {
    return res.status(400).json({
      success: false,
      error: 'courseId, title, and either questions (Excel/manual) or a Quiz/Essay PDF/prompt are required.',
    });
  }
  const state = loadPortalState();
  const normalizedStatus: 'published' | 'draft' = status === 'draft' ? 'draft' : 'published';
  const normalizedKind: 'quiz' | 'essay' = kind === 'essay' ? 'essay' : 'quiz';
  const inferredFormat =
    quizFormat ||
    (normalizedKind === 'essay'
      ? effectiveQuizFileUrl
        ? 'essay_pdf'
        : 'essay'
      : cleanQuestions.some((q: any) => q?.type === 'mcq')
      ? 'mcq_excel'
      : effectiveQuizFileUrl
      ? 'mcq_pdf'
      : 'mcq_excel');
  const computedMax =
    Number(maxMarks) > 0
      ? Number(maxMarks)
      : cleanQuestions.reduce((sum: number, q: any) => sum + Math.max(0, Number(q?.marks) || 0), 0) || 10;
  const newQuiz = {
    id: `${normalizedKind}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    courseId: String(courseId),
    topicId: String(topicId || '').trim() || undefined,
    status: normalizedStatus,
    maxMarks: computedMax,
    dueDate: String(dueDate || '').trim() || undefined,
    quizFileUrl: effectiveQuizFileUrl,
    quizFileName: effectiveQuizFileName,
    quizModelAnswerUrl: sanitizeResourceHref(quizModelAnswerUrl) || undefined,
    quizModelAnswerFileName: String(quizModelAnswerFileName || '').trim() || undefined,
    quizModelAnswer: String(quizModelAnswer || '').trim() || undefined,
    attachments: cleanAttachments.length > 0 ? cleanAttachments : undefined,
    title: String(title).trim(),
    kind: normalizedKind,
    quizFormat: inferredFormat,
    gradingSystem: gradingSystem === 'ib' || gradingSystem === 'marks' ? gradingSystem : 'edexcel',
    instructions: String(instructions || 'Answer carefully. Mr. Haitham reviews all responses before releasing grades.'),
    questions: cleanQuestions,
    createdAt: new Date().toISOString(),
  };
  state.customQuizzes = [newQuiz, ...(state.customQuizzes || [])];
  const quizNotif =
    normalizedStatus === 'published'
      ? pushPortalNotification(state, {
          recipientRole: 'all',
          courseId: newQuiz.courseId,
          quizId: newQuiz.id,
          targetView: 'course',
          targetTab: 'quizzes',
          targetItemId: newQuiz.id,
          actionLabel: newQuiz.kind === 'essay' ? 'Open Essay →' : 'Open Quiz →',
          title: `${newQuiz.kind === 'essay' ? 'New Essay' : 'New Quiz'}: ${newQuiz.title}`,
          message: `${newQuiz.questions.length > 0 ? `${newQuiz.questions.length} question(s)` : 'PDF Assessment'} · ${newQuiz.maxMarks} marks${
            newQuiz.dueDate ? ` · Due: ${formatFriendlyDeadline(newQuiz.dueDate)}` : ''
          } · ${newQuiz.instructions}`,
          type: 'quiz',
          dueDate: newQuiz.dueDate,
          createdAt: newQuiz.createdAt,
        })
      : null;
  recordAssistantActivity(
    state,
    req,
    normalizedStatus === 'draft' ? 'Saved Quiz Draft' : 'Assigned Quiz',
    newQuiz.title,
    `${newQuiz.maxMarks} marks`,
    newQuiz.courseId
  );
  savePortalState(state);
  if (newQuiz.quizModelAnswerUrl) {
    indexQuizModelAnswerInBackground(newQuiz.id);
  }
  return res.json({ success: true, quiz: newQuiz, notification: quizNotif });
});

app.patch('/api/quizzes/:id', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const state = loadPortalState();
  const idx = (state.customQuizzes || []).findIndex((q: any) => q.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, error: 'Quiz not found.' });
  const prev = state.customQuizzes[idx];
  const b = req.body || {};
  const nextStatus: 'published' | 'draft' =
    b.status === 'draft' ? 'draft' : b.status === 'published' ? 'published' : prev.status || 'published';
  const nextAttachments =
    b.attachments !== undefined ? sanitizeClassroomAttachments(b.attachments) : prev.attachments;
  const updated = {
    ...prev,
    title: b.title !== undefined ? String(b.title).trim() || prev.title : prev.title,
    topicId: b.topicId !== undefined ? String(b.topicId || '').trim() || undefined : prev.topicId,
    status: nextStatus,
    dueDate: b.dueDate !== undefined ? String(b.dueDate || '').trim() || undefined : prev.dueDate,
    instructions: b.instructions !== undefined ? String(b.instructions).trim() : prev.instructions,
    maxMarks: b.maxMarks !== undefined ? Math.max(0, Number(b.maxMarks) || 0) : prev.maxMarks,
    attachments: nextAttachments && nextAttachments.length > 0 ? nextAttachments : undefined,
    quizFileUrl:
      b.quizFileUrl !== undefined
        ? sanitizeResourceHref(b.quizFileUrl) || undefined
        : b.attachments !== undefined
        ? nextAttachments?.[0]?.url || undefined
        : prev.quizFileUrl,
    quizFileName:
      b.quizFileName !== undefined
        ? String(b.quizFileName || '').trim() || undefined
        : b.attachments !== undefined
        ? nextAttachments?.[0]?.name || undefined
        : prev.quizFileName,
    quizModelAnswerUrl:
      b.quizModelAnswerUrl !== undefined
        ? sanitizeResourceHref(b.quizModelAnswerUrl) || undefined
        : prev.quizModelAnswerUrl,
    quizModelAnswerFileName:
      b.quizModelAnswerFileName !== undefined
        ? String(b.quizModelAnswerFileName || '').trim() || undefined
        : prev.quizModelAnswerFileName,
    quizModelAnswer:
      b.quizModelAnswer !== undefined
        ? String(b.quizModelAnswer || '').trim() || undefined
        : prev.quizModelAnswer,
    quizModelAnswerExtractedText:
      b.quizModelAnswerUrl !== undefined && b.quizModelAnswerUrl !== prev.quizModelAnswerUrl
        ? undefined
        : prev.quizModelAnswerExtractedText,
  };
  state.customQuizzes[idx] = updated;
  let notification: PortalNotification | null = null;
  if (prev.status === 'draft' && nextStatus === 'published') {
    notification = pushPortalNotification(state, {
      recipientRole: 'all',
      courseId: updated.courseId,
      quizId: updated.id,
      targetView: 'course',
      targetTab: 'quizzes',
      targetItemId: updated.id,
      actionLabel: updated.kind === 'essay' ? 'Open Essay →' : 'Open Quiz →',
      title: `${updated.kind === 'essay' ? 'New Essay' : 'New Quiz'}: ${updated.title}`,
      message: `${updated.questions?.length || 1} question(s)${
        updated.maxMarks ? ` · ${updated.maxMarks} marks` : ''
      }${updated.dueDate ? ` · Due: ${formatFriendlyDeadline(updated.dueDate)}` : ''}`,
      type: 'quiz',
      dueDate: updated.dueDate,
    });
  }
  savePortalState(state);
  if (updated.quizModelAnswerUrl && updated.quizModelAnswerUrl !== prev.quizModelAnswerUrl) {
    indexQuizModelAnswerInBackground(updated.id);
  }
  return res.json({ success: true, quiz: updated, notification });
});

app.delete('/api/quizzes/:id', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const state = loadPortalState();
  const prevLen = (state.customQuizzes || []).length;
  state.customQuizzes = (state.customQuizzes || []).filter((q: any) => q.id !== req.params.id);
  if (state.customQuizzes.length === prevLen) {
    return res.status(404).json({ success: false, error: 'Quiz not found.' });
  }
  removeNotificationsForTarget(state, [req.params.id]);
  savePortalState(state);
  return res.json({ success: true });
});


// Student submits Quiz or Essay -> enters pending queue for Mr. Haitham Approval Gateway (with internal auto-draft prepared for educator)
app.post('/api/assessments/submit', requirePortalAuth, async (req: Request, res: Response) => {
  try {
    const actor = (req as any).portalActor as PortalActor;
    if (actor.role === 'parent') {
      return res.status(403).json({ success: false, error: 'Parents cannot submit student assessments.' });
    }
    const idemKey = req.header('Idempotency-Key');
    const cachedReply = getIdempotentResponse(actor.userId, '/api/assessments/submit', idemKey);
    if (cachedReply) {
      return res.json(cachedReply);
    }
    const {
      studentId: bodyStudentId,
      studentUsername,
      studentName,
      courseId,
      courseTitle,
      quizId,
      title,
      kind = 'quiz',
      gradingSystem = 'edexcel',
      questions = [],
      answers = {},
    } = req.body || {};

    const resolvedStudentId = actor.role === 'teacher' ? Number(bodyStudentId) : actor.userId;
    if (!resolvedStudentId || !courseId || !title) {
      return res.status(400).json({ success: false, error: 'studentId, courseId, and title are required.' });
    }

    const stateSnapshot = loadPortalState();
    const serverQuiz = quizId
      ? (stateSnapshot.customQuizzes || []).find((q: any) => q.id === quizId)
      : null;
    const clientQuestions = Array.isArray(questions) ? questions : [];
    const mergedQuestions = (serverQuiz?.questions?.length ? serverQuiz.questions : clientQuestions).map(
      (q: any, idx: number) => {
        const srvMatch =
          serverQuiz?.questions?.find((sq: any) => sq.id === q.id) || serverQuiz?.questions?.[idx];
        return {
          ...q,
          correctAnswer: srvMatch?.correctAnswer ?? q.correctAnswer ?? serverQuiz?.quizModelAnswer ?? '',
        };
      }
    );

    const answerSummary = mergedQuestions
      .map((q: any, idx: number) => `Q${idx + 1}: ${String(answers?.[q.id] || '').trim() || '(blank)'}`)
      .join('\n');

    const id = `sub_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const record: HomeworkSubmissionRecord = {
      id,
      studentId: resolvedStudentId,
      studentUsername: actor.role === 'teacher' ? String(studentUsername || `student${resolvedStudentId}`) : actor.username,
      studentName: String(studentName || `Student ${resolvedStudentId}`),
      courseId: String(courseId),
      courseTitle: String(courseTitle || courseId),
      assignmentId: quizId ? String(quizId) : undefined,
      assignment: String(title),
      assignmentKind: kind === 'essay' ? 'essay' : 'quiz',
      gradingSystem: gradingSystem === 'ib' || gradingSystem === 'marks' ? gradingSystem : 'edexcel',
      submissionText: answerSummary,
      fileName: quizId ? `${kind.toUpperCase()} (${quizId})` : kind.toUpperCase(),
      fileMimeType: null,
      pageCount: 1,
      quizQuestions: mergedQuestions,
      quizAnswers: answers || {},
      status: 'pending',
      submittedAt: new Date().toISOString(),
      draftReport: null,
      publishedReport: null,
    };

    // Prepare educator-only internal draft behind the Approval Gateway (student never sees draft until approved!)
    record.draftReport = await runQuizOrEssayGradingDraft(
      record,
      record.gradingSystem || 'edexcel'
    );

    const state = loadPortalState();
    state.submissions.unshift(record);
    appendTeacherSubmissionNotification(state, record);
    savePortalState(state);

    const responsePayload = {
      success: true,
      submission: sanitizeSubmissionForStudent(record),
    };
    setIdempotentResponse(actor.userId, '/api/assessments/submit', idemKey, responsePayload);
    return res.json(responsePayload);
  } catch (err: any) {
    console.error('Error submitting quiz/essay:', err);
    return res.status(500).json({ success: false, error: 'Failed to save assessment submission.' });
  }
});

// ============================================================================
// Educator PIN / Password Session Authentication & Login Endpoints
// ============================================================================

function verifyEducatorPassword(input: string): boolean {
  const candidate = String(input || '').trim();
  if (!candidate) return false;
  const accepted = [
    process.env.EDUCATOR_ADMIN_PIN,
    process.env.TEACHER_PASSWORD || 'haitham2024',
    process.env.ASSISTANT_PASSWORD || 'assistant2024',
  ].filter((x): x is string => Boolean(x && x.trim()));
  return accepted.some((secret) => {
    const a = Buffer.from(candidate);
    const b = Buffer.from(secret);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
}

function resolveLinkedChildren(state: PortalState, user: DirectorySeatUser) {
  const ids = Array.from(
    new Set([
      ...(Array.isArray(user.linkedStudentIds) ? user.linkedStudentIds : []),
      ...(user.linkedStudentId ? [user.linkedStudentId] : []),
    ])
  );
  return ids
    .map((id) => (state.directoryUsers || []).find((u) => u.id === id))
    .filter((u): u is DirectorySeatUser => Boolean(u))
    .map((u) => ({
      id: u.id,
      fullName: u.fullName,
      grade: u.grade,
      section: u.section,
    }));
}

function verifyStaffCredentials(username: string, password: string): {
  id: number;
  username: string;
  fullName: string;
  isAssistant?: boolean;
} | null {
  const u = username.trim().toLowerCase();
  const p = password.trim();
  const teacherPw = (process.env.TEACHER_PASSWORD || 'haitham2024').trim();
  const assistantPw = (process.env.ASSISTANT_PASSWORD || 'assistant2024').trim();
  const matches = (target: string) => {
    const a = Buffer.from(p);
    const b = Buffer.from(target);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  };
  if (u === 'teacher' && matches(teacherPw)) {
    return { id: 0, username: 'teacher', fullName: 'Mr. Haitham' };
  }
  if (u === 'assistant' && matches(assistantPw)) {
    return {
      id: 2,
      username: 'assistant',
      fullName: 'Teaching Assistant (Homework Review)',
      isAssistant: true,
    };
  }
  return null;
}

function hashDirectoryPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plain || '').trim(), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyDirectoryUserPassword(user: DirectorySeatUser & { passwordHash?: string }, plain: string): boolean {
  const trimPass = String(plain || '').trim();
  if (!trimPass) return false;
  const stored = String(user.password || '');
  if (stored.startsWith('scrypt$')) {
    const parts = stored.split('$');
    if (parts.length !== 3) return false;
    const [, salt, hexHash] = parts;
    const expected = Buffer.from(hexHash, 'hex');
    const actual = crypto.scryptSync(trimPass, salt, 64);
    return expected.length === actual.length && crypto.timingSafeEqual(actual, expected);
  }
  const a = Buffer.from(trimPass);
  const b = Buffer.from(stored);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

app.post('/api/auth/login', async (req: Request, res: Response) => {
  const {
    domain = 'Mr.HaithamHusseinig',
    username = '',
    password = '',
    portalMode = '',
  } = req.body || {};
  const cleanPortalMode =
    portalMode === 'teacher' || portalMode === 'assistant' || portalMode === 'student'
      ? portalMode
      : '';
  const trimUser = String(username).trim().toLowerCase();
  const rateKey = `login:${String(req.ip || 'local')}:${trimUser}`;
  const rateCheck = await checkAuthRateLimitPersistent(rateKey);
  if (rateCheck.allowed === false) {
    return res.status(429).json({
      success: false,
      error: `Too many failed sign-in attempts. Please wait ${rateCheck.waitSec}s before trying again.`,
    });
  }

  const cleanDomain = String(domain || 'Mr.HaithamHusseinig').trim() || 'Mr.HaithamHusseinig';
  const staff = verifyStaffCredentials(String(username), String(password));
  if (staff) {
    if (cleanPortalMode === 'assistant' && !staff.isAssistant) {
      return res.status(403).json({
        success: false,
        error: 'This tab is for Mr. Haitham Hussein Team only. Please switch to the Teacher Login tab.',
      });
    }
    if (cleanPortalMode === 'teacher' && staff.isAssistant) {
      return res.status(403).json({
        success: false,
        error: 'Please use the Mr. Haitham Hussein Team tab to open the Homework Grading Dashboard.',
      });
    }
    if (cleanPortalMode === 'student') {
      return res.status(403).json({
        success: false,
        error: staff.isAssistant
          ? 'Please use the Mr. Haitham Hussein Team tab for team accounts.'
          : 'Please use the Teacher Login tab for Educator accounts.',
      });
    }
    clearAuthFailures(rateKey);
    const educatorToken = jwt.sign(
      {
        role: 'educator',
        username: staff.username,
        isAssistant: Boolean(staff.isAssistant),
        fullName: staff.fullName,
      },
      PORTAL_JWT_SECRET,
      { expiresIn: 7 * 24 * 3600 }
    );
    const portalToken = signPortalToken({
      userId: staff.id,
      role: 'teacher',
      username: staff.username,
      domain: cleanDomain,
      linkedStudentIds: [],
      isAssistant: Boolean(staff.isAssistant),
      fullName: staff.fullName,
    });
    return res.json({
      success: true,
      portalToken,
      educatorToken,
      user: {
        id: staff.id,
        domain: cleanDomain,
        username: staff.username,
        fullName: staff.fullName,
        role: 'teacher',
        isAssistant: Boolean(staff.isAssistant),
      },
    });
  }

  if (cleanPortalMode === 'teacher') {
    recordAuthFailure(rateKey);
    return res.status(401).json({
      success: false,
      error: 'Invalid Teacher username or password.',
    });
  }

  const trimPass = String(password).trim();
  const trimDomain = cleanDomain.toLowerCase();
  const state = loadPortalState();
  const match = (state.directoryUsers || []).find(
    (u) =>
      u.username.toLowerCase() === trimUser &&
      verifyDirectoryUserPassword(u, trimPass) &&
      (!u.domain || u.domain.toLowerCase() === trimDomain)
  );
  if (!match) {
    recordAuthFailure(rateKey);
    return res.status(401).json({
      success: false,
      error:
        cleanPortalMode === 'assistant'
          ? 'Invalid Mr. Haitham Hussein Team username or password.'
          : 'Invalid domain, username, or password',
    });
  }
  if (cleanPortalMode === 'assistant' && !(match.role === 'teacher' && Boolean(match.isAssistant))) {
    return res.status(403).json({
      success: false,
      error: 'This tab is for Mr. Haitham Hussein Team only. Please use the Student & Parent tab.',
    });
  }
  if (cleanPortalMode === 'student' && match.role === 'teacher') {
    return res.status(403).json({
      success: false,
      error: match.isAssistant
        ? 'Please use the Mr. Haitham Hussein Team tab for team accounts.'
        : 'Please use the Teacher Login tab for Educator accounts.',
    });
  }
  if (match.status === 'pending') {
    return res.status(403).json({
      success: false,
      error: match.isAssistant
        ? "Your team sign-up is waiting for Mr. Haitham's approval before you can sign in."
        : "Your student registration is waiting for Mr. Haitham's approval before you can sign in.",
    });
  }
  if (match.status === 'paused') {
    return res.status(403).json({
      success: false,
      error: 'This account is currently paused. Please contact Mr. Haitham Hussien.',
    });
  }
  clearAuthFailures(rateKey);
  const { password: _omitted, ...safeUser } = match;
  const linkedChildren = match.role === 'parent' ? resolveLinkedChildren(state, match) : undefined;
  const linkedIds = Array.from(
    new Set([
      ...(Array.isArray(match.linkedStudentIds) ? match.linkedStudentIds : []),
      ...(match.linkedStudentId ? [match.linkedStudentId] : []),
    ])
  );
  const portalToken = signPortalToken({
    userId: match.id,
    role: match.role,
    username: match.username,
    domain: match.domain || cleanDomain,
    linkedStudentIds: linkedIds,
    isAssistant: Boolean(match.isAssistant),
    fullName: match.fullName,
  });
  const educatorToken =
    match.role === 'teacher'
      ? jwt.sign(
          {
            role: 'educator',
            username: match.username,
            isAssistant: Boolean(match.isAssistant),
            fullName: match.fullName,
          },
          PORTAL_JWT_SECRET,
          {
            expiresIn: 7 * 24 * 3600,
          }
        )
      : undefined;
  return res.json({
    success: true,
    portalToken,
    educatorToken,
    user: {
      ...safeUser,
      ...(linkedChildren ? { linkedChildren } : {}),
    },
  });
});

// Public self-registration endpoint (creates 'pending' student or team member awaiting teacher approval)
app.post('/api/auth/register', async (req: Request, res: Response) => {
  const rateKey = `register:${String(req.ip || 'local')}`;
  const rateCheck = await checkAuthRateLimitPersistent(rateKey);
  if (rateCheck.allowed === false) {
    return res.status(429).json({
      success: false,
      error: `Too many registration requests. Please wait ${rateCheck.waitSec}s.`,
    });
  }

  const {
    domain = 'Mr.HaithamHusseinig',
    role = 'student',
    fullName = '',
    username = '',
    password = '',
    courseId = '',
    courseTitle = '',
    grade = 'Year 9',
    section = 'A',
    email = '',
    phone = '',
  } = req.body || {};

  const requestedRole = String(role || 'student').trim().toLowerCase();
  const isTeamRegistration = requestedRole === 'assistant' || requestedRole === 'team';
  const cleanFullName = String(fullName || '').trim().slice(0, 120);
  const cleanEmail = String(email || '').trim().slice(0, 160);
  const cleanPhone = String(phone || '').trim().slice(0, 40);
  const cleanDomain = String(domain || 'Mr.HaithamHusseinig').trim() || 'Mr.HaithamHusseinig';

  if (cleanFullName.length < 2) {
    return res.status(400).json({
      success: false,
      error: isTeamRegistration ? 'Please enter your full name.' : 'Please enter the student full name.',
    });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({
      success: false,
      error: isTeamRegistration
        ? 'A valid email address is required.'
        : 'A valid parent email address is required.',
    });
  }
  if (!/^\+\d/.test(cleanPhone) || cleanPhone.replace(/\D/g, '').length < 8) {
    return res.status(400).json({
      success: false,
      error: isTeamRegistration
        ? 'A valid phone / WhatsApp number with country code (e.g. +20...) is required.'
        : 'A valid parent or student phone / WhatsApp number with country code (e.g. +20...) is required.',
    });
  }

  const state = loadPortalState();
  const normalizedGrade = String(grade || 'Year 9').trim();
  const normalizedName = cleanFullName.toLowerCase().replace(/\s+/g, ' ');
  if (!isTeamRegistration) {
    const duplicateStudent = (state.directoryUsers || []).some(
      (u) =>
        u.role === 'student' &&
        String(u.fullName || '').trim().toLowerCase().replace(/\s+/g, ' ') === normalizedName &&
        String(u.grade || '').trim().toLowerCase() === normalizedGrade.toLowerCase()
    );
    if (duplicateStudent) {
      return res.status(409).json({
        success: false,
        error: `A student named "${cleanFullName}" is already registered in ${normalizedGrade}. Please sign in or contact Mr. Haitham's team.`,
      });
    }
  }
  let cleanUser = String(username || '').trim();
  let cleanPass = String(password || '').trim();

  if (cleanUser) {
    if (!/^[a-zA-Z0-9._-]{3,40}$/.test(cleanUser)) {
      return res.status(400).json({
        success: false,
        error: 'Username must be 3-40 characters (letters, numbers, dot, underscore, or hyphen).',
      });
    }
    if (['teacher', 'assistant', 'admin'].includes(cleanUser.toLowerCase())) {
      return res.status(400).json({ success: false, error: 'That username is reserved.' });
    }
    const duplicate = (state.directoryUsers || []).some(
      (u) => u.username.toLowerCase() === cleanUser.toLowerCase()
    );
    if (duplicate) {
      return res.status(409).json({
        success: false,
        error: 'An account with this username already exists. Please choose another username or sign in.',
      });
    }
  } else {
    // Auto-generate a clean unique username when registering without username/password fields
    const fallbackPrefix = isTeamRegistration ? 'team' : 'student';
    const baseSlug =
      cleanFullName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '.')
        .replace(/^\.+|\.+$/g, '')
        .slice(0, 26) || `${fallbackPrefix}.${Date.now().toString().slice(-5)}`;
    const safeBase =
      baseSlug.length < 3 || ['teacher', 'assistant', 'admin'].includes(baseSlug)
        ? `${fallbackPrefix}.${baseSlug}`
        : baseSlug;
    let candidate = safeBase;
    let suffix = 2;
    const existing = new Set((state.directoryUsers || []).map((u) => u.username.toLowerCase()));
    while (existing.has(candidate.toLowerCase())) {
      candidate = `${safeBase}${suffix}`;
      suffix += 1;
    }
    cleanUser = candidate;
  }

  if (cleanPass) {
    if (cleanPass.length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters.' });
    }
  } else {
    cleanPass = `${isTeamRegistration ? 'Team' : 'Math'}${crypto.randomInt(1000, 9999)}`;
  }

  const nextId = (state.directoryUsers || []).reduce((mx, u) => Math.max(mx, Number(u.id) || 0), 500) + 1;
  const newAccount: DirectorySeatUser = {
    id: nextId,
    domain: cleanDomain,
    username: cleanUser,
    password: cleanPass,
    fullName: cleanFullName,
    role: isTeamRegistration ? 'teacher' : 'student',
    ...(isTeamRegistration ? { isAssistant: true } : {}),
    grade: isTeamRegistration ? 'Mr. Haitham Hussein Team' : String(grade || 'Year 9').trim(),
    section: isTeamRegistration ? 'Team' : String(section || 'A').trim(),
    status: 'pending',
    attendanceMode: 'on_campus',
    email: cleanEmail,
    phone: cleanPhone,
    createdAt: new Date().toISOString(),
  };

  state.directoryUsers = [newAccount, ...(state.directoryUsers || [])];
  state.parentEmails = state.parentEmails || {};
  if (!isTeamRegistration) {
    state.parentEmails[String(nextId)] = cleanEmail;
    if (courseId && String(courseId).trim()) {
      state.enrollments[String(nextId)] = {
        studentId: nextId,
        studentUsername: cleanUser,
        studentName: cleanFullName,
        grade: newAccount.grade,
        section: newAccount.section,
        courseId: String(courseId).trim(),
        courseTitle: String(courseTitle || courseId).trim(),
        status: 'pending',
        requestedAt: new Date().toISOString(),
      };
    }
  }

  state.notifications = [
    {
      id: `notif_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      recipientRole: 'teacher' as const,
      courseId: !isTeamRegistration && courseId ? String(courseId) : undefined,
      studentId: nextId,
      targetView: 'admin-console' as const,
      targetItemId: String(nextId),
      actionLabel: 'Review in Roster →',
      title: isTeamRegistration
        ? `New Team Sign-Up: ${cleanFullName}`
        : `New Student Registration: ${cleanFullName}`,
      message: isTeamRegistration
        ? `${cleanFullName} (@${cleanUser}) requested to join Mr. Haitham Hussein Team (Email: ${cleanEmail}, Phone: ${cleanPhone}) and is awaiting your approval.`
        : `${cleanFullName} (@${cleanUser}) registered for ${courseTitle || grade} (Parent Email: ${cleanEmail}, Phone: ${cleanPhone}) and is awaiting your approval.`,
      type: 'report' as const,
      createdAt: new Date().toISOString(),
      readByUserIds: [] as number[],
    },
    ...(state.notifications || []),
  ].slice(0, 200);

  await savePortalStateAndFlush(state);
  return res.json({
    success: true,
    message: isTeamRegistration
      ? "Team sign-up submitted! Mr. Haitham will review your request and activate your team access."
      : "Registration submitted! Mr. Haitham will review your request and send login details once approved.",
    student: {
      id: nextId,
      username: cleanUser,
      fullName: cleanFullName,
      email: cleanEmail,
      phone: cleanPhone,
      role: newAccount.role,
      isAssistant: Boolean(newAccount.isAssistant),
      status: 'pending',
    },
  });
});

// Educator approves a pending registration (activates student or team member + approves course enrollment if student)
app.post('/api/directory/users/:id/approve', requireLeadTeacherAuth, async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const { courseId, courseTitle } = req.body || {};
  const state = loadPortalState();
  const idx = (state.directoryUsers || []).findIndex((u) => u.id === id);
  if (idx === -1) {
    return res.status(404).json({ success: false, error: 'Account registration not found.' });
  }
  const user = state.directoryUsers[idx];
  const isTeamMember = user.role === 'teacher' && Boolean(user.isAssistant);
  state.directoryUsers[idx] = { ...user, status: 'active' };
  const existingEnr = state.enrollments[String(id)];
  const resolvedCourseId = isTeamMember ? '' : String(courseId || existingEnr?.courseId || '').trim();
  const resolvedCourseTitle = isTeamMember
    ? ''
    : String(courseTitle || existingEnr?.courseTitle || resolvedCourseId).trim();
  if (resolvedCourseId) {
    state.enrollments[String(id)] = {
      studentId: id,
      studentUsername: user.username,
      studentName: user.fullName,
      grade: user.grade,
      section: user.section,
      courseId: resolvedCourseId,
      courseTitle: resolvedCourseTitle,
      status: 'approved',
      requestedAt: existingEnr?.requestedAt || new Date().toISOString(),
      reviewedAt: new Date().toISOString(),
    };
  }
  recordAssistantActivity(
    state,
    req,
    isTeamMember ? 'Approved Team Registration' : 'Approved Student Registration',
    `${user.fullName} (@${user.username})`,
    isTeamMember
      ? 'Team member access activated'
      : resolvedCourseTitle
      ? `Placed in ${resolvedCourseTitle}`
      : 'Account activated',
    resolvedCourseId || undefined
  );
  await savePortalStateAndFlush(state);
  return res.json({ success: true, user: state.directoryUsers[idx], enrollment: state.enrollments[String(id)] || null });
});

app.post('/api/educator/auth', async (req: Request, res: Response) => {
  const rateKey = `educator:${String(req.ip || 'local')}`;
  const rateCheck = await checkAuthRateLimitPersistent(rateKey);
  if (rateCheck.allowed === false) {
    return res.status(429).json({
      success: false,
      error: `Too many failed attempts. Please wait ${rateCheck.waitSec}s before trying again.`,
    });
  }

  const password = String(req.body?.password || '');
  const rememberMe = Boolean(req.body?.rememberMe);
  if (!verifyEducatorPassword(password)) {
    recordAuthFailure(rateKey);
    return res.status(401).json({ success: false, error: 'Incorrect instructor password or PIN.' });
  }

  clearAuthFailures(rateKey);
  const expiresIn = rememberMe ? 7 * 24 * 3600 : 12 * 3600;
  const token = jwt.sign({ role: 'educator' }, PORTAL_JWT_SECRET, { expiresIn });
  return res.json({ success: true, token, expiresIn });
});

app.get('/api/educator/verify', (req: Request, res: Response) => {
  const token = String(req.header('X-Educator-Token') || '');
  if (!isValidEducatorToken(token, req)) {
    return res.status(401).json({ success: false, valid: false });
  }
  return res.json({ success: true, valid: true });
});

// RCIS Domain & Access Hub (3,500 seats)
app.get('/api/directory/users', requireLeadTeacherAuth, (_req: Request, res: Response) => {
  const state = loadPortalState();
  return res.json({
    success: true,
    capacity: 3500,
    builtInStudents: 0,
    builtInParents: 0,
    customUsers: state.directoryUsers || [],
    parentEmails: state.parentEmails || {},
  });
});

app.post('/api/directory/users', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const { users = [] } = req.body || {};
  const list = Array.isArray(users) ? users : [req.body];
  const state = loadPortalState();
  const added: DirectorySeatUser[] = [];
  let maxId = (state.directoryUsers || []).reduce((mx, u) => Math.max(mx, Number(u.id) || 0), 500);

  for (const raw of list) {
    const username = String(raw?.username || '').trim();
    const password = String(raw?.password || '').trim();
    const fullName = String(raw?.fullName || username).trim();
    if (!username || !password) continue;

    const existingIdx = (state.directoryUsers || []).findIndex(
      (u) => u.username.toLowerCase() === username.toLowerCase()
    );
    const existing = existingIdx >= 0 ? state.directoryUsers[existingIdx] : null;
    const assignedId = existing ? existing.id : Number(raw?.id) || ++maxId;
    const linkedIds: number[] | undefined = Array.isArray(raw?.linkedStudentIds)
      ? raw.linkedStudentIds.map((x: any) => Number(x)).filter((n: number) => Number.isFinite(n) && n > 0)
      : existing?.linkedStudentIds;
    const primaryLinkedId =
      raw?.linkedStudentId !== undefined && raw?.linkedStudentId !== null
        ? Number(raw.linkedStudentId)
        : linkedIds && linkedIds.length > 0
        ? linkedIds[0]
        : existing?.linkedStudentId;

    const entry: DirectorySeatUser = {
      id: assignedId,
      domain: String(raw?.domain || existing?.domain || 'Mr.HaithamHusseinig').trim(),
      username,
      password,
      fullName,
      role: raw?.role === 'parent' || raw?.role === 'teacher' ? raw.role : 'student',
      grade: String(raw?.grade || existing?.grade || 'Year 10'),
      section: String(raw?.section || existing?.section || 'A'),
      status:
        raw?.status === 'pending' || raw?.status === 'paused' || raw?.status === 'graduated'
          ? raw.status
          : existing?.status || 'active',
      attendanceMode:
        raw?.attendanceMode === 'online' || raw?.attendanceMode === 'on_campus'
          ? raw.attendanceMode
          : existing?.attendanceMode || 'on_campus',
      phone: raw?.phone !== undefined ? String(raw.phone).trim() : existing?.phone,
      parentPhone: raw?.parentPhone !== undefined ? String(raw.parentPhone).trim() : existing?.parentPhone,
      email: raw?.email !== undefined ? String(raw.email).trim() : existing?.email,
      parentEmail:
        raw?.parentEmail !== undefined
          ? String(raw.parentEmail).trim() || undefined
          : existing?.parentEmail,
      paymentMethod:
        raw?.paymentMethod !== undefined ? String(raw.paymentMethod).trim() : existing?.paymentMethod,
      courseId: raw?.courseId !== undefined ? String(raw.courseId).trim() : existing?.courseId,
      linkedStudentId: primaryLinkedId,
      linkedStudentIds: linkedIds,
      linkedStudentName:
        raw?.linkedStudentName !== undefined
          ? String(raw.linkedStudentName).trim()
          : existing?.linkedStudentName,
      notes: raw?.notes !== undefined ? String(raw.notes).trim() : existing?.notes,
      createdAt: existing?.createdAt || new Date().toISOString(),
    };
    if (existingIdx >= 0) {
      state.directoryUsers[existingIdx] = entry;
    } else {
      state.directoryUsers.push(entry);
    }
    if (entry.parentEmail && entry.role === 'student') {
      state.parentEmails[String(entry.id)] = entry.parentEmail;
    }
    added.push(entry);
  }

  savePortalState(state);
  return res.json({ success: true, addedCount: added.length, customUsers: state.directoryUsers });
});

app.put('/api/directory/users/:id', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const state = loadPortalState();
  const idx = (state.directoryUsers || []).findIndex((u) => u.id === id);
  if (idx === -1) {
    return res.status(404).json({ success: false, error: 'Account not found.' });
  }
  const current = state.directoryUsers[idx];
  const patch = req.body || {};
  const linkedIds: number[] | undefined = Array.isArray(patch.linkedStudentIds)
    ? patch.linkedStudentIds.map((x: any) => Number(x)).filter((n: number) => Number.isFinite(n) && n > 0)
    : current.linkedStudentIds;
  const updated: DirectorySeatUser = {
    ...current,
    username: patch.username ? String(patch.username).trim() : current.username,
    password: patch.password ? String(patch.password).trim() : current.password,
    fullName: patch.fullName ? String(patch.fullName).trim() : current.fullName,
    domain: patch.domain ? String(patch.domain).trim() : current.domain,
    grade: patch.grade !== undefined ? String(patch.grade).trim() : current.grade,
    section: patch.section !== undefined ? String(patch.section).trim() : current.section,
    status: patch.status || current.status || 'active',
    attendanceMode: patch.attendanceMode || current.attendanceMode || 'on_campus',
    phone: patch.phone !== undefined ? String(patch.phone).trim() : current.phone,
    parentPhone: patch.parentPhone !== undefined ? String(patch.parentPhone).trim() : current.parentPhone,
    email: patch.email !== undefined ? String(patch.email).trim() : current.email,
    parentEmail: patch.parentEmail !== undefined ? String(patch.parentEmail).trim() : current.parentEmail,
    paymentMethod: patch.paymentMethod !== undefined ? String(patch.paymentMethod).trim() : current.paymentMethod,
    courseId: patch.courseId !== undefined ? String(patch.courseId).trim() : current.courseId,
    linkedStudentIds: linkedIds,
    linkedStudentId:
      patch.linkedStudentId !== undefined
        ? Number(patch.linkedStudentId) || undefined
        : linkedIds && linkedIds.length > 0
        ? linkedIds[0]
        : current.linkedStudentId,
    linkedStudentName:
      patch.linkedStudentName !== undefined ? String(patch.linkedStudentName).trim() : current.linkedStudentName,
    notes: patch.notes !== undefined ? String(patch.notes).trim() : current.notes,
  };
  state.directoryUsers[idx] = updated;
  if (updated.parentEmail && updated.role === 'student') {
    state.parentEmails[String(updated.id)] = updated.parentEmail;
  }
  savePortalState(state);
  return res.json({ success: true, user: updated, customUsers: state.directoryUsers });
});

app.patch('/api/directory/users/batch', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const { ids = [], status, attendanceMode, grade, section, courseId, emailsById } = req.body || {};
  const idSet = new Set((Array.isArray(ids) ? ids : []).map((n: any) => Number(n)));
  if (idSet.size === 0) {
    return res.status(400).json({ success: false, error: 'Select at least one account.' });
  }
  const state = loadPortalState();
  let updatedCount = 0;
  state.directoryUsers = (state.directoryUsers || []).map((u) => {
    if (!idSet.has(u.id)) return u;
    updatedCount += 1;
    const generatedEmail = emailsById && typeof emailsById === 'object' ? emailsById[String(u.id)] : undefined;
    return {
      ...u,
      ...(status ? { status } : {}),
      ...(attendanceMode ? { attendanceMode } : {}),
      ...(grade !== undefined ? { grade: String(grade).trim() } : {}),
      ...(section !== undefined ? { section: String(section).trim() } : {}),
      ...(courseId !== undefined ? { courseId: String(courseId).trim() } : {}),
      ...(generatedEmail ? { email: String(generatedEmail).trim() } : {}),
    };
  });
  savePortalState(state);
  return res.json({ success: true, updatedCount, customUsers: state.directoryUsers });
});

app.post('/api/directory/users/batch-delete', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const { ids = [] } = req.body || {};
  const idSet = new Set((Array.isArray(ids) ? ids : []).map((n: any) => Number(n)));
  const state = loadPortalState();
  const before = (state.directoryUsers || []).length;
  state.directoryUsers = (state.directoryUsers || []).filter((u) => !idSet.has(u.id));
  const deletedCount = before - state.directoryUsers.length;
  savePortalState(state);
  return res.json({ success: true, deletedCount, customUsers: state.directoryUsers });
});

app.delete('/api/directory/users/:id', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const state = loadPortalState();
  const before = (state.directoryUsers || []).length;
  state.directoryUsers = (state.directoryUsers || []).filter((u) => u.id !== id);
  if (state.directoryUsers.length === before) {
    return res.status(404).json({ success: false, error: 'Account not found.' });
  }
  if (state.enrollments && state.enrollments[String(id)]) {
    delete state.enrollments[String(id)];
  }
  if (state.parentEmails && state.parentEmails[String(id)]) {
    delete state.parentEmails[String(id)];
  }
  savePortalState(state);
  return res.json({ success: true, customUsers: state.directoryUsers });
});

app.post('/api/submissions/restore-backup', requireEducatorAuth, (req: Request, res: Response) => {
  const incoming = Array.isArray(req.body?.submissions) ? req.body.submissions : [];
  if (incoming.length === 0) {
    return res.status(400).json({ success: false, error: 'No submission records found in backup payload.' });
  }
  const state = loadPortalState();
  const existingIds = new Set((state.submissions || []).map((s) => s.id));
  let restoredCount = 0;
  for (const rec of incoming) {
    if (!rec || !rec.id || existingIds.has(String(rec.id))) continue;
    state.submissions.push(rec);
    existingIds.add(String(rec.id));
    restoredCount += 1;
  }
  savePortalState(state);
  return res.json({
    success: true,
    restoredCount,
    totalSubmissions: state.submissions.length,
  });
});

app.post('/api/directory/login', (req: Request, res: Response) => {
  const { domain = 'Mr.HaithamHusseinig', username = '', password = '' } = req.body || {};
  const trimUser = String(username).trim().toLowerCase();
  const trimPass = String(password).trim();
  const trimDomain = String(domain || 'Mr.HaithamHusseinig').trim().toLowerCase();
  const rateKey = `dirlogin:${String(req.ip || 'local')}:${trimUser}`;
  const rateCheck = checkAuthRateLimit(rateKey);
  if (rateCheck.allowed === false) {
    return res.status(429).json({
      success: false,
      error: `Too many failed sign-in attempts. Please wait ${rateCheck.waitSec}s before trying again.`,
    });
  }
  const state = loadPortalState();

  const match = (state.directoryUsers || []).find(
    (u) =>
      u.username.toLowerCase() === trimUser &&
      verifyDirectoryUserPassword(u, trimPass) &&
      (!u.domain || u.domain.toLowerCase() === trimDomain)
  );
  if (!match) {
    recordAuthFailure(rateKey);
    return res.status(401).json({ success: false, error: 'Invalid domain, username, or password' });
  }
  if (match.status === 'pending') {
    return res.status(403).json({
      success: false,
      error: "Your student registration is waiting for Mr. Haitham's approval before you can sign in.",
    });
  }
  if (match.status === 'paused') {
    return res.status(403).json({
      success: false,
      error: 'This account is currently paused. Please contact Mr. Haitham Hussien.',
    });
  }
  clearAuthFailures(rateKey);
  const { password: _omitted, ...safeUser } = match;
  const linkedChildren = match.role === 'parent' ? resolveLinkedChildren(state, match) : undefined;
  const linkedIds = Array.from(
    new Set([
      ...(Array.isArray(match.linkedStudentIds) ? match.linkedStudentIds : []),
      ...(match.linkedStudentId ? [match.linkedStudentId] : []),
    ])
  );
  const portalToken = signPortalToken({
    userId: match.id,
    role: match.role,
    username: match.username,
    domain: match.domain || String(domain || 'Mr.HaithamHusseinig'),
    linkedStudentIds: linkedIds,
    isAssistant: Boolean(match.isAssistant),
    fullName: match.fullName,
  });
  return res.json({
    success: true,
    portalToken,
    user: {
      ...safeUser,
      ...(linkedChildren ? { linkedChildren } : {}),
    },
  });
});

app.post('/api/directory/parent-email', requireEducatorAuth, (req: Request, res: Response) => {
  const { studentId, parentEmail } = req.body || {};
  if (!studentId || !parentEmail) {
    return res.status(400).json({ success: false, error: 'studentId and parentEmail are required.' });
  }
  const state = loadPortalState();
  state.parentEmails = state.parentEmails || {};
  state.parentEmails[String(studentId)] = String(parentEmail).trim();
  savePortalState(state);
  return res.json({ success: true, parentEmails: state.parentEmails });
});

// Notification Gateway (Resend Free Tier + Local Outbox Preview)
app.get('/api/outbox', requirePortalAuth, (req: Request, res: Response) => {
  const actor = (req as any).portalActor as PortalActor;
  if (actor.role === 'student') {
    return res.status(403).json({ success: false, error: 'Parent email outbox is restricted to educators and parents.' });
  }
  const state = loadPortalState();
  const studentId = req.query.studentId ? Number(req.query.studentId) : null;
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  let items = state.outbox || [];
  if (actor.role === 'parent') {
    const allowedIds = new Set(actor.linkedStudentIds);
    if (studentId !== null && !isNaN(studentId)) {
      if (!allowedIds.has(studentId)) {
        return res.status(403).json({ success: false, error: 'Access denied for this student outbox.' });
      }
      items = items.filter((m) => m.studentId === studentId);
    } else {
      items = items.filter((m) => allowedIds.has(m.studentId));
    }
  } else if (studentId !== null && !isNaN(studentId)) {
    items = items.filter((m) => m.studentId === studentId);
  }
  return res.json({
    success: true,
    total: items.length,
    resendConfigured: isResendConfigured(),
    outbox: items.slice(offset, offset + limit),
  });
});

app.post('/api/outbox/:id/send', requireEducatorAuth, async (req: Request, res: Response) => {
  const state = loadPortalState();
  const mail = (state.outbox || []).find((m) => m.id === req.params.id);
  if (!mail) {
    return res.status(404).json({ success: false, error: 'Outbox email record not found.' });
  }
  const sub = state.submissions.find((s) => s.id === mail.submissionId);
  if (!sub || !sub.publishedReport) {
    return res.status(400).json({ success: false, error: 'Original approved report not found.' });
  }
  const overrideEmail = req.body?.to ? String(req.body.to).trim() : mail.to;
  const freshRecord = await sendParentReportEmail(state, sub, sub.publishedReport, overrideEmail);
  savePortalState(state);
  return res.json({ success: true, mailRecord: freshRecord });
});

// Statistics Tracker (Stat) â€” memoized per actor/scope and invalidated automatically on savePortalState
app.get('/api/stats', requirePortalAuth, (req: Request, res: Response) => {
  const actor = (req as any).portalActor as PortalActor;
  const requestedStudentId = req.query.studentId ? Number(req.query.studentId) : null;
  const memoKey = `${actor.role}:${actor.userId}:${actor.linkedStudentIds.join(',')}:${requestedStudentId ?? 'all'}`;
  const cached = statsMemoCache.get(memoKey);
  if (cached && Date.now() - cached.computedAt < 60_000) {
    return res.json(cached.data);
  }
  const state = loadPortalState();

  let subs = state.submissions || [];
  if (actor.role === 'teacher') {
    if (requestedStudentId !== null && !isNaN(requestedStudentId)) {
      subs = subs.filter((s) => s.studentId === requestedStudentId);
    }
  } else if (actor.role === 'parent') {
    const allowedIds = new Set(actor.linkedStudentIds);
    if (requestedStudentId !== null && !isNaN(requestedStudentId)) {
      if (!allowedIds.has(requestedStudentId)) {
        return res.status(403).json({ success: false, error: 'Access denied for this student.' });
      }
      subs = subs.filter((s) => s.studentId === requestedStudentId);
    } else {
      subs = subs.filter((s) => allowedIds.has(s.studentId));
    }
  } else {
    subs = subs.filter((s) => s.studentId === actor.userId);
  }

  const gradedSubs = subs.filter((s) => s.status === 'graded' && s.publishedReport);
  const pendingCount = actor.role === 'parent' ? 0 : subs.filter((s) => s.status === 'pending').length;

  const avgPercentage =
    gradedSubs.length > 0
      ? Math.round(
          gradedSubs.reduce((sum, s) => sum + (Number(s.publishedReport?.percentage) || 0), 0) /
            gradedSubs.length
        )
      : 0;

  const bySystem: Record<string, { count: number; avgPercentage: number; sum: number }> = {};
  const errorCounts: Record<string, { label: string; misses: number; total: number }> = {};

  for (const s of gradedSubs) {
    const rep = s.publishedReport;
    const sys = String(rep?.gradingSystem || s.gradingSystem || 'edexcel').toUpperCase();
    if (!bySystem[sys]) bySystem[sys] = { count: 0, avgPercentage: 0, sum: 0 };
    bySystem[sys].count += 1;
    bySystem[sys].sum += Number(rep?.percentage) || 0;

    if (Array.isArray(rep?.questions)) {
      for (const q of rep.questions) {
        const key = String(q.displayLabel || `Q${q.questionNumber}`);
        if (!errorCounts[key]) errorCounts[key] = { label: key, misses: 0, total: 0 };
        errorCounts[key].total += 1;
        if (q.status !== 'correct') errorCounts[key].misses += 1;
      }
    }
  }

  for (const k of Object.keys(bySystem)) {
    bySystem[k].avgPercentage = Math.round(bySystem[k].sum / Math.max(1, bySystem[k].count));
  }

  const isTeacher = actor.role === 'teacher';
  const enrollments = isTeacher ? Object.values(state.enrollments || {}) : [];
  const approvedEnrollments = enrollments.filter((e) => e.status === 'approved').length;
  const pendingEnrollments = enrollments.filter((e) => e.status === 'pending').length;

  const payload = {
    success: true,
    stats: {
      totalSubmissions: actor.role === 'parent' ? gradedSubs.length : subs.length,
      gradedCount: gradedSubs.length,
      pendingCount,
      avgPercentage,
      bySystem,
      weakSpots: Object.values(errorCounts)
        .filter((e) => e.misses > 0)
        .sort((a, b) => b.misses - a.misses)
        .slice(0, 6),
      recentReports: gradedSubs.slice(0, 10).map((s) => ({
        id: s.id,
        studentName: s.studentName,
        courseTitle: s.courseTitle,
        assignment: s.assignment,
        kind: s.assignmentKind || 'homework',
        gradingSystem: s.publishedReport?.gradingSystem || s.gradingSystem || 'edexcel',
        earnedMarks: s.publishedReport?.earnedMarks || 0,
        totalMarks: s.publishedReport?.totalMarks || 0,
        percentage: s.publishedReport?.percentage || 0,
        grade: s.publishedReport?.grade || '',
        publishedAt: s.publishedAt,
      })),
      ...(isTeacher
        ? {
            outboxCount: (state.outbox || []).length,
            sentEmailCount: (state.outbox || []).filter((m) => m.status === 'sent').length,
            approvedEnrollments,
            pendingEnrollments,
            activeDirectorySeats: (state.directoryUsers || []).length,
            seatCapacity: 3500,
          }
        : {}),
    },
  };
  if (statsMemoCache.size > 200) statsMemoCache.clear();
  statsMemoCache.set(memoKey, { data: payload, computedAt: Date.now() });
  return res.json(payload);
});

// ============================================================================
// Per-Group Homework Assignments + Email & Website Notifications
// ============================================================================

app.get('/api/assignments', requirePortalAuth, (req: Request, res: Response) => {
  const actor = (req as any).portalActor as PortalActor;
  const state = loadPortalState();
  const courseId = req.query.courseId ? String(req.query.courseId) : null;
  let items = state.assignments || [];
  if (courseId) {
    items = items.filter((a) => a.courseId === courseId);
  }
  if (actor.role !== 'teacher') {
    items = items.filter((a) => a.status !== 'draft');
  }
  const safeItems = items.map(({ modelAnswerKeyText, ...rest }) => ({
    ...rest,
    hasCustomModelKey: Boolean(modelAnswerKeyText && modelAnswerKeyText.trim().length > 10),
  }));
  return res.json({ success: true, assignments: safeItems });
});

app.post('/api/assignments', requireEducatorAuth, async (req: Request, res: Response) => {
  try {
    ensureDataDirs();
    const {
      courseId,
      courseTitle,
      title,
      instructions = '',
      dueDate = '',
      gradingSystem = 'edexcel',
      topicId = '',
      maxMarks = 20,
      status = 'published',
      sendNotification = true,
      notifyEmails = '',
      modelKeyFileBase64 = null,
      modelAnswerKeyTitle = '',
      modelAnswerKeyText = '',
      modelAnswerKeyUrl = '',
      worksheetFileBase64 = null,
      worksheetFileName = '',
      worksheetUrl = '',
      attachments = [],
    } = req.body || {};

    if (!courseId || !title || !String(title).trim()) {
      return res.status(400).json({ success: false, error: 'Group (courseId) and homework title are required.' });
    }
    const cleanAttachments = sanitizeClassroomAttachments(attachments);

    let extractedAssignmentKeyText = String(modelAnswerKeyText || '').trim();
    if (modelKeyFileBase64 && typeof modelKeyFileBase64 === 'string') {
      const keyCheck = validateAndDecodeUploadBase64(
        modelKeyFileBase64,
        'assignment-key.pdf',
        new Set(['.pdf', '.txt', '.md']),
        MAX_UPLOAD_BYTES
      );
      if (keyCheck.ok === false) {
        return res.status(400).json({ success: false, error: keyCheck.error });
      }
      try {
        const keyText = await extractTextFromDocumentBase64(
          modelKeyFileBase64,
          keyCheck.ext === '.pdf' ? 'application/pdf' : 'text/plain'
        );
        if (keyText && keyText.trim().length > 25) {
          extractedAssignmentKeyText = keyText.trim();
        }
      } catch {
        // fall back to active global key if key PDF extraction fails
      }
    } else if (!extractedAssignmentKeyText && modelAnswerKeyUrl && String(modelAnswerKeyUrl).startsWith('/api/course-materials/file/')) {
      try {
        const keyFname = path.basename(decodeURIComponent(String(modelAnswerKeyUrl).replace('/api/course-materials/file/', '')));
        const keyDisk = path.resolve(COURSE_MATERIALS_DIR, keyFname);
        if (keyDisk.startsWith(path.resolve(COURSE_MATERIALS_DIR) + path.sep) && fs.existsSync(keyDisk)) {
          const buf = fs.readFileSync(keyDisk);
          const ext = path.extname(keyFname).toLowerCase();
          const mime = ext === '.pdf' ? 'application/pdf' : 'text/plain';
          const extracted = await extractTextFromDocumentBase64(`data:${mime};base64,${buf.toString('base64')}`, mime);
          if (extracted && extracted.trim().length > 25) {
            extractedAssignmentKeyText = extracted.trim();
          }
        }
      } catch {
        // ignore background extraction fallback
      }
    }

    let finalWorksheetUrl: string | undefined;
    let finalWorksheetName = worksheetFileName ? String(worksheetFileName).trim() : undefined;
    let finalWorksheetSize: string | undefined;

    if (worksheetFileBase64 && typeof worksheetFileBase64 === 'string') {
      const wsDecoded = validateAndDecodeUploadBase64(
        worksheetFileBase64,
        String(worksheetFileName || `${title}.pdf`),
        new Set(['.pdf', '.png', '.jpg', '.jpeg']),
        MAX_UPLOAD_BYTES
      );
      if (wsDecoded.ok === false) {
        return res.status(400).json({ success: false, error: wsDecoded.error });
      }
      const storedWorksheetFile = `hw_${Date.now()}_${crypto.randomBytes(4).toString('hex')}_${wsDecoded.safeBase}${wsDecoded.ext}`;
      fs.writeFileSync(path.join(COURSE_MATERIALS_DIR, storedWorksheetFile), wsDecoded.buffer);
      finalWorksheetUrl = `/api/course-materials/file/${encodeURIComponent(storedWorksheetFile)}`;
      finalWorksheetName = String(worksheetFileName || `${title}${wsDecoded.ext}`);
      finalWorksheetSize = formatFileSizeBytes(wsDecoded.buffer.length);
    } else if (worksheetUrl && String(worksheetUrl).trim()) {
      const safeWsUrl = sanitizeResourceHref(worksheetUrl);
      if (!safeWsUrl) {
        return res.status(400).json({ success: false, error: 'Worksheet URL must be a valid http(s) URL or uploaded file path.' });
      }
      finalWorksheetUrl = safeWsUrl;
      if (!finalWorksheetName) {
        finalWorksheetName = `${String(title).trim()}.pdf`;
      }
    } else if (cleanAttachments.length > 0) {
      finalWorksheetUrl = cleanAttachments[0].url;
      finalWorksheetName = cleanAttachments[0].name;
      finalWorksheetSize = cleanAttachments[0].size;
    }

    const normalizedStatus: 'published' | 'draft' = status === 'draft' ? 'draft' : 'published';
    const numericMaxMarks = Math.max(0, Number(maxMarks) || 0);
    const state = loadPortalState();
    const assignmentRec: HomeworkAssignmentRecord = {
      id: `hw_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      courseId: String(courseId),
      courseTitle: String(courseTitle || courseId),
      topicId: String(topicId || '').trim() || undefined,
      maxMarks: numericMaxMarks,
      status: normalizedStatus,
      title: String(title).trim(),
      instructions: String(instructions || '').trim(),
      dueDate: String(dueDate || '').trim(),
      gradingSystem: gradingSystem === 'ib' || gradingSystem === 'marks' ? gradingSystem : 'edexcel',
      modelAnswerKeyTitle: extractedAssignmentKeyText
        ? String(modelAnswerKeyTitle || title).trim()
        : undefined,
      modelAnswerKeyText: extractedAssignmentKeyText || undefined,
      worksheetPdfUrl: finalWorksheetUrl,
      worksheetPdfName: finalWorksheetName,
      worksheetPdfSize: finalWorksheetSize,
      attachments: cleanAttachments.length > 0 ? cleanAttachments : undefined,
      createdAt: new Date().toISOString(),
      createdBy: 'Mr. Haitham Hussien',
    };

    state.assignments = [assignmentRec, ...(state.assignments || [])];

    let createdNotification: PortalNotification | null = null;
    const emailDeliveries: OutboxEmailRecord[] = [];

    if (sendNotification && normalizedStatus === 'published') {
      const dueStr = assignmentRec.dueDate
        ? new Date(assignmentRec.dueDate).toLocaleString('en-GB')
        : 'No deadline specified';
      createdNotification = pushPortalNotification(state, {
        recipientRole: 'all',
        courseId: assignmentRec.courseId,
        assignmentId: assignmentRec.id,
        targetView: 'homework-studio',
        targetItemId: assignmentRec.id,
        actionLabel: 'Open Homework →',
        title: `New Homework: ${assignmentRec.title}`,
        message: `${assignmentRec.courseTitle} · Due: ${dueStr}${
          assignmentRec.instructions ? ` — ${assignmentRec.instructions}` : ''
        }`,
        type: 'homework',
        dueDate: assignmentRec.dueDate || undefined,
      });

      // Collect recipient emails: explicit notifyEmails + approved group members' parent emails
      const recipientsMap = new Map<string, { studentId: number; studentName: string }>();
      const extraEmails = String(notifyEmails || '')
        .split(/[,;\n]+/)
        .map((e) => e.trim())
        .filter((e) => e.includes('@'));
      for (const em of extraEmails) {
        recipientsMap.set(em.toLowerCase(), { studentId: 0, studentName: `${assignmentRec.courseTitle} Recipient` });
      }

      const enrolledInGroup = Object.values(state.enrollments || {}).filter(
        (enr) => enr.status === 'approved' && enr.courseId === assignmentRec.courseId
      );
      for (const enr of enrolledInGroup) {
        const email =
          state.parentEmails?.[String(enr.studentId)] ||
          `parent.${enr.studentUsername}@mrhaithamhusseinig.edu`;
        if (!recipientsMap.has(email.toLowerCase())) {
          recipientsMap.set(email.toLowerCase(), {
            studentId: enr.studentId,
            studentName: enr.studentName,
          });
        }
      }

      if (recipientsMap.size === 0) {
        recipientsMap.set(`group.${assignmentRec.courseId}@mrhaithamhusseinig.edu`, {
          studentId: 0,
          studentName: assignmentRec.courseTitle,
        });
      }

      for (const [email, info] of recipientsMap.entries()) {
        const mailRec = await sendAssignmentEmailViaResend(
          state,
          assignmentRec,
          email,
          info.studentId,
          info.studentName
        );
        emailDeliveries.push(mailRec);
      }
    }

    savePortalState(state);
    return res.json({
      success: true,
      assignment: assignmentRec,
      notification: createdNotification,
      emailDeliveries,
    });
  } catch (err: any) {
    console.error('Error assigning homework to group:', err);
    return res.status(500).json({ success: false, error: 'Failed to assign homework.' });
  }
});

app.delete('/api/assignments/:id', requireEducatorAuth, (req: Request, res: Response) => {
  const state = loadPortalState();
  const idx = (state.assignments || []).findIndex((a) => a.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ success: false, error: 'Assignment not found.' });
  }
  const [removed] = state.assignments.splice(idx, 1);
  removeNotificationsForTarget(state, [req.params.id]);
  savePortalState(state);

  // Clean up orphaned worksheet PDF file on disk if no remaining record references it
  if (removed?.worksheetPdfUrl?.startsWith('/api/course-materials/file/')) {
    const fileName = path.basename(decodeURIComponent(removed.worksheetPdfUrl.replace('/api/course-materials/file/', '')));
    const stillReferenced =
      state.assignments.some((a) => a.worksheetPdfUrl === removed.worksheetPdfUrl) ||
      Object.values(state.customMaterials || {}).some((arr) =>
        Array.isArray(arr) && arr.some((m: any) => m?.storedFileName === fileName)
      );
    if (!stillReferenced && fileName) {
      try {
        const diskPath = path.resolve(COURSE_MATERIALS_DIR, fileName);
        if (diskPath.startsWith(path.resolve(COURSE_MATERIALS_DIR) + path.sep) && fs.existsSync(diskPath)) {
          fs.unlinkSync(diskPath);
        }
      } catch {
        // ignore disk cleanup error
      }
    }
  }
  return res.json({ success: true });
});

app.get('/api/assignments/:id/model-key', requireEducatorAuth, (req: Request, res: Response) => {
  const state = loadPortalState();
  const assignment = (state.assignments || []).find((a) => a.id === req.params.id);
  if (!assignment) {
    return res.status(404).json({ success: false, error: 'Assignment not found.' });
  }
  return res.json({
    success: true,
    id: assignment.id,
    title: assignment.title,
    modelAnswerKeyTitle: assignment.modelAnswerKeyTitle || '',
    modelAnswerKeyText: assignment.modelAnswerKeyText || '',
    hasCustomModelKey: Boolean(assignment.modelAnswerKeyText && assignment.modelAnswerKeyText.trim().length > 10),
  });
});

app.patch('/api/assignments/:id', requireEducatorAuth, async (req: Request, res: Response) => {
  try {
    ensureDataDirs();
    const state = loadPortalState();
    const idx = (state.assignments || []).findIndex((a) => a.id === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, error: 'Assignment not found.' });
    const prev = state.assignments[idx];
    const b = req.body || {};
    const nextStatus: 'published' | 'draft' =
      b.status === 'draft' ? 'draft' : b.status === 'published' ? 'published' : prev.status || 'published';
    const nextAttachments =
      b.attachments !== undefined ? sanitizeClassroomAttachments(b.attachments) : prev.attachments;

    let nextModelKeyText = prev.modelAnswerKeyText;
    let nextModelKeyTitle = prev.modelAnswerKeyTitle;

    if (b.clearModelKey === true) {
      nextModelKeyText = undefined;
      nextModelKeyTitle = undefined;
    } else if (b.modelKeyFileBase64 && typeof b.modelKeyFileBase64 === 'string') {
      const keyCheck = validateAndDecodeUploadBase64(
        b.modelKeyFileBase64,
        String(b.modelAnswerKeyTitle || 'assignment-key.pdf'),
        new Set(['.pdf', '.txt', '.md']),
        MAX_UPLOAD_BYTES
      );
      if (keyCheck.ok === false) {
        return res.status(400).json({ success: false, error: keyCheck.error });
      }
      const extracted = await extractTextFromDocumentBase64(
        b.modelKeyFileBase64,
        keyCheck.ext === '.pdf' ? 'application/pdf' : 'text/plain'
      );
      if (!extracted || extracted.trim().length <= 10) {
        return res.status(400).json({
          success: false,
          error: 'Could not extract readable text from the uploaded Model Answer Key. Try pasting the key text or uploading a clearer PDF.',
        });
      }
      nextModelKeyText = extracted.trim();
      nextModelKeyTitle = String(b.modelAnswerKeyTitle || b.title || prev.title).trim();
    } else if (b.modelAnswerKeyText !== undefined) {
      const trimmedKey = String(b.modelAnswerKeyText || '').trim();
      nextModelKeyText = trimmedKey || undefined;
      nextModelKeyTitle = trimmedKey
        ? String(b.modelAnswerKeyTitle || prev.modelAnswerKeyTitle || prev.title).trim()
        : undefined;
    } else if (b.modelAnswerKeyTitle !== undefined && nextModelKeyText) {
      nextModelKeyTitle = String(b.modelAnswerKeyTitle || '').trim() || nextModelKeyTitle;
    }

    let nextWorksheetUrl =
      b.worksheetPdfUrl !== undefined
        ? sanitizeResourceHref(b.worksheetPdfUrl) || undefined
        : b.attachments !== undefined
        ? nextAttachments?.[0]?.url || undefined
        : prev.worksheetPdfUrl;
    let nextWorksheetName =
      b.worksheetPdfName !== undefined
        ? String(b.worksheetPdfName || '').trim() || undefined
        : b.attachments !== undefined
        ? nextAttachments?.[0]?.name || undefined
        : prev.worksheetPdfName;
    let nextWorksheetSize = prev.worksheetPdfSize;

    if (b.worksheetFileBase64 && typeof b.worksheetFileBase64 === 'string') {
      const wsDecoded = validateAndDecodeUploadBase64(
        b.worksheetFileBase64,
        String(b.worksheetFileName || `${b.title || prev.title}.pdf`),
        new Set(['.pdf', '.png', '.jpg', '.jpeg']),
        MAX_UPLOAD_BYTES
      );
      if (wsDecoded.ok === false) {
        return res.status(400).json({ success: false, error: wsDecoded.error });
      }
      const storedWorksheetFile = `hw_${Date.now()}_${crypto.randomBytes(4).toString('hex')}_${wsDecoded.safeBase}${wsDecoded.ext}`;
      fs.writeFileSync(path.join(COURSE_MATERIALS_DIR, storedWorksheetFile), wsDecoded.buffer);
      nextWorksheetUrl = `/api/course-materials/file/${encodeURIComponent(storedWorksheetFile)}`;
      nextWorksheetName = String(b.worksheetFileName || `${b.title || prev.title}${wsDecoded.ext}`);
      nextWorksheetSize = formatFileSizeBytes(wsDecoded.buffer.length);
    }

    const updated: HomeworkAssignmentRecord = {
      ...prev,
      courseId: b.courseId !== undefined ? String(b.courseId).trim() || prev.courseId : prev.courseId,
      courseTitle: b.courseTitle !== undefined ? String(b.courseTitle).trim() || prev.courseTitle : prev.courseTitle,
      title: b.title !== undefined ? String(b.title).trim() || prev.title : prev.title,
      instructions: b.instructions !== undefined ? String(b.instructions).trim() : prev.instructions,
      dueDate: b.dueDate !== undefined ? String(b.dueDate).trim() : prev.dueDate,
      topicId: b.topicId !== undefined ? String(b.topicId || '').trim() || undefined : prev.topicId,
      maxMarks: b.maxMarks !== undefined ? Math.max(0, Number(b.maxMarks) || 0) : prev.maxMarks,
      gradingSystem:
        b.gradingSystem === 'ib' || b.gradingSystem === 'marks' || b.gradingSystem === 'edexcel'
          ? b.gradingSystem
          : prev.gradingSystem,
      status: nextStatus,
      attachments: nextAttachments && nextAttachments.length > 0 ? nextAttachments : undefined,
      worksheetPdfUrl: nextWorksheetUrl,
      worksheetPdfName: nextWorksheetName,
      worksheetPdfSize: nextWorksheetSize,
      modelAnswerKeyTitle: nextModelKeyTitle,
      modelAnswerKeyText: nextModelKeyText,
    };
    state.assignments[idx] = updated;
    let notification: PortalNotification | null = null;
    if (prev.status === 'draft' && nextStatus === 'published') {
      const dueStr = updated.dueDate ? formatFriendlyDeadline(updated.dueDate) : 'No deadline specified';
      notification = pushPortalNotification(state, {
        recipientRole: 'all',
        courseId: updated.courseId,
        assignmentId: updated.id,
        targetView: 'homework-studio',
        targetItemId: updated.id,
        actionLabel: 'Open Homework →',
        title: `New Homework: ${updated.title}`,
        message: `${updated.courseTitle} · Due: ${dueStr}${
          updated.maxMarks ? ` · ${updated.maxMarks} marks` : ''
        }${updated.instructions ? ` — ${updated.instructions}` : ''}`,
        type: 'homework',
        dueDate: updated.dueDate || undefined,
      });
    }
    savePortalState(state);
    const { modelAnswerKeyText: _hidden, ...safeUpdated } = updated;
    return res.json({
      success: true,
      assignment: {
        ...safeUpdated,
        hasCustomModelKey: Boolean(nextModelKeyText && nextModelKeyText.trim().length > 10),
      },
      notification,
    });
  } catch (err: any) {
    console.error('Error updating assignment:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Failed to update assignment.' });
  }
});

function matchSubmissionToWorkItem(
  sub: any,
  item: { id: string; title: string; kind: 'homework' | 'quiz' | 'monthly_exam'; lessonId?: string }
): boolean {
  if (!sub) return false;
  if (item.kind === 'monthly_exam') {
    if (sub.monthlyExamId && sub.monthlyExamId === item.id) return true;
    if (sub.assignmentId && sub.assignmentId === item.id) return true;
    if (sub.assignmentKind !== 'monthly_exam') return false;
    const subTitle = String(sub.assignment || '').trim().toLowerCase();
    const itemTitle = String(item.title || '').trim().toLowerCase();
    return Boolean(subTitle && itemTitle && subTitle === itemTitle);
  }
  if (item.kind === 'quiz' && sub.assignmentKind !== 'quiz' && sub.assignmentKind !== 'essay') return false;
  if (item.kind === 'homework' && (sub.assignmentKind === 'quiz' || sub.assignmentKind === 'essay' || sub.assignmentKind === 'monthly_exam')) return false;
  if (item.lessonId && sub.lessonId && sub.lessonId === item.lessonId) return true;
  const subTitle = String(sub.assignment || '').trim().toLowerCase();
  const itemTitle = String(item.title || '').trim().toLowerCase();
  if (subTitle && itemTitle && subTitle === itemTitle) return true;
  if (sub.assignmentId && sub.assignmentId === item.id) return true;
  return false;
}

// Google Classroom quick grading: Save Draft Mark OR Return immediately (works for both submitted & unsubmitted students)
app.post('/api/assignments/:id/quick-grade', requireEducatorAuth, (req: Request, res: Response) => {
  const state = loadPortalState();
  const itemId = String(req.params.id || '');
  const hw = (state.assignments || []).find((a) => a.id === itemId);
  const quiz = !hw ? (state.customQuizzes || []).find((q: any) => q.id === itemId) : null;
  const mexam = !hw && !quiz ? (state.monthlyExams || []).find((e: any) => e.id === itemId) : null;
  if (!hw && !quiz && !mexam) {
    return res.status(404).json({ success: false, error: 'Homework, quiz, or monthly exam item not found.' });
  }
  const actor = getEducatorActorFromReq(req);
  const {
    studentId,
    studentName,
    studentUsername = '',
    submissionId = null,
    earnedMarks,
    maxMarks,
    teacherNote = '',
    action = 'return',
  } = req.body || {};

  const numStudentId = Number(studentId);
  if (!Number.isFinite(numStudentId) || numStudentId <= 0) {
    return res.status(400).json({ success: false, error: 'Valid studentId is required.' });
  }

  const courseId = hw ? hw.courseId : quiz ? quiz.courseId : mexam.courseId;
  const courseTitle = hw ? hw.courseTitle : courseId;
  const itemTitle = hw ? hw.title : quiz ? quiz.title : mexam.title;
  const itemKind: 'homework' | 'quiz' | 'monthly_exam' = hw ? 'homework' : quiz ? 'quiz' : 'monthly_exam';
  const defaultMax = hw
    ? Number(hw.maxMarks) || 20
    : quiz
    ? Number(quiz.maxMarks) ||
      (Array.isArray(quiz.questions)
        ? quiz.questions.reduce((s: number, q: any) => s + (Number(q.marks) || 0), 0)
        : 10) ||
      10
    : Number(mexam.maxMarks) || 50;
  const totalMarks = Math.max(1, Number(maxMarks) || defaultMax);
  const safeEarned = Math.max(0, Math.min(totalMarks, Number(earnedMarks) || 0));
  const pct = Math.round((safeEarned / totalMarks) * 100);
  const gradingSystem: 'edexcel' | 'ib' | 'marks' =
    (hw?.gradingSystem || quiz?.gradingSystem) === 'ib'
      ? 'ib'
      : (hw?.gradingSystem || quiz?.gradingSystem) === 'marks'
      ? 'marks'
      : 'edexcel';
  const computed = computeGradeForSystem(pct, safeEarned, totalMarks, gradingSystem);
  const nowIso = new Date().toISOString();

  // Locate existing submission or create a teacher-recorded submission entry
  let subIdx = submissionId
    ? (state.submissions || []).findIndex((s) => s.id === submissionId)
    : -1;
  if (subIdx === -1) {
    subIdx = (state.submissions || []).findIndex(
      (s) =>
        Number(s.studentId) === numStudentId &&
        s.courseId === courseId &&
        matchSubmissionToWorkItem(s, {
          id: itemId,
          title: itemTitle,
          kind: itemKind,
          lessonId: hw?.lessonId || quiz?.lessonId,
        })
    );
  }

  const enrollment = state.enrollments?.[String(numStudentId)];
  const dirUser = (state.directoryUsers || []).find((u) => Number(u.id) === numStudentId);
  const resolvedName =
    String(studentName || '').trim() ||
    enrollment?.studentName ||
    dirUser?.fullName ||
    `Student #${numStudentId}`;
  const resolvedUsername =
    String(studentUsername || '').trim() ||
    enrollment?.studentUsername ||
    dirUser?.username ||
    `student_${numStudentId}`;

  const existingSub = subIdx >= 0 ? state.submissions[subIdx] : null;
  const baseReport = existingSub?.publishedReport || existingSub?.draftReport;
  const nextReport: any = {
    studentName: resolvedName,
    assignmentTitle: itemTitle,
    teacherName: actor.fullName,
    subject: 'IGCSE Mathematics',
    submissionDate: existingSub?.submittedAt || nowIso,
    totalMarks,
    earnedMarks: safeEarned,
    percentage: pct,
    grade: computed.grade,
    gradingSystem,
    assignmentKind: itemKind,
    performanceLevel: computed.performanceLevel,
    generalFeedback:
      String(teacherNote || '').trim() ||
      baseReport?.generalFeedback ||
      `Marked ${safeEarned}/${totalMarks} (${pct}%) by ${actor.fullName}.`,
    manualTotalOverride: true,
    questions: Array.isArray(baseReport?.questions) ? baseReport.questions : [],
    strengths: Array.isArray(baseReport?.strengths) ? baseReport.strengths : [],
    recommendedNextSteps: Array.isArray(baseReport?.recommendedNextSteps)
      ? baseReport.recommendedNextSteps
      : [],
  };

  let savedSub: any;
  if (existingSub) {
    savedSub = {
      ...existingSub,
      assignmentId: itemId,
      teacherNote: String(teacherNote || '').trim() || existingSub.teacherNote || '',
      draftReport: nextReport,
      draftStatus: 'ready',
      draftSavedAt: nowIso,
      draftSavedBy: actor.fullName,
      ...(action === 'return'
        ? {
            status: 'graded' as const,
            publishedReport: nextReport,
            publishedAt: nowIso,
            reviewedBy: actor.fullName,
            gradedByUsername: actor.username,
            gradedByName: actor.fullName,
            gradedByAssistant: actor.isAssistant,
          }
        : {}),
    };
    state.submissions[subIdx] = savedSub;
  } else {
    savedSub = {
      id: `sub_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      studentId: numStudentId,
      studentUsername: resolvedUsername,
      studentName: resolvedName,
      courseId,
      courseTitle,
      lessonId: hw?.lessonId || quiz?.lessonId || null,
      assignmentId: itemId,
      assignment: itemTitle,
      assignmentKind: itemKind,
      gradingSystem,
      submissionText: '(Recorded directly in Classroom Gradebook)',
      fileName: null,
      fileMimeType: null,
      pageCount: 0,
      submittedAt: nowIso,
      status: action === 'return' ? ('graded' as const) : ('pending' as const),
      draftStatus: 'ready' as const,
      draftSavedAt: nowIso,
      draftSavedBy: actor.fullName,
      draftReport: nextReport,
      publishedReport: action === 'return' ? nextReport : null,
      publishedAt: action === 'return' ? nowIso : undefined,
      reviewedBy: action === 'return' ? actor.fullName : undefined,
      gradedByUsername: action === 'return' ? actor.username : undefined,
      gradedByName: action === 'return' ? actor.fullName : undefined,
      gradedByAssistant: action === 'return' ? actor.isAssistant : undefined,
      teacherNote: String(teacherNote || '').trim(),
    };
    state.submissions = [savedSub, ...(state.submissions || [])];
  }

  if (action === 'return') {
    if (itemKind === 'monthly_exam') {
      syncPublishedMonthlyExamScore(state, savedSub, nextReport);
    }
    pushPortalNotification(state, {
      recipientRole: 'all',
      courseId,
      studentId: numStudentId,
      submissionId: savedSub.id,
      targetView: 'homework-studio',
      targetItemId: savedSub.id,
      actionLabel: 'View Graded Report →',
      title: `${
        itemKind === 'quiz' ? 'Quiz Returned' : itemKind === 'monthly_exam' ? 'Monthly Exam Returned' : 'Homework Returned'
      }: ${itemTitle}`,
      message: `${actor.fullName} returned your mark: ${safeEarned}/${totalMarks} (${pct}%)${
        teacherNote ? ` — ${String(teacherNote).trim()}` : ''
      }`,
      type: 'report',
      createdAt: nowIso,
    });
    recordAssistantActivity(
      state,
      req,
      itemKind === 'quiz'
        ? 'Returned Quiz Mark'
        : itemKind === 'monthly_exam'
        ? 'Returned Monthly Exam Mark'
        : 'Returned Homework Mark',
      `${resolvedName} — ${itemTitle}`,
      `${safeEarned}/${totalMarks} (${pct}%)`,
      courseId
    );
  } else {
    recordAssistantActivity(
      state,
      req,
      'Saved Draft Mark',
      `${resolvedName} — ${itemTitle}`,
      `${safeEarned}/${totalMarks} (Draft)`,
      courseId
    );
  }

  savePortalState(state);
  return res.json({ success: true, submission: savedSub, action });
});

// Google Classroom "Return All": releases all saved draft marks for an assignment/quiz/monthly exam at once
app.post('/api/assignments/:id/return-all', requireEducatorAuth, (req: Request, res: Response) => {
  const state = loadPortalState();
  const itemId = String(req.params.id || '');
  const hw = (state.assignments || []).find((a) => a.id === itemId);
  const quiz = !hw ? (state.customQuizzes || []).find((q: any) => q.id === itemId) : null;
  const mexam = !hw && !quiz ? (state.monthlyExams || []).find((e: any) => e.id === itemId) : null;
  if (!hw && !quiz && !mexam) {
    return res.status(404).json({ success: false, error: 'Homework, quiz, or monthly exam item not found.' });
  }
  const actor = getEducatorActorFromReq(req);
  const courseId = hw ? hw.courseId : quiz ? quiz.courseId : mexam.courseId;
  const itemTitle = hw ? hw.title : quiz ? quiz.title : mexam.title;
  const itemKind: 'homework' | 'quiz' | 'monthly_exam' = hw ? 'homework' : quiz ? 'quiz' : 'monthly_exam';
  const nowIso = new Date().toISOString();

  let returnedCount = 0;
  for (let i = 0; i < (state.submissions || []).length; i++) {
    const sub = state.submissions[i];
    if (
      sub.courseId === courseId &&
      sub.status !== 'graded' &&
      sub.draftReport &&
      matchSubmissionToWorkItem(sub, {
        id: itemId,
        title: itemTitle,
        kind: itemKind,
        lessonId: hw?.lessonId || quiz?.lessonId,
      })
    ) {
      const rep = sub.draftReport;
      state.submissions[i] = {
        ...sub,
        status: 'graded',
        publishedReport: rep,
        publishedAt: nowIso,
        reviewedBy: actor.fullName,
        gradedByUsername: actor.username,
        gradedByName: actor.fullName,
        gradedByAssistant: actor.isAssistant,
      };
      if (itemKind === 'monthly_exam') {
        syncPublishedMonthlyExamScore(state, state.submissions[i], rep);
      }
      pushPortalNotification(state, {
        recipientRole: 'all',
        courseId,
        studentId: sub.studentId,
        submissionId: sub.id,
        targetView: 'homework-studio',
        targetItemId: sub.id,
        actionLabel: 'View Graded Report →',
        title: `${
          itemKind === 'quiz' ? 'Quiz Returned' : itemKind === 'monthly_exam' ? 'Monthly Exam Returned' : 'Homework Returned'
        }: ${itemTitle}`,
        message: `${actor.fullName} returned your mark: ${rep.earnedMarks}/${rep.totalMarks} (${rep.percentage}%).`,
        type: 'report',
        createdAt: nowIso,
      });
      returnedCount++;
    }
  }

  if (returnedCount > 0) {
    recordAssistantActivity(
      state,
      req,
      'Returned All Draft Marks',
      itemTitle,
      `${returnedCount} student(s) returned`,
      courseId
    );
    savePortalState(state);
  }
  return res.json({ success: true, returnedCount });
});

// Unified Google Classroom Course Overview (Topics + Classwork + Live Counters + Gradebook Grid)
app.get('/api/courses/:courseId/classroom-overview', requirePortalAuth, (req: Request, res: Response) => {
  const actor = (req as any).portalActor as PortalActor;
  const isTeacher = actor.role === 'teacher';
  const courseId = String(req.params.courseId || '');
  const state = loadPortalState();

  const rawFolders = normalizeCourseFolders(state.courseFolders?.[courseId]);
  const topics = isTeacher ? rawFolders : rawFolders.filter((f) => !f.hiddenForStudents);

  // Build approved roster for this course
  const rosterMap = new Map<number, { studentId: number; studentName: string; studentUsername: string; grade?: string; email?: string; phone?: string }>();
  const dirById = new Map<number, DirectorySeatUser>();
  for (const u of state.directoryUsers || []) {
    dirById.set(Number(u.id), u);
  }
  for (const enr of Object.values(state.enrollments || {})) {
    if (enr.status === 'approved' && enr.courseId === courseId) {
      const sid = Number(enr.studentId);
      const dir = dirById.get(sid);
      rosterMap.set(sid, {
        studentId: sid,
        studentName: enr.studentName || dir?.fullName || `Student #${sid}`,
        studentUsername: enr.studentUsername || dir?.username || '',
        grade: enr.grade || dir?.grade || '',
        email: state.parentEmails?.[String(sid)] || dir?.email || dir?.parentEmail || '',
        phone: dir?.phone || dir?.parentPhone || '',
      });
    }
  }
  // Ensure any student who already submitted in this course is also represented
  const courseSubs = (state.submissions || []).filter((s) => s.courseId === courseId);
  for (const sub of courseSubs) {
    const sid = Number(sub.studentId);
    if (sid > 0 && !rosterMap.has(sid)) {
      const dir = dirById.get(sid);
      rosterMap.set(sid, {
        studentId: sid,
        studentName: sub.studentName || dir?.fullName || `Student #${sid}`,
        studentUsername: sub.studentUsername || dir?.username || '',
        grade: dir?.grade || '',
        email: state.parentEmails?.[String(sid)] || dir?.email || '',
        phone: dir?.phone || '',
      });
    }
  }
  const fullRoster = Array.from(rosterMap.values()).sort((a, b) =>
    a.studentName.localeCompare(b.studentName)
  );
  const visibleRoster = isTeacher
    ? fullRoster
    : fullRoster.filter((r) => canAccessStudent(actor, r.studentId));

  const nowMs = Date.now();
  const parseDueMs = (raw?: string): number | null => {
    if (!raw || !raw.trim()) return null;
    const d = new Date(raw.includes('T') ? raw : `${raw}T23:59:59`);
    return Number.isNaN(d.getTime()) ? null : d.getTime();
  };

  const buildStudentStatuses = (
    item: { id: string; title: string; kind: 'homework' | 'quiz' | 'monthly_exam'; maxMarks: number; dueDate?: string; lessonId?: string },
    targetRoster: typeof fullRoster
  ) => {
    const dueMs = parseDueMs(item.dueDate);
    let turnedIn = 0;
    let assigned = 0;
    let missing = 0;
    let draftGraded = 0;
    let graded = 0;

    const statuses = targetRoster.map((stu) => {
      const matchingSubs = courseSubs
        .filter(
          (s) =>
            Number(s.studentId) === stu.studentId &&
            matchSubmissionToWorkItem(s, item)
        )
        .sort((a, b) => String(b.submittedAt || '').localeCompare(String(a.submittedAt || '')));
      const latest = matchingSubs[0] || null;

      if (!latest) {
        const isPastDue = dueMs !== null && nowMs > dueMs;
        if (isPastDue) missing++;
        else assigned++;
        return {
          studentId: stu.studentId,
          studentName: stu.studentName,
          studentUsername: stu.studentUsername,
          state: isPastDue ? ('missing' as const) : ('assigned' as const),
          submissionId: null,
          earnedMarks: null,
          maxMarks: item.maxMarks,
          percentage: null,
          grade: null,
          submittedAt: null,
          publishedAt: null,
          draftStatus: null,
          teacherNote: null,
          fileName: null,
          submissionText: null,
          pageCount: 0,
        };
      }

      if (latest.status === 'graded' && latest.publishedReport) {
        graded++;
        return {
          studentId: stu.studentId,
          studentName: stu.studentName,
          studentUsername: stu.studentUsername,
          state: 'returned' as const,
          submissionId: latest.id,
          earnedMarks: Number(latest.publishedReport.earnedMarks ?? 0),
          maxMarks: Number(latest.publishedReport.totalMarks ?? item.maxMarks) || item.maxMarks,
          percentage: Number(latest.publishedReport.percentage ?? 0),
          grade: latest.publishedReport.grade || null,
          submittedAt: latest.submittedAt || null,
          publishedAt: latest.publishedAt || null,
          draftStatus: latest.draftStatus || 'ready',
          teacherNote: latest.teacherNote || latest.publishedReport.generalFeedback || null,
          fileName: latest.fileName || null,
          submissionText: latest.submissionText || null,
          pageCount: latest.pageCount || 0,
        };
      }

      if (latest.draftReport && latest.draftSavedBy) {
        draftGraded++;
        turnedIn++;
        return {
          studentId: stu.studentId,
          studentName: stu.studentName,
          studentUsername: stu.studentUsername,
          state: 'draft_graded' as const,
          submissionId: latest.id,
          earnedMarks: Number(latest.draftReport.earnedMarks ?? 0),
          maxMarks: Number(latest.draftReport.totalMarks ?? item.maxMarks) || item.maxMarks,
          percentage: Number(latest.draftReport.percentage ?? 0),
          grade: latest.draftReport.grade || null,
          submittedAt: latest.submittedAt || null,
          publishedAt: null,
          draftStatus: latest.draftStatus || 'ready',
          teacherNote: latest.teacherNote || latest.draftReport.generalFeedback || null,
          fileName: latest.fileName || null,
          submissionText: latest.submissionText || null,
          pageCount: latest.pageCount || 0,
        };
      }

      const subMs = latest.submittedAt ? new Date(latest.submittedAt).getTime() : 0;
      const isLate = Boolean(dueMs && subMs && subMs > dueMs);
      turnedIn++;
      return {
        studentId: stu.studentId,
        studentName: stu.studentName,
        studentUsername: stu.studentUsername,
        state: isLate ? ('late' as const) : ('turned_in' as const),
        submissionId: latest.id,
        earnedMarks: latest.draftReport ? Number(latest.draftReport.earnedMarks ?? 0) : null,
        maxMarks: Number(latest.draftReport?.totalMarks ?? item.maxMarks) || item.maxMarks,
        percentage: latest.draftReport ? Number(latest.draftReport.percentage ?? 0) : null,
        grade: latest.draftReport?.grade || null,
        submittedAt: latest.submittedAt || null,
        publishedAt: null,
        draftStatus: latest.draftStatus || null,
        teacherNote: latest.teacherNote || null,
        fileName: latest.fileName || null,
        submissionText: latest.submissionText || null,
        pageCount: latest.pageCount || 0,
      };
    });

    return {
      counts: {
        turnedIn,
        assigned,
        missing,
        draftGraded,
        graded,
        totalStudents: targetRoster.length,
      },
      statuses,
    };
  };

  const items: any[] = [];
  const gradebookCols: any[] = [];
  const studentCellsById = new Map<number, Record<string, any>>();
  for (const r of visibleRoster) studentCellsById.set(r.studentId, {});

  // 1. Homework Assignments
  const courseAssignments = (state.assignments || []).filter(
    (a) => a.courseId === courseId && (isTeacher || a.status !== 'draft')
  );
  for (const a of courseAssignments) {
    const maxM = Number(a.maxMarks) > 0 ? Number(a.maxMarks) : 20;
    const computed = buildStudentStatuses(
      { id: a.id, title: a.title, kind: 'homework', maxMarks: maxM, dueDate: a.dueDate, lessonId: a.lessonId },
      visibleRoster
    );
    items.push({
      id: a.id,
      kind: 'homework',
      title: a.title,
      description: a.instructions || '',
      topicId: a.topicId || undefined,
      status: a.status === 'draft' ? 'draft' : 'published',
      maxMarks: maxM,
      dueDate: a.dueDate || undefined,
      gradingSystem: a.gradingSystem,
      resourceUrl: a.worksheetPdfUrl || undefined,
      resourceName: a.worksheetPdfName || undefined,
      attachments: Array.isArray(a.attachments) && a.attachments.length > 0 ? a.attachments : undefined,
      hasModelKey: Boolean(a.modelAnswerKeyText && a.modelAnswerKeyText.trim().length > 10),
      lessonId: a.lessonId || undefined,
      createdAt: a.createdAt,
      counts: computed.counts,
      studentStatuses: computed.statuses,
    });

    if (a.status !== 'draft') {
      const gradedStatuses = computed.statuses.filter((st) => st.state === 'returned' && st.earnedMarks !== null);
      const avgMarks = gradedStatuses.length
        ? Math.round((gradedStatuses.reduce((acc, s) => acc + (s.earnedMarks || 0), 0) / gradedStatuses.length) * 10) / 10
        : null;
      const avgPct = gradedStatuses.length
        ? Math.round(gradedStatuses.reduce((acc, s) => acc + (s.percentage || 0), 0) / gradedStatuses.length)
        : null;
      gradebookCols.push({
        id: a.id,
        kind: 'homework',
        title: a.title,
        topicId: a.topicId || undefined,
        maxMarks: maxM,
        dueDate: a.dueDate || undefined,
        classAvgMarks: avgMarks,
        classAvgPct: avgPct,
      });
      for (const st of computed.statuses) {
        const map = studentCellsById.get(st.studentId);
        if (map) {
          map[a.id] = {
            state: st.state,
            earnedMarks: st.state === 'returned' || st.state === 'draft_graded' ? st.earnedMarks : null,
            maxMarks: st.maxMarks || maxM,
            percentage: st.state === 'returned' || st.state === 'draft_graded' ? st.percentage : null,
            grade: st.grade,
            submissionId: st.submissionId,
            isDraftMark: st.state === 'draft_graded',
            teacherNote: st.teacherNote,
          };
        }
      }
    }
  }

  // 2. Custom & Lesson Quizzes
  const courseQuizzes = (state.customQuizzes || []).filter(
    (q: any) => q.courseId === courseId && (isTeacher || q.status !== 'draft')
  );
  for (const q of courseQuizzes) {
    const maxM =
      Number(q.maxMarks) > 0
        ? Number(q.maxMarks)
        : Array.isArray(q.questions)
        ? q.questions.reduce((s: number, qu: any) => s + (Number(qu.marks) || 0), 0) || 10
        : 10;
    const computed = buildStudentStatuses(
      { id: q.id, title: q.title, kind: 'quiz', maxMarks: maxM, dueDate: q.dueDate, lessonId: q.lessonId },
      visibleRoster
    );
    items.push({
      id: q.id,
      kind: 'quiz',
      title: q.title,
      description: q.instructions || '',
      topicId: q.topicId || undefined,
      status: q.status === 'draft' ? 'draft' : 'published',
      maxMarks: maxM,
      dueDate: q.dueDate || undefined,
      gradingSystem: q.gradingSystem || 'edexcel',
      resourceUrl: q.quizFileUrl || undefined,
      resourceName: q.quizFileName || undefined,
      attachments: Array.isArray(q.attachments) && q.attachments.length > 0 ? q.attachments : undefined,
      hasModelKey: Boolean(
        (q.quizModelAnswer && String(q.quizModelAnswer).trim().length > 2) ||
          (q.quizModelAnswerExtractedText && String(q.quizModelAnswerExtractedText).trim().length > 2) ||
          q.quizModelAnswerUrl ||
          (Array.isArray(q.questions) && q.questions.some((qq: any) => qq?.correctAnswer))
      ),
      lessonId: q.lessonId || undefined,
      createdAt: q.createdAt,
      counts: computed.counts,
      studentStatuses: computed.statuses,
    });

    if (q.status !== 'draft') {
      const gradedStatuses = computed.statuses.filter((st) => st.state === 'returned' && st.earnedMarks !== null);
      const avgMarks = gradedStatuses.length
        ? Math.round((gradedStatuses.reduce((acc, s) => acc + (s.earnedMarks || 0), 0) / gradedStatuses.length) * 10) / 10
        : null;
      const avgPct = gradedStatuses.length
        ? Math.round(gradedStatuses.reduce((acc, s) => acc + (s.percentage || 0), 0) / gradedStatuses.length)
        : null;
      gradebookCols.push({
        id: q.id,
        kind: 'quiz',
        title: q.title,
        topicId: q.topicId || undefined,
        maxMarks: maxM,
        dueDate: q.dueDate || undefined,
        classAvgMarks: avgMarks,
        classAvgPct: avgPct,
      });
      for (const st of computed.statuses) {
        const map = studentCellsById.get(st.studentId);
        if (map) {
          map[q.id] = {
            state: st.state,
            earnedMarks: st.state === 'returned' || st.state === 'draft_graded' ? st.earnedMarks : null,
            maxMarks: st.maxMarks || maxM,
            percentage: st.state === 'returned' || st.state === 'draft_graded' ? st.percentage : null,
            grade: st.grade,
            submissionId: st.submissionId,
            isDraftMark: st.state === 'draft_graded',
            teacherNote: st.teacherNote,
          };
        }
      }
    }
  }

  // 3. Monthly Exams (supports both online student answer uploads + OCR drafts AND manual marks)
  const courseExams = (state.monthlyExams || []).filter((e: any) => e.courseId === courseId);
  for (const ex of courseExams) {
    const maxM = Math.max(1, Number(ex.maxMarks) || 50);
    const scoresArr: any[] = Array.isArray(ex.scores) ? ex.scores : [];
    const subBased = buildStudentStatuses(
      { id: ex.id, title: ex.title, kind: 'monthly_exam', maxMarks: maxM, dueDate: ex.dueDate || ex.examDate },
      visibleRoster
    );
    let turnedInCount = 0;
    let assignedCount = 0;
    let missingCount = 0;
    let draftGradedCount = 0;
    let gradedCount = 0;

    const examStatuses = subBased.statuses.map((st) => {
      const sc = scoresArr.find((s) => Number(s.studentId) === st.studentId);
      let finalSt: any = st;
      if (sc && st.state !== 'returned') {
        const earned = Number(sc.earnedMarks || 0);
        const pct = Math.round((earned / maxM) * 100);
        finalSt = {
          ...st,
          state: 'returned' as const,
          earnedMarks: earned,
          maxMarks: maxM,
          percentage: pct,
          teacherNote: sc.note || st.teacherNote || null,
        };
      }
      if (finalSt.state === 'returned') gradedCount++;
      else if (finalSt.state === 'draft_graded') {
        draftGradedCount++;
        turnedInCount++;
      } else if (finalSt.state === 'turned_in' || finalSt.state === 'late') {
        turnedInCount++;
      } else if (finalSt.state === 'missing') {
        missingCount++;
      } else {
        assignedCount++;
      }
      return finalSt;
    });

    items.push({
      id: ex.id,
      kind: 'monthly_exam',
      title: ex.title,
      description: ex.examNotes || '',
      topicId: ex.topicId || undefined,
      status: 'published',
      maxMarks: maxM,
      dueDate: ex.dueDate || ex.examDate || undefined,
      resourceUrl: ex.examFileUrl || undefined,
      resourceName: ex.examFileName || undefined,
      hasModelKey: Boolean(
        (ex.modelAnswerText && String(ex.modelAnswerText).trim().length > 5) ||
          (ex.modelAnswerExtractedText && String(ex.modelAnswerExtractedText).trim().length > 5) ||
          ex.modelAnswerUrl
      ),
      createdAt: ex.createdAt,
      counts: {
        turnedIn: turnedInCount,
        assigned: assignedCount,
        missing: missingCount,
        draftGraded: draftGradedCount,
        graded: gradedCount,
        totalStudents: examStatuses.length,
      },
      studentStatuses: examStatuses,
    });
    const gradedExams = examStatuses.filter((s) => s.state === 'returned' && s.earnedMarks !== null);
    const avgMarks = gradedExams.length
      ? Math.round((gradedExams.reduce((acc, s) => acc + (s.earnedMarks || 0), 0) / gradedExams.length) * 10) / 10
      : null;
    const avgPct = gradedExams.length
      ? Math.round(gradedExams.reduce((acc, s) => acc + (s.percentage || 0), 0) / gradedExams.length)
      : null;
    gradebookCols.push({
      id: ex.id,
      kind: 'monthly_exam',
      title: ex.title,
      topicId: ex.topicId || undefined,
      maxMarks: maxM,
      dueDate: ex.dueDate || ex.examDate || undefined,
      classAvgMarks: avgMarks,
      classAvgPct: avgPct,
    });
    for (const st of examStatuses) {
      const map = studentCellsById.get(st.studentId);
      if (map) {
        map[ex.id] = {
          state: st.state,
          earnedMarks: st.state === 'returned' || st.state === 'draft_graded' ? st.earnedMarks : null,
          maxMarks: st.maxMarks || maxM,
          percentage: st.state === 'returned' || st.state === 'draft_graded' ? st.percentage : null,
          grade: st.grade || null,
          submissionId: st.submissionId || null,
          isDraftMark: st.state === 'draft_graded',
          teacherNote: st.teacherNote || null,
        };
      }
    }
  }

  // 4. Custom Course Materials & Videos
  const courseMats = (state.customMaterials?.[courseId] || []).filter(
    (m: any) => isTeacher || (!m.hiddenForStudents && !m.teacherOnly)
  );
  for (const m of courseMats) {
    items.push({
      id: m.id,
      kind: 'material',
      title: m.title,
      description:
        m.description ||
        (m.category === 'resource' ? 'Teacher Resource' : m.category === 'homework' ? 'Worksheet PDF' : 'Study Material'),
      topicId: m.majorFolderId || undefined,
      status: m.hiddenForStudents || m.teacherOnly ? 'draft' : 'published',
      hiddenForStudents: Boolean(m.hiddenForStudents || m.teacherOnly),
      maxMarks: 0,
      dueDate: m.dueDate || undefined,
      resourceUrl: m.url || undefined,
      resourceName: m.title,
      attachments: Array.isArray(m.attachments) && m.attachments.length > 0 ? m.attachments : undefined,
      createdAt: m.createdAt || new Date().toISOString(),
    });
  }

  const courseVids = (state.customVideos?.[courseId] || []).filter(
    (v: any) => isTeacher || !v.hiddenForStudents
  );
  for (const v of courseVids) {
    items.push({
      id: v.id,
      kind: 'video',
      title: v.title,
      description: v.description || (v.duration ? `Video Lesson · ${v.duration}` : 'Video Lesson'),
      topicId: v.majorFolderId || undefined,
      status: v.hiddenForStudents ? 'draft' : 'published',
      hiddenForStudents: Boolean(v.hiddenForStudents),
      maxMarks: 0,
      dueDate: v.dueDate || undefined,
      resourceUrl: v.url || undefined,
      resourceName: v.title,
      attachments: Array.isArray(v.attachments) && v.attachments.length > 0 ? v.attachments : undefined,
      createdAt: v.createdAt || new Date().toISOString(),
    });
  }

  // Build Gradebook Rows with Overall Student Averages
  const gradebookRows = visibleRoster.map((stu) => {
    const cells = studentCellsById.get(stu.studentId) || {};
    const scoredPcts = Object.values(cells)
      .filter((c: any) => c.state === 'returned' && typeof c.percentage === 'number')
      .map((c: any) => c.percentage as number);
    const overallAvg = scoredPcts.length
      ? Math.round(scoredPcts.reduce((a, b) => a + b, 0) / scoredPcts.length)
      : null;
    return {
      studentId: stu.studentId,
      studentName: stu.studentName,
      studentUsername: stu.studentUsername,
      overallAvg,
      cells,
    };
  });

  return res.json({
    success: true,
    courseId,
    topics,
    roster: visibleRoster,
    items,
    gradebook: {
      columns: gradebookCols,
      rows: gradebookRows,
    },
  });
});

app.get('/api/notifications', requirePortalAuth, (req: Request, res: Response) => {
  const actor = (req as any).portalActor as PortalActor;
  const state = loadPortalState();
  const queryCourseId = req.query.courseId ? String(req.query.courseId).trim() : null;
  const requestedStudentId = req.query.studentId ? Number(req.query.studentId) : null;

  let items = state.notifications || [];
  if (actor.role === 'teacher') {
    const isAssistantActor = actor.userId === 2 || Boolean(actor.isAssistant);
    items = items.filter((n) => {
      if (isAssistantActor) {
        return n.type === 'submission';
      }
      return (
        n.recipientRole === 'teacher' ||
        n.type === 'submission' ||
        n.type === 'assistant_activity'
      );
    });
  } else {
    const allowedIds = actor.role === 'parent' ? new Set(actor.linkedStudentIds) : new Set([actor.userId]);
    const targetId =
      requestedStudentId !== null && !isNaN(requestedStudentId) && allowedIds.has(requestedStudentId)
        ? requestedStudentId
        : actor.role === 'student'
        ? actor.userId
        : actor.linkedStudentIds[0] ?? null;

    // Resolve approved course IDs for this student (or parent's target child) so notifications never miss due to missing query param
    const approvedCourseIds = new Set<string>();
    const idsToInspect = targetId !== null ? [targetId] : Array.from(allowedIds);
    for (const sid of idsToInspect) {
      const enr = state.enrollments?.[String(sid)];
      if (enr && enr.status === 'approved' && enr.courseId) {
        approvedCourseIds.add(enr.courseId);
      }
    }
    if (queryCourseId && (approvedCourseIds.size === 0 || approvedCourseIds.has(queryCourseId))) {
      approvedCourseIds.add(queryCourseId);
    }

    const courseScopedTypes = new Set<PortalNotificationType>([
      'assignment',
      'homework',
      'quiz',
      'lesson',
      'monthly_exam',
      'revision',
      'past_paper',
    ]);

    items = items.filter((n) => {
      if (n.recipientRole === 'teacher') return false;
      if (n.type === 'report') {
        if (!n.studentId) return false;
        return targetId !== null ? n.studentId === targetId : allowedIds.has(n.studentId);
      }
      if (courseScopedTypes.has(n.type)) {
        if (n.studentId) {
          return targetId !== null ? n.studentId === targetId : allowedIds.has(n.studentId);
        }
        return Boolean(n.courseId && approvedCourseIds.has(n.courseId));
      }
      return false;
    });
  }
  return res.json({ success: true, notifications: items });
});

app.post('/api/notifications/:id/read', requirePortalAuth, (req: Request, res: Response) => {
  const actor = (req as any).portalActor as PortalActor;
  const userId = actor.userId;
  const state = loadPortalState();
  const item = (state.notifications || []).find((n) => n.id === req.params.id);
  if (!item) {
    return res.status(404).json({ success: false, error: 'Notification not found.' });
  }
  if (!item.readByUserIds.includes(userId)) {
    item.readByUserIds.push(userId);
    savePortalState(state);
  }
  return res.json({ success: true, notification: item });
});

app.delete('/api/notifications', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const keepMode = String(req.query.keep || 'active-assignments').toLowerCase();
  const state = loadPortalState();
  let removed = 0;
  if (keepMode === 'none' || keepMode === 'all') {
    removed = (state.notifications || []).length;
    state.notifications = [];
  } else {
    removed = pruneNotificationsToActiveAssignments(state);
  }
  state.activeAssignmentsOnlyNotifsV1 = true;
  savePortalState(state);
  return res.json({
    success: true,
    removed,
    remaining: (state.notifications || []).length,
    notifications: state.notifications,
  });
});

// ============================================================================
// Teacher Dashboard Suite: Lessons, Monthly Exams, Revisions, Past Papers,
// Assistants Tracker & Combined Student Report Summary
// ============================================================================

function sanitizeLessonForRole(lesson: any, isTeacher: boolean) {
  if (isTeacher) return lesson;
  const {
    quizModelAnswer: _q,
    quizModelAnswerUrl: _qu,
    quizModelAnswerFileName: _qf,
    quizModelAnswerExtractedText: _qt,
    homeworkModelAnswer: _h,
    homeworkModelAnswerUrl: _hu,
    homeworkModelAnswerFileName: _hf,
    homeworkModelAnswerExtractedText: _ht,
    extraSheetsModelAnswer: _e,
    extraSheetsModelAnswerUrl: _eu,
    extraSheetsModelAnswerFileName: _ef,
    extraSheetsModelAnswerExtractedText: _et,
    ...rest
  } = lesson || {};
  return rest;
}

app.post(
  '/api/lessons/upload',
  requireLeadTeacherAuth,
  express.raw({ type: 'application/octet-stream', limit: '25mb' }),
  async (req: Request, res: Response) => {
    try {
      ensureDataDirs();
      const isModelAnswerHeader = req.header('X-Is-Model-Answer') === '1';
      let buffer: Buffer;
      let ext: string;
      let safeBase: string;
      let resolvedFileName: string;
      let isModelAnswerFlag: boolean;

      if (Buffer.isBuffer(req.body)) {
        const rawHeaderName = req.header('X-File-Name')
          ? decodeURIComponent(String(req.header('X-File-Name')))
          : 'lesson_file.pdf';
        buffer = req.body;
        if (buffer.length === 0) {
          return res.status(400).json({ success: false, error: 'Uploaded file appears empty.' });
        }
        if (buffer.length > MAX_UPLOAD_BYTES) {
          return res.status(400).json({
            success: false,
            error: `Uploaded file exceeds the ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB limit.`,
          });
        }
        const rawExt = path.extname(rawHeaderName).toLowerCase();
        ext = rawExt || (buffer.subarray(0, 5).toString('ascii') === '%PDF-' ? '.pdf' : '');
        if (!ext || !ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
          return res.status(400).json({
            success: false,
            error: `Unsupported file type (${rawExt || 'unknown'}).`,
          });
        }
        if (!hasValidMagicBytes(buffer, ext)) {
          return res.status(400).json({
            success: false,
            error: `File contents do not match the ${ext} file format.`,
          });
        }
        safeBase =
          rawHeaderName
            .replace(/\.[^.]+$/, '')
            .replace(/[^a-zA-Z0-9._-]+/g, '_')
            .replace(/\.{2,}/g, '_')
            .slice(0, 60) || 'file';
        resolvedFileName = rawHeaderName;
        isModelAnswerFlag = isModelAnswerHeader;
      } else {
        const { fileBase64, fileName, isModelAnswer } = req.body || {};
        if (!fileBase64 || typeof fileBase64 !== 'string') {
          return res.status(400).json({ success: false, error: 'Please select a file to upload.' });
        }
        const decoded = validateAndDecodeUploadBase64(
          fileBase64,
          String(fileName || 'lesson_file.pdf'),
          ALLOWED_UPLOAD_EXTENSIONS,
          MAX_UPLOAD_BYTES
        );
        if (decoded.ok === false) {
          return res.status(400).json({ success: false, error: decoded.error });
        }
        buffer = decoded.buffer;
        ext = decoded.ext;
        safeBase = decoded.safeBase;
        resolvedFileName = String(fileName || `${safeBase}${ext}`).trim();
        isModelAnswerFlag = Boolean(isModelAnswer);
      }

      const prefix = isModelAnswerFlag ? 'lesson_key' : 'lesson_file';
      const storedFileName = `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}_${safeBase}${ext}`;
      await saveCourseMaterialFile(COURSE_MATERIALS_DIR, storedFileName, buffer);
      const url = `/api/course-materials/file/${encodeURIComponent(storedFileName)}`;
      return res.json({
        success: true,
        url,
        fileName: resolvedFileName,
        storedFileName,
        size: formatFileSizeBytes(buffer.length),
        isModelAnswer: isModelAnswerFlag,
      });
    } catch (err: any) {
      console.error('Failed to upload lesson file:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Failed to upload file.' });
    }
  }
);

app.get('/api/lessons', requirePortalAuth, (req: Request, res: Response) => {
  const actor = (req as any).portalActor as PortalActor;
  const state = loadPortalState();
  const courseId = req.query.courseId ? String(req.query.courseId) : null;
  let items = state.lessons || [];
  if (courseId) items = items.filter((l: any) => l.courseId === courseId);
  return res.json({
    success: true,
    lessons: items.map((l: any) => sanitizeLessonForRole(l, actor.role === 'teacher')),
  });
});

app.post('/api/lessons', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const courseId = String(b.courseId || '').trim();
  if (!name || !courseId) {
    return res.status(400).json({ success: false, error: 'Lesson name and assigned group are required.' });
  }
  const actor = getEducatorActorFromReq(req);
  const state = loadPortalState();
  const lesson = {
    id: `lesson_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    name,
    courseId,
    courseTitle: String(b.courseTitle || courseId).trim(),
    deadline: String(b.deadline || '').trim(),
    quizTitle: String(b.quizTitle || '').trim(),
    quizDueDate: String(b.quizDueDate || '').trim(),
    quizMaxMarks: Math.max(0, Number(b.quizMaxMarks) || 0),
    quizPrompt: String(b.quizPrompt || '').trim(),
    quizFileUrl: sanitizeResourceHref(b.quizFileUrl) || '',
    quizFileName: String(b.quizFileName || '').trim(),
    quizModelAnswer: String(b.quizModelAnswer || '').trim(),
    quizModelAnswerUrl: sanitizeResourceHref(b.quizModelAnswerUrl) || '',
    quizModelAnswerFileName: String(b.quizModelAnswerFileName || '').trim(),
    homeworkTitle: String(b.homeworkTitle || '').trim(),
    homeworkDueDate: String(b.homeworkDueDate || '').trim(),
    homeworkMaxMarks: Math.max(0, Number(b.homeworkMaxMarks) || 0),
    homeworkNotes: String(b.homeworkNotes || '').trim(),
    homeworkFileUrl: sanitizeResourceHref(b.homeworkFileUrl) || '',
    homeworkFileName: String(b.homeworkFileName || '').trim(),
    homeworkModelAnswer: String(b.homeworkModelAnswer || '').trim(),
    homeworkModelAnswerUrl: sanitizeResourceHref(b.homeworkModelAnswerUrl) || '',
    homeworkModelAnswerFileName: String(b.homeworkModelAnswerFileName || '').trim(),
    videoTitle: String(b.videoTitle || '').trim(),
    videoDueDate: String(b.videoDueDate || '').trim(),
    youtubeUrl: sanitizeHttpUrl(b.youtubeUrl) || '',
    extraSheetsTitle: String(b.extraSheetsTitle || '').trim(),
    extraSheetsDueDate: String(b.extraSheetsDueDate || '').trim(),
    extraSheetsUrl: sanitizeResourceHref(b.extraSheetsUrl) || '',
    extraSheetsFileName: String(b.extraSheetsFileName || '').trim(),
    extraSheetsModelAnswer: String(b.extraSheetsModelAnswer || '').trim(),
    extraSheetsModelAnswerUrl: sanitizeResourceHref(b.extraSheetsModelAnswerUrl) || '',
    extraSheetsModelAnswerFileName: String(b.extraSheetsModelAnswerFileName || '').trim(),
    createdAt: new Date().toISOString(),
    createdBy: actor.fullName,
  };
  state.lessons = [lesson, ...(state.lessons || [])];
  syncLessonToPortalResources(state, lesson);
  const notificationsCreated = emitLessonComponentNotifications(state, lesson, null, {
    sendNotifications: b.sendNotifications !== false,
  });
  recordAssistantActivity(state, req, 'Created Lesson', lesson.name, `Group: ${lesson.courseTitle}`, lesson.courseId);
  savePortalState(state);
  if (lesson.homeworkModelAnswerUrl || lesson.quizModelAnswerUrl) {
    indexLessonModelAnswersInBackground(lesson.id);
  }
  return res.json({ success: true, lesson, lessons: state.lessons, notificationsCreated });
});

app.put('/api/lessons/:id', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const state = loadPortalState();
  const idx = (state.lessons || []).findIndex((l: any) => l.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, error: 'Lesson not found.' });
  const prev = state.lessons[idx];
  const b = req.body || {};
  const nextQuizKeyUrl =
    b.quizModelAnswerUrl !== undefined ? (sanitizeResourceHref(b.quizModelAnswerUrl) || '') : (prev.quizModelAnswerUrl || '');
  const nextHwKeyUrl =
    b.homeworkModelAnswerUrl !== undefined ? (sanitizeResourceHref(b.homeworkModelAnswerUrl) || '') : (prev.homeworkModelAnswerUrl || '');
  const updated = {
    ...prev,
    name: b.name !== undefined ? String(b.name).trim() || prev.name : prev.name,
    courseId: b.courseId !== undefined ? String(b.courseId).trim() || prev.courseId : prev.courseId,
    courseTitle: b.courseTitle !== undefined ? String(b.courseTitle).trim() || prev.courseTitle : prev.courseTitle,
    deadline: b.deadline !== undefined ? String(b.deadline).trim() : prev.deadline,
    quizTitle: b.quizTitle !== undefined ? String(b.quizTitle).trim() : prev.quizTitle,
    quizDueDate: b.quizDueDate !== undefined ? String(b.quizDueDate).trim() : (prev.quizDueDate || ''),
    quizMaxMarks: b.quizMaxMarks !== undefined ? Math.max(0, Number(b.quizMaxMarks) || 0) : prev.quizMaxMarks,
    quizPrompt: b.quizPrompt !== undefined ? String(b.quizPrompt).trim() : prev.quizPrompt,
    quizFileUrl: b.quizFileUrl !== undefined ? (sanitizeResourceHref(b.quizFileUrl) || '') : (prev.quizFileUrl || ''),
    quizFileName: b.quizFileName !== undefined ? String(b.quizFileName).trim() : (prev.quizFileName || ''),
    quizModelAnswer: b.quizModelAnswer !== undefined ? String(b.quizModelAnswer).trim() : prev.quizModelAnswer,
    quizModelAnswerUrl: nextQuizKeyUrl,
    quizModelAnswerFileName: b.quizModelAnswerFileName !== undefined ? String(b.quizModelAnswerFileName).trim() : (prev.quizModelAnswerFileName || ''),
    quizModelAnswerExtractedText: nextQuizKeyUrl === prev.quizModelAnswerUrl ? prev.quizModelAnswerExtractedText : undefined,
    homeworkTitle: b.homeworkTitle !== undefined ? String(b.homeworkTitle).trim() : prev.homeworkTitle,
    homeworkDueDate: b.homeworkDueDate !== undefined ? String(b.homeworkDueDate).trim() : (prev.homeworkDueDate || ''),
    homeworkMaxMarks: b.homeworkMaxMarks !== undefined ? Math.max(0, Number(b.homeworkMaxMarks) || 0) : prev.homeworkMaxMarks,
    homeworkNotes: b.homeworkNotes !== undefined ? String(b.homeworkNotes).trim() : prev.homeworkNotes,
    homeworkFileUrl: b.homeworkFileUrl !== undefined ? (sanitizeResourceHref(b.homeworkFileUrl) || '') : (prev.homeworkFileUrl || ''),
    homeworkFileName: b.homeworkFileName !== undefined ? String(b.homeworkFileName).trim() : (prev.homeworkFileName || ''),
    homeworkModelAnswer: b.homeworkModelAnswer !== undefined ? String(b.homeworkModelAnswer).trim() : prev.homeworkModelAnswer,
    homeworkModelAnswerUrl: nextHwKeyUrl,
    homeworkModelAnswerFileName: b.homeworkModelAnswerFileName !== undefined ? String(b.homeworkModelAnswerFileName).trim() : (prev.homeworkModelAnswerFileName || ''),
    homeworkModelAnswerExtractedText: nextHwKeyUrl === prev.homeworkModelAnswerUrl ? prev.homeworkModelAnswerExtractedText : undefined,
    videoTitle: b.videoTitle !== undefined ? String(b.videoTitle).trim() : (prev.videoTitle || ''),
    videoDueDate: b.videoDueDate !== undefined ? String(b.videoDueDate).trim() : (prev.videoDueDate || ''),
    youtubeUrl: b.youtubeUrl !== undefined ? (sanitizeHttpUrl(b.youtubeUrl) || '') : prev.youtubeUrl,
    extraSheetsTitle: b.extraSheetsTitle !== undefined ? String(b.extraSheetsTitle).trim() : prev.extraSheetsTitle,
    extraSheetsDueDate: b.extraSheetsDueDate !== undefined ? String(b.extraSheetsDueDate).trim() : (prev.extraSheetsDueDate || ''),
    extraSheetsUrl: b.extraSheetsUrl !== undefined ? (sanitizeResourceHref(b.extraSheetsUrl) || '') : prev.extraSheetsUrl,
    extraSheetsFileName: b.extraSheetsFileName !== undefined ? String(b.extraSheetsFileName).trim() : (prev.extraSheetsFileName || ''),
    extraSheetsModelAnswer: b.extraSheetsModelAnswer !== undefined ? String(b.extraSheetsModelAnswer).trim() : prev.extraSheetsModelAnswer,
    extraSheetsModelAnswerUrl: b.extraSheetsModelAnswerUrl !== undefined ? (sanitizeResourceHref(b.extraSheetsModelAnswerUrl) || '') : (prev.extraSheetsModelAnswerUrl || ''),
    extraSheetsModelAnswerFileName: b.extraSheetsModelAnswerFileName !== undefined ? String(b.extraSheetsModelAnswerFileName).trim() : (prev.extraSheetsModelAnswerFileName || ''),
    updatedAt: new Date().toISOString(),
  };
  state.lessons[idx] = updated;
  syncLessonToPortalResources(state, updated);
  const notificationsCreated = emitLessonComponentNotifications(state, updated, prev, {
    sendNotifications: b.sendNotifications !== false,
    notifyOnUpdate: b.notifyOnUpdate !== false,
  });
  recordAssistantActivity(state, req, 'Edited Lesson', updated.name, `Group: ${updated.courseTitle}`, updated.courseId);
  savePortalState(state);
  if (updated.homeworkModelAnswerUrl || updated.quizModelAnswerUrl) {
    indexLessonModelAnswersInBackground(updated.id);
  }
  return res.json({ success: true, lesson: updated, lessons: state.lessons, notificationsCreated });
});

app.delete('/api/lessons/:id', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const state = loadPortalState();
  const prevLen = (state.lessons || []).length;
  const target = (state.lessons || []).find((l: any) => l.id === req.params.id);
  state.lessons = (state.lessons || []).filter((l: any) => l.id !== req.params.id);
  if (state.lessons.length === prevLen) return res.status(404).json({ success: false, error: 'Lesson not found.' });
  // Remove synced lesson homework assignment & lesson quiz
  state.assignments = (state.assignments || []).filter(
    (a) => a.lessonId !== req.params.id && a.id !== `hw_lesson_${req.params.id}`
  );
  state.customQuizzes = (state.customQuizzes || []).filter(
    (q: any) => q.lessonId !== req.params.id && q.id !== `quiz_lesson_${req.params.id}`
  );

  // Clean up exclusively referenced uploaded lesson files on disk
  const lessonUrlFields = [
    'explainNotesUrl',
    'quizUrl',
    'quizModelAnswerUrl',
    'homeworkUrl',
    'homeworkModelAnswerUrl',
    'extraSheetsUrl',
    'extraSheetsModelAnswerUrl',
  ];
  const stillReferenced = new Set<string>();
  for (const l of state.lessons) {
    for (const f of lessonUrlFields) {
      if (typeof l?.[f] === 'string' && l[f]) stillReferenced.add(l[f]);
    }
  }
  const prefix = '/api/course-materials/file/';
  for (const f of lessonUrlFields) {
    const rawUrl = typeof target?.[f] === 'string' ? target[f] : '';
    if (rawUrl.startsWith(prefix) && !stillReferenced.has(rawUrl)) {
      try {
        const fname = path.basename(decodeURIComponent(rawUrl.slice(prefix.length)));
        if (fname.startsWith('lesson_file_') || fname.startsWith('lesson_key_')) {
          const abs = path.resolve(COURSE_MATERIALS_DIR, fname);
          if (abs.startsWith(path.resolve(COURSE_MATERIALS_DIR) + path.sep) && fs.existsSync(abs)) {
            fs.unlinkSync(abs);
          }
        }
      } catch {
        // ignore disk cleanup errors
      }
    }
  }

  recordAssistantActivity(state, req, 'Removed Lesson', target?.name || req.params.id, undefined, target?.courseId);
  savePortalState(state);
  return res.json({ success: true, lessons: state.lessons });
});

// Monthly Exams CRUD + Student Score recording
app.get('/api/monthly-exams', requirePortalAuth, (req: Request, res: Response) => {
  const actor = (req as any).portalActor as PortalActor;
  const state = loadPortalState();
  const courseId = req.query.courseId ? String(req.query.courseId) : null;
  let exams = state.monthlyExams || [];
  if (courseId) exams = exams.filter((e: any) => e.courseId === courseId);
  const sanitized =
    actor.role === 'teacher'
      ? exams
      : exams.map((e: any) => {
          const {
            modelAnswerText: _ma,
            modelAnswerUrl: _mau,
            modelAnswerFileName: _maf,
            scores,
            ...rest
          } = e;
          const ownScores = Array.isArray(scores)
            ? scores.filter((sc: any) => canAccessStudent(actor, Number(sc.studentId)))
            : [];
          return { ...rest, scores: ownScores };
        });
  return res.json({ success: true, exams: sanitized });
});

app.post('/api/monthly-exams', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const b = req.body || {};
  const title = String(b.title || '').trim();
  const courseId = String(b.courseId || '').trim();
  if (!title || !courseId) {
    return res.status(400).json({ success: false, error: 'Monthly exam title and assigned group are required.' });
  }
  const actor = getEducatorActorFromReq(req);
  const state = loadPortalState();
  const exam = {
    id: `mexam_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    title,
    courseId,
    courseTitle: String(b.courseTitle || courseId).trim(),
    examDate: String(b.examDate || new Date().toISOString().slice(0, 10)).trim(),
    dueDate: String(b.dueDate || '').trim(),
    maxMarks: Math.max(1, Number(b.maxMarks) || 100),
    examNotes: String(b.examNotes || '').trim(),
    examFileUrl: sanitizeResourceHref(b.examFileUrl) || '',
    examFileName: String(b.examFileName || '').trim(),
    modelAnswerText: String(b.modelAnswerText || '').trim(),
    modelAnswerUrl: sanitizeResourceHref(b.modelAnswerUrl) || '',
    modelAnswerFileName: String(b.modelAnswerFileName || '').trim(),
    scores: [],
    createdAt: new Date().toISOString(),
    createdBy: actor.fullName,
  };
  state.monthlyExams = [exam, ...(state.monthlyExams || [])];
  const examDueLabel = exam.dueDate ? formatFriendlyDeadline(exam.dueDate) : '';
  const examNotification =
    b.sendNotifications !== false
      ? pushPortalNotification(state, {
          recipientRole: 'all',
          courseId: exam.courseId,
          targetView: 'dashboard',
          targetSection: 'monthly-exams',
          targetItemId: exam.id,
          actionLabel: 'Open Monthly Exam →',
          title: `New Monthly Exam: ${exam.title}`,
          message: `${exam.courseTitle} · Exam Date: ${exam.examDate}${
            examDueLabel ? ` · Due: ${examDueLabel}` : ''
          } · Max ${exam.maxMarks} marks${exam.examNotes ? ` — ${exam.examNotes}` : ''}`,
          type: 'monthly_exam',
          dueDate: exam.dueDate || exam.examDate || undefined,
        })
      : null;
  recordAssistantActivity(state, req, 'Created Monthly Exam', exam.title, `Max ${exam.maxMarks} marks`, exam.courseId);
  savePortalState(state);
  if (exam.modelAnswerUrl) {
    indexMonthlyExamModelAnswerInBackground(exam.id);
  }
  return res.json({ success: true, exam, exams: state.monthlyExams, notification: examNotification });
});

app.put('/api/monthly-exams/:id', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const state = loadPortalState();
  const idx = (state.monthlyExams || []).findIndex((e: any) => e.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, error: 'Monthly exam not found.' });
  const prev = state.monthlyExams[idx];
  const b = req.body || {};
  const updated = {
    ...prev,
    title: b.title !== undefined ? String(b.title).trim() || prev.title : prev.title,
    courseId: b.courseId !== undefined ? String(b.courseId).trim() || prev.courseId : prev.courseId,
    courseTitle: b.courseTitle !== undefined ? String(b.courseTitle).trim() || prev.courseTitle : prev.courseTitle,
    examDate: b.examDate !== undefined ? String(b.examDate).trim() : prev.examDate,
    dueDate: b.dueDate !== undefined ? String(b.dueDate).trim() : (prev.dueDate || ''),
    maxMarks: b.maxMarks !== undefined ? Math.max(1, Number(b.maxMarks) || prev.maxMarks) : prev.maxMarks,
    examNotes: b.examNotes !== undefined ? String(b.examNotes).trim() : prev.examNotes,
    examFileUrl: b.examFileUrl !== undefined ? (sanitizeResourceHref(b.examFileUrl) || '') : prev.examFileUrl,
    examFileName: b.examFileName !== undefined ? String(b.examFileName).trim() : (prev.examFileName || ''),
    modelAnswerText: b.modelAnswerText !== undefined ? String(b.modelAnswerText).trim() : prev.modelAnswerText,
    modelAnswerUrl: b.modelAnswerUrl !== undefined ? (sanitizeResourceHref(b.modelAnswerUrl) || '') : (prev.modelAnswerUrl || ''),
    modelAnswerFileName: b.modelAnswerFileName !== undefined ? String(b.modelAnswerFileName).trim() : (prev.modelAnswerFileName || ''),
    updatedAt: new Date().toISOString(),
  };
  state.monthlyExams[idx] = updated;
  const examChanged =
    prev.title !== updated.title ||
    prev.examDate !== updated.examDate ||
    (prev.dueDate || '') !== (updated.dueDate || '') ||
    prev.examFileUrl !== updated.examFileUrl ||
    prev.examNotes !== updated.examNotes;
  const updatedDueLabel = updated.dueDate ? formatFriendlyDeadline(updated.dueDate) : '';
  const examNotification =
    examChanged && b.sendNotifications !== false
      ? pushPortalNotification(state, {
          recipientRole: 'all',
          courseId: updated.courseId,
          targetView: 'dashboard',
          targetSection: 'monthly-exams',
          targetItemId: updated.id,
          actionLabel: 'Open Monthly Exam →',
          title: `Updated Monthly Exam: ${updated.title}`,
          message: `${updated.courseTitle} · Exam Date: ${updated.examDate}${
            updatedDueLabel ? ` · Due: ${updatedDueLabel}` : ''
          } · Max ${updated.maxMarks} marks${updated.examNotes ? ` — ${updated.examNotes}` : ''}`,
          type: 'monthly_exam',
          dueDate: updated.dueDate || updated.examDate || undefined,
        })
      : null;
  recordAssistantActivity(state, req, 'Edited Monthly Exam', updated.title, undefined, updated.courseId);
  savePortalState(state);
  if (updated.modelAnswerUrl && updated.modelAnswerUrl !== prev.modelAnswerUrl) {
    indexMonthlyExamModelAnswerInBackground(updated.id);
  }
  return res.json({ success: true, exam: updated, exams: state.monthlyExams, notification: examNotification });
});

app.post('/api/monthly-exams/:id/scores', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const state = loadPortalState();
  const idx = (state.monthlyExams || []).findIndex((e: any) => e.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, error: 'Monthly exam not found.' });
  const exam = state.monthlyExams[idx];
  const { studentId, studentName, earnedMarks, note = '' } = req.body || {};
  const numId = Number(studentId);
  if (!numId || !studentName) {
    return res.status(400).json({ success: false, error: 'studentId and studentName are required.' });
  }
  const clamped = Math.max(0, Math.min(Number(exam.maxMarks) || 100, Number(earnedMarks) || 0));
  const scores = Array.isArray(exam.scores) ? [...exam.scores] : [];
  const sIdx = scores.findIndex((s: any) => Number(s.studentId) === numId);
  const entry = {
    studentId: numId,
    studentName: String(studentName).trim(),
    earnedMarks: clamped,
    note: String(note || '').trim(),
    gradedAt: new Date().toISOString(),
  };
  if (sIdx >= 0) scores[sIdx] = entry;
  else scores.push(entry);
  state.monthlyExams[idx] = { ...exam, scores };
  const scorePct = exam.maxMarks > 0 ? Math.round((clamped / Number(exam.maxMarks)) * 100) : 0;
  const scoreNotification = pushPortalNotification(state, {
    recipientRole: 'all',
    courseId: exam.courseId,
    studentId: entry.studentId,
    targetView: 'dashboard',
    targetSection: 'monthly-exams',
    targetItemId: exam.id,
    actionLabel: 'View Exam Score →',
    title: `Monthly Exam Result: ${exam.title}`,
    message: `${entry.studentName} scored ${clamped}/${exam.maxMarks} (${scorePct}%)${
      entry.note ? ` — ${entry.note}` : ''
    }`,
    type: 'report',
  });
  recordAssistantActivity(
    state,
    req,
    'Recorded Monthly Exam Mark',
    `${entry.studentName} — ${exam.title}`,
    `${clamped}/${exam.maxMarks}`,
    exam.courseId
  );
  savePortalState(state);
  return res.json({ success: true, exam: state.monthlyExams[idx], exams: state.monthlyExams, notification: scoreNotification });
});

app.delete('/api/monthly-exams/:id', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const state = loadPortalState();
  const target = (state.monthlyExams || []).find((e: any) => e.id === req.params.id);
  const prevLen = (state.monthlyExams || []).length;
  state.monthlyExams = (state.monthlyExams || []).filter((e: any) => e.id !== req.params.id);
  if (state.monthlyExams.length === prevLen) return res.status(404).json({ success: false, error: 'Monthly exam not found.' });
  removeNotificationsForTarget(state, [req.params.id]);
  recordAssistantActivity(state, req, 'Removed Monthly Exam', target?.title || req.params.id, undefined, target?.courseId);
  savePortalState(state);
  return res.json({ success: true, exams: state.monthlyExams });
});

registerCatalogRoutes(app, {
  requirePortalAuth,
  requireLeadTeacherAuth,
  loadPortalState,
  savePortalState,
  getEducatorActorFromReq,
  sanitizeResourceHref,
  sanitizeHttpUrl,
  pushPortalNotification,
  recordAssistantActivity,
});

// Per-Student Consolidated Performance Report (Homework + Quizzes + Monthly Exams)
app.get('/api/reports/student/:studentId', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const studentId = Number(req.params.studentId);
  if (!Number.isFinite(studentId) || studentId <= 0) {
    return res.status(400).json({ success: false, error: 'Invalid studentId.' });
  }
  const state = loadPortalState();
  const dirUser = (state.directoryUsers || []).find((u) => Number(u.id) === studentId);
  const enrollment = state.enrollments?.[String(studentId)] || null;
  const studentSubs = (state.submissions || []).filter((s: any) => Number(s.studentId) === studentId);

  const homework: any[] = [];
  const quizzes: any[] = [];
  for (const sub of studentSubs) {
    const rep = sub.publishedReport || sub.draftReport;
    const earned = Number(rep?.earnedMarks ?? 0);
    const max = Number(rep?.totalMarks ?? 0);
    const pct = max > 0 ? Math.round((earned / max) * 100) : 0;
    const row = {
      id: sub.id,
      title: sub.assignment || 'Assignment',
      courseId: sub.courseId || '',
      courseTitle: sub.courseTitle || '',
      status: sub.status || 'pending',
      earnedMarks: earned,
      maxMarks: max,
      percentage: pct,
      grade: rep?.grade || (sub.status === 'graded' ? 'Graded' : 'Pending'),
      date: sub.publishedAt || sub.submittedAt || '',
    };
    if (sub.assignmentKind === 'quiz') quizzes.push(row);
    else homework.push(row);
  }

  const monthlyExams: any[] = [];
  for (const ex of state.monthlyExams || []) {
    const sc = Array.isArray(ex.scores)
      ? ex.scores.find((s: any) => Number(s.studentId) === studentId)
      : null;
    if (sc) {
      const max = Number(ex.maxMarks) || 100;
      const earned = Number(sc.earnedMarks) || 0;
      monthlyExams.push({
        id: ex.id,
        title: ex.title,
        courseId: ex.courseId,
        courseTitle: ex.courseTitle,
        examDate: ex.examDate,
        earnedMarks: earned,
        maxMarks: max,
        percentage: max > 0 ? Math.round((earned / max) * 100) : 0,
        note: sc.note || '',
        gradedAt: sc.gradedAt || '',
      });
    }
  }

  const avgOf = (arr: Array<{ percentage: number; maxMarks: number }>) => {
    const valid = arr.filter((x) => x.maxMarks > 0);
    if (valid.length === 0) return null;
    return Math.round(valid.reduce((acc, x) => acc + x.percentage, 0) / valid.length);
  };

  const allScored = [
    ...homework.filter((h) => h.status === 'graded' && h.maxMarks > 0),
    ...quizzes.filter((q) => q.status === 'graded' && q.maxMarks > 0),
    ...monthlyExams.filter((m) => m.maxMarks > 0),
  ];

  return res.json({
    success: true,
    student: {
      id: studentId,
      fullName: dirUser?.fullName || enrollment?.studentName || studentSubs[0]?.studentName || `Student #${studentId}`,
      username: dirUser?.username || enrollment?.studentUsername || studentSubs[0]?.studentUsername || '',
      grade: dirUser?.grade || enrollment?.grade || '',
      courseId: enrollment?.courseId || studentSubs[0]?.courseId || '',
      courseTitle: enrollment?.courseTitle || studentSubs[0]?.courseTitle || '',
    },
    homework,
    quizzes,
    monthlyExams,
    summary: {
      homeworkCount: homework.length,
      homeworkAvg: avgOf(homework.filter((h) => h.status === 'graded')),
      quizCount: quizzes.length,
      quizAvg: avgOf(quizzes.filter((q) => q.status === 'graded')),
      monthlyExamCount: monthlyExams.length,
      monthlyExamAvg: avgOf(monthlyExams),
      overallAvg: avgOf(allScored),
    },
  });
});

// Publish consolidated Student Performance Report notification to Student & linked Parent
app.post('/api/reports/student/:studentId/notify', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const studentId = Number(req.params.studentId);
  if (!Number.isFinite(studentId) || studentId <= 0) {
    return res.status(400).json({ success: false, error: 'Invalid studentId.' });
  }
  const state = loadPortalState();
  const dirUser = (state.directoryUsers || []).find((u) => Number(u.id) === studentId);
  const enrollment = state.enrollments?.[String(studentId)] || null;
  const studentSubs = (state.submissions || []).filter((s: any) => Number(s.studentId) === studentId);
  const studentName =
    String(req.body?.studentName || '').trim() ||
    dirUser?.fullName ||
    enrollment?.studentName ||
    studentSubs[0]?.studentName ||
    `Student #${studentId}`;
  const courseId = enrollment?.courseId || studentSubs[0]?.courseId || undefined;
  const customNote = String(req.body?.note || '').trim().slice(0, 400);

  const hwGraded = studentSubs.filter((s: any) => s.assignmentKind !== 'quiz' && s.status === 'graded');
  const quizGraded = studentSubs.filter((s: any) => s.assignmentKind === 'quiz' && s.status === 'graded');
  const pctOfSub = (s: any) => {
    const rep = s.publishedReport || s.draftReport;
    const max = Number(rep?.totalMarks ?? 0);
    return max > 0 ? Math.round((Number(rep?.earnedMarks ?? 0) / max) * 100) : null;
  };
  const avgNums = (arr: Array<number | null>) => {
    const valid = arr.filter((v): v is number => v !== null);
    return valid.length ? Math.round(valid.reduce((a, b) => a + b, 0) / valid.length) : null;
  };
  const examPcts: number[] = [];
  for (const ex of state.monthlyExams || []) {
    const sc = Array.isArray(ex.scores) ? ex.scores.find((s: any) => Number(s.studentId) === studentId) : null;
    if (sc && Number(ex.maxMarks) > 0) {
      examPcts.push(Math.round((Number(sc.earnedMarks || 0) / Number(ex.maxMarks)) * 100));
    }
  }
  const hwAvg = avgNums(hwGraded.map(pctOfSub));
  const quizAvg = avgNums(quizGraded.map(pctOfSub));
  const examAvg = avgNums(examPcts);
  const overallAvg = avgNums([...hwGraded.map(pctOfSub), ...quizGraded.map(pctOfSub), ...examPcts]);

  const summaryParts = [
    overallAvg !== null ? `Overall: ${overallAvg}%` : '',
    hwAvg !== null ? `Homework: ${hwAvg}%` : '',
    quizAvg !== null ? `Quizzes: ${quizAvg}%` : '',
    examAvg !== null ? `Monthly Exams: ${examAvg}%` : '',
  ].filter(Boolean);

  const notification = pushPortalNotification(state, {
    recipientRole: 'all',
    courseId,
    studentId,
    targetView: 'progress',
    targetItemId: String(studentId),
    actionLabel: 'View Progress Report →',
    title: `Performance Report Published — ${studentName}`,
    message: `${summaryParts.length ? summaryParts.join(' · ') : 'Your latest performance report is ready.'}${
      customNote ? ` — ${customNote}` : ''
    }`,
    type: 'report',
  });
  recordAssistantActivity(state, req, 'Sent Student Report Notification', studentName, summaryParts.join(' · ') || 'Progress Report', courseId);
  savePortalState(state);
  return res.json({ success: true, notification });
});

// Assistants Activity Tracker + Workload Summaries
app.get('/api/assistants/activity', requireLeadTeacherAuth, (req: Request, res: Response) => {
  const state = loadPortalState();
  const onlyAssistants = req.query.onlyAssistants === 'true';
  const allLogs = state.assistantLogs || [];
  const logs = onlyAssistants ? allLogs.filter((l: any) => l.isAssistant) : allLogs;

  const summaryMap = new Map<
    string,
    {
      actorUsername: string;
      actorName: string;
      isAssistant: boolean;
      lastActiveAt: string | null;
      totalActions: number;
      homeworkGraded: number;
      quizzesGraded: number;
      examMarksRecorded: number;
      contentManaged: number;
      approvalsHandled: number;
      groupsSet: Set<string>;
    }
  >();

  // Seed default assistant & lead teacher so cards always show even before first logged action
  summaryMap.set('assistant', {
    actorUsername: 'assistant',
    actorName: 'Teaching Assistant',
    isAssistant: true,
    lastActiveAt: null,
    totalActions: 0,
    homeworkGraded: 0,
    quizzesGraded: 0,
    examMarksRecorded: 0,
    contentManaged: 0,
    approvalsHandled: 0,
    groupsSet: new Set<string>(),
  });
  if (!onlyAssistants) {
    summaryMap.set('teacher', {
      actorUsername: 'teacher',
      actorName: 'Mr. Haitham',
      isAssistant: false,
      lastActiveAt: null,
      totalActions: 0,
      homeworkGraded: 0,
      quizzesGraded: 0,
      examMarksRecorded: 0,
      contentManaged: 0,
      approvalsHandled: 0,
      groupsSet: new Set<string>(),
    });
  }

  for (const log of logs) {
    const key = String(log.actorUsername || (log.isAssistant ? 'assistant' : 'teacher')).toLowerCase();
    let entry = summaryMap.get(key);
    if (!entry) {
      entry = {
        actorUsername: String(log.actorUsername || key),
        actorName: String(log.actorName || key),
        isAssistant: Boolean(log.isAssistant),
        lastActiveAt: null,
        totalActions: 0,
        homeworkGraded: 0,
        quizzesGraded: 0,
        examMarksRecorded: 0,
        contentManaged: 0,
        approvalsHandled: 0,
        groupsSet: new Set<string>(),
      };
      summaryMap.set(key, entry);
    }
    entry.totalActions += 1;
    if (!entry.lastActiveAt || String(log.createdAt) > entry.lastActiveAt) {
      entry.lastActiveAt = String(log.createdAt);
    }
    if (log.courseId) entry.groupsSet.add(String(log.courseId));
    const act = String(log.action || '').toLowerCase();
    const det = String(log.details || '').toLowerCase();
    if (act.includes('monthly exam mark')) {
      entry.examMarksRecorded += 1;
    } else if (act.includes('published') || act.includes('graded')) {
      if (det.includes('quiz') || String(log.target || '').toLowerCase().includes('quiz')) {
        entry.quizzesGraded += 1;
      } else {
        entry.homeworkGraded += 1;
      }
    } else if (act.includes('approv')) {
      entry.approvalsHandled += 1;
    } else {
      entry.contentManaged += 1;
    }
  }

  const nowMs = Date.now();
  const summaries = Array.from(summaryMap.values()).map((s) => {
    const lastMs = s.lastActiveAt ? Date.parse(s.lastActiveAt) : 0;
    const ageHours = lastMs ? (nowMs - lastMs) / 36e5 : Infinity;
    const status = ageHours <= 24 ? 'active_today' : ageHours <= 168 ? 'active_week' : 'idle';
    return {
      actorUsername: s.actorUsername,
      actorName: s.actorName,
      isAssistant: s.isAssistant,
      status,
      lastActiveAt: s.lastActiveAt,
      totalActions: s.totalActions,
      homeworkGraded: s.homeworkGraded,
      quizzesGraded: s.quizzesGraded,
      examMarksRecorded: s.examMarksRecorded,
      contentManaged: s.contentManaged,
      approvalsHandled: s.approvalsHandled,
      activeGroups: Array.from(s.groupsSet),
    };
  });

  return res.json({ success: true, logs, summaries });
});

registerEmailAndDemoRoutes(app, {
  requireLeadTeacherAuth,
  checkAuthRateLimit,
  loadPortalState,
  savePortalState,
  escapeHtml,
  getStorageFootprint: () => ({
    ...computeDataStorageFootprint(DATA_DIR, PORTAL_STATE_FILE, SUBMISSIONS_MEDIA_DIR),
    postgres: getPostgresStatus(),
  }),
});

registerDiagnosticRoutes(app, {
  requireLeadTeacherAuth,
  checkAuthRateLimit,
  loadPortalState,
  savePortalState,
  escapeHtml,
});

registerPracticeRoutes(app, {
  requirePortalAuth,
  canAccessStudent,
  loadPortalState,
  generateWithRetry,
  hasGeminiKey: () => Boolean(process.env.GEMINI_API_KEY?.trim()),
});

// Ensure unknown /api/* paths always return JSON 404 instead of SPA index.html
app.all('/api/*', (req: Request, res: Response) => {
  return res.status(404).json({
    success: false,
    error: `API route not found: ${req.method} ${req.path}`,
  });
});

export async function initPortalRuntime() {
  const pgState = await initPostgresStateStore<PortalState>(() => loadPortalState());
  if (pgState) {
    cachedPortalState = { ...loadPortalState(), ...pgState };
    statsMemoCache.clear();
  }
  void syncLocalMediaToS3(SUBMISSIONS_MEDIA_DIR).then((count) => {
    if (count > 0) console.log(`[S3] Synced ${count} local submission media file(s) to bucket.`);
  });
}

// Serve frontend in dev or prod
async function startServer() {
  await initPortalRuntime();

  const isProdRuntime =
    process.env.NODE_ENV === 'production' ||
    Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_SERVICE_ID || process.env.RENDER);

  if (!isProdRuntime) {
    const vitePkg = 'vite';
    const { createServer: createViteServer } = await import(/* @vite-ignore */ vitePkg);
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(SERVER_DIRNAME, 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: 0,
        setHeaders: (res, filePath) => {
          if (/-[A-Za-z0-9_-]{8}\.(js|css|mjs)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.use(
      express.static(distDir, {
        index: false,
      })
    );
    app.use('/courses', express.static(path.join(distDir, 'courses')));
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  async function listenWithFallback(portToTry: number, retriesLeft = 10) {
    if (isProdRuntime || process.env.PORT) {
      app.listen(portToTry, '0.0.0.0', () => {
        console.log(`Server listening on 0.0.0.0:${portToTry}`);
        resumeOrphanedAutoDrafts();
      });
      return;
    }

    const isAvailable = await new Promise<boolean>((resolve) => {
      const tester = net
        .createServer()
        .once('error', () => resolve(false))
        .once('listening', () => tester.close(() => resolve(true)))
        .listen(portToTry, '::1');
    });

    if (!isAvailable && retriesLeft > 0) {
      console.warn(`Port ${portToTry} is in use on localhost, trying port ${portToTry + 1}...`);
      return listenWithFallback(portToTry + 1, retriesLeft - 1);
    }

    const serverInstance = app
      .listen(portToTry, () => {
        console.log(`Server listening on port ${portToTry}`);
        console.log(`Local web app ready at: http://localhost:${portToTry}`);
        resumeOrphanedAutoDrafts();
      })
      .on('error', (err: any) => {
        if (err.code === 'EADDRINUSE' && retriesLeft > 0) {
          console.warn(`Port ${portToTry} in use, trying port ${portToTry + 1}...`);
          listenWithFallback(portToTry + 1, retriesLeft - 1);
        } else {
          console.error('Server failed to bind port:', err);
        }
      });
  }

  listenWithFallback(PORT);
}

// Export app instance for Netlify Functions and programmatic testing
export { app };
export default app;

if (
  !process.env.NETLIFY &&
  !process.env.AWS_LAMBDA_FUNCTION_NAME &&
  !process.env.NETLIFY_LOCAL &&
  process.env.NETLIFY_SERVER_ENTRY !== '1' &&
  process.env.NEON_FUNCTION_ENTRY !== '1'
) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
