import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  Save,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { apiUrl, safeParseJson } from '../../utils/apiBase';
import { educatorAuthHeaders } from '../../utils/educatorApi';
import type {
  ClassroomClassworkItem,
  ClassroomStudentWorkStatus,
} from '../../types';

interface ReviewWorkModalProps {
  isOpen: boolean;
  item: ClassroomClassworkItem | null;
  initialStudentId?: number | null;
  backLabel?: string;
  onClose: () => void;
  onUpdated: () => Promise<void> | void;
  onOpenFullAiGrader?: (submissionId?: string | null) => void;
}

type StatusFilter = 'all' | 'turned_in' | 'missing' | 'graded';

const STATE_BADGE: Record<ClassroomStudentWorkStatus['state'], { label: string; cls: string }> = {
  returned: { label: 'Returned', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  draft_graded: { label: 'Draft Mark', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  turned_in: { label: 'Turned In', cls: 'bg-amber-50 text-amber-900 border-amber-200' },
  late: { label: 'Done Late', cls: 'bg-orange-50 text-orange-900 border-orange-200' },
  missing: { label: 'Missing', cls: 'bg-red-50 text-red-700 border-red-200' },
  assigned: { label: 'Assigned', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
};

export const ReviewWorkModal: React.FC<ReviewWorkModalProps> = ({
  isOpen,
  item,
  initialStudentId = null,
  backLabel = 'Back to Classwork',
  onClose,
  onUpdated,
  onOpenFullAiGrader,
}) => {
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [markDraft, setMarkDraft] = useState<string>('');
  const [noteDraft, setNoteDraft] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [returningAll, setReturningAll] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const statuses = item?.studentStatuses || [];

  const filteredStatuses = useMemo(() => {
    return statuses.filter((st) => {
      if (filter === 'all') return true;
      if (filter === 'turned_in') {
        return st.state === 'turned_in' || st.state === 'late' || st.state === 'draft_graded';
      }
      if (filter === 'missing') {
        return st.state === 'missing' || st.state === 'assigned';
      }
      return st.state === 'returned';
    });
  }, [statuses, filter]);

  const draftCount = useMemo(
    () => statuses.filter((st) => st.state === 'draft_graded').length,
    [statuses]
  );

  useEffect(() => {
    if (!isOpen || !item) return;
    setNotice(null);
    const preferred =
      (initialStudentId ? statuses.find((s) => s.studentId === initialStudentId) : null) ||
      statuses.find((s) => s.state === 'turned_in' || s.state === 'late' || s.state === 'draft_graded') ||
      statuses[0] ||
      null;
    setSelectedStudentId(preferred ? preferred.studentId : null);
  }, [isOpen, item?.id, initialStudentId]);

  const activeStudent = useMemo(
    () =>
      filteredStatuses.find((s) => s.studentId === selectedStudentId) ||
      statuses.find((s) => s.studentId === selectedStudentId) ||
      filteredStatuses[0] ||
      null,
    [filteredStatuses, statuses, selectedStudentId]
  );

  useEffect(() => {
    if (!activeStudent) {
      setMarkDraft('');
      setNoteDraft('');
      return;
    }
    setMarkDraft(
      activeStudent.earnedMarks !== null && activeStudent.earnedMarks !== undefined
        ? String(activeStudent.earnedMarks)
        : ''
    );
    setNoteDraft(activeStudent.teacherNote || '');
  }, [activeStudent?.studentId, activeStudent?.earnedMarks, activeStudent?.teacherNote]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !item) return null;

  const activeIndex = activeStudent
    ? filteredStatuses.findIndex((s) => s.studentId === activeStudent.studentId)
    : -1;

  const handleMove = (delta: -1 | 1) => {
    if (filteredStatuses.length === 0) return;
    const nextIdx = (activeIndex + delta + filteredStatuses.length) % filteredStatuses.length;
    setSelectedStudentId(filteredStatuses[nextIdx].studentId);
    setNotice(null);
  };

  const handleSaveMark = async (action: 'save_draft' | 'return') => {
    if (!activeStudent) return;
    const parsedNum = Number(markDraft);
    if (markDraft.trim() === '' || Number.isNaN(parsedNum) || parsedNum < 0) {
      setNotice({ type: 'err', text: 'Enter a valid numeric mark first.' });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch(apiUrl(`/api/assignments/${item.id}/quick-grade`), {
        method: 'POST',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          studentId: activeStudent.studentId,
          studentName: activeStudent.studentName,
          studentUsername: activeStudent.studentUsername,
          submissionId: activeStudent.submissionId || null,
          earnedMarks: parsedNum,
          maxMarks: item.maxMarks || 20,
          teacherNote: noteDraft.trim(),
          action,
        }),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok || !parsed.data?.success) {
        throw new Error(parsed.error || parsed.data?.error || 'Could not save mark.');
      }
      setNotice({
        type: 'ok',
        text:
          action === 'return'
            ? `Returned ${parsedNum}/${item.maxMarks} to ${activeStudent.studentName} & notified student/parent.`
            : `Saved draft mark ${parsedNum}/${item.maxMarks} for ${activeStudent.studentName} (not released yet).`,
      });
      await onUpdated();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Failed to save mark.' });
    } finally {
      setSaving(false);
    }
  };

  const handleReturnAll = async () => {
    setReturningAll(true);
    setNotice(null);
    try {
      const res = await fetch(apiUrl(`/api/assignments/${item.id}/return-all`), {
        method: 'POST',
        headers: educatorAuthHeaders(),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok || !parsed.data?.success) {
        throw new Error(parsed.error || 'Failed to return draft marks.');
      }
      setNotice({
        type: 'ok',
        text: `Returned ${parsed.data.returnedCount} student paper(s) & notified students/parents.`,
      });
      await onUpdated();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Could not return all.' });
    } finally {
      setReturningAll(false);
    }
  };

  return (
    <div
      className="w-full bg-white rounded-2xl border border-[#DCE5F0] shadow-sm overflow-hidden flex flex-col min-h-[70vh]"
      aria-label={`Review Work: ${item.title}`}
    >
      {/* Top Bar */}
      <div className="bg-[#163252] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 flex-wrap">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-bold transition shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{backLabel}</span>
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded bg-white/15 text-[10px] font-bold uppercase tracking-wider">
                Review Work ·{' '}
                {item.kind === 'quiz'
                  ? 'Quiz'
                  : item.kind === 'monthly_exam'
                  ? 'Monthly Exam'
                  : 'Homework'}
              </span>
              <span className="text-[11px] text-sky-200">{item.maxMarks} Marks</span>
              {item.dueDate && (
                <span className="text-[11px] text-amber-200">
                  · Due {new Date(item.dueDate).toLocaleString('en-GB')}
                </span>
              )}
            </div>
            <h2 className="text-base font-bold mt-0.5">{item.title}</h2>
          </div>
        </div>

          <div className="flex items-center gap-2 flex-wrap">
            {draftCount > 0 && (
              <button
                type="button"
                disabled={returningAll}
                onClick={() => void handleReturnAll()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold transition disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{returningAll ? 'Returning...' : `Return All Drafts (${draftCount})`}</span>
              </button>
            )}
            <div className="flex items-center gap-1 bg-white/10 rounded-xl p-1">
              <button
                type="button"
                onClick={() => handleMove(-1)}
                disabled={filteredStatuses.length <= 1}
                aria-label="Previous student"
                className="p-1.5 rounded-lg hover:bg-white/15 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-[11px] font-semibold px-1.5">
                {filteredStatuses.length > 0 ? `${Math.max(1, activeIndex + 1)} / ${filteredStatuses.length}` : '0 / 0'}
              </span>
              <button
                type="button"
                onClick={() => handleMove(1)}
                disabled={filteredStatuses.length <= 1}
                aria-label="Next student"
                className="p-1.5 rounded-lg hover:bg-white/15 disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Review Work"
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live Counters & Filter Bar */}
        <div className="px-5 py-2.5 bg-[#FAF9F5] border-b border-[#DCE5F0] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All (${statuses.length})` },
                { id: 'turned_in', label: `Turned In (${item.counts?.turnedIn ?? 0})` },
                {
                  id: 'missing',
                  label: `Assigned / Missing (${(item.counts?.assigned ?? 0) + (item.counts?.missing ?? 0)})`,
                },
                { id: 'graded', label: `Returned (${item.counts?.graded ?? 0})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                  filter === f.id
                    ? 'bg-[#163252] text-white border-[#163252]'
                    : 'bg-white text-slate-700 border-[#DCE5F0] hover:bg-[#EEF4FA]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {item.resourceUrl && (
            <a
              href={item.resourceUrl.startsWith('/api/') ? apiUrl(item.resourceUrl) : item.resourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-bold text-[#163252] hover:underline"
            >
              <FileText className="w-3.5 h-3.5" />
              {item.resourceName || 'Open Assignment Sheet'}
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        {/* Split Grader Content */}
        <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 min-h-0 overflow-hidden">
          {/* LEFT: Student Roster List */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-e border-[#DCE5F0] overflow-y-auto max-h-60 lg:max-h-none divide-y divide-slate-100 bg-white">
            {filteredStatuses.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No students in this filter.
              </div>
            ) : (
              filteredStatuses.map((st) => {
                const badge = STATE_BADGE[st.state];
                const isSelected = activeStudent?.studentId === st.studentId;
                return (
                  <button
                    key={st.studentId}
                    type="button"
                    onClick={() => {
                      setSelectedStudentId(st.studentId);
                      setNotice(null);
                    }}
                    className={`w-full text-left px-4 py-3 flex items-center justify-between gap-2 transition ${
                      isSelected ? 'bg-[#EEF4FA] border-s-4 border-[#163252]' : 'hover:bg-[#FAF9F5]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#13294B] truncate">{st.studentName}</p>
                      <p className="text-[11px] text-slate-500 truncate">@{st.studentUsername}</p>
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <span className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      {st.earnedMarks !== null && st.earnedMarks !== undefined && (
                        <p className="text-[11px] font-extrabold text-[#13294B]">
                          {st.earnedMarks} / {st.maxMarks || item.maxMarks}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* RIGHT: Student Paper + Mark & Return Controls */}
          <div className="lg:col-span-8 overflow-y-auto p-5 bg-[#FAF9F5] space-y-4">
            {!activeStudent ? (
              <div className="rounded-2xl border border-dashed border-[#DCE5F0] bg-white p-10 text-center text-xs text-slate-500">
                No approved students enrolled in this course yet. Approve students from the Dashboard to track submissions and marks here.
              </div>
            ) : (
              <>
                {notice && (
                  <div
                    className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between ${
                      notice.type === 'ok'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-red-50 border-red-200 text-red-700'
                    }`}
                  >
                    <span>{notice.text}</span>
                    <button type="button" onClick={() => setNotice(null)} className="underline ml-2">
                      Dismiss
                    </button>
                  </div>
                )}

                {/* Student Header & Submission Card */}
                <div className="bg-white rounded-2xl border border-[#DCE5F0] p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <h3 className="text-base font-bold text-[#13294B]">{activeStudent.studentName}</h3>
                      <p className="text-xs text-slate-500">
                        @{activeStudent.studentUsername}
                        {activeStudent.submittedAt
                          ? ` · Submitted ${new Date(activeStudent.submittedAt).toLocaleString('en-GB')}`
                          : ' · No file submitted yet'}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full border text-xs font-bold ${
                        STATE_BADGE[activeStudent.state].cls
                      }`}
                    >
                      {STATE_BADGE[activeStudent.state].label}
                    </span>
                  </div>

                  {activeStudent.submissionId ? (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#EEF4FA] border border-[#DCE5F0] px-3.5 py-2.5 text-xs">
                        <div className="flex items-center gap-2">
                          <FileText className="w-4 h-4 text-[#163252]" />
                          <span className="font-semibold text-[#13294B]">
                            {activeStudent.fileName || 'Submitted Working'}
                            {activeStudent.pageCount ? ` (${activeStudent.pageCount} page(s))` : ''}
                          </span>
                        </div>
                        {activeStudent.draftStatus === 'ready' && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                            <Sparkles className="w-3.5 h-3.5" /> AI Draft Ready
                          </span>
                        )}
                        {activeStudent.draftStatus === 'generating' && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700">
                            <Clock className="w-3.5 h-3.5" /> AI Checking...
                          </span>
                        )}
                      </div>

                      {activeStudent.submissionText && (
                        <div className="rounded-xl border border-slate-200 bg-[#FAF9F5] p-3 text-xs text-slate-700 whitespace-pre-wrap max-h-40 overflow-y-auto">
                          {activeStudent.submissionText}
                        </div>
                      )}

                      {onOpenFullAiGrader && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenFullAiGrader(activeStudent.submissionId);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#1B365D]/30 bg-white hover:bg-[#EEF4FA] text-[#163252] text-xs font-bold transition"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          Open Full AI Question-by-Question Grader &amp; PDF Viewer &rarr;
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-[#FAF9F5] p-4 text-xs text-slate-600">
                      This student has not uploaded work online yet. You can still record a direct mark below (e.g., for in-class paper submission or <code className="font-mono">0</code> for missing work).
                    </div>
                  )}
                </div>

                {/* Google Classroom Mark & Private Comment Panel */}
                <div className="bg-white rounded-2xl border border-[#DCE5F0] p-4 sm:p-5 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
                    <div className="sm:col-span-4">
                      <label htmlFor="gc-grade-input" className="block text-xs font-bold text-[#13294B] mb-1">
                        Grade / Mark
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="gc-grade-input"
                          type="number"
                          step="0.5"
                          min={0}
                          max={item.maxMarks || 100}
                          value={markDraft}
                          onChange={(e) => setMarkDraft(e.target.value)}
                          placeholder="—"
                          className="w-24 px-3 py-2 rounded-xl border border-[#DCE5F0] bg-[#FAF9F5] focus:bg-white focus:border-[#1B365D] outline-none text-base font-extrabold text-[#13294B]"
                        />
                        <span className="text-sm font-bold text-slate-500">/ {item.maxMarks || 20}</span>
                      </div>
                    </div>
                    <div className="sm:col-span-8">
                      <label htmlFor="gc-private-note" className="block text-xs font-bold text-[#13294B] mb-1">
                        Private Comment (for Student &amp; Parent)
                      </label>
                      <input
                        id="gc-private-note"
                        type="text"
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        placeholder="e.g., Great algebraic steps! Watch the negative sign in Q3."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE5F0] bg-[#FAF9F5] focus:bg-white focus:border-[#1B365D] outline-none text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSaveMark('save_draft')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#DCE5F0] bg-white hover:bg-[#EEF4FA] text-[#163252] text-xs font-bold transition disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Save Draft Mark
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSaveMark('return')}
                      className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#163252] hover:bg-[#0f243d] text-white text-xs font-bold shadow-xs transition disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {saving ? 'Returning...' : 'Return to Student'}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
    </div>
  );
};
