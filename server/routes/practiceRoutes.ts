import type { Express, Request, RequestHandler, Response } from 'express';
import { Type } from '@google/genai';

export interface PracticeQuestionItem {
  id: string;
  topicTag: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  hint: string;
  explanation: string;
}

export interface PracticeRouteDeps {
  requirePortalAuth: RequestHandler;
  canAccessStudent: (actor: any, targetStudentId: number) => boolean;
  loadPortalState: () => any;
  generateWithRetry: (
    params: any,
    maxRetries?: number,
    timeoutMs?: number,
    fallbackModels?: string[]
  ) => Promise<any>;
  hasGeminiKey: () => boolean;
}

const CURATED_IGCSE_PRACTICE_BANK: Array<PracticeQuestionItem & { keywords: string[] }> = [
  {
    id: 'cur_sign_quad',
    topicTag: 'Negative Signs & Substitution',
    keywords: ['sign', 'negative', 'bracket', 'bidmas', 'substitute', 'sub'],
    prompt: 'Evaluate $2x^2 - 3x$ when $x = -4$.',
    options: ['$20$', '$44$', '$-44$', '$-20$'],
    correctIndex: 1,
    hint: 'Remember $(-4)^2 = +16$ and $-3(-4) = +12$.',
    explanation:
      'Substitute $x = -4$ carefully using brackets: $2(-4)^2 - 3(-4) = 2(16) + 12 = 32 + 12 = 44$.',
  },
  {
    id: 'cur_expand_sq',
    topicTag: 'Algebraic Expansion',
    keywords: ['expand', 'bracket', 'algebra', 'quadratic', 'factor'],
    prompt: 'Expand and simplify $(2x - 5)^2$.',
    options: ['$4x^2 - 25$', '$4x^2 - 10x + 25$', '$4x^2 - 20x + 25$', '$4x^2 - 20x - 25$'],
    correctIndex: 2,
    hint: 'Write $(2x - 5)(2x - 5)$ and include both middle $-10x$ terms.',
    explanation:
      '$(2x - 5)^2 = (2x)^2 - 2(2x)(5) + (-5)^2 = 4x^2 - 20x + 25$. Avoid dropping the middle $-20x$ term.',
  },
  {
    id: 'cur_simul_eq',
    topicTag: 'Simultaneous Equations',
    keywords: ['simultaneous', 'linear', 'equation', 'solve', 'eliminat'],
    prompt: 'Solve simultaneously: $3x + y = 13$ and $x - y = 3$. Find $(x, y)$.',
    options: ['$(4, 1)$', '$(3, 4)$', '$(5, -2)$', '$(4, -1)$'],
    correctIndex: 0,
    hint: 'Add the two equations together to eliminate $y$ immediately.',
    explanation:
      'Adding both equations gives $4x = 16 \\Rightarrow x = 4$. Substituting into $x - y = 3$ gives $4 - y = 3 \\Rightarrow y = 1$.',
  },
  {
    id: 'cur_indices',
    topicTag: 'Laws of Indices',
    keywords: ['index', 'indices', 'power', 'exponent', 'simplify'],
    prompt: 'Simplify $\\frac{(3x^2)^3}{9x^4}$.',
    options: ['$3x^2$', '$x^2$', '$3x^4$', '$9x^2$'],
    correctIndex: 0,
    hint: 'Cube both the coefficient $3^3 = 27$ and the power $(x^2)^3 = x^6$ before dividing.',
    explanation:
      '$(3x^2)^3 = 27x^6$. Dividing by $9x^4$: $\\frac{27}{9}x^{6-4} = 3x^2$.',
  },
  {
    id: 'cur_fractions',
    topicTag: 'Algebraic Fractions',
    keywords: ['fraction', 'denominator', 'ratio', 'percent'],
    prompt: 'Express $\\frac{3}{x} - \\frac{1}{2x}$ as a single fraction in its simplest form.',
    options: ['$\\frac{2}{x}$', '$\\frac{5}{2x}$', '$\\frac{2}{2x}$', '$\\frac{7}{2x}$'],
    correctIndex: 1,
    hint: 'Use the common denominator $2x$ by rewriting $\\frac{3}{x} = \\frac{6}{2x}$.',
    explanation:
      'Convert $\\frac{3}{x}$ to $\\frac{6}{2x}$, then subtract: $\\frac{6 - 1}{2x} = \\frac{5}{2x}$.',
  },
  {
    id: 'cur_circle',
    topicTag: 'Circle Theorems',
    keywords: ['circle', 'angle', 'tangent', 'chord', 'geometry'],
    prompt: 'Points $A, B, C$ lie on a circle with centre $O$. If reflex $\\angle AOB = 230^\\circ$ and major arc $AB$ subtends acute $\\angle ACB$, wait: if minor $\\angle AOB = 130^\\circ$, what is $\\angle ACB$ on the major arc?',
    options: ['$50^\\circ$', '$65^\\circ$', '$115^\\circ$', '$260^\\circ$'],
    correctIndex: 1,
    hint: 'The angle at the centre is twice the angle at the circumference on the same arc.',
    explanation:
      'Using the circle theorem (angle at centre $= 2 \\times$ angle at circumference): $\\angle ACB = \\frac{130^\\circ}{2} = 65^\\circ$.',
  },
  {
    id: 'cur_trig',
    topicTag: 'Right-Angled Trigonometry',
    keywords: ['trig', 'sin', 'cos', 'tan', 'pythagoras', 'triangle'],
    prompt: 'In a right-angled triangle, the side opposite angle $\\theta$ is $6\\text{ cm}$ and the hypotenuse is $12\\text{ cm}$. What is $\\theta$?',
    options: ['$30^\\circ$', '$45^\\circ$', '$60^\\circ$', '$26.6^\\circ$'],
    correctIndex: 0,
    hint: 'Use $\\sin\\theta = \\frac{\\text{Opposite}}{\\text{Hypotenuse}}$.',
    explanation:
      '$\\sin\\theta = \\frac{6}{12} = 0.5$, so $\\theta = \\sin^{-1}(0.5) = 30^\\circ$.',
  },
];

