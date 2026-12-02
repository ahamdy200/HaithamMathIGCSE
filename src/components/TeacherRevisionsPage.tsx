import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Lock,
  PencilLine,
  PlusCircle,
  RefreshCw,
  Search,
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
import type { RevisionPackRecord } from '../types';

interface RevisionFormState {
  title: string;
  courseId: string;
  topic: string;
  resourceUrl: string;
  fileName: string;
  videoUrl: string;
  notes: string;
  modelAnswerUrl: string;
  modelAnswerFileName: string;
  modelAnswerText: string;
  hiddenForStudents: boolean;
}

const DEFAULT_FORM: RevisionFormState = {
  title: '',
  courseId: COURSES[0]?.id || 'year-6-checkpoint',
  topic: '',
  resourceUrl: '',
  fileName: '',
  videoUrl: '',
  notes: '',
  modelAnswerUrl: '',
  modelAnswerFileName: '',
  modelAnswerText: '',
  hiddenForStudents: false,
};

export const TeacherRevisionsPage: React.FC = () => {
  const [revisions, setRevisions] = useState<RevisionPackRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [form, setForm] = useState<RevisionFormState>(DEFAULT_FORM);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterGroupId, setFilterGroupId] = useState('all');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showNotice = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((curr) => (curr?.text === text ? null : curr));
    }, 5500);
  }, []);

  const loadRevisions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(apiUrl('/api/revisions'), { headers: educatorAuthHeaders() });
      const parsed = await safeParseJson(res);
      if (!parsed.ok) throw new Error(parsed.error || 'Failed to load revisions.');
      setRevisions(Array.isArray(parsed.data?.revisions) ? parsed.data.revisions : []);
    } catch (err: any) {
      showNotice('err', err?.message || 'Could not load revisions.');
    } finally {
      setLoading(false);
    }
  }, [showNotice]);

  useEffect(() => {
    void loadRevisions();
  }, [loadRevisions]);

  const startEdit = (rev: RevisionPackRecord) => {
    setEditingId(rev.id);
    setForm({
      title: rev.title || '',
      courseId: rev.courseId || COURSES[0]?.id || 'year-6-checkpoint',
      topic: rev.topic || '',
      resourceUrl: rev.resourceUrl || '',
      fileName: rev.fileName || '',
      videoUrl: rev.videoUrl || '',
      notes: rev.notes || '',
      modelAnswerUrl: rev.modelAnswerUrl || '',
      modelAnswerFileName: rev.modelAnswerFileName || '',
      modelAnswerText: rev.modelAnswerText || '',
      hiddenForStudents: Boolean(rev.hiddenForStudents),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      showNotice('err', 'Please enter a revision title.');
      return;
    }
    setSaving(true);
    try {
      const course = COURSES.find((c) => c.id === form.courseId);
      const isEditing = Boolean(editingId);
      const res = await fetch(
        apiUrl(isEditing ? `/api/revisions/${editingId}` : '/api/revisions'),
        {
          method: isEditing ? 'PUT' : 'POST',
          headers: educatorAuthHeaders(),
          body: JSON.stringify({
            ...form,
            title: form.title.trim(),
            courseTitle: course?.name || form.courseId,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not save revision.');
      showNotice(
        'ok',
        isEditing
          ? `Updated revision "${form.title.trim()}".${data?.notification ? ' Students notified.' : ''}`
          : `Added revision "${form.title.trim()}".${data?.notification ? ' Students notified.' : ''}`
      );
      setEditingId(null);
      setForm({ ...DEFAULT_FORM, courseId: form.courseId });
      await loadRevisions();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save revision.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (rev: RevisionPackRecord) => {
    try {
      const res = await fetch(apiUrl(`/api/revisions/${rev.id}`), {
        method: 'DELETE',
        headers: educatorAuthHeaders(),
      });
      if (!res.ok) throw new Error('Failed to remove revision.');
      if (editingId === rev.id) {
        setEditingId(null);
        setForm(DEFAULT_FORM);
      }
      setConfirmDeleteId(null);
      showNotice('ok', `Deleted revision "${rev.title}".`);
      await loadRevisions();
    } catch (err: any) {
      showNotice('err', err?.message || 'Could not delete revision.');
    }
  };

  const filteredRevisions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return revisions.filter((r) => {
      if (filterGroupId !== 'all' && r.courseId !== filterGroupId) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.courseTitle.toLowerCase().includes(q) ||
        (r.topic || '').toLowerCase().includes(q)
      );
    });
  }, [revisions, searchQuery, filterGroupId]);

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
            <h1 className="text-xl font-bold text-[#13294B] math-serif">Revisions Management</h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Organize revision sheets, PDFs, YouTube revision walkthroughs, and teacher-only model answers per group.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#eef4fa] text-[#163252] border border-[#c5d6e8] text-xs font-bold self-start sm:self-auto">
          <Sparkles className="w-3.5 h-3.5" />
          {revisions.length} Revision Pack{revisions.length === 1 ? '' : 's'}
        </span>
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

      {/* Add / Edit Revision Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs overflow-hidden"
      >
        <div className="px-6 py-4 bg-[#f7f9fc] border-b border-gray-100 flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#13294B] flex items-center gap-2">
            <PlusCircle className="w-4 h-4 text-[#163252]" />
            {editingId ? `Editing Revision: ${form.title || 'Untitled'}` : 'Add Revision Pack'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setForm(DEFAULT_FORM);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-xs font-semibold text-gray-600"
            >
              <X className="w-3.5 h-3.5" />
              Cancel Edit
            </button>
          )}
        </div>

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-gray-700 block">
                Revision Title <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="e.g., Final Term Algebra Revision Pack"
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-xs focus:outline-none focus:border-[#1B365D]"
              />
            </div>
            <div className="space-y-1.5">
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
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-gray-700 block">
                Topic / Chapter Focus
              </label>
              <input
                type="text"
                value={form.topic}
                onChange={(e) => setForm((f) => ({ ...f, topic: e.target.value }))}
                placeholder="e.g., Simultaneous Equations & Graphs"
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-xs focus:outline-none focus:border-[#1B365D]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-2xl border border-[#dce6f2] bg-[#f9fbfe] p-4 space-y-3.5">
              <FileOrLinkField
                label="Revision Sheet / PDF or Link"
                url={form.resourceUrl}
                fileName={form.fileName}
                placeholder="Paste revision sheet link or upload PDF"
                onChange={(url, fileName) =>
                  setForm((f) => ({ ...f, resourceUrl: url, fileName }))
                }
                onError={(msg) => showNotice('err', msg)}
              />
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700 flex items-center gap-1.5">
                  <Video className="w-3.5 h-3.5 text-red-600" />
                  <span>Revision Video Link (YouTube, Optional)</span>
                </label>
                <input
                  type="url"
                  value={form.videoUrl}
                  onChange={(e) => setForm((f) => ({ ...f, videoUrl: e.target.value }))}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700 block">
                  Student Revision Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Key formulas or guidance for this revision pack..."
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-amber-200/80 bg-amber-50/25 p-4 space-y-3.5">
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
                  Model Answer Text Notes (Teacher Only)
                </label>
                <textarea
                  rows={3}
                  value={form.modelAnswerText}
                  onChange={(e) => setForm((f) => ({ ...f, modelAnswerText: e.target.value }))}
                  placeholder="Worked solutions or marking reminders..."
                  className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-white text-xs focus:outline-none focus:border-amber-400"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={form.hiddenForStudents}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, hiddenForStudents: e.target.checked }))
                  }
                  className="rounded border-gray-300 text-[#163252]"
                />
                <span>Hide from students (draft / teacher only)</span>
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-gray-100">
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setForm(DEFAULT_FORM);
              }}
              className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-600 hover:bg-gray-50"
            >
              Reset
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-[#163252] hover:bg-[#1e426b] text-white text-xs font-bold shadow-xs transition disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingId ? 'Save Revision Changes' : 'Add Revision'}
            </button>
          </div>
        </div>
      </form>

      {/* Revisions List */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs overflow-hidden">
        <div className="px-5 py-4 bg-[#f7f9fc] border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search revisions by title or topic..."
                className="w-full ps-8 pe-3 py-2 rounded-xl border border-gray-200 bg-white text-xs"
              />
            </div>
            <select
              value={filterGroupId}
              onChange={(e) => setFilterGroupId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-medium text-gray-700"
            >
              <option value="all">All Groups ({revisions.length})</option>
              {COURSES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => void loadRevisions()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-600 self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="divide-y divide-gray-100">
          {loading && revisions.length === 0 ? (
            <div className="p-8 text-center text-xs text-gray-400">Loading revisions...</div>
          ) : filteredRevisions.length === 0 ? (
            <div className="p-10 text-center text-xs text-gray-400">
              No revisions found. Add a revision pack above.
            </div>
          ) : (
            filteredRevisions.map((rev) => (
              <div key={rev.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:bg-gray-50/50">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-[#13294B]">{rev.title}</h3>
                    <span className="px-2 py-0.5 rounded-full bg-[#eef4fa] text-[#163252] border border-[#c5d6e8] text-[11px] font-semibold">
                      {rev.courseTitle}
                    </span>
                    {rev.topic && (
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-medium">
                        {rev.topic}
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        rev.hiddenForStudents
                          ? 'bg-gray-100 text-gray-600'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {rev.hiddenForStudents ? (
                        <>
                          <EyeOff className="w-3 h-3" /> Hidden
                        </>
                      ) : (
                        <>
                          <Eye className="w-3 h-3" /> Visible
                        </>
                      )}
                    </span>
                  </div>
                  {rev.notes && <p className="text-xs text-gray-600">{rev.notes}</p>}
                  <div className="flex flex-wrap items-center gap-3 text-[11px] pt-0.5">
                    {rev.resourceUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          void openProtectedOrDirectFile(rev.resourceUrl!).catch((err) =>
                            showNotice('err', err?.message || 'Could not open sheet.')
                          )
                        }
                        className="inline-flex items-center gap-1 font-semibold text-[#163252] hover:underline"
                      >
                        <FileText className="w-3 h-3" />
                        {rev.fileName || 'Open Revision Sheet'}
                      </button>
                    )}
                    {rev.videoUrl && (
                      <a
                        href={rev.videoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-red-700 hover:underline"
                      >
                        <Video className="w-3 h-3" />
                        Revision Video
                      </a>
                    )}
                    {rev.modelAnswerUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          void openProtectedOrDirectFile(rev.modelAnswerUrl!).catch((err) =>
                            showNotice('err', err?.message || 'Could not open model answer.')
                          )
                        }
                        className="inline-flex items-center gap-1 font-semibold text-amber-800 hover:underline"
                      >
                        <Lock className="w-3 h-3" />
                        {rev.modelAnswerFileName || 'Model Answer File'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => startEdit(rev)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#eef4fa] hover:bg-[#dfe9f5] text-[#163252] border border-[#c5d6e8] text-xs font-semibold"
                  >
                    <PencilLine className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  {confirmDeleteId === rev.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleDelete(rev)}
                        className="px-2.5 py-1.5 rounded-xl bg-red-600 text-white text-xs font-semibold"
                      >
                        Confirm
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
                      onClick={() => setConfirmDeleteId(rev.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-red-600 hover:bg-red-50 text-xs font-semibold"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
