import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileKey2,
  Filter,
  Loader2,
  PlusCircle,
  RefreshCw,
  Search,
  Send,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { COURSES } from '../educato/courses';
import { apiUrl, safeParseJson } from '../utils/apiBase';
import { educatorAuthHeaders } from '../utils/educatorApi';
import { sanitizeSafeHref } from '../utils/portalAuth';
import type { GradingSystem, HomeworkAssignmentRecord } from '../types';

export const TeacherAssignmentsPage: React.FC = () => {
  const [assignments, setAssignments] = useState<HomeworkAssignmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  // Filters
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [modelKeyFilter, setModelKeyFilter] = useState<'all' | 'has-key' | 'missing-key'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Create new assignment panel
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createGroupId, setCreateGroupId] = useState<string>(COURSES[0]?.id || 'ol-cambridge');
  const [createTitle, setCreateTitle] = useState('');
  const [createDueDate, setCreateDueDate] = useState('');
  const [createGradingSystem, setCreateGradingSystem] = useState<GradingSystem>('edexcel');
  const [createMaxMarks, setCreateMaxMarks] = useState<number>(20);
  const [createInstructions, setCreateInstructions] = useState('');
  const [createWorksheetBase64, setCreateWorksheetBase64] = useState<string | null>(null);
  const [createWorksheetName, setCreateWorksheetName] = useState('');
  const [createWorksheetUrl, setCreateWorksheetUrl] = useState('');
  const [createModelKeyBase64, setCreateModelKeyBase64] = useState<string | null>(null);
  const [createModelKeyName, setCreateModelKeyName] = useState('');
  const [createModelKeyText, setCreateModelKeyText] = useState('');
  const [createSendNotification, setCreateSendNotification] = useState(true);
  const [isCreating, setIsCreating] = useState(false);

  // Per-assignment Model Answer Key modal/drawer state
  const [keyEditorAssignment, setKeyEditorAssignment] = useState<HomeworkAssignmentRecord | null>(null);
  const [keyEditorTitle, setKeyEditorTitle] = useState('');
  const [keyEditorText, setKeyEditorText] = useState('');
  const [keyEditorFileBase64, setKeyEditorFileBase64] = useState<string | null>(null);
  const [keyEditorFileName, setKeyEditorFileName] = useState('');
  const [loadingKeyText, setLoadingKeyText] = useState(false);
  const [savingKey, setSavingKey] = useState(false);

  // Per-assignment Edit Details modal state
  const [editingAssignment, setEditingAssignment] = useState<HomeworkAssignmentRecord | null>(null);
  const [editCourseId, setEditCourseId] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editGradingSystem, setEditGradingSystem] = useState<GradingSystem>('edexcel');
  const [editMaxMarks, setEditMaxMarks] = useState<number>(20);
  const [editStatus, setEditStatus] = useState<'published' | 'draft'>('published');
  const [editInstructions, setEditInstructions] = useState('');
  const [editWorksheetBase64, setEditWorksheetBase64] = useState<string | null>(null);
  const [editWorksheetName, setEditWorksheetName] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Quick inline PDF upload per card
  const [uploadingKeyForId, setUploadingKeyForId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const showToast = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 5000);
  }, []);

  const loadAssignments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(apiUrl('/api/assignments'), {
        headers: educatorAuthHeaders(),
      });
      const parsed = await safeParseJson<{ success?: boolean; assignments?: HomeworkAssignmentRecord[] }>(res);
      if (parsed.ok && Array.isArray(parsed.data?.assignments)) {
        setAssignments(parsed.data.assignments);
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to load assignments.');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadAssignments();
  }, [loadAssignments]);

  const filteredAssignments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return assignments.filter((a) => {
      if (courseFilter !== 'all' && a.courseId !== courseFilter) return false;
      if (modelKeyFilter === 'has-key' && !a.hasCustomModelKey) return false;
      if (modelKeyFilter === 'missing-key' && a.hasCustomModelKey) return false;
      if (q) {
        const hay = `${a.title} ${a.courseTitle} ${a.instructions || ''} ${a.modelAnswerKeyTitle || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [assignments, courseFilter, modelKeyFilter, searchQuery]);

  const stats = useMemo(() => {
    const total = assignments.length;
    const withKey = assignments.filter((a) => a.hasCustomModelKey).length;
    const missingKey = total - withKey;
    const drafts = assignments.filter((a) => a.status === 'draft').length;
    return { total, withKey, missingKey, drafts };
  }, [assignments]);

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createTitle.trim() || !createGroupId) return;
    const courseObj = COURSES.find((c) => c.id === createGroupId);
    setIsCreating(true);
    try {
      const res = await fetch(apiUrl('/api/assignments'), {
        method: 'POST',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          courseId: createGroupId,
          courseTitle: courseObj?.name || createGroupId,
          title: createTitle.trim(),
          instructions: createInstructions.trim(),
          dueDate: createDueDate,
          gradingSystem: createGradingSystem,
          maxMarks: createMaxMarks,
          sendNotification: createSendNotification,
          modelKeyFileBase64: createModelKeyBase64,
          modelAnswerKeyTitle: createModelKeyName || createTitle.trim(),
          modelAnswerKeyText: createModelKeyText.trim(),
          worksheetFileBase64: createWorksheetBase64,
          worksheetFileName: createWorksheetName,
          worksheetUrl: createWorksheetUrl.trim(),
        }),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok || !parsed.data?.success) {
        throw new Error(parsed.error || parsed.data?.error || 'Could not create assignment.');
      }
      showToast('success', `Assignment "${parsed.data.assignment.title}" created for ${parsed.data.assignment.courseTitle}.`);
      setCreateTitle('');
      setCreateDueDate('');
      setCreateInstructions('');
      setCreateWorksheetBase64(null);
      setCreateWorksheetName('');
      setCreateWorksheetUrl('');
      setCreateModelKeyBase64(null);
      setCreateModelKeyName('');
      setCreateModelKeyText('');
      setShowCreateForm(false);
      await loadAssignments();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to create assignment.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleQuickUploadModelKey = async (assignment: HomeworkAssignmentRecord, file: File) => {
    if (file.size > 25 * 1024 * 1024) {
      showToast('error', 'Model Answer Key file exceeds the 25 MB limit.');
      return;
    }
    setUploadingKeyForId(assignment.id);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Read failed')));
        reader.onerror = () => reject(new Error('Could not read file'));
        reader.readAsDataURL(file);
      });
      const res = await fetch(apiUrl(`/api/assignments/${assignment.id}`), {
        method: 'PATCH',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          modelKeyFileBase64: base64,
          modelAnswerKeyTitle: file.name,
        }),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok || !parsed.data?.success) {
        throw new Error(parsed.error || parsed.data?.error || 'Could not upload model answer key.');
      }
      showToast('success', `Model Answer Key "${file.name}" saved for "${assignment.title}".`);
      await loadAssignments();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to upload model answer key.');
    } finally {
      setUploadingKeyForId(null);
    }
  };

  const openKeyEditor = async (assignment: HomeworkAssignmentRecord) => {
    setKeyEditorAssignment(assignment);
    setKeyEditorTitle(assignment.modelAnswerKeyTitle || assignment.title);
    setKeyEditorText('');
    setKeyEditorFileBase64(null);
    setKeyEditorFileName('');
    setLoadingKeyText(true);
    try {
      const res = await fetch(apiUrl(`/api/assignments/${assignment.id}/model-key`), {
        headers: educatorAuthHeaders(),
      });
      const parsed = await safeParseJson<any>(res);
      if (parsed.ok && parsed.data?.success) {
        setKeyEditorTitle(parsed.data.modelAnswerKeyTitle || assignment.title);
        setKeyEditorText(parsed.data.modelAnswerKeyText || '');
      }
    } catch {
      // keep empty
    } finally {
      setLoadingKeyText(false);
    }
  };

  const handleSaveKeyEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyEditorAssignment) return;
    setSavingKey(true);
    try {
      const payload: Record<string, any> = keyEditorFileBase64
        ? {
            modelKeyFileBase64: keyEditorFileBase64,
            modelAnswerKeyTitle: keyEditorFileName || keyEditorTitle.trim() || keyEditorAssignment.title,
          }
        : {
            modelAnswerKeyText: keyEditorText,
            modelAnswerKeyTitle: keyEditorTitle.trim() || keyEditorAssignment.title,
          };
      const res = await fetch(apiUrl(`/api/assignments/${keyEditorAssignment.id}`), {
        method: 'PATCH',
        headers: educatorAuthHeaders(),
        body: JSON.stringify(payload),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok || !parsed.data?.success) {
        throw new Error(parsed.error || parsed.data?.error || 'Could not save model answer key.');
      }
      showToast('success', `Model Answer Key updated for "${keyEditorAssignment.title}".`);
      setKeyEditorAssignment(null);
      await loadAssignments();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to save model answer key.');
    } finally {
      setSavingKey(false);
    }
  };

  const handleClearModelKey = async (assignment: HomeworkAssignmentRecord) => {
    setSavingKey(true);
    try {
      const res = await fetch(apiUrl(`/api/assignments/${assignment.id}`), {
        method: 'PATCH',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({ clearModelKey: true }),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok || !parsed.data?.success) {
        throw new Error(parsed.error || parsed.data?.error || 'Could not clear model answer key.');
      }
      showToast('info', `Removed custom Model Answer Key from "${assignment.title}".`);
      setKeyEditorAssignment(null);
      await loadAssignments();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to clear model answer key.');
    } finally {
      setSavingKey(false);
    }
  };

  const openEditDetails = (assignment: HomeworkAssignmentRecord) => {
    setEditingAssignment(assignment);
    setEditCourseId(assignment.courseId);
    setEditTitle(assignment.title);
    setEditDueDate(assignment.dueDate ? assignment.dueDate.slice(0, 16) : '');
    setEditGradingSystem(assignment.gradingSystem || 'edexcel');
    setEditMaxMarks(assignment.maxMarks ?? 20);
    setEditStatus(assignment.status === 'draft' ? 'draft' : 'published');
    setEditInstructions(assignment.instructions || '');
    setEditWorksheetBase64(null);
    setEditWorksheetName('');
  };

  const handleSaveEditDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAssignment) return;
    setSavingEdit(true);
    try {
      const courseObj = COURSES.find((c) => c.id === editCourseId);
      const res = await fetch(apiUrl(`/api/assignments/${editingAssignment.id}`), {
        method: 'PATCH',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          courseId: editCourseId,
          courseTitle: courseObj?.name || editCourseId,
          title: editTitle.trim(),
          dueDate: editDueDate,
          gradingSystem: editGradingSystem,
          maxMarks: editMaxMarks,
          status: editStatus,
          instructions: editInstructions.trim(),
          ...(editWorksheetBase64
            ? {
                worksheetFileBase64: editWorksheetBase64,
                worksheetFileName: editWorksheetName,
              }
            : {}),
        }),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok || !parsed.data?.success) {
        throw new Error(parsed.error || parsed.data?.error || 'Could not update assignment.');
      }
      showToast('success', `Updated "${parsed.data.assignment.title}".`);
      setEditingAssignment(null);
      await loadAssignments();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to update assignment.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteAssignment = async (id: string) => {
    try {
      const res = await fetch(apiUrl(`/api/assignments/${id}`), {
        method: 'DELETE',
        headers: educatorAuthHeaders(),
      });
      if (!res.ok) throw new Error('Delete failed');
      setConfirmDeleteId(null);
      showToast('info', 'Assignment deleted.');
      await loadAssignments();
    } catch (err: any) {
      showToast('error', err?.message || 'Could not delete assignment.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="bg-white border border-[#d3dfec] rounded-2xl p-6 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#eef4fa] text-[#163252] text-[11px] font-bold">
            <ClipboardList className="w-3.5 h-3.5" />
            <span>Educator Assignment Control Center</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#163252]">All Assignments &amp; Model Answers</h1>
          <p className="text-xs text-slate-500">
            Manage every homework assignment separately across all groups, and upload or edit a dedicated Model Answer Key for each one.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadAssignments()}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreateForm((prev) => !prev)}
            className="px-4 py-2 rounded-xl bg-[#163252] hover:bg-[#0f243d] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>{showCreateForm ? 'Close Form' : 'New Assignment'}</span>
          </button>
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : toast.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-blue-50 border-blue-200 text-blue-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
          <button type="button" onClick={() => setToast(null)} className="opacity-60 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">Total Assignments</div>
          <div className="text-2xl font-extrabold text-[#163252] mt-1">{stats.total}</div>
        </div>
        <div className="bg-white border border-emerald-200 rounded-xl p-4">
          <div className="text-[11px] font-bold text-emerald-700 uppercase tracking-wide">With Dedicated Model Key</div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1">{stats.withKey}</div>
        </div>
        <div className="bg-white border border-amber-200 rounded-xl p-4">
          <div className="text-[11px] font-bold text-amber-700 uppercase tracking-wide">Missing Model Key</div>
          <div className="text-2xl font-extrabold text-amber-700 mt-1">{stats.missingKey}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">Drafts</div>
          <div className="text-2xl font-extrabold text-slate-700 mt-1">{stats.drafts}</div>
        </div>
      </div>

      {/* Create Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateAssignment}
          className="bg-white border border-[#c5d6e8] rounded-2xl p-5 space-y-4 shadow-xs"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-[#163252]">Create &amp; Assign New Homework</h2>
              <p className="text-[11px] text-slate-500">
                Attach both the student question sheet and a dedicated Model Answer Key for automated marking.
              </p>
            </div>
            <button type="button" onClick={() => setShowCreateForm(false)} className="text-slate-400 hover:text-slate-700">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">Target Group / Course</label>
              <select
                value={createGroupId}
                onChange={(e) => setCreateGroupId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                required
              >
                {COURSES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">Homework Title</label>
              <input
                type="text"
                value={createTitle}
                onChange={(e) => setCreateTitle(e.target.value)}
                placeholder="e.g. Quadratic Equations — Sheet 3"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                required
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">Due Date &amp; Time</label>
              <input
                type="datetime-local"
                value={createDueDate}
                onChange={(e) => setCreateDueDate(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Scale</label>
                <select
                  value={createGradingSystem}
                  onChange={(e) => setCreateGradingSystem(e.target.value as GradingSystem)}
                  className="w-full px-2 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                >
                  <option value="edexcel">Edexcel</option>
                  <option value="ib">IB</option>
                  <option value="marks">Marks %</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Max Marks</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={createMaxMarks}
                  onChange={(e) => setCreateMaxMarks(Number(e.target.value) || 20)}
                  className="w-full px-2 py-2 rounded-lg border border-slate-200 text-xs"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">Instructions</label>
            <textarea
              rows={2}
              value={createInstructions}
              onChange={(e) => setCreateInstructions(e.target.value)}
              placeholder="Write clear steps, page numbers, or submission notes..."
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Student Worksheet */}
            <div className="bg-[#FAF9F5] rounded-xl border border-[#DCE5F0] p-3.5 space-y-2">
              <label className="text-[11px] font-bold text-[#13294B] block">
                Student Question Sheet PDF (Visible to Students)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="px-3 py-1.5 rounded-lg bg-[#1B365D] hover:bg-[#13294B] text-white text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1.5">
                  <UploadCloud className="w-3.5 h-3.5" />
                  <span>{createWorksheetName ? `Attached: ${createWorksheetName}` : 'Attach Student PDF'}</span>
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setCreateWorksheetName(file.name);
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') setCreateWorksheetBase64(reader.result);
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
                {createWorksheetName && (
                  <button
                    type="button"
                    onClick={() => {
                      setCreateWorksheetBase64(null);
                      setCreateWorksheetName('');
                    }}
                    className="text-[11px] text-rose-600 underline"
                  >
                    Clear
                  </button>
                )}
              </div>
              <input
                type="url"
                value={createWorksheetUrl}
                onChange={(e) => setCreateWorksheetUrl(e.target.value)}
                placeholder="Or paste direct PDF URL (optional)"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px]"
              />
            </div>

            {/* Dedicated Model Key */}
            <div className="bg-[#eef4fa]/80 rounded-xl border border-[#c5d6e8] p-3.5 space-y-2">
              <label className="text-[11px] font-bold text-[#163252] block">
                Dedicated Model Answer Key for this Assignment (Educator Only)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="px-3 py-1.5 rounded-lg bg-white border border-[#c5d6e8] hover:bg-[#eef4fa] text-[11px] font-semibold text-[#163252] cursor-pointer inline-flex items-center gap-1.5">
                  <FileKey2 className="w-3.5 h-3.5" />
                  <span>{createModelKeyName ? `Attached: ${createModelKeyName}` : 'Attach Model Key PDF / TXT'}</span>
                  <input
                    type="file"
                    accept=".pdf,.txt,.md"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setCreateModelKeyName(file.name);
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') setCreateModelKeyBase64(reader.result);
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
                {createModelKeyName && (
                  <button
                    type="button"
                    onClick={() => {
                      setCreateModelKeyBase64(null);
                      setCreateModelKeyName('');
                    }}
                    className="text-[11px] text-rose-600 underline"
                  >
                    Clear
                  </button>
                )}
              </div>
              <textarea
                rows={2}
                value={createModelKeyText}
                onChange={(e) => setCreateModelKeyText(e.target.value)}
                placeholder="Or paste Model Answer Key text directly (e.g. Q1: x = 4 [2 marks]...)"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={createSendNotification}
                onChange={(e) => setCreateSendNotification(e.target.checked)}
              />
              <span>Send website &amp; email notification to group</span>
            </label>
            <button
              type="submit"
              disabled={isCreating}
              className="px-5 py-2.5 rounded-xl bg-[#163252] hover:bg-[#0f243d] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isCreating ? 'Creating...' : 'Create & Assign Homework'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search assignments by title, group, or instructions..."
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 text-xs"
          />
        </div>

        <div className="flex items-center gap-2">
          <Filter className="w-3.5 h-3.5 text-slate-400" />
          <select
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
          >
            <option value="all">All Groups ({assignments.length})</option>
            {COURSES.map((c) => {
              const count = assignments.filter((a) => a.courseId === c.id).length;
              return (
                <option key={c.id} value={c.id}>
                  {c.name} ({count})
                </option>
              );
            })}
          </select>

          <select
            value={modelKeyFilter}
            onChange={(e) => setModelKeyFilter(e.target.value as 'all' | 'has-key' | 'missing-key')}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
          >
            <option value="all">All Model Key States</option>
            <option value="has-key">Has Dedicated Model Key</option>
            <option value="missing-key">Missing Model Key</option>
          </select>
        </div>
      </div>

      {/* Assignments List — each assignment shown separately */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading all assignments...</span>
        </div>
      ) : filteredAssignments.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-12 text-center space-y-2">
          <BookOpen className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-700">No assignments match your filter</p>
          <p className="text-xs text-slate-500">Try clearing the search/filter or click New Assignment above.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredAssignments.map((hw) => {
            const isUploadingThis = uploadingKeyForId === hw.id;
            return (
              <div
                key={hw.id}
                className="bg-white border border-[#d3dfec] rounded-2xl p-5 shadow-2xs space-y-3 hover:border-[#9fb8d4] transition"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-[#dce6f0] text-[#163252] border border-[#c5d6e8]">
                        {hw.courseTitle}
                      </span>
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                        {hw.gradingSystem}
                      </span>
                      {hw.status === 'draft' && (
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                          Draft
                        </span>
                      )}
                      {hw.hasCustomModelKey ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                          <FileCheck2 className="w-3 h-3" />
                          Model Key: {hw.modelAnswerKeyTitle || 'Attached'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                          <AlertCircle className="w-3 h-3" />
                          No Dedicated Model Key
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-bold text-slate-900">{hw.title}</h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {hw.dueDate && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                        <CalendarClock className="w-3 h-3" />
                        Due: {new Date(hw.dueDate).toLocaleString('en-GB')}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditDetails(hw)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Edit3 className="w-3 h-3" /> Edit
                    </button>
                    {confirmDeleteId === hw.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleDeleteAssignment(hw.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 rounded-lg border border-slate-200 text-[11px]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(hw.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        title="Delete assignment"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {hw.instructions && (
                  <p className="text-xs text-slate-600 whitespace-pre-wrap leading-relaxed bg-slate-50/70 rounded-xl p-3 border border-slate-100">
                    {hw.instructions}
                  </p>
                )}

                {/* Bottom Bar: Student Worksheet + Dedicated Model Answer Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    {hw.worksheetPdfUrl && sanitizeSafeHref(hw.worksheetPdfUrl) ? (
                      <>
                        <span className="text-[11px] font-semibold text-[#1B365D]">
                          Student PDF: {hw.worksheetPdfName || `${hw.title}.pdf`}
                          {hw.worksheetPdfSize ? ` (${hw.worksheetPdfSize})` : ''}
                        </span>
                        <a
                          href={
                            hw.worksheetPdfUrl.startsWith('/api/')
                              ? `${apiUrl(hw.worksheetPdfUrl)}?download=1`
                              : sanitizeSafeHref(hw.worksheetPdfUrl) || '#'
                          }
                          download={hw.worksheetPdfName || `${hw.title}.pdf`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1B365D] hover:bg-[#13294B] text-white text-[11px] font-semibold"
                        >
                          <Download className="w-3 h-3" /> Download PDF
                        </a>
                        <a
                          href={
                            hw.worksheetPdfUrl.startsWith('/api/')
                              ? apiUrl(hw.worksheetPdfUrl)
                              : sanitizeSafeHref(hw.worksheetPdfUrl) || '#'
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[#1B365D] text-[11px] font-semibold"
                        >
                          <Eye className="w-3 h-3" /> Open
                        </a>
                      </>
                    ) : (
                      <span className="text-[11px] text-slate-400">No student worksheet PDF attached</span>
                    )}
                  </div>

                  {/* Per-Assignment Model Answer Controls */}
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#eef4fa] hover:bg-[#dce6f0] border border-[#c5d6e8] text-[#163252] text-[11px] font-bold cursor-pointer transition">
                      {isUploadingThis ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <UploadCloud className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isUploadingThis
                          ? 'Extracting Model Key...'
                          : hw.hasCustomModelKey
                          ? 'Replace Model Key PDF'
                          : 'Upload Model Key PDF'}
                      </span>
                      <input
                        type="file"
                        accept=".pdf,.txt,.md"
                        className="hidden"
                        disabled={isUploadingThis}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) void handleQuickUploadModelKey(hw, f);
                        }}
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => void openKeyEditor(hw)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-bold transition"
                    >
                      <FileKey2 className="w-3.5 h-3.5" />
                      <span>{hw.hasCustomModelKey ? 'View / Edit Model Key' : 'Paste Model Key Text'}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Model Answer Key Editor Modal */}
      {keyEditorAssignment && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveKeyEditor}
            className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-[#163252]">
                  Model Answer Key — {keyEditorAssignment.title}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {keyEditorAssignment.courseTitle} · Submissions for this homework will be graded strictly against this key.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setKeyEditorAssignment(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">Model Key Title</label>
              <input
                type="text"
                value={keyEditorTitle}
                onChange={(e) => setKeyEditorTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
            </div>

            <div className="bg-[#eef4fa]/70 border border-[#c5d6e8] rounded-xl p-3 space-y-2">
              <div className="text-[11px] font-bold text-[#163252]">Option A: Upload a New Model Answer PDF / TXT</div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="px-3 py-1.5 rounded-lg bg-white border border-[#c5d6e8] hover:bg-slate-50 text-xs font-semibold text-[#163252] cursor-pointer inline-flex items-center gap-1.5">
                  <UploadCloud className="w-3.5 h-3.5" />
                  <span>{keyEditorFileName || 'Choose PDF / TXT File'}</span>
                  <input
                    type="file"
                    accept=".pdf,.txt,.md"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setKeyEditorFileName(f.name);
                      const r = new FileReader();
                      r.onload = () => {
                        if (typeof r.result === 'string') setKeyEditorFileBase64(r.result);
                      };
                      r.readAsDataURL(f);
                    }}
                  />
                </label>
                {keyEditorFileName && (
                  <button
                    type="button"
                    onClick={() => {
                      setKeyEditorFileBase64(null);
                      setKeyEditorFileName('');
                    }}
                    className="text-xs text-rose-600 underline"
                  >
                    Clear file
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">
                Option B: Model Answer Key Text (Extracted or Pasted)
              </label>
              {loadingKeyText ? (
                <div className="p-6 text-center text-xs text-slate-400">Loading stored model key...</div>
              ) : (
                <textarea
                  rows={8}
                  value={keyEditorText}
                  onChange={(e) => setKeyEditorText(e.target.value)}
                  disabled={Boolean(keyEditorFileBase64)}
                  placeholder="Paste or edit the model answer key questions & solutions here..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono disabled:bg-slate-50"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              {keyEditorAssignment.hasCustomModelKey ? (
                <button
                  type="button"
                  onClick={() => void handleClearModelKey(keyEditorAssignment)}
                  disabled={savingKey}
                  className="px-3 py-2 rounded-lg text-rose-700 hover:bg-rose-50 text-xs font-semibold"
                >
                  Remove Custom Key
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setKeyEditorAssignment(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingKey}
                  className="px-4 py-2 rounded-lg bg-[#163252] hover:bg-[#0f243d] text-white text-xs font-bold disabled:opacity-50"
                >
                  {savingKey ? 'Saving...' : 'Save Model Answer Key'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Edit Assignment Details Modal */}
      {editingAssignment && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditDetails}
            className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-[#163252]">Edit Assignment</h3>
              <button
                type="button"
                onClick={() => setEditingAssignment(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Group / Course</label>
                <select
                  value={editCourseId}
                  onChange={(e) => setEditCourseId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold bg-white"
                >
                  {COURSES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as 'published' | 'draft')}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold bg-white"
                >
                  <option value="published">Published (Visible to Students)</option>
                  <option value="draft">Draft (Hidden)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">Homework Title</label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Due Date</label>
                <input
                  type="datetime-local"
                  value={editDueDate}
                  onChange={(e) => setEditDueDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Grading Scale</label>
                <select
                  value={editGradingSystem}
                  onChange={(e) => setEditGradingSystem(e.target.value as GradingSystem)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold bg-white"
                >
                  <option value="edexcel">Edexcel (A*–U)</option>
                  <option value="ib">IB (Band 1–7)</option>
                  <option value="marks">Raw Marks (%)</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Max Marks</label>
                <input
                  type="number"
                  min={0}
                  value={editMaxMarks}
                  onChange={(e) => setEditMaxMarks(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">Instructions</label>
              <textarea
                rows={3}
                value={editInstructions}
                onChange={(e) => setEditInstructions(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">
                Replace Student Question Sheet PDF (Optional)
              </label>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
                <UploadCloud className="w-3.5 h-3.5" />
                <span>{editWorksheetName || 'Upload New Student PDF'}</span>
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setEditWorksheetName(f.name);
                    const r = new FileReader();
                    r.onload = () => {
                      if (typeof r.result === 'string') setEditWorksheetBase64(r.result);
                    };
                    r.readAsDataURL(f);
                  }}
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingAssignment(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-2 rounded-lg bg-[#163252] hover:bg-[#0f243d] text-white text-xs font-bold disabled:opacity-50"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