function selectCuratedFallbackQuestions(
  weakHints: string[],
  requestedTopic: string
): PracticeQuestionItem[] {
  const combined = `${requestedTopic} ${weakHints.join(' ')}`.toLowerCase();
  const scored = CURATED_IGCSE_PRACTICE_BANK.map((q, idx) => {
    let score = 0;
    for (const kw of q.keywords) {
      if (combined.includes(kw)) score += 3;
    }
    return { q, score, idx };
  }).sort((a, b) => b.score - a.score || a.idx - b.idx);

  return scored.slice(0, 4).map(({ q }) => ({
    id: q.id,
    topicTag: q.topicTag,
    prompt: q.prompt,
    options: q.options,
    correctIndex: q.correctIndex,
    hint: q.hint,
    explanation: q.explanation,
  }));
}

/** Register targeted weak-spot practice generator endpoint. */
export function registerPracticeRoutes(app: Express, deps: PracticeRouteDeps): void {
  const { requirePortalAuth, canAccessStudent, loadPortalState, generateWithRetry, hasGeminiKey } =
    deps;

  app.post('/api/practice/from-weak-spots', requirePortalAuth, async (req: Request, res: Response) => {
    const actor = (req as any).portalActor;
    const requestedStudentId = req.body?.studentId ? Number(req.body.studentId) : null;
    const targetStudentId =
      actor.role === 'student'
        ? actor.userId
        : requestedStudentId && Number.isFinite(requestedStudentId)
        ? requestedStudentId
        : actor.linkedStudentIds?.[0] || null;

    if (targetStudentId && !canAccessStudent(actor, targetStudentId)) {
      return res.status(403).json({ success: false, error: 'Access denied for this student.' });
    }

    const requestedTopic = String(req.body?.topic || '').trim().slice(0, 120);
    const state = loadPortalState();

    const approvedSubs = (state.submissions || [])
      .filter(
        (s: any) =>
          s.status === 'graded' &&
          s.publishedReport &&
          (!targetStudentId || Number(s.studentId) === Number(targetStudentId))
      )
      .slice(0, 8);

    const missedNotes: string[] = [];
    const weakTopicsSet = new Set<string>();

    for (const sub of approvedSubs) {
      const questions = Array.isArray(sub.publishedReport?.questions) ? sub.publishedReport.questions : [];
      for (const q of questions) {
        const earned = Number(q?.earnedMarks) || 0;
        const maxM = Number(q?.maxMarks) || 1;
        if (earned < maxM) {
          const label = `${sub.assignment} (${q.displayLabel || `Q${q.questionNumber}`})`;
          const errNote = String(q.phase2ErrorAnalysis || q.errorAnalysis || q.teacherFeedback || '').trim();
          missedNotes.push(`${label}: ${errNote || 'Partial/incorrect solution'}`);
          weakTopicsSet.add(sub.assignment);
        }
      }
    }

    const weakTopics = requestedTopic
      ? [requestedTopic, ...Array.from(weakTopicsSet)].slice(0, 4)
      : Array.from(weakTopicsSet).slice(0, 4);

    if (hasGeminiKey() && process.env.GEMINI_API_KEY !== 'test-key') {
      try {
        const focusSummary =
          missedNotes.length > 0
            ? missedNotes.slice(0, 6).join('\n- ')
            : requestedTopic
            ? `Topic focus: ${requestedTopic}`
            : 'General Cambridge 0580 / Edexcel 4MA1 Extended IGCSE Mathematics mixed practice (algebra, indices, simultaneous equations, trigonometry)';

        const aiResp = await generateWithRetry(
          {
            model: 'gemini-3.5-flash-lite',
            contents: [
              `You are Mr. Haitham Hussien's IGCSE Mathematics remediation assistant (Cambridge 0580/0980 & Pearson Edexcel 4MA1/4XMA1).
Generate exactly 4 targeted multiple-choice practice questions that fix the student's recurring mistakes below.
Use clean KaTeX inline LaTeX ($...$) for ALL equations, fractions, exponents, roots, and algebraic expressions in prompts, options, hints, and explanations.
Keep each question self-contained with exact verified arithmetic and 4 distinct options where only 1 is mathematically right.

Student recurring error context:
- ${focusSummary}
${requestedTopic ? `Requested focus topic: ${requestedTopic}` : ''}`,
            ],
            config: {
              temperature: 0.3,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  questions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        topicTag: { type: Type.STRING },
                        prompt: { type: Type.STRING },
                        options: { type: Type.ARRAY, items: { type: Type.STRING } },
                        correctIndex: { type: Type.INTEGER },
                        hint: { type: Type.STRING },
                        explanation: { type: Type.STRING },
                      },
                      required: ['topicTag', 'prompt', 'options', 'correctIndex', 'hint', 'explanation'],
                    },
                  },
                },
                required: ['questions'],
              },
            },
          },
          1,
          12000,
          ['gemini-3.6-flash']
        );

        const rawText = aiResp?.text || '';
        const parsed = JSON.parse(rawText);
        const rawList = Array.isArray(parsed?.questions) ? parsed.questions : [];
        const sanitized: PracticeQuestionItem[] = rawList
          .slice(0, 4)
          .filter(
            (q: any) =>
              q &&
              typeof q.prompt === 'string' &&
              Array.isArray(q.options) &&
              q.options.length === 4 &&
              Number.isInteger(q.correctIndex) &&
              q.correctIndex >= 0 &&
              q.correctIndex < 4
          )
          .map((q: any, i: number) => ({
            id: `ai_prac_${Date.now()}_${i}`,
            topicTag: String(q.topicTag || requestedTopic || 'IGCSE Focus').slice(0, 60),
            prompt: String(q.prompt),
            options: q.options.map((o: any) => String(o)),
            correctIndex: Number(q.correctIndex),
            hint: String(q.hint || 'Break the problem into small algebraic steps.'),
            explanation: String(q.explanation || 'Review each step carefully.'),
          }));

        if (sanitized.length >= 2) {
          return res.json({
            success: true,
            source: 'ai',
            weakTopics,
            questions: sanitized,
          });
        }
      } catch (err: any) {
        console.warn('[Practice Generator] Falling back to curated bank:', err?.message || err);
      }
    }

    const fallback = selectCuratedFallbackQuestions(missedNotes, requestedTopic);
    return res.json({
      success: true,
      source: 'curated',
      weakTopics,
      questions: fallback,
    });
  });
}
