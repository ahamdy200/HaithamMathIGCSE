import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  FileText,
  Link as LinkIcon,
  Lock,
  PencilLine,
  PlusCircle,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { COURSES } from '../educato/courses';
import { apiUrl, safeParseJson } from '../utils/apiBase';
import { educatorAuthHeaders } from '../utils/educatorApi';
import type { TeacherLessonRecord } from '../types';

export interface TeacherLessonsPageProps {
  mode: 'new' | 'edit';
  onSwitchMode: (mode: 'new' | 'edit') => void;
}

interface LessonFormState {
  name: string;
  courseId: string;
  deadline: string;
  quizTitle: string;
  quizMaxMarks: number;
  quizPrompt: string;
  quizFileUrl: string;
  quizFileName: string;
  quizModelAnswer: string;
  quizModelAnswerUrl: string;
  quizModelAnswerFileName: string;
  homeworkTitle: string;
  homeworkMaxMarks: number;
  homeworkNotes: string;
  homeworkFileUrl: string;
  homeworkFileName: string;
  homeworkModelAnswer: string;
  homeworkModelAnswerUrl: string;
  homeworkModelAnswerFileName: string;
  youtubeUrl: string;
  extraSheetsTitle: string;
  extraSheetsUrl: string;
  extraSheetsFileName: string;
  extraSheetsModelAnswer: string;
  extraSheetsModelAnswerUrl: string;
  extraSheetsModelAnswerFileName: string;
}

