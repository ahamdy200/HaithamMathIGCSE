import type { GradingSystem, HomeworkGradingReport, QuestionGrading } from '../types';

/** Round marks cleanly to nearest 0.5 to eliminate IEEE-754 floating-point drift (e.g. 0.1 + 0.2). */
export function roundMarksHalf(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 2) / 2;
}

export function normalizeGradingSystem(raw?: unknown): GradingSystem {
  if (raw === 'ib' || raw === 'marks' || raw === 'edexcel') return raw;
  return 'edexcel';
}

export function computeGradeForSystem(
  percentage: number,
  earnedMarks: number,
  totalMarks: number,
  gradingSystem: GradingSystem = 'edexcel'
): { grade: string; performanceLevel: string } {
  const safePct = Number.isFinite(percentage) ? Math.max(0, Math.min(100, Math.round(percentage))) : 0;
  const safeEarned = roundMarksHalf(Math.max(0, Number(earnedMarks) || 0));
  const safeTotal = roundMarksHalf(Math.max(0, Number(totalMarks) || 0));

  if (gradingSystem === 'ib') {
    const band =
      safePct >= 88
        ? 'Band 7 (Excellent)'
        : safePct >= 75
        ? 'Band 6 (Very Good)'
        : safePct >= 62
        ? 'Band 5 (Good)'
        : safePct >= 50
        ? 'Band 4 (Satisfactory)'
        : safePct >= 38
        ? 'Band 3 (Mediocre)'
        : safePct >= 22
        ? 'Band 2 (Limited)'
        : 'Band 1 (Minimal)';
    return {
      grade: band,
      performanceLevel: `IB MYP/DP Scale • ${safeEarned}/${safeTotal} (${safePct}%)`,
    };
  }

  if (gradingSystem === 'marks') {
    return {
      grade: `${safeEarned} / ${safeTotal} Marks (${safePct}%)`,
      performanceLevel:
        safePct >= 85
          ? 'High Mastery'
          : safePct >= 70
          ? 'Proficient'
          : safePct >= 50
          ? 'Developing'
          : 'Requires Support',
    };
  }

  const edexcelGrade =
    safePct >= 90
      ? 'A* (Level 9 — Outstanding)'
      : safePct >= 80
      ? 'A (Level 8 — Excellent)'
      : safePct >= 70
      ? 'B (Level 7 — Good)'
      : safePct >= 60
      ? 'C (Level 5-6 — Satisfactory)'
      : safePct >= 50
      ? 'D (Level 4 — Needs Improvement)'
      : 'U (Ungraded — Requires Retest)';

  return {
    grade: edexcelGrade,
    performanceLevel: `Edexcel IGCSE Scale • ${safeEarned}/${safeTotal} (${safePct}%)`,
  };
}

export function recalculateReportTotals<T extends Partial<HomeworkGradingReport>>(
  report: T,
  overrideSystem?: GradingSystem
): T & {
  gradingSystem: GradingSystem;
  totalMarks: number;
  earnedMarks: number;
  percentage: number;
  grade: string;
  performanceLevel: string;
  questions: QuestionGrading[];
} {
  const sys = normalizeGradingSystem(overrideSystem || report.gradingSystem);
  const rawQuestions = Array.isArray(report.questions) ? report.questions : [];
  const updatedQuestions = rawQuestions.map((q: any): QuestionGrading => {
    const rawMax = Number(q?.maxMarks);
    const maxM = Number.isFinite(rawMax) && rawMax > 0 ? roundMarksHalf(rawMax) : 1;
    const rawEarned = Number(q?.earnedMarks);
    const earned = Number.isFinite(rawEarned)
      ? Math.max(0, Math.min(maxM, roundMarksHalf(rawEarned)))
      : 0;
    const status: QuestionGrading['status'] =
      earned >= maxM ? 'correct' : earned > 0 ? 'partial' : 'incorrect';
    const statusLabel: any =
      earned >= maxM ? 'CORRECT' : earned > 0 ? `PARTIAL (${earned}/${maxM})` : 'INCORRECT';
    const phase1 = q?.phase1Extraction || q?.studentWorkingFound || '';
    const phase2 = q?.phase2ErrorAnalysis || q?.errorAnalysis || '';
    const phase3 = q?.phase3Solution || q?.modelSolution || '';
    return {
      ...q,
      maxMarks: maxM,
      earnedMarks: earned,
      status,
      statusLabel,
      studentWorkingFound: phase1,
      phase1Extraction: phase1,
      errorAnalysis: phase2,
      phase2ErrorAnalysis: phase2,
      modelSolution: phase3,
      phase3Solution: phase3,
    };
  });

  const sumMax = roundMarksHalf(
    updatedQuestions.reduce((s, q) => s + (Number(q.maxMarks) || 0), 0)
  );
  const totalMarks = sumMax > 0 ? sumMax : Math.max(1, roundMarksHalf(Number(report.totalMarks) || 1));
  const earnedMarks = roundMarksHalf(
    updatedQuestions.reduce((s, q) => s + (Number(q.earnedMarks) || 0), 0)
  );
  const percentage = Math.max(0, Math.min(100, Math.round((earnedMarks / totalMarks) * 100)));
  const computed = computeGradeForSystem(percentage, earnedMarks, totalMarks, sys);

  return {
    ...report,
    gradingSystem: sys,
    totalMarks,
    earnedMarks,
    percentage,
    grade: computed.grade,
    performanceLevel: computed.performanceLevel,
    questions: updatedQuestions,
  };
}
