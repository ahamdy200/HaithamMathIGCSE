import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  Bell,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  FileText,
  GraduationCap,
  Link as LinkIcon,
  Lock,
  PencilLine,
  PlusCircle,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { COURSES } from '../educato/courses';
import { apiUrl, safeParseJson } from '../utils/apiBase';
import { educatorAuthHeaders } from '../utils/educatorApi';
import {
  FileOrLinkField,
  HAITHAM_LOGO_SRC,
  openProtectedOrDirectFile,
} from './TeacherResourceUploadField';
import type { TeacherLessonRecord } from '../types';

export interface TeacherLessonsPageProps {
  mode: 'new' | 'edit';
  onSwitchMode: (mode: 'new' | 'edit') => void;
}

interface LessonFormState {
  name: string;
  courseId: string;
  deadline: string;
  quizLessonName: string;
  quizTitle: string;
  quizDueDate: string;
  quizMaxMarks: number;
  quizPrompt: string;
  quizFileUrl: string;
  quizFileName: string;
  quizModelAnswer: string;
  quizModelAnswerUrl: string;
  quizModelAnswerFileName: string;
  homeworkLessonName: string;
  homeworkTitle: string;
  homeworkDueDate: string;
  homeworkMaxMarks: number;
  homeworkNotes: string;
  homeworkFileUrl: string;
  homeworkFileName: string;
  homeworkModelAnswer: string;
  homeworkModelAnswerUrl: string;
  homeworkModelAnswerFileName: string;
  videoLessonName: string;
  videoTitle: string;
  videoDueDate: string;
  youtubeUrl: string;
  extraSheetsLessonName: string;
  extraSheetsTitle: string;
  extraSheetsDueDate: string;
  extraSheetsUrl: string;
  extraSheetsFileName: string;
  extraSheetsModelAnswer: string;
  extraSheetsModelAnswerUrl: string;
  extraSheetsModelAnswerFileName: string;
  examLessonName: string;
  examTitle: string;
  examDate: string;
  examDueDate: string;
  examMaxMarks: number;
  examNotes: string;
  examFileUrl: string;
  examFileName: string;
  examModelAnswerUrl: string;
  examModelAnswerFileName: string;
  examModelAnswerText: string;
}

const DEFAULT_FORM: LessonFormState = {
  name: '',
  courseId: '',
  deadline: '',
  quizLessonName: '',
  quizTitle: '',
  quizDueDate: '',
  quizMaxMarks: 10,
  quizPrompt: '',
  quizFileUrl: '',
  quizFileName: '',
  quizModelAnswer: '',
  quizModelAnswerUrl: '',
  quizModelAnswerFileName: '',
  homeworkLessonName: '',
  homeworkTitle: '',
  homeworkDueDate: '',
  homeworkMaxMarks: 20,
  homeworkNotes: '',
  homeworkFileUrl: '',
  homeworkFileName: '',
  homeworkModelAnswer: '',
  homeworkModelAnswerUrl: '',
  homeworkModelAnswerFileName: '',
  videoLessonName: '',
  videoTitle: '',
  videoDueDate: '',
  youtubeUrl: '',
  extraSheetsLessonName: '',
  extraSheetsTitle: '',
  extraSheetsDueDate: '',
  extraSheetsUrl: '',
  extraSheetsFileName: '',
  extraSheetsModelAnswer: '',
  extraSheetsModelAnswerUrl: '',
  extraSheetsModelAnswerFileName: '',
  examLessonName: '',
  examTitle: '',
  examDate: new Date().toISOString().slice(0, 10),
  examDueDate: '',
  examMaxMarks: 50,
  examNotes: '',
  examFileUrl: '',
  examFileName: '',
  examModelAnswerUrl: '',
  examModelAnswerFileName: '',
  examModelAnswerText: '',
};

function normalizeDeadlineForInput(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed)) return trimmed.slice(0, 16);
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return `${trimmed}T23:59`;
  return trimmed;
}

function formatDeadlineDisplay(raw?: string): string {
  if (!raw) return 'No deadline';
  const normalized = raw.includes('T') ? raw : `${raw}T00:00`;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: raw.includes('T') ? '2-digit' : undefined,
    minute: raw.includes('T') ? '2-digit' : undefined,
  });
}

