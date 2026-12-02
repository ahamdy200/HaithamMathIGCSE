import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  CalendarClock,
  CheckCircle2,
  FileText,
  Lock,
  PencilLine,
  PlusCircle,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { COURSES } from '../educato/courses';
import { STUDENTS } from '../educato/students';
import { apiUrl, safeParseJson } from '../utils/apiBase';
import { educatorAuthHeaders } from '../utils/educatorApi';
import {
  FileOrLinkField,
  HAITHAM_LOGO_SRC,
  openProtectedOrDirectFile,
} from './TeacherResourceUploadField';
import type { DirectorySeatUser, MonthlyExamRecord } from '../types';

export interface TeacherMonthlyExamsPageProps {
  mode: 'new' | 'edit';
  onSwitchMode: (mode: 'new' | 'edit') => void;
}

interface ExamFormState {
  title: string;
  courseId: string;
  examDate: string;
  dueDate: string;
  maxMarks: number;
  examNotes: string;
  examFileUrl: string;
  examFileName: string;
  modelAnswerUrl: string;
  modelAnswerFileName: string;
  modelAnswerText: string;
}

const makeDefaultForm = (): ExamFormState => ({
  title: '',
  courseId: COURSES[0]?.id || 'year-6-checkpoint',
  examDate: new Date().toISOString().slice(0, 10),
  dueDate: '',
  maxMarks: 50,
  examNotes: '',
  examFileUrl: '',
  examFileName: '',
  modelAnswerUrl: '',
  modelAnswerFileName: '',
  modelAnswerText: '',
});

