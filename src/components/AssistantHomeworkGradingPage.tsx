import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck2,
  FileText,
  Inbox,
  Lock,
  Mail,
  MinusCircle,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Trash2,
  UserCheck,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { COURSES } from '../educato/courses';
import { useAuth } from '../educato/AuthContext';
import { apiUrl, safeParseJson } from '../utils/apiBase';
import { educatorAuthHeaders } from '../utils/educatorApi';
import { computeGradeForSystem, roundMarksHalf } from '../utils/gradingRules';
import {
  HAITHAM_LOGO_SRC,
  openProtectedOrDirectFile,
} from './TeacherResourceUploadField';
import type {
  GradingSystem,
  HomeworkSubmissionRecord,
  QuestionGrading,
  TeacherLessonRecord,
} from '../types';

export interface AssistantHomeworkGradingPageProps {
  onQueueChanged?: () => void;
}

interface SubmissionDetailPayload extends HomeworkSubmissionRecord {
  pageImages?: Array<string | { dataUrl?: string; url?: string; base64?: string; mimeType?: string }>;
  fileBase64?: string | null;
  matchedLesson?: TeacherLessonRecord | null;
}

function resolvePageImageSrc(item: unknown): string | null {
  if (!item) return null;
  if (typeof item === 'string') {
    const trimmed = item.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('data:') || trimmed.startsWith('http') || trimmed.startsWith('/')) {
      return trimmed;
    }
    return `data:image/jpeg;base64,${trimmed}`;
  }
  if (typeof item === 'object') {
    const obj = item as any;
    if (typeof obj.dataUrl === 'string' && obj.dataUrl.trim()) return obj.dataUrl.trim();
    if (typeof obj.url === 'string' && obj.url.trim()) return obj.url.trim();
    if (typeof obj.base64 === 'string' && obj.base64.trim()) {
      const b64 = obj.base64.trim();
      if (b64.startsWith('data:')) return b64;
      return `data:${obj.mimeType || 'image/jpeg'};base64,${b64}`;
    }
  }
  return null;
}

interface EditableQuestionItem {
  id: string;
  questionNumber: number;
  displayLabel: string;
  prompt: string;
  maxMarks: number;
  earnedMarks: number;
  status: 'correct' | 'partial' | 'incorrect';
  corrections: string;
  teacherFeedback: string;
  studentWorkingFound: string;
  modelSolution: string;
}

function makeBlankQuestions(count = 5): EditableQuestionItem[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `q_${idx + 1}_${Date.now()}`,
    questionNumber: idx + 1,
    displayLabel: `Q${idx + 1}`,
    prompt: '',
    maxMarks: 2,
    earnedMarks: 0,
    status: 'incorrect',
    corrections: '',
    teacherFeedback: '',
    studentWorkingFound: '',
    modelSolution: '',
  }));
}

