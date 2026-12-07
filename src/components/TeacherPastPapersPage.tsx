import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  PencilLine,
  PlusCircle,
  RefreshCw,
  ScrollText,
  Search,
  Trash2,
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
import { PastPaperSimulatorModal } from './PastPaperSimulatorModal';
import type { PastPaperRecord } from '../types';

interface PastPaperFormState {
  title: string;
  board: 'Cambridge' | 'Edexcel' | 'Other';
  paperCode: string;
  sessionYear: string;
  courseId: string;
  questionPaperUrl: string;
  questionPaperFileName: string;
  markSchemeUrl: string;
  markSchemeFileName: string;
  markSchemeText: string;
  hiddenForStudents: boolean;
}

const DEFAULT_FORM: PastPaperFormState = {
  title: '',
  board: 'Cambridge',
  paperCode: '',
  sessionYear: '',
  courseId: COURSES[0]?.id || 'ol-cambridge',
  questionPaperUrl: '',
  questionPaperFileName: '',
  markSchemeUrl: '',
  markSchemeFileName: '',
  markSchemeText: '',
  hiddenForStudents: false,
};

export const TeacherPastPapersPage: React.FC = () => {
  const [pastPapers, setPastPapers] = useState<PastPaperRecord[]>([]);
  const [simulatingPaper, setSimulatingPaper] = useState<PastPaperRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [form, setForm] = useState<PastPaperFormState>(DEFAULT_FORM);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterGroupId, setFilterGroupId] = useState('all');
  const [filterBoard, setFilterBoard] = useState<'all' | 'Cambridge' | 'Edexcel' | 'Other'>('all');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showNotice = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((curr) => (curr?.text === text ? null : curr));
    }, 5500);
  }, []);

  const loadPastPapers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(apiUrl('/api/past-papers'), { headers: educatorAuthHeaders() });
      const parsed = await safeParseJson(res);
      if (!parsed.ok) throw new Error(parsed.error || 'Failed to load past papers.');
      setPastPapers(Array.isArray(parsed.data?.pastPapers) ? parsed.data.pastPapers : []);
    } catch (err: any) {
      showNotice('err', err?.message || 'Could not load past papers.');
    } finally {
      setLoading(false);
    }
  }, [showNotice]);

  useEffect(() => {
    void loadPastPapers();
  }, [loadPastPapers]);

  const startEdit = (paper: PastPaperRecord) => {
    setEditingId(paper.id);
    setForm({
      title: paper.title || '',
      board: paper.board || 'Cambridge',
      paperCode: paper.paperCode || '',
      sessionYear: paper.sessionYear || '',
      courseId: paper.courseId || COURSES[0]?.id || 'ol-cambridge',
      questionPaperUrl: paper.questionPaperUrl || '',
      questionPaperFileName: paper.questionPaperFileName || '',
      markSchemeUrl: paper.markSchemeUrl || '',
      markSchemeFileName: paper.markSchemeFileName || '',
      markSchemeText: paper.markSchemeText || '',
      hiddenForStudents: Boolean(paper.hiddenForStudents),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      showNotice('err', 'Please enter a past paper title.');
      return;
    }
    setSaving(true);
    try {
      const course = COURSES.find((c) => c.id === form.courseId);
      const isEditing = Boolean(editingId);
      const res = await fetch(
        apiUrl(isEditing ? `/api/past-papers/${editingId}` : '/api/past-papers'),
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
      if (!res.ok) throw new Error(data?.error || 'Could not save past paper.');
      showNotice(
        'ok',
        isEditing
          ? `Updated past paper "${form.title.trim()}".${data?.notification ? ' Students notified.' : ''}`
          : `Added past paper "${form.title.trim()}".${data?.notification ? ' Students notified.' : ''}`
      );
      setEditingId(null);
      setForm({ ...DEFAULT_FORM, courseId: form.courseId, board: form.board });
      await loadPastPapers();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save past paper.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (paper: PastPaperRecord) => {
    try {
      const res = await fetch(apiUrl(`/api/past-papers/${paper.id}`), {
        method: 'DELETE',
        headers: educatorAuthHeaders(),
      });
      if (!res.ok) throw new Error('Failed to remove past paper.');
      if (editingId === paper.id) {
        setEditingId(null);
        setForm(DEFAULT_FORM);
      }
      setConfirmDeleteId(null);
      showNotice('ok', `Deleted past paper "${paper.title}".`);
      await loadPastPapers();
    } catch (err: any) {
      showNotice('err', err?.message || 'Could not delete past paper.');
    }
  };

  const filteredPapers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pastPapers.filter((p) => {
      if (filterGroupId !== 'all' && p.courseId !== filterGroupId) return false;
      if (filterBoard !== 'all' && p.board !== filterBoard) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        (p.paperCode || '').toLowerCase().includes(q) ||
        (p.sessionYear || '').toLowerCase().includes(q) ||
        p.courseTitle.toLowerCase().includes(q)
      );
    });
  }, [pastPapers, searchQuery, filterGroupId, filterBoard]);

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
              Past Papers Library (Add &amp; Edit)
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Upload Cambridge &amp; Edexcel exam question papers and official mark schemes organized by session, paper code, and group.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#eef4fa] text-[#163252] border border-[#c5d6e8] text-xs font-bold self-start sm:self-auto">
          <ScrollText className="w-3.5 h-3.5" />
          {pastPapers.length} Past Paper{pastPapers.length === 1 ? '' : 's'}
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

      {/* Add / Edit Past Paper Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs overflow-hidden"
      >
        <div className="px-6 py-4 bg-[#f7f9fc] border-b border-gray-100 flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#13294B] flex items-center gap-2">
            <PlusCircle className="w-4 h-4 text-[#163252]" />
            {editingId ? `Editing Past Paper: ${form.title || 'Untitled'}` : 'Add Past Paper'}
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
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="lg:col-span-2 space-y-1.5">
              <label className="text-xs font-semibold text-gray-700 block">
                Paper Title <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="e.g., May/June 2025 Extended Paper 4"
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-xs focus:outline-none focus:border-[#1B365D]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-gray-700 block">Exam Board</label>
              <select
                value={form.board}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    board: e.target.value as 'Cambridge' | 'Edexcel' | 'Other',
                  }))
                }
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-xs bg-white focus:outline-none focus:border-[#1B365D]"
              >
                <option value="Cambridge">Cambridge</option>
                <option value="Edexcel">Edexcel</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-gray-700 block">Paper Code</label>
              <input
                type="text"
                value={form.paperCode}
                onChange={(e) => setForm((f) => ({ ...f, paperCode: e.target.value }))}
                placeholder="e.g., 0580/42"
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-xs focus:outline-none focus:border-[#1B365D]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-gray-700 block">Session / Year</label>
              <input
                type="text"
                value={form.sessionYear}
                onChange={(e) => setForm((f) => ({ ...f, sessionYear: e.target.value }))}
                placeholder="e.g., May/June 2025"
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-xs focus:outline-none focus:border-[#1B365D]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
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
            <div className="md:col-span-2 pt-4">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.hiddenForStudents}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, hiddenForStudents: e.target.checked }))
                  }
                  className="rounded border-gray-300 text-[#163252]"
                />
                <span>Hide from students (keep in teacher archive only)</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-2xl border border-[#dce6f2] bg-[#f9fbfe] p-4 space-y-3">
              <FileOrLinkField
                label="Exam Question Paper (PDF / File or Link)"
                url={form.questionPaperUrl}
                fileName={form.questionPaperFileName}
                placeholder="Paste question paper link or upload PDF"
                onChange={(url, fileName) =>
                  setForm((f) => ({
                    ...f,
                    questionPaperUrl: url,
                    questionPaperFileName: fileName,
                  }))
                }
                onError={(msg) => showNotice('err', msg)}
              />
            </div>

            <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/25 p-4 space-y-3">
              <FileOrLinkField
                label="Model Answer / Mark Scheme (PDF / File or Link)"
                url={form.markSchemeUrl}
                fileName={form.markSchemeFileName}
                placeholder="Paste mark scheme link or upload PDF"
                onChange={(url, fileName) =>
                  setForm((f) => ({
                    ...f,
                    markSchemeUrl: url,
                    markSchemeFileName: fileName,
                  }))
                }
                onError={(msg) => showNotice('err', msg)}
              />
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-gray-700 block">
                  Mark Scheme Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={form.markSchemeText}
                  onChange={(e) => setForm((f) => ({ ...f, markSchemeText: e.target.value }))}
                  placeholder="Optional examiner tips or key question notes..."
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
                />
              </div>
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
              {saving ? 'Saving...' : editingId ? 'Save Past Paper Changes' : 'Add Past Paper'}
            </button>
          </div>
        </div>
      </form>

      {/* Past Papers Directory */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs overflow-hidden">
        <div className="px-5 py-4 bg-[#f7f9fc] border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by title, code, or session..."
                className="w-full ps-8 pe-3 py-2 rounded-xl border border-gray-200 bg-white text-xs"
              />
            </div>
            <select
              value={filterBoard}
              onChange={(e) =>
                setFilterBoard(e.target.value as 'all' | 'Cambridge' | 'Edexcel' | 'Other')
              }
              className="px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-medium text-gray-700"
            >
              <option value="all">All Boards</option>
              <option value="Cambridge">Cambridge</option>
              <option value="Edexcel">Edexcel</option>
              <option value="Other">Other</option>
            </select>
            <select
              value={filterGroupId}
              onChange={(e) => setFilterGroupId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-medium text-gray-700"
            >
              <option value="all">All Groups ({pastPapers.length})</option>
              {COURSES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => void loadPastPapers()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-600 self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="divide-y divide-gray-100">
          {loading && pastPapers.length === 0 ? (
            <div className="p-8 text-center text-xs text-gray-400">Loading past papers...</div>
          ) : filteredPapers.length === 0 ? (
            <div className="p-10 text-center text-xs text-gray-400">
              No past papers found. Add a past paper above.
            </div>
          ) : (
            filteredPapers.map((paper) => (
              <div
                key={paper.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:bg-gray-50/50"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-[#13294B]">{paper.title}</h3>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-bold">
                      {paper.board}
                    </span>
                    {paper.paperCode && (
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 font-mono text-[11px] font-semibold">
                        {paper.paperCode}
                      </span>
                    )}
                    {paper.sessionYear && (
                      <span className="text-[11px] text-gray-500 font-medium">
                        {paper.sessionYear}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full bg-[#eef4fa] text-[#163252] border border-[#c5d6e8] text-[11px] font-semibold">
                      {paper.courseTitle}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        paper.hiddenForStudents
                          ? 'bg-gray-100 text-gray-600'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {paper.hiddenForStudents ? (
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

                  {paper.markSchemeText && (
                    <p className="text-xs text-gray-600">{paper.markSchemeText}</p>
                  )}

                  <div className="flex flex-wrap items-center gap-3 text-[11px] pt-0.5">
                    {paper.questionPaperUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          void openProtectedOrDirectFile(paper.questionPaperUrl!).catch((err) =>
                            showNotice('err', err?.message || 'Could not open question paper.')
                          )
                        }
                        className="inline-flex items-center gap-1 font-semibold text-[#163252] hover:underline"
                      >
                        <FileText className="w-3 h-3" />
                        {paper.questionPaperFileName || 'Open Question Paper'}
                      </button>
                    )}
                    {paper.markSchemeUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          void openProtectedOrDirectFile(paper.markSchemeUrl!).catch((err) =>
                            showNotice('err', err?.message || 'Could not open mark scheme.')
                          )
                        }
                        className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                      >
                        <FileCheck2 className="w-3 h-3" />
                        {paper.markSchemeFileName || 'Open Mark Scheme'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSimulatingPaper(paper)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#163252] hover:bg-[#214266] text-white text-xs font-semibold"
                  >
                    Timed Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit(paper)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#eef4fa] hover:bg-[#dfe9f5] text-[#163252] border border-[#c5d6e8] text-xs font-semibold"
                  >
                    <PencilLine className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  {confirmDeleteId === paper.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleDelete(paper)}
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
                      onClick={() => setConfirmDeleteId(paper.id)}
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
      {simulatingPaper && (
        <PastPaperSimulatorModal
          paper={simulatingPaper}
          onClose={() => setSimulatingPaper(null)}
        />
      )}
    </div>
  );
};