export const TeacherLessonsPage: React.FC<TeacherLessonsPageProps> = ({
  mode,
  onSwitchMode,
}) => {
  const [lessons, setLessons] = useState<TeacherLessonRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [form, setForm] = useState<LessonFormState>(DEFAULT_FORM);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterGroupId, setFilterGroupId] = useState<string>('all');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [directBusy, setDirectBusy] = useState<'quiz' | 'homework' | 'video' | 'extra' | 'exam' | null>(null);
  const [directSent, setDirectSent] = useState<Partial<Record<'quiz' | 'homework' | 'video' | 'extra' | 'exam', string>>>({});

  const showNotice = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((curr) => (curr?.text === text ? null : curr));
    }, 5500);
  }, []);

  const loadLessons = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(apiUrl('/api/lessons'), {
        headers: educatorAuthHeaders(),
      });
      const parsed = await safeParseJson(res);
      if (!parsed.ok) throw new Error(parsed.error || 'Failed to load lessons.');
      setLessons(Array.isArray(parsed.data?.lessons) ? parsed.data.lessons : []);
    } catch (err: any) {
      showNotice('err', err?.message || 'Could not load lessons.');
    } finally {
      setLoading(false);
    }
  }, [showNotice]);

  useEffect(() => {
    void loadLessons();
  }, [loadLessons]);

  useEffect(() => {
    if (mode === 'new') {
      setEditingLessonId(null);
      setForm(DEFAULT_FORM);
    }
  }, [mode]);

  const populateFormFromLesson = (lesson: TeacherLessonRecord) => {
    setEditingLessonId(lesson.id);
    setForm({
      ...DEFAULT_FORM,
      name: lesson.name || '',
      courseId: lesson.courseId || COURSES[0]?.id || 'year-6-checkpoint',
      deadline: normalizeDeadlineForInput(lesson.deadline),
      quizLessonName: lesson.name || '',
      quizTitle: lesson.quizTitle || '',
      quizDueDate: normalizeDeadlineForInput(lesson.quizDueDate || lesson.deadline),
      quizMaxMarks: Number(lesson.quizMaxMarks) || 0,
      quizPrompt: lesson.quizPrompt || '',
      quizFileUrl: lesson.quizFileUrl || '',
      quizFileName: lesson.quizFileName || '',
      quizModelAnswer: lesson.quizModelAnswer || '',
      quizModelAnswerUrl: lesson.quizModelAnswerUrl || '',
      quizModelAnswerFileName: lesson.quizModelAnswerFileName || '',
      homeworkLessonName: lesson.name || '',
      homeworkTitle: lesson.homeworkTitle || '',
      homeworkDueDate: normalizeDeadlineForInput(lesson.homeworkDueDate || lesson.deadline),
      homeworkMaxMarks: Number(lesson.homeworkMaxMarks) || 0,
      homeworkNotes: lesson.homeworkNotes || '',
      homeworkFileUrl: lesson.homeworkFileUrl || '',
      homeworkFileName: lesson.homeworkFileName || '',
      homeworkModelAnswer: lesson.homeworkModelAnswer || '',
      homeworkModelAnswerUrl: lesson.homeworkModelAnswerUrl || '',
      homeworkModelAnswerFileName: lesson.homeworkModelAnswerFileName || '',
      videoLessonName: lesson.name || '',
      videoTitle: lesson.videoTitle || '',
      videoDueDate: normalizeDeadlineForInput(lesson.videoDueDate || lesson.deadline),
      youtubeUrl: lesson.youtubeUrl || '',
      extraSheetsLessonName: lesson.name || '',
      extraSheetsTitle: lesson.extraSheetsTitle || '',
      extraSheetsDueDate: normalizeDeadlineForInput(lesson.extraSheetsDueDate || lesson.deadline),
      extraSheetsUrl: lesson.extraSheetsUrl || '',
      extraSheetsFileName: lesson.extraSheetsFileName || '',
      extraSheetsModelAnswer: lesson.extraSheetsModelAnswer || '',
      extraSheetsModelAnswerUrl: lesson.extraSheetsModelAnswerUrl || '',
      extraSheetsModelAnswerFileName: lesson.extraSheetsModelAnswerFileName || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.courseId) {
      showNotice('err', 'Please choose a class first.');
      return;
    }
    const derivedLessonName =
      form.homeworkLessonName.trim() ||
      form.quizLessonName.trim() ||
      form.videoLessonName.trim() ||
      form.extraSheetsLessonName.trim() ||
      form.name.trim() ||
      form.homeworkTitle.trim() ||
      form.quizTitle.trim() ||
      form.videoTitle.trim() ||
      form.extraSheetsTitle.trim();

    if (!derivedLessonName) {
      showNotice('err', 'Please enter a Lesson Name or Title inside at least one category card.');
      return;
    }

    setSaving(true);
    try {
      const selectedCourse = COURSES.find((c) => c.id === form.courseId);
      const isEditing = Boolean(editingLessonId);
      const endpoint = isEditing ? `/api/lessons/${editingLessonId}` : '/api/lessons';
      const method = isEditing ? 'PUT' : 'POST';

      const res = await fetch(apiUrl(endpoint), {
        method,
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          ...form,
          name: derivedLessonName,
          courseTitle: selectedCourse?.name || form.courseId,
          quizMaxMarks: Math.max(0, Number(form.quizMaxMarks) || 0),
          homeworkMaxMarks: Math.max(0, Number(form.homeworkMaxMarks) || 0),
        }),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok) throw new Error(parsed.error || parsed.data?.error || 'Could not save lesson.');

      const sentLabels = Array.isArray(parsed.data?.notificationsCreated)
        ? parsed.data.notificationsCreated
            .map((n: any) =>
              n.type === 'homework'
                ? 'Homework'
                : n.type === 'quiz'
                ? 'Quiz'
                : 'Lesson Material'
            )
            .filter(Boolean)
        : [];
      const notifSuffix =
        sentLabels.length > 0 ? ` Separate student alerts sent: ${sentLabels.join(' + ')}.` : '';
      showNotice(
        'ok',
        isEditing
          ? `Lesson "${derivedLessonName}" updated successfully.${notifSuffix}`
          : `Lesson "${derivedLessonName}" saved for ${selectedCourse?.name || form.courseId}.${notifSuffix}`
      );
      await loadLessons();
      if (isEditing) {
        setEditingLessonId(null);
        setForm(DEFAULT_FORM);
      } else {
        setForm({ ...DEFAULT_FORM, courseId: form.courseId });
      }
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save lesson.');
    } finally {
      setSaving(false);
    }
  };

  const handleDirectSendCategory = async (category: 'quiz' | 'homework' | 'video' | 'extra' | 'exam') => {
    if (!form.courseId) {
      showNotice('err', 'Please choose a class first.');
      return;
    }
    const selectedCourse = COURSES.find((c) => c.id === form.courseId);
    const groupLabel = selectedCourse?.name || form.courseId;

    setDirectBusy(category);
    try {
      if (category === 'quiz') {
        const lName = form.quizLessonName.trim();
        const qTitle = form.quizTitle.trim();
        if (!qTitle && !lName && !form.quizFileUrl.trim() && !form.quizPrompt.trim()) {
          showNotice('err', 'Enter a Lesson Name, Quiz Title, or upload a Quiz PDF first.');
          return;
        }
        const resolvedTitle =
          lName && qTitle && lName.toLowerCase() !== qTitle.toLowerCase()
            ? `${lName} — ${qTitle}`
            : qTitle || lName || 'Quick Check Quiz';
        const effectiveDue = form.quizDueDate || form.deadline;
        const marks = Math.max(1, Number(form.quizMaxMarks) || 10);
        const promptText =
          form.quizPrompt.trim() ||
          (form.quizFileName
            ? `Complete the attached quiz sheet (${form.quizFileName}) and submit your working below.`
            : `Complete "${resolvedTitle}" and submit your full working below.`);
        const res = await fetch(apiUrl('/api/quizzes'), {
          method: 'POST',
          headers: educatorAuthHeaders(),
          body: JSON.stringify({
            courseId: form.courseId,
            title: resolvedTitle,
            kind: 'quiz',
            gradingSystem: 'edexcel',
            dueDate: effectiveDue,
            status: 'published',
            maxMarks: marks,
            instructions:
              form.quizPrompt.trim() ||
              `${lName ? `Lesson: ${lName}. ` : ''}Answer carefully. Mr. Haitham reviews all responses before returning marks.`,
            quizFileUrl: form.quizFileUrl.trim(),
            quizFileName: form.quizFileName.trim(),
            quizModelAnswerUrl: form.quizModelAnswerUrl.trim(),
            quizModelAnswerFileName: form.quizModelAnswerFileName.trim(),
            quizModelAnswer: form.quizModelAnswer.trim(),
            questions: [
              {
                id: `q_${Date.now()}`,
                type: 'short',
                prompt: promptText,
                correctAnswer: form.quizModelAnswer.trim() || undefined,
                marks,
              },
            ],
          }),
        });
        const parsed = await safeParseJson<any>(res);
        if (!parsed.ok) throw new Error(parsed.error || parsed.data?.error || 'Could not send quiz.');
        setDirectSent((s) => ({ ...s, quiz: `Sent "${resolvedTitle}" to ${groupLabel} ✓` }));
        showNotice('ok', `Quiz "${resolvedTitle}" sent directly to ${groupLabel} students!`);
        return;
      }

      if (category === 'homework') {
        const lName = form.homeworkLessonName.trim();
        const hTitle = form.homeworkTitle.trim();
        if (!hTitle && !lName && !form.homeworkFileUrl.trim() && !form.homeworkNotes.trim()) {
          showNotice('err', 'Enter a Lesson Name, Homework Title, or upload a Homework PDF first.');
          return;
        }
        const resolvedTitle =
          lName && hTitle && lName.toLowerCase() !== hTitle.toLowerCase()
            ? `${lName} — ${hTitle}`
            : hTitle || lName || 'Homework Assignment';
        const effectiveDue = form.homeworkDueDate || form.deadline;
        const marks = Math.max(0, Number(form.homeworkMaxMarks) || 20);
        const res = await fetch(apiUrl('/api/assignments'), {
          method: 'POST',
          headers: educatorAuthHeaders(),
          body: JSON.stringify({
            courseId: form.courseId,
            courseTitle: groupLabel,
            title: resolvedTitle,
            instructions: `${lName ? `Lesson: ${lName}. ` : ''}${form.homeworkNotes.trim()}`.trim(),
            dueDate: effectiveDue,
            maxMarks: marks,
            gradingSystem: 'edexcel',
            status: 'published',
            sendNotification: true,
            worksheetUrl: form.homeworkFileUrl.trim(),
            worksheetFileName: form.homeworkFileName.trim() || `${resolvedTitle}.pdf`,
            modelAnswerKeyText: form.homeworkModelAnswer.trim(),
            modelAnswerKeyUrl: form.homeworkModelAnswerUrl.trim(),
            modelAnswerKeyTitle: form.homeworkModelAnswerFileName.trim() || resolvedTitle,
          }),
        });
        const parsed = await safeParseJson<any>(res);
        if (!parsed.ok) throw new Error(parsed.error || parsed.data?.error || 'Could not send homework.');
        setDirectSent((s) => ({ ...s, homework: `Sent "${resolvedTitle}" to ${groupLabel} ✓` }));
        showNotice('ok', `Homework "${resolvedTitle}" sent directly to ${groupLabel} students!`);
        return;
      }

      if (category === 'video') {
        const rawUrl = form.youtubeUrl.trim();
        if (!rawUrl) {
          showNotice('err', 'Paste a YouTube / Video URL first.');
          return;
        }
        const lName = form.videoLessonName.trim();
        const vTitle = form.videoTitle.trim();
        const resolvedTitle =
          lName && vTitle && lName.toLowerCase() !== vTitle.toLowerCase()
            ? `${lName} — ${vTitle}`
            : vTitle || lName || 'Recorded Lesson Video';
        const effectiveDue = form.videoDueDate || form.deadline;
        const res = await fetch(apiUrl(`/api/courses/${form.courseId}/videos`), {
          method: 'POST',
          headers: educatorAuthHeaders(),
          body: JSON.stringify({
            title: resolvedTitle,
            youtubeUrl: rawUrl,
            dueDate: effectiveDue,
            hiddenForStudents: false,
            sendNotification: true,
          }),
        });
        const parsed = await safeParseJson<any>(res);
        if (!parsed.ok) throw new Error(parsed.error || parsed.data?.error || 'Could not send video.');
        setDirectSent((s) => ({ ...s, video: `Sent "${resolvedTitle}" to ${groupLabel} ✓` }));
        showNotice('ok', `Video "${resolvedTitle}" sent directly to ${groupLabel} students!`);
        return;
      }

      if (category === 'extra') {
        const rawUrl = form.extraSheetsUrl.trim();
        if (!rawUrl) {
          showNotice('err', 'Upload an Extra Sheet PDF or paste a link first.');
          return;
        }
        const lName = form.extraSheetsLessonName.trim();
        const sTitle = form.extraSheetsTitle.trim() || form.extraSheetsFileName.trim();
        const resolvedTitle =
          lName && sTitle && lName.toLowerCase() !== sTitle.toLowerCase()
            ? `${lName} — ${sTitle}`
            : sTitle || lName || 'Extra Practice Sheet';
        const effectiveDue = form.extraSheetsDueDate || form.deadline;
        const res = await fetch(apiUrl(`/api/courses/${form.courseId}/materials`), {
          method: 'POST',
          headers: educatorAuthHeaders(),
          body: JSON.stringify({
            title: resolvedTitle,
            category: 'explain',
            url: rawUrl,
            fileName: form.extraSheetsFileName.trim(),
            dueDate: effectiveDue,
            modelAnswerUrl: form.extraSheetsModelAnswerUrl.trim(),
            modelAnswer: form.extraSheetsModelAnswer.trim(),
            hiddenForStudents: false,
            sendNotification: true,
          }),
        });
        const parsed = await safeParseJson<any>(res);
        if (!parsed.ok) throw new Error(parsed.error || parsed.data?.error || 'Could not send extra sheet.');
        setDirectSent((s) => ({ ...s, extra: `Sent "${resolvedTitle}" to ${groupLabel} ✓` }));
        showNotice('ok', `Extra sheet "${resolvedTitle}" sent directly to ${groupLabel} students!`);
        return;
      }

      if (category === 'exam') {
        const lName = form.examLessonName.trim();
        const eTitle = form.examTitle.trim();
        if (!eTitle && !lName && !form.examFileUrl.trim()) {
          showNotice('err', 'Enter a Monthly Exam Title or upload an Exam PDF first.');
          return;
        }
        const resolvedTitle =
          lName && eTitle && lName.toLowerCase() !== eTitle.toLowerCase()
            ? `${lName} — ${eTitle}`
            : eTitle || lName || 'Monthly Exam';
        const marks = Math.max(1, Number(form.examMaxMarks) || 50);
        const res = await fetch(apiUrl('/api/monthly-exams'), {
          method: 'POST',
          headers: educatorAuthHeaders(),
          body: JSON.stringify({
            title: resolvedTitle,
            courseId: form.courseId,
            courseTitle: groupLabel,
            examDate: form.examDate || new Date().toISOString().slice(0, 10),
            dueDate: form.examDueDate,
            maxMarks: marks,
            examNotes: `${lName ? `Scope / Lesson: ${lName}. ` : ''}${form.examNotes.trim()}`.trim(),
            examFileUrl: form.examFileUrl.trim(),
            examFileName: form.examFileName.trim(),
            modelAnswerUrl: form.examModelAnswerUrl.trim(),
            modelAnswerFileName: form.examModelAnswerFileName.trim(),
            modelAnswerText: form.examModelAnswerText.trim(),
            sendNotifications: true,
          }),
        });
        const parsed = await safeParseJson<any>(res);
        if (!parsed.ok) throw new Error(parsed.error || parsed.data?.error || 'Could not send monthly exam.');
        setDirectSent((s) => ({ ...s, exam: `Sent "${resolvedTitle}" to ${groupLabel} ✓` }));
        showNotice('ok', `Monthly Exam "${resolvedTitle}" (${marks} marks) sent directly to ${groupLabel} students!`);
      }
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to send directly to students.');
    } finally {
      setDirectBusy(null);
    }
  };

  const handleDeleteLesson = async (lesson: TeacherLessonRecord) => {
    try {
      const res = await fetch(apiUrl(`/api/lessons/${lesson.id}`), {
        method: 'DELETE',
        headers: educatorAuthHeaders(),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok) throw new Error(parsed.error || parsed.data?.error || 'Could not delete lesson.');
      if (editingLessonId === lesson.id) {
        setEditingLessonId(null);
        setForm(DEFAULT_FORM);
      }
      setConfirmDeleteId(null);
      showNotice('ok', `Deleted lesson "${lesson.name}".`);
      await loadLessons();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to delete lesson.');
    }
  };

  const filteredLessons = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return lessons.filter((lesson) => {
      if (filterGroupId !== 'all' && lesson.courseId !== filterGroupId) return false;
      if (!q) return true;
      return (
        lesson.name.toLowerCase().includes(q) ||
        lesson.courseTitle.toLowerCase().includes(q) ||
        (lesson.quizTitle || '').toLowerCase().includes(q) ||
        (lesson.homeworkTitle || '').toLowerCase().includes(q)
      );
    });
  }, [lessons, searchQuery, filterGroupId]);

  const showForm = mode === 'new' || Boolean(editingLessonId);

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
            <h1 className="text-xl font-bold text-[#13294B] math-serif">
              {mode === 'new'
                ? 'New Lesson'
                : editingLessonId
                ? 'Edit Lesson'
                : 'Manage & Edit Lessons'}
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              {mode === 'new'
                ? 'Create a complete lesson package with quiz, homework, marks, protected model answers, video link, and extra sheets.'
                : `Browse, update, or remove your ${lessons.length} published lesson${lessons.length === 1 ? '' : 's'} across all student groups.`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-[#f3f6fa] p-1 rounded-xl border border-[#dde5ef] self-start sm:self-auto">
          <button
            type="button"
            onClick={() => onSwitchMode('new')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
              mode === 'new'
                ? 'bg-[#163252] text-white shadow-xs'
                : 'text-gray-600 hover:text-[#163252]'
            }`}
          >
            <PlusCircle className="w-3.5 h-3.5" />
            New Lesson
          </button>
          <button
            type="button"
            onClick={() => onSwitchMode('edit')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
              mode === 'edit'
                ? 'bg-[#163252] text-white shadow-xs'
                : 'text-gray-600 hover:text-[#163252]'
            }`}
          >
            <PencilLine className="w-3.5 h-3.5" />
            Edit Lesson ({lessons.length})
          </button>
        </div>
      </div>

      {/* Feedback Notice */}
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
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-current/70 hover:text-current"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* New / Edit Lesson Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs overflow-hidden"
        >
          <div className="px-6 py-4 bg-[#f7f9fc] border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#163252]" />
              <h2 className="text-sm font-bold text-[#13294B]">
                {editingLessonId ? `Editing Lesson: ${form.name || 'Untitled'}` : 'Lesson Builder'}
              </h2>
            </div>
            {editingLessonId && (
              <button
                type="button"
                onClick={() => {
                  setEditingLessonId(null);
                  setForm(DEFAULT_FORM);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-xs font-semibold text-gray-600 hover:text-gray-900"
              >
                <X className="w-3.5 h-3.5" />
                Cancel Edit
              </button>
            )}
          </div>

          <div className="p-6 space-y-6">
            {/* Step 1 Top Selector: Choose Class ONLY (no top-bar Lesson Name or Deadline) */}
            <div className="rounded-2xl border border-[#dce6f2] bg-[#f7f9fc] p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex-1 space-y-1.5">
                  <label htmlFor="lesson-builder-class" className="text-xs font-bold uppercase tracking-wider text-[#163252] flex items-center gap-1.5">
                    <GraduationCap className="w-4 h-4 text-[#1B365D]" />
                    <span>1. Choose Assigned Class <span className="text-red-500">*</span></span>
                  </label>
                  <select
                    id="lesson-builder-class"
                    required
                    value={form.courseId}
                    onChange={(e) => {
                      setForm((f) => ({ ...f, courseId: e.target.value }));
                      setDirectSent({});
                    }}
                    className="w-full sm:max-w-md px-3.5 py-2.5 rounded-xl border border-[#c5d6e8] text-xs font-semibold text-gray-900 bg-white focus:outline-none focus:border-[#1B365D] focus:ring-2 focus:ring-[#1B365D]/15"
                  >
                    <option value="">-- Choose a class from your assigned classes --</option>
                    {COURSES.map((course) => (
                      <option key={course.id} value={course.id}>
                        {course.name} ({course.code})
                      </option>
                    ))}
                  </select>
                </div>

                {form.courseId && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 sm:pt-4">
                    {[
                      { id: 'cat-quiz', label: 'Quiz' },
                      { id: 'cat-homework', label: 'Homework' },
                      { id: 'cat-video', label: 'Video' },
                      { id: 'cat-extra', label: 'Extra Sheets' },
                      { id: 'cat-exam', label: 'Monthly Exam' },
                    ].map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() =>
                          document.getElementById(cat.id)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                        }
                        className="px-2.5 py-1 rounded-full bg-white border border-[#dce6f2] hover:border-[#163252] text-[11px] font-bold text-[#163252] transition"
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {!form.courseId ? (
              <div className="rounded-2xl border-2 border-dashed border-[#c5d6e8] bg-[#f9fbfe] p-8 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[#163252] text-white flex items-center justify-center mx-auto shadow-xs">
                  <GraduationCap className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-[#13294B]">Select a Class Above to Open the Unified Workspace</h3>
                  <p className="text-xs text-slate-500 max-w-lg mx-auto">
                    Choose your group from the dropdown above (or click a class below) to assign Quizzes, Homework, Lesson Videos, Extra Sheets, and Monthly Exams all in one place.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  {COURSES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, courseId: c.id }))}
                      className="px-3 py-1.5 rounded-xl bg-white border border-[#dce6f2] hover:border-[#163252] hover:bg-[#eef4fa] text-xs font-semibold text-[#13294B] transition"
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
            {/* Quiz + Homework side by side */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* QUIZ */}
              <div id="cat-quiz" className="rounded-2xl border border-[#dce6f2] bg-[#f9fbfe] p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#e5edf7]">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#163252]">
                    Quiz
                  </h3>
                  <div className="flex items-center gap-2">
                    <label className="text-[11px] font-semibold text-gray-600">Mark:</label>
                    <input
                      type="number"
                      min={0}
                      max={500}
                      value={form.quizMaxMarks}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          quizMaxMarks: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="w-20 px-2.5 py-1 rounded-lg border border-gray-200 bg-white text-xs font-bold text-[#163252] text-center focus:outline-none focus:border-[#1B365D]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700 block">
                      Lesson Name
                    </label>
                    <input
                      type="text"
                      value={form.quizLessonName}
                      onChange={(e) => setForm((f) => ({ ...f, quizLessonName: e.target.value }))}
                      placeholder="e.g., Lesson 4: Quadratics"
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700 block">
                      Quiz Title
                    </label>
                    <input
                      type="text"
                      value={form.quizTitle}
                      onChange={(e) => setForm((f) => ({ ...f, quizTitle: e.target.value }))}
                      placeholder="e.g., Quick Check Quiz — Quadratics"
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700 flex items-center gap-1">
                      <CalendarClock className="w-3.5 h-3.5 text-[#1B365D]" />
                      <span>Quiz Due Date</span>
                    </label>
                    <input
                      type="datetime-local"
                      value={form.quizDueDate}
                      onChange={(e) => setForm((f) => ({ ...f, quizDueDate: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                    />
                  </div>
                </div>

                <FileOrLinkField
                  label="Quiz PDF / File or Link"
                  url={form.quizFileUrl}
                  fileName={form.quizFileName}
                  placeholder="Paste quiz URL or upload PDF/image"
                  onChange={(nextUrl, nextFileName) =>
                    setForm((f) => ({ ...f, quizFileUrl: nextUrl, quizFileName: nextFileName }))
                  }
                  onError={(msg) => showNotice('err', msg)}
                />

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700 block">
                    Quiz Instructions / Questions (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={form.quizPrompt}
                    onChange={(e) => setForm((f) => ({ ...f, quizPrompt: e.target.value }))}
                    placeholder="Optional short prompt or instructions for students..."
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                  />
                </div>

                <FileOrLinkField
                  label="Quiz Model Answer (File or Link)"
                  url={form.quizModelAnswerUrl}
                  fileName={form.quizModelAnswerFileName}
                  isModelAnswer
                  placeholder="Paste model answer URL or upload PDF"
                  onChange={(nextUrl, nextFileName) =>
                    setForm((f) => ({
                      ...f,
                      quizModelAnswerUrl: nextUrl,
                      quizModelAnswerFileName: nextFileName,
                    }))
                  }
                  onError={(msg) => showNotice('err', msg)}
                />

                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-amber-800 block">
                    Quiz Model Answer Notes (Optional, Hidden from Students)
                  </label>
                  <textarea
                    rows={2}
                    value={form.quizModelAnswer}
                    onChange={(e) => setForm((f) => ({ ...f, quizModelAnswer: e.target.value }))}
                    placeholder="Optional text answer key or marking steps..."
                    className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-amber-50/40 text-xs focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="pt-2 border-t border-[#e5edf7] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-emerald-700">
                    {directSent.quiz || ''}
                  </span>
                  <button
                    type="button"
                    disabled={directBusy === 'quiz'}
                    onClick={() => void handleDirectSendCategory('quiz')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{directBusy === 'quiz' ? 'Sending Quiz...' : 'Submit Quiz to Students →'}</span>
                  </button>
                </div>
              </div>

              {/* HOMEWORK */}
              <div id="cat-homework" className="rounded-2xl border border-[#dce6f2] bg-[#f9fbfe] p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#e5edf7]">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#163252]">
                    Homework
                  </h3>
                  <div className="flex items-center gap-2">
                    <label className="text-[11px] font-semibold text-gray-600">Mark:</label>
                    <input
                      type="number"
                      min={0}
                      max={500}
                      value={form.homeworkMaxMarks}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          homeworkMaxMarks: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="w-20 px-2.5 py-1 rounded-lg border border-gray-200 bg-white text-xs font-bold text-[#163252] text-center focus:outline-none focus:border-[#1B365D]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700 block">
                      Lesson Name
                    </label>
                    <input
                      type="text"
                      value={form.homeworkLessonName}
                      onChange={(e) => setForm((f) => ({ ...f, homeworkLessonName: e.target.value }))}
                      placeholder="e.g., Lesson 4: Quadratics"
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700 block">
                      Homework Title
                    </label>
                    <input
                      type="text"
                      value={form.homeworkTitle}
                      onChange={(e) => setForm((f) => ({ ...f, homeworkTitle: e.target.value }))}
                      placeholder="e.g., Sheet 4 — Exercises Q1 to Q12"
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700 flex items-center gap-1">
                      <CalendarClock className="w-3.5 h-3.5 text-[#1B365D]" />
                      <span>Homework Due Date</span>
                    </label>
                    <input
                      type="datetime-local"
                      value={form.homeworkDueDate}
                      onChange={(e) => setForm((f) => ({ ...f, homeworkDueDate: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                    />
                  </div>
                </div>

                <FileOrLinkField
                  label="Homework PDF / File or Link"
                  url={form.homeworkFileUrl}
                  fileName={form.homeworkFileName}
                  placeholder="Paste homework URL or upload PDF/image"
                  onChange={(nextUrl, nextFileName) =>
                    setForm((f) => ({
                      ...f,
                      homeworkFileUrl: nextUrl,
                      homeworkFileName: nextFileName,
                    }))
                  }
                  onError={(msg) => showNotice('err', msg)}
                />

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700 block">
                    Homework Instructions / Notes (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={form.homeworkNotes}
                    onChange={(e) => setForm((f) => ({ ...f, homeworkNotes: e.target.value }))}
                    placeholder="Show full working steps and submit before the deadline..."
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                  />
                </div>

                <FileOrLinkField
                  label="Homework Model Answer (File or Link)"
                  url={form.homeworkModelAnswerUrl}
                  fileName={form.homeworkModelAnswerFileName}
                  isModelAnswer
                  placeholder="Paste model answer URL or upload PDF"
                  onChange={(nextUrl, nextFileName) =>
                    setForm((f) => ({
                      ...f,
                      homeworkModelAnswerUrl: nextUrl,
                      homeworkModelAnswerFileName: nextFileName,
                    }))
                  }
                  onError={(msg) => showNotice('err', msg)}
                />

                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-amber-800 block">
                    Homework Model Answer Notes (Optional, Hidden from Students)
                  </label>
                  <textarea
                    rows={2}
                    value={form.homeworkModelAnswer}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, homeworkModelAnswer: e.target.value }))
                    }
                    placeholder="Optional text mark scheme for homework..."
                    className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-amber-50/40 text-xs focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="pt-2 border-t border-[#e5edf7] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-emerald-700">
                    {directSent.homework || ''}
                  </span>
                  <button
                    type="button"
                    disabled={directBusy === 'homework'}
                    onClick={() => void handleDirectSendCategory('homework')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{directBusy === 'homework' ? 'Sending Homework...' : 'Submit Homework to Students →'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* YouTube Video Link + Extra Sheets */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* VIDEO LINK */}
              <div id="cat-video" className="rounded-2xl border border-[#dce6f2] bg-[#f9fbfe] p-4 space-y-3 flex flex-col justify-between">
                <div className="space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#163252] flex items-center gap-1.5 pb-2 border-b border-[#e5edf7]">
                    <Video className="w-3.5 h-3.5 text-red-600" />
                    <span>Lesson Video Link (YouTube)</span>
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-gray-700 block">
                        Lesson Name
                      </label>
                      <input
                        type="text"
                        value={form.videoLessonName}
                        onChange={(e) => setForm((f) => ({ ...f, videoLessonName: e.target.value }))}
                        placeholder="e.g., Lesson 4"
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-gray-700 block">
                        Video Title (Optional)
                      </label>
                      <input
                        type="text"
                        value={form.videoTitle}
                        onChange={(e) => setForm((f) => ({ ...f, videoTitle: e.target.value }))}
                        placeholder="e.g., Completing Square"
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-gray-700 flex items-center gap-1">
                        <CalendarClock className="w-3.5 h-3.5 text-[#1B365D]" />
                        <span>Watch Due Date</span>
                      </label>
                      <input
                        type="datetime-local"
                        value={form.videoDueDate}
                        onChange={(e) => setForm((f) => ({ ...f, videoDueDate: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700 block">
                      YouTube / Video URL
                    </label>
                    <input
                      type="url"
                      value={form.youtubeUrl}
                      onChange={(e) => setForm((f) => ({ ...f, youtubeUrl: e.target.value }))}
                      placeholder="https://www.youtube.com/watch?v=..."
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                    />
                  </div>
                  {form.youtubeUrl.trim() && (
                    <a
                      href={form.youtubeUrl.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#163252] hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Test video link in new tab
                    </a>
                  )}
                </div>

                <div className="pt-2 border-t border-[#e5edf7] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-emerald-700">
                    {directSent.video || ''}
                  </span>
                  <button
                    type="button"
                    disabled={directBusy === 'video'}
                    onClick={() => void handleDirectSendCategory('video')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#163252] hover:bg-[#0f243d] disabled:opacity-50 text-white text-xs font-bold shadow-xs transition"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{directBusy === 'video' ? 'Sending Video...' : 'Submit Video to Students →'}</span>
                  </button>
                </div>
              </div>

              {/* EXTRA SHEETS */}
              <div id="cat-extra" className="rounded-2xl border border-[#dce6f2] bg-[#f9fbfe] p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#163252] pb-2 border-b border-[#e5edf7]">
                  Extra Sheets &amp; Model Answer
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700 block">
                      Lesson Name
                    </label>
                    <input
                      type="text"
                      value={form.extraSheetsLessonName}
                      onChange={(e) => setForm((f) => ({ ...f, extraSheetsLessonName: e.target.value }))}
                      placeholder="e.g., Lesson 4"
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700 block">
                      Extra Sheet Title
                    </label>
                    <input
                      type="text"
                      value={form.extraSheetsTitle}
                      onChange={(e) => setForm((f) => ({ ...f, extraSheetsTitle: e.target.value }))}
                      placeholder="e.g., Challenge Pack"
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700 flex items-center gap-1">
                      <CalendarClock className="w-3.5 h-3.5 text-[#1B365D]" />
                      <span>Due Date</span>
                    </label>
                    <input
                      type="datetime-local"
                      value={form.extraSheetsDueDate}
                      onChange={(e) => setForm((f) => ({ ...f, extraSheetsDueDate: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                    />
                  </div>
                </div>

                <FileOrLinkField
                  label="Extra Sheets File or Link"
                  url={form.extraSheetsUrl}
                  fileName={form.extraSheetsFileName}
                  placeholder="Paste extra sheet URL or upload PDF"
                  onChange={(nextUrl, nextFileName) =>
                    setForm((f) => ({
                      ...f,
                      extraSheetsUrl: nextUrl,
                      extraSheetsFileName: nextFileName,
                    }))
                  }
                  onError={(msg) => showNotice('err', msg)}
                />

                <FileOrLinkField
                  label="Extra Sheets Model Answer (File or Link)"
                  url={form.extraSheetsModelAnswerUrl}
                  fileName={form.extraSheetsModelAnswerFileName}
                  isModelAnswer
                  placeholder="Paste model answer URL or upload PDF"
                  onChange={(nextUrl, nextFileName) =>
                    setForm((f) => ({
                      ...f,
                      extraSheetsModelAnswerUrl: nextUrl,
                      extraSheetsModelAnswerFileName: nextFileName,
                    }))
                  }
                  onError={(msg) => showNotice('err', msg)}
                />

                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-amber-800 block">
                    Extra Sheets Model Answer Notes (Optional, Hidden from Students)
                  </label>
                  <textarea
                    rows={2}
                    value={form.extraSheetsModelAnswer}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, extraSheetsModelAnswer: e.target.value }))
                    }
                    placeholder="Optional text solutions..."
                    className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-amber-50/40 text-xs focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="pt-2 border-t border-[#e5edf7] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-emerald-700">
                    {directSent.extra || ''}
                  </span>
                  <button
                    type="button"
                    disabled={directBusy === 'extra'}
                    onClick={() => void handleDirectSendCategory('extra')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{directBusy === 'extra' ? 'Sending Sheet...' : 'Submit Extra Sheet to Students →'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* MONTHLY EXAM (All in one place) */}
            <div id="cat-exam" className="rounded-2xl border border-[#dce6f2] bg-[#f9fbfe] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#e5edf7]">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#163252] flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-amber-600" />
                  <span>Monthly Exam</span>
                </h3>
                <div className="flex items-center gap-2">
                  <label className="text-[11px] font-semibold text-gray-600">Total Mark:</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={form.examMaxMarks}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        examMaxMarks: Math.max(1, Number(e.target.value) || 50),
                      }))
                    }
                    className="w-20 px-2.5 py-1 rounded-lg border border-gray-200 bg-white text-xs font-bold text-[#163252] text-center focus:outline-none focus:border-[#1B365D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700 block">
                    Lesson / Unit Scope
                  </label>
                  <input
                    type="text"
                    value={form.examLessonName}
                    onChange={(e) => setForm((f) => ({ ...f, examLessonName: e.target.value }))}
                    placeholder="e.g., Units 1–4 Algebra"
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700 block">
                    Monthly Exam Title
                  </label>
                  <input
                    type="text"
                    value={form.examTitle}
                    onChange={(e) => setForm((f) => ({ ...f, examTitle: e.target.value }))}
                    placeholder="e.g., December Monthly Exam"
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700 block">
                    Exam Date
                  </label>
                  <input
                    type="date"
                    value={form.examDate}
                    onChange={(e) => setForm((f) => ({ ...f, examDate: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700 flex items-center gap-1">
                    <CalendarClock className="w-3.5 h-3.5 text-[#1B365D]" />
                    <span>Exam Due Date</span>
                  </label>
                  <input
                    type="datetime-local"
                    value={form.examDueDate}
                    onChange={(e) => setForm((f) => ({ ...f, examDueDate: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <FileOrLinkField
                    label="Exam Paper (PDF / File or Link)"
                    url={form.examFileUrl}
                    fileName={form.examFileName}
                    placeholder="Paste exam paper URL or upload PDF"
                    onChange={(nextUrl, nextFileName) =>
                      setForm((f) => ({ ...f, examFileUrl: nextUrl, examFileName: nextFileName }))
                    }
                    onError={(msg) => showNotice('err', msg)}
                  />
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700 block">
                      Exam Scope / Instructions (Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={form.examNotes}
                      onChange={(e) => setForm((f) => ({ ...f, examNotes: e.target.value }))}
                      placeholder="Topics covered, duration, calculator policy..."
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <FileOrLinkField
                    label="Exam Model Answer (File or Link)"
                    url={form.examModelAnswerUrl}
                    fileName={form.examModelAnswerFileName}
                    isModelAnswer
                    placeholder="Paste model answer URL or upload PDF"
                    onChange={(nextUrl, nextFileName) =>
                      setForm((f) => ({
                        ...f,
                        examModelAnswerUrl: nextUrl,
                        examModelAnswerFileName: nextFileName,
                      }))
                    }
                    onError={(msg) => showNotice('err', msg)}
                  />
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-amber-800 block">
                      Exam Mark Scheme Notes (Optional, Hidden from Students)
                    </label>
                    <textarea
                      rows={2}
                      value={form.examModelAnswerText}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, examModelAnswerText: e.target.value }))
                      }
                      placeholder="Question-by-question mark allocation or solutions..."
                      className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-amber-50/40 text-xs focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-[#e5edf7] flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-emerald-700">
                  {directSent.exam || ''}
                </span>
                <button
                  type="button"
                  disabled={directBusy === 'exam'}
                  onClick={() => void handleDirectSendCategory('exam')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{directBusy === 'exam' ? 'Sending Exam...' : 'Submit Monthly Exam to Students →'}</span>
                </button>
              </div>
            </div>

            {/* Live Auto-Notification Preview */}
            {(() => {
              const hasHw = Boolean(
                form.homeworkTitle.trim() || form.homeworkNotes.trim() || form.homeworkFileUrl.trim()
              );
              const hasQuiz = Boolean(
                form.quizTitle.trim() || form.quizPrompt.trim() || form.quizFileUrl.trim()
              );
              const hasMat = Boolean(
                form.youtubeUrl.trim() || form.extraSheetsUrl.trim() || form.extraSheetsTitle.trim()
              );
              const hasExam = Boolean(
                form.examTitle.trim() || form.examFileUrl.trim() || form.examNotes.trim()
              );
              const targetGroupName =
                COURSES.find((c) => c.id === form.courseId)?.name || form.courseId;
              return (
                <div className="rounded-xl border border-[#DCE5F0] bg-[#FAF9F5] px-4 py-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-bold text-[#13294B]">
                    <Bell className="w-3.5 h-3.5 text-[#1B365D]" />
                    Auto-Notify ({targetGroupName}):
                  </span>
                  {hasQuiz && (
                    <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-bold">
                      Quiz → Course Quizzes
                    </span>
                  )}
                  {hasHw && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                      Homework → Homework Portal
                    </span>
                  )}
                  {hasMat && (
                    <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200 text-[11px] font-bold">
                      Video / Extra Sheet → Course Materials
                    </span>
                  )}
                  {hasExam && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200 text-[11px] font-bold">
                      Monthly Exam → Exams &amp; Marks
                    </span>
                  )}
                  {!hasHw && !hasQuiz && !hasMat && !hasExam && (
                    <span className="text-slate-500">
                      Submit any individual category directly with its own button, or save multiple lesson sections together below.
                    </span>
                  )}
                </div>
              );
            })()}

            {/* Submit Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-gray-100">
              <button
                type="button"
                onClick={() => {
                  setEditingLessonId(null);
                  setForm(DEFAULT_FORM);
                }}
                className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-semibold text-gray-600 hover:bg-gray-50 transition"
              >
                {editingLessonId ? 'Discard Changes' : 'Reset Form'}
              </button>

              <div className="flex items-center gap-2.5">
                {mode === 'new' && (
                  <button
                    type="button"
                    onClick={() => onSwitchMode('edit')}
                    className="px-4 py-2.5 rounded-xl border border-[#c5d6e8] bg-[#eef4fa] text-[#163252] text-xs font-semibold hover:bg-[#e1ecf8] transition"
                  >
                    View & Edit Existing ({lessons.length})
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#163252] hover:bg-[#1e426b] text-white text-xs font-bold shadow-xs transition disabled:opacity-60"
                >
                  {saving
                    ? 'Saving...'
                    : editingLessonId
                    ? 'Save Lesson Changes'
                    : 'Save Filled Lesson Sections'}
                </button>
              </div>
            </div>
              </>
            )}
          </div>
        </form>
      )}

      {/* Edit Lesson Directory (shown in Edit mode) */}
      {mode === 'edit' && (
        <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs overflow-hidden">
          <div className="px-5 py-4 bg-[#f7f9fc] border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search lessons by name, quiz, homework..."
                  className="w-full ps-8 pe-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                />
              </div>

              <select
                value={filterGroupId}
                onChange={(e) => setFilterGroupId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-medium text-gray-700 focus:outline-none focus:border-[#1B365D]"
              >
                <option value="all">All Groups ({lessons.length})</option>
                {COURSES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => void loadLessons()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-600 hover:bg-gray-50 transition self-start sm:self-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          <div className="divide-y divide-gray-100">
            {loading && lessons.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-400">Loading lessons...</div>
            ) : filteredLessons.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm font-semibold text-gray-700">
                  {lessons.length === 0
                    ? 'No lessons created yet.'
                    : 'No lessons match your current filter.'}
                </p>
                <button
                  type="button"
                  onClick={() => onSwitchMode('new')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#163252] text-white text-xs font-semibold hover:bg-[#1e426b] transition"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  Create Your First Lesson
                </button>
              </div>
            ) : (
              filteredLessons.map((lesson) => {
                const isSelected = editingLessonId === lesson.id;
                const hasQuizKey = Boolean(lesson.quizModelAnswer || lesson.quizModelAnswerUrl);
                const hasHwKey = Boolean(
                  lesson.homeworkModelAnswer || lesson.homeworkModelAnswerUrl
                );
                const hasExtraKey = Boolean(
                  lesson.extraSheetsModelAnswer || lesson.extraSheetsModelAnswerUrl
                );

                return (
                  <div
                    key={lesson.id}
                    className={`p-4 sm:p-5 transition ${
                      isSelected ? 'bg-[#eef4fa]/80' : 'hover:bg-gray-50/70'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-2 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-[#13294B]">{lesson.name}</h3>
                          <span className="px-2 py-0.5 rounded-full bg-[#eef4fa] text-[#163252] border border-[#c5d6e8] text-[11px] font-semibold">
                            {lesson.courseTitle}
                          </span>
                          {lesson.deadline && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-medium">
                              <CalendarClock className="w-3 h-3" />
                              Due: {formatDeadlineDisplay(lesson.deadline)}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-800 font-semibold">
                            Quiz: {lesson.quizMaxMarks} marks
                            {lesson.quizFileUrl ? ' · File' : ''}
                            {hasQuizKey ? ' · Key' : ''}
                          </span>
                          <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 font-semibold">
                            Homework: {lesson.homeworkMaxMarks} marks
                            {lesson.homeworkFileUrl ? ' · File' : ''}
                            {hasHwKey ? ' · Key' : ''}
                          </span>
                          {lesson.youtubeUrl && (
                            <a
                              href={lesson.youtubeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-red-50 text-red-700 font-semibold hover:underline"
                            >
                              <Video className="w-3 h-3" />
                              YouTube
                            </a>
                          )}
                          {(lesson.extraSheetsTitle || lesson.extraSheetsUrl) && (
                            <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                              Extra Sheet{hasExtraKey ? ' · Key' : ''}
                            </span>
                          )}
                        </div>

                        {/* Quick file preview links for teacher */}
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          {lesson.quizFileUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                void openProtectedOrDirectFile(lesson.quizFileUrl!).catch((e) =>
                                  showNotice('err', e?.message || 'Could not open file.')
                                )
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#163252] hover:underline"
                            >
                              <FileText className="w-3 h-3" />
                              {lesson.quizFileName || 'Quiz File'}
                            </button>
                          )}
                          {lesson.quizModelAnswerUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                void openProtectedOrDirectFile(lesson.quizModelAnswerUrl!).catch(
                                  (e) => showNotice('err', e?.message || 'Could not open key.')
                                )
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 hover:underline"
                            >
                              <Lock className="w-3 h-3" />
                              {lesson.quizModelAnswerFileName || 'Quiz Key'}
                            </button>
                          )}
                          {lesson.homeworkFileUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                void openProtectedOrDirectFile(lesson.homeworkFileUrl!).catch((e) =>
                                  showNotice('err', e?.message || 'Could not open file.')
                                )
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#163252] hover:underline"
                            >
                              <FileText className="w-3 h-3" />
                              {lesson.homeworkFileName || 'HW File'}
                            </button>
                          )}
                          {lesson.homeworkModelAnswerUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                void openProtectedOrDirectFile(
                                  lesson.homeworkModelAnswerUrl!
                                ).catch((e) =>
                                  showNotice('err', e?.message || 'Could not open key.')
                                )
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 hover:underline"
                            >
                              <Lock className="w-3 h-3" />
                              {lesson.homeworkModelAnswerFileName || 'HW Key'}
                            </button>
                          )}
                          {lesson.extraSheetsUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                void openProtectedOrDirectFile(lesson.extraSheetsUrl!).catch((e) =>
                                  showNotice('err', e?.message || 'Could not open file.')
                                )
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#163252] hover:underline"
                            >
                              <FileText className="w-3 h-3" />
                              {lesson.extraSheetsFileName || 'Extra Sheet'}
                            </button>
                          )}
                          {lesson.extraSheetsModelAnswerUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                void openProtectedOrDirectFile(
                                  lesson.extraSheetsModelAnswerUrl!
                                ).catch((e) =>
                                  showNotice('err', e?.message || 'Could not open key.')
                                )
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 hover:underline"
                            >
                              <Lock className="w-3 h-3" />
                              {lesson.extraSheetsModelAnswerFileName || 'Extra Key'}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => populateFormFromLesson(lesson)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#eef4fa] hover:bg-[#dfe9f5] text-[#163252] border border-[#c5d6e8] text-xs font-semibold transition"
                        >
                          <PencilLine className="w-3.5 h-3.5" />
                          Edit
                        </button>

                        {confirmDeleteId === lesson.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleDeleteLesson(lesson)}
                              className="px-2.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold transition"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(lesson.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 text-xs font-semibold transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