const DEFAULT_FORM: LessonFormState = {
  name: '',
  courseId: COURSES[0]?.id || 'year-6-checkpoint',
  deadline: '',
  quizTitle: '',
  quizMaxMarks: 10,
  quizPrompt: '',
  quizFileUrl: '',
  quizFileName: '',
  quizModelAnswer: '',
  quizModelAnswerUrl: '',
  quizModelAnswerFileName: '',
  homeworkTitle: '',
  homeworkMaxMarks: 20,
  homeworkNotes: '',
  homeworkFileUrl: '',
  homeworkFileName: '',
  homeworkModelAnswer: '',
  homeworkModelAnswerUrl: '',
  homeworkModelAnswerFileName: '',
  youtubeUrl: '',
  extraSheetsTitle: '',
  extraSheetsUrl: '',
  extraSheetsFileName: '',
  extraSheetsModelAnswer: '',
  extraSheetsModelAnswerUrl: '',
  extraSheetsModelAnswerFileName: '',
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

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

async function openProtectedOrDirectFile(url: string) {
  if (!url) return;
  if (url.startsWith('/api/course-materials/file/lesson_key_')) {
    const res = await fetch(apiUrl(url), { headers: educatorAuthHeaders() });
    if (!res.ok) throw new Error('Unable to open protected model answer file.');
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    window.open(blobUrl, '_blank', 'noopener,noreferrer');
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    return;
  }
  const target = url.startsWith('/api/') ? apiUrl(url) : url;
  window.open(target, '_blank', 'noopener,noreferrer');
}

interface FileOrLinkFieldProps {
  label: string;
  url: string;
  fileName: string;
  isModelAnswer?: boolean;
  placeholder?: string;
  onChange: (nextUrl: string, nextFileName: string) => void;
  onError: (msg: string) => void;
}

const FileOrLinkField: React.FC<FileOrLinkFieldProps> = ({
  label,
  url,
  fileName,
  isModelAnswer = false,
  placeholder = 'https://... or upload PDF/file',
  onChange,
  onError,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      onError('File exceeds the 25 MB upload limit.');
      return;
    }
    setUploading(true);
    try {
      const fileBase64 = await readFileAsDataUrl(file);
      const res = await fetch(apiUrl('/api/lessons/upload'), {
        method: 'POST',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          fileBase64,
          fileName: file.name,
          isModelAnswer,
        }),
      });
      const parsed = await safeParseJson<{ success?: boolean; url?: string; fileName?: string; error?: string }>(res);
      if (parsed.isHtml) {
        throw new Error(parsed.error || 'The server is restarting. Please wait a moment and try again.');
      }
      if (!parsed.ok || !parsed.data?.url) {
        throw new Error(parsed.data?.error || parsed.error || `Upload failed (HTTP ${res.status}).`);
      }
      onChange(String(parsed.data.url), String(parsed.data.fileName || file.name));
    } catch (err: any) {
      onError(err?.message || 'Could not upload file.');
    } finally {
      setUploading(false);
    }
  };

  const isUploadedInternal = url.startsWith('/api/course-materials/file/');

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-gray-700 flex items-center gap-1.5">
          {isModelAnswer ? (
            <Lock className="w-3.5 h-3.5 text-amber-600" />
          ) : (
            <FileText className="w-3.5 h-3.5 text-[#1B365D]" />
          )}
          <span>{label}</span>
          {isModelAnswer && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
              Teacher Only
            </span>
          )}
        </label>
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.ppt,.pptx,.txt,.md"
          onChange={handleFilePick}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#eef4fa] hover:bg-[#dfe9f5] text-[#163252] text-[11px] font-semibold border border-[#c5d6e8] transition disabled:opacity-60"
        >
          <Upload className="w-3 h-3" />
          {uploading ? 'Uploading...' : 'Upload PDF / File'}
        </button>
      </div>

      {isUploadedInternal ? (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <FileCheck2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="font-semibold text-emerald-900 truncate">
              {fileName || 'Uploaded Lesson File'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                void openProtectedOrDirectFile(url).catch((err) =>
                  onError(err?.message || 'Failed to open file.')
                );
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-emerald-200 text-emerald-800 hover:bg-emerald-50 text-[11px] font-semibold"
            >
              <ExternalLink className="w-3 h-3" />
              Open
            </button>
            <button
              type="button"
              onClick={() => onChange('', '')}
              title="Remove uploaded file"
              className="p-1 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <div className="relative">
          <LinkIcon className="w-3.5 h-3.5 text-gray-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="url"
            value={url}
            onChange={(e) => onChange(e.target.value, '')}
            placeholder={placeholder}
            className="w-full ps-8 pe-3 py-2 rounded-xl border border-gray-200 text-xs text-gray-800 bg-white focus:outline-none focus:border-[#1B365D] focus:ring-2 focus:ring-[#1B365D]/10"
          />
        </div>
      )}
    </div>
  );
};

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
      name: lesson.name || '',
      courseId: lesson.courseId || COURSES[0]?.id || 'year-6-checkpoint',
      deadline: normalizeDeadlineForInput(lesson.deadline),
      quizTitle: lesson.quizTitle || '',
      quizMaxMarks: Number(lesson.quizMaxMarks) || 0,
      quizPrompt: lesson.quizPrompt || '',
      quizFileUrl: lesson.quizFileUrl || '',
      quizFileName: lesson.quizFileName || '',
      quizModelAnswer: lesson.quizModelAnswer || '',
      quizModelAnswerUrl: lesson.quizModelAnswerUrl || '',
      quizModelAnswerFileName: lesson.quizModelAnswerFileName || '',
      homeworkTitle: lesson.homeworkTitle || '',
      homeworkMaxMarks: Number(lesson.homeworkMaxMarks) || 0,
      homeworkNotes: lesson.homeworkNotes || '',
      homeworkFileUrl: lesson.homeworkFileUrl || '',
      homeworkFileName: lesson.homeworkFileName || '',
      homeworkModelAnswer: lesson.homeworkModelAnswer || '',
      homeworkModelAnswerUrl: lesson.homeworkModelAnswerUrl || '',
      homeworkModelAnswerFileName: lesson.homeworkModelAnswerFileName || '',
      youtubeUrl: lesson.youtubeUrl || '',
      extraSheetsTitle: lesson.extraSheetsTitle || '',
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
    if (!form.name.trim()) {
      showNotice('err', 'Please enter a lesson name.');
      return;
    }
    if (!form.courseId) {
      showNotice('err', 'Please assign this lesson to a group.');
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
          name: form.name.trim(),
          courseTitle: selectedCourse?.name || form.courseId,
          quizMaxMarks: Math.max(0, Number(form.quizMaxMarks) || 0),
          homeworkMaxMarks: Math.max(0, Number(form.homeworkMaxMarks) || 0),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not save lesson.');

      showNotice(
        'ok',
        isEditing
          ? `Lesson "${form.name.trim()}" updated successfully.`
          : `Lesson "${form.name.trim()}" created and assigned to ${selectedCourse?.name || form.courseId}.`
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

  const handleDeleteLesson = async (lesson: TeacherLessonRecord) => {
    try {
      const res = await fetch(apiUrl(`/api/lessons/${lesson.id}`), {
        method: 'DELETE',
        headers: educatorAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not delete lesson.');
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
            src={`${import.meta.env.BASE_URL}assets/haitham-logo.png?v=2`}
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
            {/* 1-3: Core Lesson Info */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700 block">
                  1. Lesson Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g., Lesson 4: Quadratic Graphs & Completing the Square"
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-[#1B365D] focus:ring-2 focus:ring-[#1B365D]/10"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700 block">
                  2. Assign to Specific Group <span className="text-red-500">*</span>
                </label>
                <select
                  required
                  value={form.courseId}
                  onChange={(e) => setForm((f) => ({ ...f, courseId: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-xs text-gray-900 bg-white focus:outline-none focus:border-[#1B365D] focus:ring-2 focus:ring-[#1B365D]/10"
                >
                  {COURSES.map((course) => (
                    <option key={course.id} value={course.id}>
                      {course.name} ({course.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700 flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5 text-[#1B365D]" />
                  <span>3. Deadline (Date & Time)</span>
                </label>
                <input
                  type="datetime-local"
                  value={form.deadline}
                  onChange={(e) => setForm((f) => ({ ...f, deadline: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-xs text-gray-900 bg-white focus:outline-none focus:border-[#1B365D] focus:ring-2 focus:ring-[#1B365D]/10"
                />
              </div>
            </div>

            {/* 4 & 5: Quiz + Homework side by side */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* 4. Quiz */}
              <div className="rounded-2xl border border-[#dce6f2] bg-[#f9fbfe] p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#e5edf7]">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#163252]">
                    4. Quiz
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

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700 block">
                    Quiz Title / Topic
                  </label>
                  <input
                    type="text"
                    value={form.quizTitle}
                    onChange={(e) => setForm((f) => ({ ...f, quizTitle: e.target.value }))}
                    placeholder="e.g., Quick Check Quiz — Quadratics"
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                  />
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
              </div>

              {/* 5. Homework */}
              <div className="rounded-2xl border border-[#dce6f2] bg-[#f9fbfe] p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#e5edf7]">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#163252]">
                    5. Homework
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
              </div>
            </div>

            {/* 6 & 7: YouTube Video Link + Extra Sheets */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* 6. Video Link */}
              <div className="rounded-2xl border border-[#dce6f2] bg-[#f9fbfe] p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#163252] flex items-center gap-1.5 pb-2 border-b border-[#e5edf7]">
                  <Video className="w-3.5 h-3.5 text-red-600" />
                  <span>6. Lesson Video Link (YouTube)</span>
                </h3>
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

              {/* 7. Extra Sheets */}
              <div className="rounded-2xl border border-[#dce6f2] bg-[#f9fbfe] p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#163252] pb-2 border-b border-[#e5edf7]">
                  7. Extra Sheets & Model Answer
                </h3>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700 block">
                    Extra Sheet Title
                  </label>
                  <input
                    type="text"
                    value={form.extraSheetsTitle}
                    onChange={(e) => setForm((f) => ({ ...f, extraSheetsTitle: e.target.value }))}
                    placeholder="e.g., Challenge Practice Pack"
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                  />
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
              </div>
            </div>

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
                    : 'Create Lesson'}
                </button>
              </div>
            </div>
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