function mapReportQuestionsToEditable(questions?: QuestionGrading[]): EditableQuestionItem[] {
  if (!Array.isArray(questions) || questions.length === 0) {
    return makeBlankQuestions(5);
  }
  return questions.map((q, idx) => {
    const maxM = Number.isFinite(Number(q.maxMarks)) && Number(q.maxMarks) > 0 ? Number(q.maxMarks) : 2;
    const earned = Number.isFinite(Number(q.earnedMarks))
      ? Math.max(0, Math.min(maxM, roundMarksHalf(Number(q.earnedMarks))))
      : 0;
    const status: 'correct' | 'partial' | 'incorrect' =
      earned >= maxM ? 'correct' : earned > 0 ? 'partial' : 'incorrect';
    return {
      id: `q_${q.questionNumber || idx + 1}_${idx}`,
      questionNumber: q.questionNumber || idx + 1,
      displayLabel: q.displayLabel || `Q${q.questionNumber || idx + 1}`,
      prompt: q.prompt || '',
      maxMarks: maxM,
      earnedMarks: earned,
      status,
      corrections: q.phase2ErrorAnalysis || q.errorAnalysis || '',
      teacherFeedback: q.teacherFeedback || '',
      studentWorkingFound: q.phase1Extraction || q.studentWorkingFound || '',
      modelSolution: q.phase3Solution || q.modelSolution || '',
    };
  });
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AssistantHomeworkGradingPage: React.FC<AssistantHomeworkGradingPageProps> = ({
  onQueueChanged,
}) => {
  const { user } = useAuth();
  const isAssistant = Boolean(user?.isAssistant);

  // Queue state
  const [submissions, setSubmissions] = useState<HomeworkSubmissionRecord[]>([]);
  const [lessons, setLessons] = useState<TeacherLessonRecord[]>([]);
  const [queueLoading, setQueueLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'pending' | 'graded' | 'all'>('pending');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [lessonFilter, setLessonFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Review detail state
  const [activeSubmissionId, setActiveSubmissionId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SubmissionDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [referenceTab, setReferenceTab] = useState<'student' | 'model-answer'>('student');
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [imageZoom, setImageZoom] = useState<number>(1);
  const [selectedLessonId, setSelectedLessonId] = useState<string>('');

  // Question-by-question grading state
  const [questions, setQuestions] = useState<EditableQuestionItem[]>([]);
  const [gradingSystem, setGradingSystem] = useState<GradingSystem>('edexcel');
  const [manualTotalOverride, setManualTotalOverride] = useState(false);
  const [overrideEarnedMarks, setOverrideEarnedMarks] = useState<number>(0);
  const [overrideTotalMarks, setOverrideTotalMarks] = useState<number>(10);
  const [overallFeedback, setOverallFeedback] = useState('');
  const [savingDraft, setSavingDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showNotice = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((curr) => (curr?.text === text ? null : curr));
    }, 6500);
  }, []);

  const loadQueue = useCallback(async () => {
    setQueueLoading(true);
    try {
      const headers = educatorAuthHeaders();
      const [subRes, lesRes] = await Promise.all([
        fetch(apiUrl('/api/submissions?limit=200'), { headers }),
        fetch(apiUrl('/api/lessons'), { headers }),
      ]);
      const [subParsed, lesParsed] = await Promise.all([
        safeParseJson(subRes),
        safeParseJson(lesRes),
      ]);
      if (subParsed.ok) {
        setSubmissions(Array.isArray(subParsed.data?.submissions) ? subParsed.data.submissions : []);
      } else if (subParsed.error) {
        showNotice('err', subParsed.error);
      }
      if (lesParsed.ok) {
        setLessons(Array.isArray(lesParsed.data?.lessons) ? lesParsed.data.lessons : []);
      }
    } catch {
      showNotice('err', 'Failed to load incoming student homework queue.');
    } finally {
      setQueueLoading(false);
    }
  }, [showNotice]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const openSubmissionReview = useCallback(
    async (subId: string) => {
      setActiveSubmissionId(subId);
      setDetailLoading(true);
      setReferenceTab('student');
      setActivePageIndex(0);
      setImageZoom(1);
      try {
        const res = await fetch(apiUrl(`/api/submissions/${subId}`), {
          headers: educatorAuthHeaders(),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.submission) {
          throw new Error(data?.error || 'Could not load submission details.');
        }
        const sub: SubmissionDetailPayload = data.submission;
        setDetail(sub);
        const existingReport = sub.publishedReport || sub.draftReport;
        const mappedQs = mapReportQuestionsToEditable(existingReport?.questions);
        setQuestions(mappedQs);
        setGradingSystem(
          (existingReport?.gradingSystem || sub.gradingSystem || 'edexcel') as GradingSystem
        );
        const isOverride = Boolean(existingReport?.manualTotalOverride);
        setManualTotalOverride(isOverride);
        const qEarned = roundMarksHalf(mappedQs.reduce((s, q) => s + q.earnedMarks, 0));
        const qMax = Math.max(1, roundMarksHalf(mappedQs.reduce((s, q) => s + q.maxMarks, 0)));
        setOverrideEarnedMarks(
          isOverride && existingReport?.earnedMarks !== undefined
            ? Number(existingReport.earnedMarks)
            : qEarned
        );
        setOverrideTotalMarks(
          isOverride && existingReport?.totalMarks !== undefined
            ? Number(existingReport.totalMarks)
            : qMax
        );
        setOverallFeedback(existingReport?.generalFeedback || sub.teacherNote || '');
        setSelectedLessonId(sub.lessonId || sub.matchedLesson?.id || '');
      } catch (err: any) {
        showNotice('err', err?.message || 'Failed to open homework submission.');
        setActiveSubmissionId(null);
      } finally {
        setDetailLoading(false);
      }
    },
    [showNotice]
  );

  // Derived queue stats & filters
  const queueStats = useMemo(() => {
    const pending = submissions.filter((s) => s.status === 'pending').length;
    const graded = submissions.filter((s) => s.status === 'graded').length;
    const drafts = submissions.filter((s) => s.status === 'pending' && Boolean(s.draftSavedAt)).length;
    return { pending, graded, drafts };
  }, [submissions]);

  const lessonFilterOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of submissions) {
      if (s.assignment) set.add(s.assignment);
    }
    for (const l of lessons) {
      if (l.name) set.add(l.name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [submissions, lessons]);

  const filteredSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return submissions.filter((sub) => {
      if (statusFilter !== 'all' && sub.status !== statusFilter) return false;
      if (groupFilter !== 'all' && sub.courseId !== groupFilter) return false;
      if (
        lessonFilter !== 'all' &&
        sub.assignment.toLowerCase() !== lessonFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        sub.studentName.toLowerCase().includes(q) ||
        sub.studentUsername.toLowerCase().includes(q) ||
        sub.assignment.toLowerCase().includes(q) ||
        sub.courseTitle.toLowerCase().includes(q)
      );
    });
  }, [submissions, statusFilter, groupFilter, lessonFilter, searchQuery]);

  // Matched / selected lesson for Model Answer reference pane
  const courseLessonsForDetail = useMemo(() => {
    if (!detail) return [];
    return lessons.filter((l) => l.courseId === detail.courseId);
  }, [lessons, detail]);

  const referencedLesson = useMemo(() => {
    if (selectedLessonId) {
      const picked = lessons.find((l) => l.id === selectedLessonId);
      if (picked) return picked;
    }
    return detail?.matchedLesson || null;
  }, [selectedLessonId, lessons, detail?.matchedLesson]);

  // Auto-calculated totals
  const scoreCalc = useMemo(() => {
    const sumEarned = roundMarksHalf(questions.reduce((acc, q) => acc + (Number(q.earnedMarks) || 0), 0));
    const sumMax = Math.max(
      1,
      roundMarksHalf(questions.reduce((acc, q) => acc + (Number(q.maxMarks) || 0), 0))
    );
    const totalMarks = manualTotalOverride
      ? Math.max(1, roundMarksHalf(Number(overrideTotalMarks) || sumMax))
      : sumMax;
    const earnedMarks = manualTotalOverride
      ? Math.max(0, Math.min(totalMarks, roundMarksHalf(Number(overrideEarnedMarks) || 0)))
      : Math.min(totalMarks, sumEarned);
    const percentage = Math.max(0, Math.min(100, Math.round((earnedMarks / totalMarks) * 100)));
    const computed = computeGradeForSystem(percentage, earnedMarks, totalMarks, gradingSystem);
    return {
      sumEarned,
      sumMax,
      earnedMarks,
      totalMarks,
      percentage,
      grade: computed.grade,
      performanceLevel: computed.performanceLevel,
    };
  }, [questions, manualTotalOverride, overrideEarnedMarks, overrideTotalMarks, gradingSystem]);

  // Question mutation helpers
  const updateQuestion = (idx: number, patch: Partial<EditableQuestionItem>) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== idx) return q;
        const next = { ...q, ...patch };
        const safeMax = Math.max(0.5, roundMarksHalf(Number(next.maxMarks) || 1));
        const safeEarned = Math.max(0, Math.min(safeMax, roundMarksHalf(Number(next.earnedMarks) || 0)));
        const derivedStatus: 'correct' | 'partial' | 'incorrect' =
          safeEarned >= safeMax ? 'correct' : safeEarned > 0 ? 'partial' : 'incorrect';
        return {
          ...next,
          maxMarks: safeMax,
          earnedMarks: safeEarned,
          status: patch.status !== undefined && patch.earnedMarks === undefined ? patch.status : derivedStatus,
        };
      })
    );
  };

  const setQuestionStatus = (idx: number, status: 'correct' | 'partial' | 'incorrect') => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== idx) return q;
        let nextEarned = q.earnedMarks;
        if (status === 'correct') nextEarned = q.maxMarks;
        else if (status === 'incorrect') nextEarned = 0;
        else if (status === 'partial') {
          if (q.earnedMarks <= 0 || q.earnedMarks >= q.maxMarks) {
            nextEarned = Math.max(0.5, roundMarksHalf(q.maxMarks / 2));
            if (nextEarned >= q.maxMarks) nextEarned = Math.max(0, roundMarksHalf(q.maxMarks - 0.5));
          }
        }
        return { ...q, status, earnedMarks: nextEarned };
      })
    );
  };

  const addQuestion = () => {
    setQuestions((prev) => [
      ...prev,
      {
        id: `q_${prev.length + 1}_${Date.now()}`,
        questionNumber: prev.length + 1,
        displayLabel: `Q${prev.length + 1}`,
        prompt: '',
        maxMarks: 2,
        earnedMarks: 0,
        status: 'incorrect',
        corrections: '',
        teacherFeedback: '',
        studentWorkingFound: '',
        modelSolution: '',
      },
    ]);
  };

  const removeQuestion = (idx: number) => {
    setQuestions((prev) => {
      if (prev.length <= 1) return prev;
      return prev
        .filter((_, i) => i !== idx)
        .map((q, i) => ({
          ...q,
          questionNumber: i + 1,
          displayLabel: q.displayLabel || `Q${i + 1}`,
        }));
    });
  };

  const buildReportPayload = () => {
    if (!detail) return null;
    const formattedQuestions: QuestionGrading[] = questions.map((q, idx) => ({
      questionNumber: idx + 1,
      displayLabel: q.displayLabel.trim() || `Q${idx + 1}`,
      paperRef: detail.assignment || 'Homework',
      prompt: q.prompt.trim() || `Question ${idx + 1}`,
      maxMarks: q.maxMarks,
      earnedMarks: q.earnedMarks,
      markSchemeRef: referencedLesson?.name || detail.assignment || 'Mark Scheme',
      studentWorkingFound: q.studentWorkingFound,
      modelSolution: q.modelSolution,
      phase1Extraction: q.studentWorkingFound,
      phase2ErrorAnalysis: q.corrections.trim(),
      phase3Solution: q.modelSolution,
      errorAnalysis: q.corrections.trim(),
      status: q.status,
      statusLabel:
        q.status === 'correct'
          ? 'CORRECT'
          : q.status === 'partial'
          ? 'PARTIAL'
          : 'INCORRECT',
      teacherFeedback: q.teacherFeedback.trim(),
    }));

    return {
      studentName: detail.studentName,
      assignmentTitle: detail.assignment,
      teacherName: user?.fullName || 'Mr. Haitham Hussien',
      subject: detail.courseTitle || 'IGCSE Mathematics',
      submissionDate: detail.submittedAt,
      gradingSystem,
      assignmentKind: detail.assignmentKind || 'homework',
      totalMarks: scoreCalc.totalMarks,
      earnedMarks: scoreCalc.earnedMarks,
      percentage: scoreCalc.percentage,
      grade: scoreCalc.grade,
      performanceLevel: scoreCalc.performanceLevel,
      generalFeedback: overallFeedback.trim(),
      manualTotalOverride,
      questions: formattedQuestions,
    };
  };

  const handleSaveDraft = async () => {
    if (!detail) return;
    const report = buildReportPayload();
    if (!report) return;
    setSavingDraft(true);
    try {
      const res = await fetch(apiUrl(`/api/submissions/${detail.id}/review-draft`), {
        method: 'PUT',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          report,
          teacherNote: overallFeedback.trim(),
          gradingSystem,
          manualTotalOverride,
          overrideEarnedMarks: scoreCalc.earnedMarks,
          overrideTotalMarks: scoreCalc.totalMarks,
          lessonId: selectedLessonId || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not save grading draft.');
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              ...data.submission,
              pageImages: prev.pageImages,
              fileBase64: prev.fileBase64,
              matchedLesson: prev.matchedLesson,
            }
          : prev
      );
      showNotice(
        'ok',
        `Draft saved (${scoreCalc.earnedMarks}/${scoreCalc.totalMarks}). You can pause and resume anytime.`
      );
      await loadQueue();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save draft.');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSubmitGraded = async (skipParentEmail = false) => {
    if (!detail) return;
    const report = buildReportPayload();
    if (!report) return;
    setSubmitting(true);
    try {
      const res = await fetch(apiUrl(`/api/submissions/${detail.id}/publish`), {
        method: 'POST',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          report,
          teacherNote: overallFeedback.trim(),
          gradingSystem,
          manualTotalOverride,
          overrideEarnedMarks: scoreCalc.earnedMarks,
          overrideTotalMarks: scoreCalc.totalMarks,
          lessonId: selectedLessonId || null,
          skipParentEmail,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not submit graded homework.');
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              ...data.submission,
              pageImages: prev.pageImages,
              fileBase64: prev.fileBase64,
              matchedLesson: prev.matchedLesson,
            }
          : prev
      );
      showNotice(
        'ok',
        `Submitted graded homework for ${detail.studentName} (${scoreCalc.earnedMarks}/${scoreCalc.totalMarks} · ${scoreCalc.percentage}%). Released to student, logged in Assistants Tracker & Students Reports, and triggered email hook.`
      );
      await loadQueue();
      onQueueChanged?.();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to submit graded homework.');
    } finally {
      setSubmitting(false);
    }
  };

  const openUploadedSubmissionBlob = () => {
    if (!detail?.fileBase64) return;
    try {
      const raw = detail.fileBase64;
      const mime = detail.fileMimeType || 'application/pdf';
      const base64 = raw.includes(',') ? raw.split(',')[1] : raw;
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], { type: mime });
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, '_blank', 'noopener,noreferrer');
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    } catch {
      showNotice('err', 'Could not open raw submission file.');
    }
  };

  // =========================================================================
  // VIEW B: DEDICATED HOMEWORK REVIEW VIEW
  // =========================================================================
  if (activeSubmissionId) {
    const pages = (detail?.pageImages || [])
      .map((item) => resolvePageImageSrc(item))
      .filter((src): src is string => Boolean(src));
    const activePageSrc = pages[activePageIndex] || null;
    const isQuiz = detail?.assignmentKind === 'quiz';
    const modelAnswerUrl = isQuiz
      ? referencedLesson?.quizModelAnswerUrl || referencedLesson?.homeworkModelAnswerUrl
      : referencedLesson?.homeworkModelAnswerUrl || referencedLesson?.quizModelAnswerUrl;
    const modelAnswerFileName = isQuiz
      ? referencedLesson?.quizModelAnswerFileName || referencedLesson?.homeworkModelAnswerFileName
      : referencedLesson?.homeworkModelAnswerFileName || referencedLesson?.quizModelAnswerFileName;
    const modelAnswerNotes = isQuiz
      ? referencedLesson?.quizModelAnswer || referencedLesson?.homeworkModelAnswer
      : referencedLesson?.homeworkModelAnswer || referencedLesson?.quizModelAnswer;

    return (
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Top Review Header Bar */}
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 sm:p-5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => {
                setActiveSubmissionId(null);
                setDetail(null);
              }}
              className="mt-0.5 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-xs font-semibold text-gray-700 shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Queue
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-[#13294B] math-serif truncate">
                  {detail ? `Review: ${detail.studentName}` : 'Loading Submission...'}
                </h1>
                {detail && (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      detail.status === 'graded'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-amber-50 text-amber-900 border-amber-200'
                    }`}
                  >
                    {detail.status === 'graded' ? 'Graded' : 'Pending Review'}
                  </span>
                )}
              </div>
              {detail && (
                <p className="text-xs text-gray-500 mt-0.5">
                  <span className="font-semibold text-[#163252]">{detail.courseTitle}</span> ·{' '}
                  {detail.assignment} · Submitted {formatDateTime(detail.submittedAt)}
                </p>
              )}
            </div>
          </div>

          {detail && (
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="px-3.5 py-1.5 rounded-xl bg-[#eef4fa] border border-[#c5d6e8] text-xs font-bold text-[#163252]">
                Total: {scoreCalc.earnedMarks} / {scoreCalc.totalMarks} ({scoreCalc.percentage}%)
              </div>
              <button
                type="button"
                onClick={() => void handleSaveDraft()}
                disabled={savingDraft || submitting}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#c5d6e8] bg-white hover:bg-[#f4f8fc] text-[#163252] text-xs font-semibold transition disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {savingDraft ? 'Saving Draft...' : 'Save Draft'}
              </button>
              <button
                type="button"
                onClick={() => void handleSubmitGraded()}
                disabled={submitting || savingDraft}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs transition disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {submitting
                  ? 'Submitting...'
                  : detail.status === 'graded'
                  ? 'Update & Re-Submit'
                  : 'Submit Graded Homework'}
              </button>
            </div>
          )}
        </div>

        {notice && (
          <div
            role="status"
            className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-semibold ${
              notice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{notice.text}</span>
            </div>
            <button type="button" onClick={() => setNotice(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {detailLoading || !detail ? (
          <div className="bg-white rounded-2xl border border-[#E5E7EB] p-12 text-center text-xs text-gray-400 animate-pulse">
            Loading student homework pages and lesson model answer...
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT PANE: Student Homework & Model Answer Side-by-Side Reference */}
            <div className="lg:col-span-5 lg:sticky lg:top-4 bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs overflow-hidden">
              <div className="p-3 bg-[#f7f9fc] border-b border-gray-100 flex items-center justify-between gap-2">
                <div className="grid grid-cols-2 gap-1 bg-white p-1 rounded-xl border border-gray-200 flex-1">
                  <button
                    type="button"
                    onClick={() => setReferenceTab('student')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
                      referenceTab === 'student'
                        ? 'bg-[#163252] text-white shadow-2xs'
                        : 'bg-transparent text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Student Work ({pages.length || (detail.fileName ? 1 : 0)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setReferenceTab('model-answer')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
                      referenceTab === 'model-answer'
                        ? 'bg-amber-700 text-white shadow-2xs'
                        : 'bg-transparent text-slate-700 hover:bg-amber-50'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Model Answer
                  </button>
                </div>
              </div>

              {referenceTab === 'student' ? (
                <div className="p-4 space-y-3">
                  {/* Page navigation & Zoom controls */}
                  {pages.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1">
                        {pages.map((_, pIdx) => (
                          <button
                            key={pIdx}
                            type="button"
                            onClick={() => setActivePageIndex(pIdx)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                              activePageIndex === pIdx
                                ? 'bg-[#163252] text-white'
                                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                            }`}
                          >
                            P{pIdx + 1}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setImageZoom((z) => Math.max(0.75, +(z - 0.25).toFixed(2)))}
                          className="p-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50"
                          title="Zoom out"
                        >
                          <ZoomOut className="w-3.5 h-3.5" />
                        </button>
                        <span className="text-[11px] font-mono text-gray-500 w-10 text-center">
                          {Math.round(imageZoom * 100)}%
                        </span>
                        <button
                          type="button"
                          onClick={() => setImageZoom((z) => Math.min(2, +(z + 0.25).toFixed(2)))}
                          className="p-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50"
                          title="Zoom in"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {activePageSrc ? (
                    <div className="rounded-xl border border-gray-200 bg-slate-900/5 overflow-auto max-h-[540px] p-2">
                      <img
                        src={activePageSrc}
                        alt={`Student submission page ${activePageIndex + 1}`}
                        style={{ width: `${imageZoom * 100}%` }}
                        className="rounded-lg shadow-xs mx-auto transition-all"
                      />
                    </div>
                  ) : detail.fileBase64 ? (
                    <div className="rounded-xl border border-[#c5d6e8] bg-[#eef4fa]/60 p-5 text-center space-y-2.5">
                      <FileText className="w-8 h-8 text-[#163252] mx-auto" />
                      <p className="text-xs font-bold text-[#13294B]">
                        {detail.fileName || 'Uploaded Student Homework File'}
                      </p>
                      <button
                        type="button"
                        onClick={openUploadedSubmissionBlob}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#163252] text-white text-xs font-semibold"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open Uploaded File in New Tab
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-gray-200 p-6 text-center text-xs text-gray-400">
                      No uploaded page images attached to this submission.
                    </div>
                  )}

                  {detail.fileBase64 && activePageSrc && (
                    <button
                      type="button"
                      onClick={openUploadedSubmissionBlob}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-xs font-semibold text-[#163252]"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open Original File ({detail.fileName || 'Homework'})
                    </button>
                  )}

                  {detail.submissionText && (
                    <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3 space-y-1">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                        Student Notes / Typed Answers
                      </p>
                      <pre className="text-xs text-gray-800 whitespace-pre-wrap font-sans leading-relaxed max-h-48 overflow-y-auto">
                        {detail.submissionText}
                      </pre>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-4 space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-gray-500 block">
                      Linked Lesson Model Answer
                    </label>
                    <select
                      value={selectedLessonId}
                      onChange={(e) => setSelectedLessonId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-medium text-gray-800"
                    >
                      <option value="">-- Auto-matched / Choose Lesson --</option>
                      {courseLessonsForDetail.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name} ({l.homeworkMaxMarks}m HW / {l.quizMaxMarks}m Quiz)
                        </option>
                      ))}
                      {lessons
                        .filter((l) => l.courseId !== detail.courseId)
                        .map((l) => (
                          <option key={l.id} value={l.id}>
                            [{l.courseTitle}] {l.name}
                          </option>
                        ))}
                    </select>
                  </div>

                  {referencedLesson ? (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-amber-950">{referencedLesson.name}</p>
                          <p className="text-[11px] text-amber-800">
                            {referencedLesson.courseTitle} · HW: {referencedLesson.homeworkMaxMarks}m · Quiz:{' '}
                            {referencedLesson.quizMaxMarks}m
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                          Teacher / TA Only
                        </span>
                      </div>

                      {modelAnswerUrl ? (
                        <button
                          type="button"
                          onClick={() =>
                            void openProtectedOrDirectFile(modelAnswerUrl).catch((err) =>
                              showNotice('err', err?.message || 'Could not open model answer file.')
                            )
                          }
                          className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold shadow-2xs"
                        >
                          <FileCheck2 className="w-4 h-4" />
                          Open Model Answer PDF ({modelAnswerFileName || 'Model Answer'})
                        </button>
                      ) : null}

                      {modelAnswerNotes ? (
                        <div className="rounded-xl bg-white border border-amber-200/80 p-3 space-y-1">
                          <p className="text-[11px] font-bold text-amber-900">
                            Model Answer Key / Mark Scheme Notes
                          </p>
                          <pre className="text-xs text-gray-800 whitespace-pre-wrap font-sans leading-relaxed max-h-80 overflow-y-auto">
                            {modelAnswerNotes}
                          </pre>
                        </div>
                      ) : !modelAnswerUrl ? (
                        <p className="text-xs text-amber-900/80">
                          This lesson does not have a model answer file or text notes attached yet. You can add one under Lessons → Edit Lesson.
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-amber-200 bg-amber-50/20 p-6 text-center space-y-2">
                      <BookOpen className="w-7 h-7 text-amber-500 mx-auto" />
                      <p className="text-xs font-semibold text-gray-700">
                        No lesson auto-matched &ldquo;{detail.assignment}&rdquo;.
                      </p>
                      <p className="text-[11px] text-gray-500">
                        Select a lesson from the dropdown above to open its protected Model Answer side-by-side while checking.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* RIGHT PANE: Question-by-Question Checking & Manual Editing */}
            <div className="lg:col-span-7 space-y-4">
              <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs overflow-hidden">
                <div className="px-5 py-3.5 bg-[#f7f9fc] border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-[#13294B]">
                      Question-by-Question Checking ({questions.length} Questions)
                    </h2>
                    <p className="text-[11px] text-gray-500">
                      Mark each question as Correct, Partially Correct, or Incorrect, adjust scores, and add manual edits or feedback.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={addQuestion}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#eef4fa] hover:bg-[#dfe9f5] text-[#163252] border border-[#c5d6e8] text-xs font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Question
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-gray-100">
                  {questions.map((q, idx) => (
                    <div key={q.id} className="p-4 sm:p-5 space-y-3 hover:bg-gray-50/40 transition">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-1 min-w-[180px]">
                          <input
                            type="text"
                            value={q.displayLabel}
                            onChange={(e) => updateQuestion(idx, { displayLabel: e.target.value })}
                            className="w-20 px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-extrabold text-[#163252] text-center"
                            aria-label={`Question ${idx + 1} label`}
                          />
                          <input
                            type="text"
                            value={q.prompt}
                            onChange={(e) => updateQuestion(idx, { prompt: e.target.value })}
                            placeholder="Optional question topic or reference..."
                            className="flex-1 px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs text-gray-700"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() => removeQuestion(idx)}
                          disabled={questions.length <= 1}
                          title="Remove question"
                          className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Status Selector + Score Inputs */}
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setQuestionStatus(idx, 'correct')}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                              q.status === 'correct'
                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                                : 'bg-white text-gray-600 border-gray-200 hover:border-emerald-300 hover:text-emerald-700'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Correct
                          </button>
                          <button
                            type="button"
                            onClick={() => setQuestionStatus(idx, 'partial')}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                              q.status === 'partial'
                                ? 'bg-amber-500 text-white border-amber-500 shadow-2xs'
                                : 'bg-white text-gray-600 border-gray-200 hover:border-amber-300 hover:text-amber-700'
                            }`}
                          >
                            <MinusCircle className="w-3.5 h-3.5" />
                            Partially Correct
                          </button>
                          <button
                            type="button"
                            onClick={() => setQuestionStatus(idx, 'incorrect')}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                              q.status === 'incorrect'
                                ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                                : 'bg-white text-gray-600 border-gray-200 hover:border-rose-300 hover:text-rose-700'
                            }`}
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Incorrect
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <label className="text-[11px] font-semibold text-gray-500">Score:</label>
                          <input
                            type="number"
                            step="0.5"
                            min={0}
                            max={q.maxMarks}
                            value={q.earnedMarks}
                            onChange={(e) =>
                              updateQuestion(idx, { earnedMarks: Number(e.target.value) || 0 })
                            }
                            aria-label={`${q.displayLabel} score`}
                            className="w-16 px-2 py-1 rounded-lg border border-gray-200 bg-white text-xs font-extrabold text-[#163252] text-center"
                          />
                          <span className="text-xs font-bold text-gray-400">/</span>
                          <input
                            type="number"
                            step="0.5"
                            min={0.5}
                            max={100}
                            value={q.maxMarks}
                            onChange={(e) =>
                              updateQuestion(idx, { maxMarks: Number(e.target.value) || 1 })
                            }
                            aria-label={`${q.displayLabel} max marks`}
                            className="w-16 px-2 py-1 rounded-lg border border-gray-200 bg-gray-50 text-xs font-bold text-gray-700 text-center"
                          />
                        </div>
                      </div>

                      {/* Manual Edits / Corrections + Specific Feedback */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-gray-600 block">
                            Manual Corrections / Error Notes
                          </label>
                          <textarea
                            rows={2}
                            value={q.corrections}
                            onChange={(e) => updateQuestion(idx, { corrections: e.target.value })}
                            placeholder="Note sign errors, missing steps, or corrections..."
                            className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-gray-600 block">
                            Question Feedback for Student
                          </label>
                          <textarea
                            rows={2}
                            value={q.teacherFeedback}
                            onChange={(e) =>
                              updateQuestion(idx, { teacherFeedback: e.target.value })
                            }
                            placeholder="Specific advice or praise for this question..."
                            className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Total Score Calculation + Manual Override + Overall Feedback */}
              <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 shadow-2xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-gray-100">
                  <div>
                    <h3 className="text-sm font-bold text-[#13294B]">
                      Total Score &amp; Overall Feedback
                    </h3>
                    <p className="text-[11px] text-gray-500">
                      Auto-summed from individual questions ({scoreCalc.sumEarned} / {scoreCalc.sumMax}).
                    </p>
                  </div>
                  <select
                    value={gradingSystem}
                    onChange={(e) => setGradingSystem(e.target.value as GradingSystem)}
                    className="px-3 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-700"
                  >
                    <option value="edexcel">Edexcel IGCSE Scale</option>
                    <option value="ib">IB Scale (1–7)</option>
                    <option value="marks">Marks &amp; Percentage Only</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl bg-[#eef4fa] border border-[#c5d6e8] p-3.5">
                    <p className="text-[11px] font-semibold text-[#163252]">Final Total Mark</p>
                    <p className="text-2xl font-extrabold text-[#13294B] mt-0.5">
                      {scoreCalc.earnedMarks} / {scoreCalc.totalMarks}
                    </p>
                  </div>
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5">
                    <p className="text-[11px] font-semibold text-emerald-800">Percentage</p>
                    <p className="text-2xl font-extrabold text-emerald-900 mt-0.5">
                      {scoreCalc.percentage}%
                    </p>
                  </div>
                  <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3.5">
                    <p className="text-[11px] font-semibold text-indigo-800">Computed Grade</p>
                    <p className="text-sm font-extrabold text-indigo-950 mt-1.5 leading-snug">
                      {scoreCalc.grade}
                    </p>
                  </div>
                </div>

                {/* Manual Total Override Toggle */}
                <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3.5 space-y-2.5">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={manualTotalOverride}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setManualTotalOverride(checked);
                        if (checked) {
                          setOverrideEarnedMarks(scoreCalc.sumEarned);
                          setOverrideTotalMarks(scoreCalc.sumMax);
                        }
                      }}
                      className="rounded border-gray-300 text-[#163252]"
                    />
                    <span>Enable Manual Total Mark Override</span>
                  </label>

                  {manualTotalOverride && (
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <div className="flex items-center gap-2">
                        <label className="text-xs font-semibold text-gray-600">
                          Override Earned:
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          max={overrideTotalMarks}
                          value={overrideEarnedMarks}
                          onChange={(e) => setOverrideEarnedMarks(Number(e.target.value) || 0)}
                          className="w-20 px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-xs font-bold text-center"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="text-xs font-semibold text-gray-600">
                          Override Total:
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          min={1}
                          value={overrideTotalMarks}
                          onChange={(e) =>
                            setOverrideTotalMarks(Math.max(1, Number(e.target.value) || 1))
                          }
                          className="w-20 px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-xs font-bold text-center"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Overall Feedback Box */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-700 block">
                    Overall Homework Feedback / Comments
                  </label>
                  <textarea
                    rows={3}
                    value={overallFeedback}
                    onChange={(e) => setOverallFeedback(e.target.value)}
                    placeholder="Write overall feedback for the student (strengths, areas to revise, next steps)..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                  />
                </div>

                {/* Footer Actions */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-gray-100">
                  <div className="flex items-center gap-2 text-[11px] text-gray-500">
                    <Mail className="w-3.5 h-3.5 text-[#163252]" />
                    <span>
                      Submitting updates Students Reports, logs to Assistants Tracker &amp; triggers the Resend email notification hook.
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => void handleSaveDraft()}
                      disabled={savingDraft || submitting}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#c5d6e8] bg-[#eef4fa] hover:bg-[#dfe9f5] text-[#163252] text-xs font-bold transition disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {savingDraft ? 'Saving Draft...' : 'Save Draft'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSubmitGraded(true)}
                      disabled={submitting || savingDraft}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-emerald-700 text-emerald-800 hover:bg-emerald-50 text-xs font-bold transition disabled:opacity-50"
                    >
                      {submitting ? 'Submitting...' : 'Submit Without Email'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSubmitGraded(false)}
                      disabled={submitting || savingDraft}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs transition disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {submitting ? 'Submitting...' : 'Submit Graded Homework'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW A: INCOMING STUDENT SUBMISSIONS QUEUE
  // =========================================================================
  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <img
            src={HAITHAM_LOGO_SRC}
            alt="Haitham Emblem"
            className="w-11 h-11 rounded-xl object-cover shrink-0 shadow-xs ring-1 ring-[#163252]/15 bg-[#163252]"
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-[#13294B] math-serif">
                Pending Homework Grading Queue
              </h1>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-bold">
                <UserCheck className="w-3 h-3" />
                {isAssistant ? 'Assistant Dashboard' : 'Educator & Assistant Queue'}
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              Review incoming student homework side-by-side with lesson model answers, mark question-by-question, save drafts, and submit final grades.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadQueue()}
          disabled={queueLoading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${queueLoading ? 'animate-spin' : ''}`} />
          Refresh Queue
        </button>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => setStatusFilter('pending')}
          className={`text-start bg-white rounded-2xl border p-4 shadow-2xs transition ${
            statusFilter === 'pending'
              ? 'border-amber-400 ring-2 ring-amber-200/70'
              : 'border-[#E5E7EB] hover:border-amber-200'
          }`}
        >
          <p className="text-[11px] font-semibold text-amber-800 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            Pending Review
          </p>
          <p className="text-2xl font-extrabold text-amber-900 mt-1">{queueStats.pending}</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('graded')}
          className={`text-start bg-white rounded-2xl border p-4 shadow-2xs transition ${
            statusFilter === 'graded'
              ? 'border-emerald-400 ring-2 ring-emerald-200/70'
              : 'border-[#E5E7EB] hover:border-emerald-200'
          }`}
        >
          <p className="text-[11px] font-semibold text-emerald-800 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Graded &amp; Released
          </p>
          <p className="text-2xl font-extrabold text-emerald-900 mt-1">{queueStats.graded}</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={`text-start bg-white rounded-2xl border p-4 shadow-2xs transition ${
            statusFilter === 'all'
              ? 'border-[#163252] ring-2 ring-[#c5d6e8]'
              : 'border-[#E5E7EB] hover:border-[#c5d6e8]'
          }`}
        >
          <p className="text-[11px] font-semibold text-[#163252] flex items-center gap-1.5">
            <Save className="w-3.5 h-3.5" />
            In-Progress Drafts
          </p>
          <p className="text-2xl font-extrabold text-[#13294B] mt-1">{queueStats.drafts}</p>
        </button>
      </div>

      {notice && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-semibold ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter Bar & Submissions Table */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs overflow-hidden">
        <div className="px-5 py-4 bg-[#f7f9fc] border-b border-gray-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center bg-white p-1 rounded-xl border border-gray-200 self-start">
            {(
              [
                { id: 'pending', label: `Pending Review (${queueStats.pending})` },
                { id: 'graded', label: `Graded (${queueStats.graded})` },
                { id: 'all', label: `All (${submissions.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  statusFilter === tab.id
                    ? 'bg-[#163252] text-white shadow-2xs'
                    : 'text-gray-600 hover:text-[#163252]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[180px] flex-1 sm:flex-none">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student or lesson..."
                className="w-full ps-8 pe-3 py-1.5 rounded-xl border border-gray-200 bg-white text-xs"
              />
            </div>

            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-medium text-gray-700"
            >
              <option value="all">All Groups</option>
              {COURSES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={lessonFilter}
              onChange={(e) => setLessonFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-medium text-gray-700 max-w-[200px]"
            >
              <option value="all">All Lessons</option>
              {lessonFilterOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {queueLoading && submissions.length === 0 ? (
          <div className="p-10 text-center text-xs text-gray-400">
            Loading incoming homework submissions...
          </div>
        ) : filteredSubmissions.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Inbox className="w-9 h-9 text-gray-300 mx-auto" />
            <p className="text-sm font-semibold text-gray-700">
              {statusFilter === 'pending'
                ? 'All caught up! No pending homework submissions right now.'
                : 'No homework submissions match your current filters.'}
            </p>
            <p className="text-xs text-gray-400">
              When students upload homework, submissions will appear here immediately for review.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start">
              <thead className="bg-gray-50 text-gray-600 font-semibold border-b border-gray-100">
                <tr>
                  <th className="px-4 py-3 text-start">Student</th>
                  <th className="px-4 py-3 text-start">Group</th>
                  <th className="px-4 py-3 text-start">Lesson / Homework</th>
                  <th className="px-4 py-3 text-start">Submitted</th>
                  <th className="px-4 py-3 text-start">Status</th>
                  <th className="px-4 py-3 text-end">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredSubmissions.map((sub) => {
                  const rep = sub.publishedReport || sub.draftReport;
                  return (
                    <tr
                      key={sub.id}
                      onClick={() => void openSubmissionReview(sub.id)}
                      className="hover:bg-[#f6f9fd] cursor-pointer transition"
                    >
                      <td className="px-4 py-3.5">
                        <p className="font-bold text-[#13294B]">{sub.studentName}</p>
                        <p className="text-[11px] text-gray-400">@{sub.studentUsername}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="px-2 py-0.5 rounded-full bg-[#eef4fa] text-[#163252] border border-[#c5d6e8] text-[11px] font-semibold">
                          {sub.courseTitle}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-gray-800">{sub.assignment}</p>
                        <p className="text-[11px] text-gray-400">
                          {sub.pageCount ? `${sub.pageCount} page(s)` : 'Text / File'}{' '}
                          {sub.assignmentKind === 'quiz' ? '· Quiz' : '· Homework'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-gray-500 whitespace-nowrap">
                        {formatDateTime(sub.submittedAt)}
                      </td>
                      <td className="px-4 py-3.5">
                        {sub.status === 'graded' ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              Graded{rep ? ` · ${rep.earnedMarks}/${rep.totalMarks}` : ''}
                            </span>
                            {sub.gradedByName && (
                              <p className="text-[10px] text-gray-400">By {sub.gradedByName}</p>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200 text-[11px] font-bold">
                              <Clock className="w-3 h-3" />
                              Pending Review
                            </span>
                            {sub.draftSavedAt && (
                              <p className="text-[10px] text-indigo-700 font-semibold">
                                Draft saved by {sub.draftSavedBy || 'Staff'}
                              </p>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-end">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void openSubmissionReview(sub.id);
                          }}
                          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition ${
                            sub.status === 'graded'
                              ? 'bg-white border border-[#c5d6e8] text-[#163252] hover:bg-[#eef4fa]'
                              : 'bg-[#163252] text-white hover:bg-[#1e426b] shadow-2xs'
                          }`}
                        >
                          {sub.status === 'graded' ? 'View / Edit' : 'Open & Review'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