export const TeacherMonthlyExamsPage: React.FC<TeacherMonthlyExamsPageProps> = ({
  mode,
  onSwitchMode,
}) => {
  const [exams, setExams] = useState<MonthlyExamRecord[]>([]);
  const [directorySeats, setDirectorySeats] = useState<DirectorySeatUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [scoringExamId, setScoringExamId] = useState<string | null>(null);
  const [scoreStudentId, setScoreStudentId] = useState<number>(0);
  const [scoreMarks, setScoreMarks] = useState<number>(0);
  const [scoreNote, setScoreNote] = useState<string>('');
  const [savingScore, setSavingScore] = useState(false);

  const [form, setForm] = useState<ExamFormState>(makeDefaultForm);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterGroupId, setFilterGroupId] = useState('all');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showNotice = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((curr) => (curr?.text === text ? null : curr));
    }, 5500);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const headers = educatorAuthHeaders();
      const [exRes, dirRes] = await Promise.all([
        fetch(apiUrl('/api/monthly-exams'), { headers }),
        fetch(apiUrl('/api/directory/users'), { headers }),
      ]);
      const [exParsed, dirParsed] = await Promise.all([
        safeParseJson(exRes),
        safeParseJson(dirRes),
      ]);
      if (exParsed.ok) {
        setExams(Array.isArray(exParsed.data?.exams) ? exParsed.data.exams : []);
      } else if (exParsed.error) {
        showNotice('err', exParsed.error);
      }
      if (dirParsed.ok) {
        const d = dirParsed.data;
        const list = Array.isArray(d?.customUsers)
          ? d.customUsers
          : Array.isArray(d?.users)
          ? d.users
          : [];
        setDirectorySeats(list);
      }
    } catch {
      showNotice('err', 'Could not load monthly exams.');
    } finally {
      setLoading(false);
    }
  }, [showNotice]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (mode === 'new') {
      setEditingExamId(null);
      setForm(makeDefaultForm());
    }
  }, [mode]);

  const allStudents = useMemo(() => {
    const map = new Map<number, { id: number; fullName: string; grade?: string }>();
    for (const s of STUDENTS) map.set(s.id, { id: s.id, fullName: s.fullName, grade: s.grade });
    for (const u of directorySeats) {
      if (u.role === 'student') map.set(u.id, { id: u.id, fullName: u.fullName, grade: u.grade });
    }
    return Array.from(map.values()).sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [directorySeats]);

  const populateFormFromExam = (exam: MonthlyExamRecord) => {
    setEditingExamId(exam.id);
    setForm({
      title: exam.title || '',
      courseId: exam.courseId || COURSES[0]?.id || 'year-6-checkpoint',
      examDate: exam.examDate || new Date().toISOString().slice(0, 10),
      dueDate: exam.dueDate ? exam.dueDate.slice(0, 16) : '',
      maxMarks: Number(exam.maxMarks) || 50,
      examNotes: exam.examNotes || '',
      examFileUrl: exam.examFileUrl || '',
      examFileName: exam.examFileName || '',
      modelAnswerUrl: exam.modelAnswerUrl || '',
      modelAnswerFileName: exam.modelAnswerFileName || '',
      modelAnswerText: exam.modelAnswerText || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      showNotice('err', 'Please enter a monthly exam title.');
      return;
    }
    if (!form.courseId) {
      showNotice('err', 'Please assign this exam to a group.');
      return;
    }
    setSaving(true);
    try {
      const course = COURSES.find((c) => c.id === form.courseId);
      const isEditing = Boolean(editingExamId);
      const res = await fetch(
        apiUrl(isEditing ? `/api/monthly-exams/${editingExamId}` : '/api/monthly-exams'),
        {
          method: isEditing ? 'PUT' : 'POST',
          headers: educatorAuthHeaders(),
          body: JSON.stringify({
            ...form,
            title: form.title.trim(),
            courseTitle: course?.name || form.courseId,
            maxMarks: Math.max(1, Number(form.maxMarks) || 50),
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not save monthly exam.');

      showNotice(
        'ok',
        isEditing
          ? `Updated monthly exam "${form.title.trim()}".${data?.notification ? ' Students notified.' : ''}`
          : `Created monthly exam "${form.title.trim()}" (${form.maxMarks} marks) & notified students.`
      );
      await loadData();
      if (isEditing) {
        setEditingExamId(null);
        setForm(makeDefaultForm());
      } else {
        setForm({ ...makeDefaultForm(), courseId: form.courseId });
      }
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save monthly exam.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteExam = async (exam: MonthlyExamRecord) => {
    try {
      const res = await fetch(apiUrl(`/api/monthly-exams/${exam.id}`), {
        method: 'DELETE',
        headers: educatorAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Failed to delete exam.');
      if (editingExamId === exam.id) {
        setEditingExamId(null);
        setForm(makeDefaultForm());
      }
      setConfirmDeleteId(null);
      showNotice('ok', `Deleted monthly exam "${exam.title}".`);
      await loadData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Could not delete monthly exam.');
    }
  };

  const handleSaveScore = async (exam: MonthlyExamRecord, e: React.FormEvent) => {
    e.preventDefault();
    const student = allStudents.find((s) => s.id === scoreStudentId);
    if (!student) {
      showNotice('err', 'Please choose a student first.');
      return;
    }
    setSavingScore(true);
    try {
      const res = await fetch(apiUrl(`/api/monthly-exams/${exam.id}/scores`), {
        method: 'POST',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          studentId: student.id,
          studentName: student.fullName,
          earnedMarks: Math.max(0, Math.min(exam.maxMarks, Number(scoreMarks) || 0)),
          note: scoreNote.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Failed to record score.');
      showNotice(
        'ok',
        `Saved ${scoreMarks}/${exam.maxMarks} for ${student.fullName} on "${exam.title}" & notified student/parent.`
      );
      setScoreNote('');
      await loadData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Could not record student score.');
    } finally {
      setSavingScore(false);
    }
  };

  const filteredExams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return exams.filter((ex) => {
      if (filterGroupId !== 'all' && ex.courseId !== filterGroupId) return false;
      if (!q) return true;
      return (
        ex.title.toLowerCase().includes(q) ||
        ex.courseTitle.toLowerCase().includes(q) ||
        (ex.examNotes || '').toLowerCase().includes(q)
      );
    });
  }, [exams, searchQuery, filterGroupId]);

  const showForm = mode === 'new' || Boolean(editingExamId);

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
                ? 'New Monthly Exam'
                : editingExamId
                ? 'Edit Monthly Exam'
                : 'Manage & Edit Monthly Exams'}
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              {mode === 'new'
                ? 'Publish a monthly assessment with exam paper upload, teacher-only model answer, and total mark.'
                : `Review, edit, record student marks, or delete your ${exams.length} monthly exam${exams.length === 1 ? '' : 's'}.`}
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
            New Monthly Exam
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
            Edit Monthly Exam ({exams.length})
          </button>
        </div>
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

      {/* New / Edit Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs overflow-hidden"
        >
          <div className="px-6 py-4 bg-[#f7f9fc] border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#163252]" />
              <h2 className="text-sm font-bold text-[#13294B]">
                {editingExamId
                  ? `Editing Monthly Exam: ${form.title || 'Untitled'}`
                  : 'Monthly Exam Builder'}
              </h2>
            </div>
            {editingExamId && (
              <button
                type="button"
                onClick={() => {
                  setEditingExamId(null);
                  setForm(makeDefaultForm());
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-xs font-semibold text-gray-600 hover:text-gray-900"
              >
                <X className="w-3.5 h-3.5" />
                Cancel Edit
              </button>
            )}
          </div>

          <div className="p-6 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-4 space-y-1.5">
                <label className="text-xs font-semibold text-gray-700 block">
                  Exam Title / Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="e.g., December Monthly Exam — Algebra & Geometry"
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-xs focus:outline-none focus:border-[#1B365D]"
                />
              </div>

              <div className="lg:col-span-3 space-y-1.5">
                <label className="text-xs font-semibold text-gray-700 block">
                  Assigned Group <span className="text-red-500">*</span>
                </label>
                <select
                  required
                  value={form.courseId}
                  onChange={(e) => setForm((f) => ({ ...f, courseId: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-xs bg-white focus:outline-none focus:border-[#1B365D]"
                >
                  {COURSES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2 space-y-1.5">
                <label className="text-xs font-semibold text-gray-700 block">Exam Date</label>
                <input
                  type="date"
                  value={form.examDate}
                  onChange={(e) => setForm((f) => ({ ...f, examDate: e.target.value }))}
                  className="w-full px-2.5 py-2.5 rounded-xl border border-gray-200 text-xs bg-white focus:outline-none focus:border-[#1B365D]"
                />
              </div>

              <div className="lg:col-span-2 space-y-1.5">
                <label className="text-xs font-semibold text-gray-700 block">Due Date</label>
                <input
                  type="datetime-local"
                  value={form.dueDate}
                  onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                  className="w-full px-2.5 py-2.5 rounded-xl border border-gray-200 text-xs bg-white focus:outline-none focus:border-[#1B365D]"
                />
              </div>

              <div className="lg:col-span-1 space-y-1.5">
                <label className="text-xs font-semibold text-gray-700 block">
                  Mark <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  required
                  value={form.maxMarks}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, maxMarks: Math.max(1, Number(e.target.value) || 1) }))
                  }
                  className="w-full px-2 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-[#163252] text-center focus:outline-none focus:border-[#1B365D]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Exam Paper Upload/Link + Instructions */}
              <div className="rounded-2xl border border-[#dce6f2] bg-[#f9fbfe] p-4 space-y-3.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#163252] pb-2 border-b border-[#e5edf7]">
                  Exam File & Instructions
                </h3>
                <FileOrLinkField
                  label="Exam Paper (PDF / File or Link)"
                  url={form.examFileUrl}
                  fileName={form.examFileName}
                  placeholder="Paste exam paper link or upload PDF"
                  onChange={(url, fileName) =>
                    setForm((f) => ({ ...f, examFileUrl: url, examFileName: fileName }))
                  }
                  onError={(msg) => showNotice('err', msg)}
                />
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700 block">
                    Exam Scope / Student Instructions (Optional)
                  </label>
                  <textarea
                    rows={3}
                    value={form.examNotes}
                    onChange={(e) => setForm((f) => ({ ...f, examNotes: e.target.value }))}
                    placeholder="Topics covered, duration, calculator policy..."
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                  />
                </div>
              </div>

              {/* Model Answer Upload/Link + Mark Scheme */}
              <div className="rounded-2xl border border-amber-200/80 bg-amber-50/25 p-4 space-y-3.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-900 pb-2 border-b border-amber-200/70 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  Model Answer & Mark Scheme
                </h3>
                <FileOrLinkField
                  label="Model Answer (PDF / File or Link)"
                  url={form.modelAnswerUrl}
                  fileName={form.modelAnswerFileName}
                  isModelAnswer
                  placeholder="Paste model answer link or upload PDF"
                  onChange={(url, fileName) =>
                    setForm((f) => ({
                      ...f,
                      modelAnswerUrl: url,
                      modelAnswerFileName: fileName,
                    }))
                  }
                  onError={(msg) => showNotice('err', msg)}
                />
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-amber-900 block">
                    Mark Scheme / Model Answer Notes (Hidden from Students)
                  </label>
                  <textarea
                    rows={3}
                    value={form.modelAnswerText}
                    onChange={(e) => setForm((f) => ({ ...f, modelAnswerText: e.target.value }))}
                    placeholder="Question-by-question mark allocation or key solutions..."
                    className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-white text-xs focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-gray-100">
              <button
                type="button"
                onClick={() => {
                  setEditingExamId(null);
                  setForm(makeDefaultForm());
                }}
                className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-semibold text-gray-600 hover:bg-gray-50"
              >
                {editingExamId ? 'Discard Changes' : 'Reset Form'}
              </button>
              <div className="flex items-center gap-2.5">
                {mode === 'new' && (
                  <button
                    type="button"
                    onClick={() => onSwitchMode('edit')}
                    className="px-4 py-2.5 rounded-xl border border-[#c5d6e8] bg-[#eef4fa] text-[#163252] text-xs font-semibold hover:bg-[#e1ecf8]"
                  >
                    Manage Existing ({exams.length})
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-[#163252] hover:bg-[#1e426b] text-white text-xs font-bold shadow-xs transition disabled:opacity-60"
                >
                  {saving
                    ? 'Saving...'
                    : editingExamId
                    ? 'Save Exam Changes'
                    : 'Save Monthly Exam'}
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Existing Monthly Exams Directory */}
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
                  placeholder="Search monthly exams..."
                  className="w-full ps-8 pe-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                />
              </div>
              <select
                value={filterGroupId}
                onChange={(e) => setFilterGroupId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-medium text-gray-700"
              >
                <option value="all">All Groups ({exams.length})</option>
                {COURSES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-600 hover:bg-gray-50 self-start sm:self-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          <div className="divide-y divide-gray-100">
            {loading && exams.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-400">Loading monthly exams...</div>
            ) : filteredExams.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm font-semibold text-gray-700">
                  {exams.length === 0
                    ? 'No monthly exams created yet.'
                    : 'No monthly exams match your filter.'}
                </p>
                <button
                  type="button"
                  onClick={() => onSwitchMode('new')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#163252] text-white text-xs font-semibold"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  Create First Monthly Exam
                </button>
              </div>
            ) : (
              filteredExams.map((exam) => {
                const isScoring = scoringExamId === exam.id;
                const scoreCount = Array.isArray(exam.scores) ? exam.scores.length : 0;
                return (
                  <div key={exam.id} className="p-4 sm:p-5 space-y-3 hover:bg-gray-50/50 transition">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-[#13294B]">{exam.title}</h3>
                          <span className="px-2 py-0.5 rounded-full bg-[#eef4fa] text-[#163252] border border-[#c5d6e8] text-[11px] font-semibold">
                            {exam.courseTitle}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 text-[11px] font-bold">
                            <Award className="w-3 h-3" />
                            {exam.maxMarks} marks
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] text-gray-500">
                            <CalendarClock className="w-3 h-3" />
                            Exam: {exam.examDate}
                          </span>
                          {exam.dueDate && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200 text-[11px] font-bold">
                              Due: {new Date(exam.dueDate).toLocaleString('en-GB')}
                            </span>
                          )}
                        </div>
                        {exam.examNotes && (
                          <p className="text-xs text-gray-600">{exam.examNotes}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px]">
                          {exam.examFileUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                void openProtectedOrDirectFile(exam.examFileUrl!).catch((err) =>
                                  showNotice('err', err?.message || 'Could not open exam file.')
                                )
                              }
                              className="inline-flex items-center gap-1 font-semibold text-[#163252] hover:underline"
                            >
                              <FileText className="w-3 h-3" />
                              {exam.examFileName || 'Open Exam Paper'}
                            </button>
                          )}
                          {exam.modelAnswerUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                void openProtectedOrDirectFile(exam.modelAnswerUrl!).catch((err) =>
                                  showNotice('err', err?.message || 'Could not open model answer.')
                                )
                              }
                              className="inline-flex items-center gap-1 font-semibold text-amber-800 hover:underline"
                            >
                              <Lock className="w-3 h-3" />
                              {exam.modelAnswerFileName || 'Model Answer File'}
                            </button>
                          )}
                          <span className="text-gray-500">
                            {scoreCount} student mark{scoreCount === 1 ? '' : 's'} recorded
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setScoringExamId(isScoring ? null : exam.id);
                            if (!scoreStudentId && allStudents[0]) {
                              setScoreStudentId(allStudents[0].id);
                            }
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition ${
                            isScoring
                              ? 'bg-[#163252] text-white border-[#163252]'
                              : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                          }`}
                        >
                          <Users className="w-3.5 h-3.5" />
                          Marks ({scoreCount})
                        </button>
                        <button
                          type="button"
                          onClick={() => populateFormFromExam(exam)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#eef4fa] hover:bg-[#dfe9f5] text-[#163252] border border-[#c5d6e8] text-xs font-semibold"
                        >
                          <PencilLine className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        {confirmDeleteId === exam.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleDeleteExam(exam)}
                              className="px-2.5 py-1.5 rounded-xl bg-red-600 text-white text-xs font-semibold"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1.5 rounded-xl bg-gray-100 text-gray-700 text-xs font-semibold"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(exam.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-red-600 hover:bg-red-50 text-xs font-semibold"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Inline Student Mark Entry Drawer */}
                    {isScoring && (
                      <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-4 space-y-3">
                        <form
                          onSubmit={(e) => void handleSaveScore(exam, e)}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
                        >
                          <div className="sm:col-span-4 space-y-1">
                            <label className="text-[11px] font-semibold text-gray-700 block">
                              Student
                            </label>
                            <select
                              value={scoreStudentId}
                              onChange={(e) => setScoreStudentId(Number(e.target.value))}
                              className="w-full px-2.5 py-2 rounded-lg border border-gray-200 bg-white text-xs"
                            >
                              {allStudents.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.fullName} {s.grade ? `(${s.grade})` : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="sm:col-span-2 space-y-1">
                            <label className="text-[11px] font-semibold text-gray-700 block">
                              Mark (/ {exam.maxMarks})
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={exam.maxMarks}
                              step="0.5"
                              value={scoreMarks}
                              onChange={(e) => setScoreMarks(Number(e.target.value) || 0)}
                              className="w-full px-2.5 py-2 rounded-lg border border-gray-200 bg-white text-xs font-bold text-center"
                            />
                          </div>
                          <div className="sm:col-span-4 space-y-1">
                            <label className="text-[11px] font-semibold text-gray-700 block">
                              Comment / Feedback
                            </label>
                            <input
                              type="text"
                              value={scoreNote}
                              onChange={(e) => setScoreNote(e.target.value)}
                              placeholder="Optional teacher note..."
                              className="w-full px-2.5 py-2 rounded-lg border border-gray-200 bg-white text-xs"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <button
                              type="submit"
                              disabled={savingScore}
                              className="w-full px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold"
                            >
                              {savingScore ? 'Saving...' : 'Save Mark'}
                            </button>
                          </div>
                        </form>

                        {Array.isArray(exam.scores) && exam.scores.length > 0 && (
                          <div className="overflow-x-auto bg-white rounded-lg border border-emerald-100">
                            <table className="w-full text-xs text-start">
                              <thead className="bg-gray-50 text-gray-600 font-semibold">
                                <tr>
                                  <th className="px-3 py-2 text-start">Student</th>
                                  <th className="px-3 py-2 text-start">Score</th>
                                  <th className="px-3 py-2 text-start">%</th>
                                  <th className="px-3 py-2 text-start">Note</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-gray-100">
                                {exam.scores.map((sc) => (
                                  <tr key={sc.studentId}>
                                    <td className="px-3 py-2 font-semibold text-gray-800">
                                      {sc.studentName}
                                    </td>
                                    <td className="px-3 py-2 font-bold text-[#163252]">
                                      {sc.earnedMarks} / {exam.maxMarks}
                                    </td>
                                    <td className="px-3 py-2 font-semibold text-emerald-700">
                                      {Math.round((sc.earnedMarks / exam.maxMarks) * 100)}%
                                    </td>
                                    <td className="px-3 py-2 text-gray-500">{sc.note || '—'}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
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
