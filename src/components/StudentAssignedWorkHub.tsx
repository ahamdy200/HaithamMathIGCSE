import React, { useMemo, useState } from 'react';
import { apiUrl } from '../utils/apiBase';
import { sanitizeSafeHref } from '../utils/portalAuth';
import type { HomeworkAssignmentRecord, MonthlyExamRecord } from '../types';
import {
  InlineStudentExamUploader,
  type InlineExamSubmissionSummary,
} from './InlineStudentExamUploader';

export type AssignedWorkFilter =
  | 'all'
  | 'todo'
  | 'homework'
  | 'quiz'
  | 'monthly_exam'
  | 'graded';

export function buildStudentExamSummary(
  ex: MonthlyExamRecord,
  submissions: any[]
): InlineExamSubmissionSummary | null {
  const matchedSub =
    submissions.find(
      (s) =>
        s.monthlyExamId === ex.id ||
        s.assignmentId === ex.id ||
        (s.assignmentKind === 'monthly_exam' &&
          String(s.assignment || '').trim().toLowerCase() === ex.title.trim().toLowerCase())
    ) || null;
  const manualScore = ex.scores?.[0] || null;
  if (matchedSub) {
    const rep = matchedSub.publishedReport || null;
    return {
      id: matchedSub.id,
      status: matchedSub.status === 'graded' || manualScore ? 'graded' : 'pending',
      draftStatus: matchedSub.draftStatus || null,
      fileName: matchedSub.fileName || null,
      pageCount: matchedSub.pageCount || null,
      submittedAt: matchedSub.submittedAt || null,
      earnedMarks: rep
        ? Number(rep.earnedMarks)
        : manualScore
        ? Number(manualScore.earnedMarks)
        : null,
      maxMarks: rep ? Number(rep.totalMarks) : ex.maxMarks,
      percentage:
        rep && typeof rep.percentage === 'number'
          ? rep.percentage
          : manualScore
          ? Math.round((Number(manualScore.earnedMarks) / Math.max(1, ex.maxMarks)) * 100)
          : null,
      teacherNote: matchedSub.teacherNote || manualScore?.note || null,
    };
  }
  if (manualScore) {
    return {
      id: null,
      status: 'graded',
      earnedMarks: Number(manualScore.earnedMarks),
      maxMarks: ex.maxMarks,
      percentage: Math.round((Number(manualScore.earnedMarks) / Math.max(1, ex.maxMarks)) * 100),
      teacherNote: manualScore.note || null,
    };
  }
  return null;
}

interface UnifiedWorkEntry {
  key: string;
  kind: 'homework' | 'quiz' | 'monthly_exam';
  id: string;
  title: string;
  dueDate?: string;
  maxMarks: number;
  description?: string;
  fileUrl?: string;
  fileName?: string;
  sub: any;
  exam?: MonthlyExamRecord;
  examSummary?: InlineExamSubmissionSummary | null;
}

interface StudentAssignedWorkHubProps {
  courseId: string;
  courseTitle?: string;
  assignments: HomeworkAssignmentRecord[];
  quizzes?: any[];
  monthlyExams: MonthlyExamRecord[];
  submissions: any[];
  onOpenClasswork?: () => void;
  onOpenStudioAll?: () => void;
  onSelectHomework: (assignmentId: string, submissionId?: string | null) => void;
  onSelectQuiz?: (quizId: string) => void;
  onViewSubmission?: (submissionId: string) => void;
  onRefresh: () => Promise<void> | void;
}

export const StudentAssignedWorkHub: React.FC<StudentAssignedWorkHubProps> = ({
  courseId,
  courseTitle,
  assignments,
  quizzes = [],
  monthlyExams,
  submissions,
  onOpenClasswork,
  onOpenStudioAll,
  onSelectHomework,
  onSelectQuiz,
  onViewSubmission,
  onRefresh,
}) => {
  const [workHubFilter, setWorkHubFilter] = useState<AssignedWorkFilter>('all');

  const unifiedEntries = useMemo<UnifiedWorkEntry[]>(() => {
    const resolveWorkSub = (
      kind: 'homework' | 'quiz',
      id: string,
      title: string,
      lessonId?: string
    ) =>
      submissions.find((s) => {
        if (kind === 'quiz' && s.assignmentKind !== 'quiz' && s.assignmentKind !== 'essay') {
          return false;
        }
        if (
          kind === 'homework' &&
          (s.assignmentKind === 'quiz' || s.assignmentKind === 'monthly_exam')
        ) {
          return false;
        }
        if (lessonId && s.lessonId === lessonId) return true;
        if (s.assignmentId && s.assignmentId === id) return true;
        return String(s.assignment || '').trim().toLowerCase() === title.trim().toLowerCase();
      }) || null;

    return [
      ...assignments.map((hw) => ({
        key: `hw_${hw.id}`,
        kind: 'homework' as const,
        id: hw.id,
        title: hw.title,
        dueDate: hw.dueDate,
        maxMarks: hw.maxMarks || 20,
        description: hw.instructions,
        fileUrl: hw.worksheetPdfUrl,
        fileName: hw.worksheetPdfName,
        sub: resolveWorkSub('homework', hw.id, hw.title, hw.lessonId),
      })),
      ...quizzes.map((q) => ({
        key: `qz_${q.id}`,
        kind: 'quiz' as const,
        id: q.id,
        title: q.title,
        dueDate: q.dueDate,
        maxMarks:
          Number(q.maxMarks) ||
          (Array.isArray(q.questions)
            ? q.questions.reduce((acc: number, x: any) => acc + (Number(x.marks) || 0), 0) || 10
            : 10),
        description: q.instructions,
        fileUrl: q.quizFileUrl,
        fileName: q.quizFileName,
        sub: resolveWorkSub('quiz', q.id, q.title, q.lessonId),
      })),
      ...monthlyExams.map((ex) => {
        const examSummary = buildStudentExamSummary(ex, submissions);
        return {
          key: `ex_${ex.id}`,
          kind: 'monthly_exam' as const,
          id: ex.id,
          title: ex.title,
          dueDate: ex.dueDate || ex.examDate,
          maxMarks: ex.maxMarks || 50,
          description: ex.examNotes,
          fileUrl: ex.examFileUrl,
          fileName: ex.examFileName,
          sub: examSummary,
          exam: ex,
          examSummary,
        };
      }),
    ];
  }, [assignments, quizzes, monthlyExams, submissions]);

  const isEntryGraded = (entry: UnifiedWorkEntry) =>
    entry.kind === 'monthly_exam'
      ? entry.examSummary?.status === 'graded'
      : entry.sub?.status === 'graded';

  const isEntryTurnedIn = (entry: UnifiedWorkEntry) =>
    entry.kind === 'monthly_exam'
      ? Boolean(entry.examSummary && (entry.examSummary.id || entry.examSummary.submittedAt))
      : Boolean(entry.sub);

  const filteredEntries = unifiedEntries.filter((entry) => {
    if (workHubFilter === 'homework') return entry.kind === 'homework';
    if (workHubFilter === 'quiz') return entry.kind === 'quiz';
    if (workHubFilter === 'monthly_exam') return entry.kind === 'monthly_exam';
    if (workHubFilter === 'graded') return isEntryGraded(entry);
    if (workHubFilter === 'todo') return !isEntryTurnedIn(entry) && !isEntryGraded(entry);
    return true;
  });

  const todoCount = unifiedEntries.filter((e) => !isEntryTurnedIn(e) && !isEntryGraded(e)).length;
  const gradedCount = unifiedEntries.filter(isEntryGraded).length;

  return (
    <div className="bg-white rounded-2xl border border-[#d3dfec] p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#163252]">
            My Assigned Work &amp; Exams &mdash; {courseTitle || courseId}
          </h2>
          <p className="text-xs text-gray-500">
            All your Homework, Quizzes, and Monthly Exams in one place. Upload completed work or Monthly Exam PDFs directly in the same tab.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenClasswork && (
            <button
              type="button"
              onClick={onOpenClasswork}
              className="px-3.5 py-2 rounded-xl border border-[#c5d6e8] bg-[#eef4fa] hover:bg-[#dfe9f5] text-[#163252] text-xs font-bold transition"
            >
              Open Classwork Folder View &rarr;
            </button>
          )}
          {onOpenStudioAll && (
            <button
              type="button"
              onClick={onOpenStudioAll}
              className="px-3.5 py-2 rounded-xl bg-[#163252] hover:bg-[#214266] text-white text-xs font-bold transition"
            >
              Homework &amp; Reports &rarr;
            </button>
          )}
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        {[
          { id: 'all' as const, label: `All (${unifiedEntries.length})` },
          { id: 'todo' as const, label: `To Do (${todoCount})` },
          { id: 'homework' as const, label: `Homework (${assignments.length})` },
          { id: 'quiz' as const, label: `Quizzes (${quizzes.length})` },
          { id: 'monthly_exam' as const, label: `Monthly Exams (${monthlyExams.length})` },
          { id: 'graded' as const, label: `Graded (${gradedCount})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setWorkHubFilter(tab.id)}
            className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${
              workHubFilter === tab.id
                ? 'bg-[#163252] text-white border-[#163252]'
                : 'bg-[#f8fafc] text-slate-600 border-[#dce5f0] hover:bg-[#eef4fa]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {filteredEntries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#dce5f0] p-6 text-center text-xs text-slate-500">
          {unifiedEntries.length === 0
            ? 'No assignments, quizzes, or monthly exams have been posted to your group yet.'
            : 'Nothing in this filter right now.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredEntries.map((entry) => {
            const graded = isEntryGraded(entry);
            const turnedIn = isEntryTurnedIn(entry);
            const badgeCls =
              entry.kind === 'monthly_exam'
                ? 'bg-amber-50 text-amber-900 border-amber-200'
                : entry.kind === 'quiz'
                ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200';
            const kindLabel =
              entry.kind === 'monthly_exam'
                ? 'Monthly Exam'
                : entry.kind === 'quiz'
                ? 'Quiz'
                : 'Homework';
            const safeUrl = sanitizeSafeHref(entry.fileUrl);

            return (
              <div
                key={entry.key}
                className="rounded-xl border border-[#dce6f0] bg-[#fbfcfe] p-3.5 space-y-2 flex flex-col justify-between"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${badgeCls}`}
                      >
                        {kindLabel}
                      </span>
                      <span className="font-bold text-sm text-[#13294B]">{entry.title}</span>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                        graded
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : turnedIn
                          ? 'bg-amber-50 text-amber-900 border-amber-200'
                          : 'bg-white text-slate-600 border-slate-200'
                      }`}
                    >
                      {graded
                        ? entry.kind === 'monthly_exam'
                          ? `${entry.examSummary?.earnedMarks ?? 0}/${entry.examSummary?.maxMarks ?? entry.maxMarks}`
                          : `${entry.sub?.publishedReport?.earnedMarks ?? 0}/${entry.sub?.publishedReport?.totalMarks ?? entry.maxMarks}`
                        : turnedIn
                        ? 'Turned In'
                        : 'Assigned'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                    <span>{entry.maxMarks} marks</span>
                    {entry.dueDate && (
                      <span className="font-semibold text-amber-800">
                        Due: {new Date(entry.dueDate).toLocaleString('en-GB')}
                      </span>
                    )}
                  </div>

                  {entry.description && (
                    <p className="text-xs text-gray-600 leading-relaxed whitespace-pre-wrap">
                      {entry.description}
                    </p>
                  )}

                  {safeUrl && (
                    <a
                      href={safeUrl.startsWith('/api/') ? apiUrl(safeUrl) : safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#1B365D] hover:underline"
                    >
                      {entry.fileName || `Open ${kindLabel} File`} &rarr;
                    </a>
                  )}
                </div>

                {entry.kind === 'monthly_exam' && entry.exam ? (
                  <InlineStudentExamUploader
                    examId={entry.exam.id}
                    examTitle={entry.exam.title}
                    courseId={entry.exam.courseId || courseId}
                    courseTitle={courseTitle}
                    maxMarks={entry.exam.maxMarks}
                    dueDate={entry.exam.dueDate || entry.exam.examDate}
                    existingSubmission={entry.examSummary}
                    compact
                    onSubmitted={onRefresh}
                    onViewGradedReport={(subId) => {
                      if (subId && onViewSubmission) onViewSubmission(subId);
                      else onSelectHomework(entry.id, subId);
                    }}
                  />
                ) : (
                  <div className="pt-1 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (entry.kind === 'quiz' && onSelectQuiz) {
                          onSelectQuiz(entry.id);
                        } else {
                          onSelectHomework(entry.id, entry.sub?.id || null);
                        }
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-[#163252] hover:bg-[#214266] text-white text-[11px] font-bold transition"
                    >
                      {graded
                        ? 'View Graded Report →'
                        : entry.kind === 'quiz'
                        ? 'Open Class Quiz →'
                        : 'Open & Turn In →'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
