import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileKey2,
  GraduationCap,
  Inbox,
  Loader2,
  Mail,
  Plus,
  PlusCircle,
  RefreshCw,
  Search,
  Send,
  Trash2,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import { COURSES } from '../educato/courses';
import { useAuth } from '../educato/AuthContext';
import { apiUrl, safeParseJson } from '../utils/apiBase';
import { educatorAuthHeaders } from '../utils/educatorApi';
import { recalculateReportTotals } from '../utils/gradingRules';
import { sanitizeSafeHref } from '../utils/portalAuth';
import type {
  CourseMajorFolder,
  GradingSystem,
  HomeworkAssignmentRecord,
  HomeworkGradingReport,
  QuestionGrading,
} from '../types';
import type { RenderedPageImage } from '../utils/pdfPageRenderer';
import { downloadStudentSubmissionPdf } from '../utils/submissionPdfDownload';

interface StoredSubmissionSummary {
  id: string;
  studentId: number;
  studentUsername: string;
  studentName: string;
  courseId: string;
  courseTitle: string;
  assignmentId?: string;
  assignment: string;
  submissionText: string;
  fileName?: string | null;
  fileMimeType?: string | null;
  fileBase64?: string | null;
  pageCount: number;
  status: 'pending' | 'graded';
  submittedAt: string;
  publishedAt?: string;
  reviewedBy?: string;
  teacherNote?: string;
  gradingSystem?: GradingSystem;
  pageImages?: RenderedPageImage[];
  draftStatus?: 'queued' | 'generating' | 'ready' | 'failed';
  draftError?: string | null;
  draftReport?: HomeworkGradingReport | null;
  publishedReport?: HomeworkGradingReport | null;
}

function submissionMatchesHomework(sub: StoredSubmissionSummary, hw: HomeworkAssignmentRecord): boolean {
  if (sub.assignmentId && sub.assignmentId === hw.id) return true;
  if (sub.courseId !== hw.courseId) return false;
  const sTitle = String(sub.assignment || '').trim().toLowerCase();
  const hTitle = String(hw.title || '').trim().toLowerCase();
  return Boolean(sTitle && hTitle && sTitle === hTitle);
}

export const TeacherAssignmentsPage: React.FC = () => {
  const { user } = useAuth();
  const isAssistant = Boolean(user?.isAssistant);

  const [assignments, setAssignments] = useState<HomeworkAssignmentRecord[]>([]);
  const [submissions, setSubmissions] = useState<StoredSubmissionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  // 3-Level Navigation: Classes -> Homework in Class -> Submissions & Correction
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [selectedHomeworkId, setSelectedHomeworkId] = useState<string | null>(null);
  const [classSearch, setClassSearch] = useState('');
  const [homeworkSearch, setHomeworkSearch] = useState('');

  // Create Homework Modal / Panel
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createGroupId, setCreateGroupId] = useState<string>(COURSES[0]?.id || 'ol-cambridge');
  const [createTopicId, setCreateTopicId] = useState<string>('');
  const [createFolders, setCreateFolders] = useState<CourseMajorFolder[]>([]);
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

  // Per-assignment Model Answer Key modal
  const [keyEditorAssignment, setKeyEditorAssignment] = useState<HomeworkAssignmentRecord | null>(null);
  const [keyEditorTitle, setKeyEditorTitle] = useState('');
  const [keyEditorText, setKeyEditorText] = useState('');
  const [keyEditorFileBase64, setKeyEditorFileBase64] = useState<string | null>(null);
  const [keyEditorFileName, setKeyEditorFileName] = useState('');
  const [loadingKeyText, setLoadingKeyText] = useState(false);
  const [savingKey, setSavingKey] = useState(false);

  // Per-assignment Edit Details modal
  const [editingAssignment, setEditingAssignment] = useState<HomeworkAssignmentRecord | null>(null);
  const [editCourseId, setEditCourseId] = useState('');
  const [editTopicId, setEditTopicId] = useState('');
  const [editFolders, setEditFolders] = useState<CourseMajorFolder[]>([]);
  const [courseFoldersMap, setCourseFoldersMap] = useState<Record<string, CourseMajorFolder[]>>({});
  const [editTitle, setEditTitle] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editGradingSystem, setEditGradingSystem] = useState<GradingSystem>('edexcel');
  const [editMaxMarks, setEditMaxMarks] = useState<number>(20);
  const [editStatus, setEditStatus] = useState<'published' | 'draft'>('published');
  const [editInstructions, setEditInstructions] = useState('');
  const [editWorksheetBase64, setEditWorksheetBase64] = useState<string | null>(null);
  const [editWorksheetName, setEditWorksheetName] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [uploadingKeyForId, setUploadingKeyForId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Level 3: Submissions & Correction Workspace State
  const [subFilter, setSubFilter] = useState<'all' | 'pending' | 'graded'>('all');
  const [selectedSubmissionId, setSelectedSubmissionId] = useState<string | null>(null);
  const [selectedSubmissionDetail, setSelectedSubmissionDetail] = useState<StoredSubmissionSummary | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [editableReport, setEditableReport] = useState<HomeworkGradingReport | null>(null);
  const [gradingSystem, setGradingSystem] = useState<GradingSystem>('edexcel');
  const [precisionMode, setPrecisionMode] = useState<'deep' | 'max'>('deep');
  const [teacherNoteInput, setTeacherNoteInput] = useState('');
  const [publishParentEmail, setPublishParentEmail] = useState('');
  const [isGeneratingDraft, setIsGeneratingDraft] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isPublishingReport, setIsPublishingReport] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const loadedSubIdRef = useRef<string | null>(null);

  const showToast = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 5500);
  }, []);

  const loadAllData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [assignRes, subRes] = await Promise.all([
          fetch(apiUrl('/api/assignments'), { headers: educatorAuthHeaders() }),
          fetch(apiUrl('/api/submissions?role=teacher'), { headers: educatorAuthHeaders() }),
        ]);
        const assignParsed = await safeParseJson<{ success?: boolean; assignments?: HomeworkAssignmentRecord[] }>(assignRes);
        const subParsed = await safeParseJson<{ success?: boolean; submissions?: StoredSubmissionSummary[] }>(subRes);
        if (assignParsed.ok && Array.isArray(assignParsed.data?.assignments)) {
          setAssignments(assignParsed.data.assignments);
        }
        if (subParsed.ok && Array.isArray(subParsed.data?.submissions)) {
          setSubmissions(subParsed.data.submissions);
        }
      } catch (err: any) {
        if (!silent) showToast('error', err?.message || 'Failed to load assignments and submissions.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void loadAllData();
  }, [loadAllData]);

  const fetchFoldersForCourse = useCallback(async (cid: string): Promise<CourseMajorFolder[]> => {
    if (!cid) return [];
    try {
      const res = await fetch(apiUrl(`/api/courses/${encodeURIComponent(cid)}/folders`), {
        headers: educatorAuthHeaders(),
      });
      const parsed = await safeParseJson<{ success?: boolean; folders?: CourseMajorFolder[] }>(res);
      if (parsed.ok && Array.isArray(parsed.data?.folders)) {
        setCourseFoldersMap((prev) => ({ ...prev, [cid]: parsed.data!.folders! }));
        return parsed.data.folders;
      }
    } catch {
      // ignore
    }
    return [];
  }, []);

  useEffect(() => {
    if (selectedCourseId) {
      void fetchFoldersForCourse(selectedCourseId);
    }
  }, [selectedCourseId, fetchFoldersForCourse]);

  useEffect(() => {
    if (!showCreateForm || !createGroupId) return;
    void fetchFoldersForCourse(createGroupId).then((folders) => {
      setCreateFolders(folders);
      const hwFolder = folders.find((f) => /homework/i.test(f.name));
      setCreateTopicId((prev) => (prev && folders.some((f) => f.id === prev) ? prev : hwFolder?.id || folders[0]?.id || ''));
    });
  }, [showCreateForm, createGroupId, fetchFoldersForCourse]);

  useEffect(() => {
    if (!editingAssignment || !editCourseId) return;
    void fetchFoldersForCourse(editCourseId).then((folders) => {
      setEditFolders(folders);
    });
  }, [editingAssignment, editCourseId, fetchFoldersForCourse]);

  const selectedCourse = useMemo(
    () => COURSES.find((c) => c.id === selectedCourseId) || null,
    [selectedCourseId]
  );

  const selectedHomework = useMemo(
    () => assignments.find((a) => a.id === selectedHomeworkId) || null,
    [assignments, selectedHomeworkId]
  );

  // Per-class summary stats for Level 1
  const classCards = useMemo(() => {
    const q = classSearch.trim().toLowerCase();
    return COURSES.filter((c) => {
      if (!q) return true;
      return `${c.name} ${c.code} ${c.board}`.toLowerCase().includes(q);
    }).map((course) => {
      const courseHws = assignments.filter((a) => a.courseId === course.id);
      const courseSubs = submissions.filter((s) => s.courseId === course.id);
      const pendingSubs = courseSubs.filter((s) => s.status === 'pending').length;
      const gradedSubs = courseSubs.filter((s) => s.status === 'graded').length;
      const missingKeyCount = courseHws.filter((a) => !a.hasCustomModelKey).length;
      return {
        course,
        homeworkCount: courseHws.length,
        pendingSubs,
        gradedSubs,
        totalSubs: courseSubs.length,
        missingKeyCount,
      };
    });
  }, [assignments, submissions, classSearch]);

  // Homeworks inside selected class (Level 2)
  const classHomeworks = useMemo(() => {
    if (!selectedCourseId) return [];
    const q = homeworkSearch.trim().toLowerCase();
    return assignments
      .filter((hw) => hw.courseId === selectedCourseId)
      .filter((hw) => {
        if (!q) return true;
        return `${hw.title} ${hw.instructions || ''} ${hw.modelAnswerKeyTitle || ''}`.toLowerCase().includes(q);
      })
      .map((hw) => {
        const hwSubs = submissions.filter((s) => submissionMatchesHomework(s, hw));
        return {
          hw,
          totalSubs: hwSubs.length,
          pendingSubs: hwSubs.filter((s) => s.status === 'pending').length,
          gradedSubs: hwSubs.filter((s) => s.status === 'graded').length,
        };
      });
  }, [assignments, submissions, selectedCourseId, homeworkSearch]);

  // Submissions for selected homework (Level 3)
  const homeworkSubmissions = useMemo(() => {
    if (!selectedHomework) return [];
    const matched = submissions.filter((s) => submissionMatchesHomework(s, selectedHomework));
    if (subFilter === 'pending') return matched.filter((s) => s.status === 'pending');
    if (subFilter === 'graded') return matched.filter((s) => s.status === 'graded');
    return matched;
  }, [submissions, selectedHomework, subFilter]);

  // Auto-select first submission when opening a homework
  useEffect(() => {
    if (!selectedHomework) {
      setSelectedSubmissionId(null);
      setSelectedSubmissionDetail(null);
      setEditableReport(null);
      loadedSubIdRef.current = null;
      return;
    }
    if (homeworkSubmissions.length > 0 && (!selectedSubmissionId || !homeworkSubmissions.some((s) => s.id === selectedSubmissionId))) {
      setSelectedSubmissionId(homeworkSubmissions[0].id);
    } else if (homeworkSubmissions.length === 0) {
      setSelectedSubmissionId(null);
      setSelectedSubmissionDetail(null);
      setEditableReport(null);
      loadedSubIdRef.current = null;
    }
  }, [selectedHomework, homeworkSubmissions, selectedSubmissionId]);

  const loadSubmissionDetail = useCallback(async (subId: string | null, silent = false) => {
    if (!subId) {
      loadedSubIdRef.current = null;
      setSelectedSubmissionDetail(null);
      setEditableReport(null);
      setTeacherNoteInput('');
      return;
    }
    if (!silent) setLoadingDetail(true);
    try {
      const res = await fetch(apiUrl(`/api/submissions/${subId}?role=teacher`), {
        headers: educatorAuthHeaders(),
      });
      const parsed = await safeParseJson<{ submission?: StoredSubmissionSummary }>(res);
      const sub = parsed.data?.submission || null;
      if (parsed.ok && sub) {
        setSelectedSubmissionDetail(sub);
        const switching = loadedSubIdRef.current !== sub.id;
        loadedSubIdRef.current = sub.id;
        const seedReport = sub.publishedReport || sub.draftReport || null;
        if (switching || seedReport) {
          setEditableReport((prev) =>
            !switching && prev && prev.questions?.length && !seedReport
              ? prev
              : silent && prev && prev.questions?.length
              ? prev
              : seedReport
              ? recalculateReportTotals(seedReport)
              : null
          );
        }
        if (!silent) {
          setTeacherNoteInput(sub.teacherNote || '');
          setGradingSystem((seedReport?.gradingSystem as GradingSystem) || sub.gradingSystem || 'edexcel');
        }
      }
    } catch {
      // ignore
    } finally {
      if (!silent) setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    void loadSubmissionDetail(selectedSubmissionId, false);
  }, [selectedSubmissionId, loadSubmissionDetail]);

  // Handlers for Assignment CRUD + Model Keys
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
          topicId: createTopicId || undefined,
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
      showToast('success', `Assigned "${parsed.data.assignment.title}" to ${parsed.data.assignment.courseTitle}.`);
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
      await loadAllData(true);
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
      await loadAllData(true);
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
      await loadAllData(true);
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
      await loadAllData(true);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to clear model answer key.');
    } finally {
      setSavingKey(false);
    }
  };

  const openEditDetails = (assignment: HomeworkAssignmentRecord) => {
    setEditingAssignment(assignment);
    setEditCourseId(assignment.courseId);
    setEditTopicId(assignment.topicId || '');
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
          topicId: editTopicId || '',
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
      await loadAllData(true);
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
      if (selectedHomeworkId === id) {
        setSelectedHomeworkId(null);
      }
      showToast('info', 'Assignment deleted.');
      await loadAllData(true);
    } catch (err: any) {
      showToast('error', err?.message || 'Could not delete assignment.');
    }
  };

  // Level 3: Grading Handlers
  const handleGenerateAIDraft = async () => {
    if (!selectedSubmissionDetail) return;
    setIsGeneratingDraft(true);
    try {
      const res = await fetch(apiUrl(`/api/submissions/${selectedSubmissionDetail.id}/draft-grade`), {
        method: 'POST',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          precisionMode,
          gradingSystem,
        }),
      });
      const parsed = await safeParseJson<any>(res);
      const data = parsed.data || {};
      if (!parsed.ok || !data?.success) {
        throw new Error(parsed.error || data?.error || `Server returned ${res.status}`);
      }

      let finalReport = data.report;
      if (!finalReport && (res.status === 202 || data.status === 'generating')) {
        showToast('info', 'Generating AI correction draft...');
        const deadline = Date.now() + 140_000;
        while (Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 2500));
          const pollRes = await fetch(apiUrl(`/api/submissions/${selectedSubmissionDetail.id}?role=teacher`), {
            headers: educatorAuthHeaders(),
          });
          const pollParsed = await safeParseJson<any>(pollRes);
          const polledSub = pollParsed.data?.submission;
          if (polledSub?.draftStatus === 'ready' && polledSub?.draftReport) {
            finalReport = polledSub.draftReport;
            break;
          }
          if (polledSub?.draftStatus === 'failed') {
            throw new Error(polledSub.draftError || 'AI correction draft failed.');
          }
        }
        if (!finalReport) {
          throw new Error('Draft is still generating — please refresh in a few seconds.');
        }
      }

      if (!finalReport) throw new Error('No correction draft returned.');
      setEditableReport(recalculateReportTotals(finalReport, gradingSystem));
      showToast('success', 'Correction draft ready! Review or adjust marks below before sending.');
      await loadAllData(true);
      await loadSubmissionDetail(selectedSubmissionDetail.id, true);
    } catch (err: any) {
      showToast('error', err?.message || 'Could not generate AI correction draft.');
    } finally {
      setIsGeneratingDraft(false);
    }
  };

  const handleDownloadStudentPdf = useCallback(async () => {
    if (!selectedSubmissionDetail) return;
    setIsDownloadingPdf(true);
    try {
      await downloadStudentSubmissionPdf({
        studentName: selectedSubmissionDetail.studentName,
        assignment: selectedSubmissionDetail.assignment,
        fileName: selectedSubmissionDetail.fileName,
        fileMimeType: selectedSubmissionDetail.fileMimeType,
        fileBase64: selectedSubmissionDetail.fileBase64,
        pageImages: selectedSubmissionDetail.pageImages,
      });
    } catch (err: any) {
      showToast('error', err?.message || 'Could not download student PDF.');
    } finally {
      setIsDownloadingPdf(false);
    }
  }, [selectedSubmissionDetail, showToast]);

  const handleCreateManualDraft = async () => {
    if (!selectedSubmissionDetail) return;
    setIsGeneratingDraft(true);
    try {
      const res = await fetch(apiUrl(`/api/submissions/${selectedSubmissionDetail.id}/manual-draft`), {
        method: 'POST',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({ gradingSystem }),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok || !parsed.data?.success || !parsed.data?.report) {
        throw new Error(parsed.error || parsed.data?.error || 'Could not open manual correction sheet.');
      }
      setEditableReport(recalculateReportTotals(parsed.data.report, gradingSystem));
      if (parsed.data.submission) {
        setSelectedSubmissionDetail((prev) => ({
          ...(prev || {}),
          ...parsed.data.submission,
          pageImages: prev?.pageImages || parsed.data.submission.pageImages,
        }));
      }
      showToast('info', 'Manual correction sheet ready.');
      await loadAllData(true);
      await loadSubmissionDetail(selectedSubmissionDetail.id, true);
    } catch (err: any) {
      showToast('error', err?.message || 'Could not open manual sheet.');
    } finally {
      setIsGeneratingDraft(false);
    }
  };

  const handleUpdateQuestion = (index: number, patch: Partial<QuestionGrading>) => {
    setEditableReport((prev) => {
      if (!prev) return prev;
      const nextQuestions = prev.questions.map((q, i) => (i === index ? { ...q, ...patch } : q));
      return recalculateReportTotals({ ...prev, questions: nextQuestions }, gradingSystem);
    });
  };

  const handleAddQuestion = () => {
    setEditableReport((prev) => {
      if (!prev) return prev;
      const nextNum = prev.questions.length + 1;
      const newQ: QuestionGrading = {
        questionNumber: nextNum,
        displayLabel: `Q${nextNum}`,
        topicExpression: '',
        paperRef: '',
        prompt: `Question ${nextNum}`,
        maxMarks: 2,
        earnedMarks: 0,
        markSchemeRef: '',
        status: 'incorrect',
        statusLabel: 'INCORRECT',
        studentWorkingFound: '',
        phase1Extraction: '',
        modelSolution: '',
        phase3Solution: '',
        errorAnalysis: '',
        phase2ErrorAnalysis: '',
        teacherFeedback: '',
      };
      return recalculateReportTotals({ ...prev, questions: [...prev.questions, newQ] }, gradingSystem);
    });
  };

  const handleRemoveQuestion = (index: number) => {
    setEditableReport((prev) => {
      if (!prev || prev.questions.length <= 1) return prev;
      const filtered = prev.questions
        .filter((_, i) => i !== index)
        .map((q, idx) => ({ ...q, questionNumber: idx + 1 }));
      return recalculateReportTotals({ ...prev, questions: filtered }, gradingSystem);
    });
  };

  const handlePublish = async (skipParentEmail = false) => {
    if (!selectedSubmissionDetail || !editableReport) return;
    setIsPublishingReport(true);
    try {
      const finalized = recalculateReportTotals(editableReport, gradingSystem);
      const res = await fetch(apiUrl(`/api/submissions/${selectedSubmissionDetail.id}/publish`), {
        method: 'POST',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          report: finalized,
          teacherNote: teacherNoteInput.trim(),
          gradingSystem,
          parentEmail: publishParentEmail.trim() || undefined,
          skipParentEmail,
        }),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok || !parsed.data?.success) {
        throw new Error(parsed.error || parsed.data?.error || 'Could not approve report.');
      }
      showToast('success', `Correction approved for ${selectedSubmissionDetail.studentName}!`);
      setPublishParentEmail('');
      await loadAllData(true);
      await loadSubmissionDetail(selectedSubmissionDetail.id, true);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to publish report.');
    } finally {
      setIsPublishingReport(false);
    }
  };

  const totalPendingAll = useMemo(
    () => submissions.filter((s) => s.status === 'pending').length,
    [submissions]
  );

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Top Header + Breadcrumb */}
      <div className="bg-white border border-[#d3dfec] rounded-2xl p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          {/* Breadcrumb */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setSelectedCourseId(null);
                setSelectedHomeworkId(null);
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition ${
                !selectedCourseId
                  ? 'bg-[#163252] text-white'
                  : 'bg-[#eef4fa] text-[#163252] hover:bg-[#dce6f0]'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>Assignments (Classes)</span>
            </button>

            {selectedCourse && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                <button
                  type="button"
                  onClick={() => setSelectedHomeworkId(null)}
                  className={`px-2.5 py-1 rounded-lg transition ${
                    !selectedHomeworkId
                      ? 'bg-[#163252] text-white'
                      : 'bg-[#eef4fa] text-[#163252] hover:bg-[#dce6f0]'
                  }`}
                >
                  {selectedCourse.name}
                </button>
              </>
            )}

            {selectedHomework && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                <span className="px-2.5 py-1 rounded-lg bg-[#163252] text-white">
                  {selectedHomework.title}
                </span>
              </>
            )}
          </div>

          <h1 className="text-xl font-bold text-[#163252]">
            {selectedHomework
              ? `${selectedHomework.title} — Submissions & Correction`
              : selectedCourse
              ? `${selectedCourse.name} — Assigned Homework`
              : 'Assignments Control Center'}
          </h1>
          <p className="text-xs text-slate-500">
            {selectedHomework
              ? 'Review student pages, run or edit the correction sheet, and approve marks.'
              : selectedCourse
              ? 'Select any homework below to upload its model answer or correct student submissions.'
              : `Choose a class to view its assigned homework and pending corrections (${totalPendingAll} pending across all classes · ${isAssistant ? 'Assistant View' : 'Educator View'}).`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(selectedCourseId || selectedHomeworkId) && (
            <button
              type="button"
              onClick={() => {
                if (selectedHomeworkId) setSelectedHomeworkId(null);
                else setSelectedCourseId(null);
              }}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadAllData()}
            disabled={loading}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          {!selectedHomeworkId && (
            <button
              type="button"
              onClick={() => {
                if (selectedCourseId) setCreateGroupId(selectedCourseId);
                setShowCreateForm((prev) => !prev);
              }}
              className="px-4 py-2 rounded-xl bg-[#163252] hover:bg-[#0f243d] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>{showCreateForm ? 'Close Form' : 'Assign New Homework'}</span>
            </button>
          )}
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
            {toast.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            <span>{toast.message}</span>
          </div>
          <button type="button" onClick={() => setToast(null)} className="opacity-60 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Create New Assignment Form */}
      {showCreateForm && !selectedHomeworkId && (
        <form
          onSubmit={handleCreateAssignment}
          className="bg-white border border-[#c5d6e8] rounded-2xl p-5 space-y-4 shadow-xs"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-[#163252]">Assign New Homework</h2>
              <p className="text-[11px] text-slate-500">
                Attach the student question sheet and a dedicated Model Answer Key for this homework.
              </p>
            </div>
            <button type="button" onClick={() => setShowCreateForm(false)} className="text-slate-400 hover:text-slate-700">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">Target Class / Group</label>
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
                placeholder="e.g. Algebra Sheet 2"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                required
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">Topic / Folder</label>
              <select
                value={createTopicId}
                onChange={(e) => setCreateTopicId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
              >
                <option value="">General (All Homeworks)</option>
                {createFolders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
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

            <div className="bg-[#eef4fa]/80 rounded-xl border border-[#c5d6e8] p-3.5 space-y-2">
              <label className="text-[11px] font-bold text-[#163252] block">
                Dedicated Model Answer Key for this Homework (Educator Only)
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
                placeholder="Or paste Model Answer Key text directly..."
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
              <span>Send website &amp; email notification to class</span>
            </label>
            <button
              type="submit"
              disabled={isCreating}
              className="px-5 py-2.5 rounded-xl bg-[#163252] hover:bg-[#0f243d] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isCreating ? 'Assigning...' : 'Assign Homework'}</span>
            </button>
          </div>
        </form>
      )}

      {/* LEVEL 1: CLASSES OVERVIEW */}
      {!selectedCourseId && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex items-center gap-3">
            <Search className="w-4 h-4 text-slate-400 ml-1" />
            <input
              type="text"
              value={classSearch}
              onChange={(e) => setClassSearch(e.target.value)}
              placeholder="Search classes (e.g. Year 7, OL Cambridge, Edexcel)..."
              className="flex-1 text-xs outline-none bg-transparent"
            />
          </div>

          {loading ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading classes and assignments...</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {classCards.map(({ course, homeworkCount, pendingSubs, gradedSubs, totalSubs, missingKeyCount }) => (
                <button
                  key={course.id}
                  type="button"
                  onClick={() => {
                    setSelectedCourseId(course.id);
                    setSelectedHomeworkId(null);
                  }}
                  className="text-left bg-white border border-[#d3dfec] hover:border-[#163252] rounded-2xl p-5 shadow-2xs hover:shadow-md transition group flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className="inline-flex items-center justify-center w-10 h-10 rounded-xl text-white font-bold text-sm shadow-xs"
                        style={{ backgroundColor: course.color || '#163252' }}
                      >
                        {course.icon}
                      </span>
                      {pendingSubs > 0 ? (
                        <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-bold">
                          {pendingSubs} Pending Review
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                          All Caught Up
                        </span>
                      )}
                    </div>

                    <div>
                      <h2 className="text-base font-bold text-[#163252] group-hover:underline">{course.name}</h2>
                      <p className="text-[11px] text-slate-500">{course.board} · {course.code}</p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-3 text-slate-600 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        <BookOpen className="w-3.5 h-3.5 text-[#163252]" />
                        {homeworkCount} HW
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-slate-400" />
                        {gradedSubs}/{totalSubs} Graded
                      </span>
                    </div>
                    <span className="text-[#163252] font-bold inline-flex items-center gap-0.5 text-[11px]">
                      Open <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>

                  {missingKeyCount > 0 && (
                    <div className="text-[10px] font-semibold text-amber-700 bg-amber-50/80 border border-amber-200/70 rounded-lg px-2.5 py-1">
                      {missingKeyCount} homework missing dedicated Model Key
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* LEVEL 2: HOMEWORK LIST INSIDE SELECTED CLASS */}
      {selectedCourseId && !selectedHomeworkId && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex items-center gap-3">
            <Search className="w-4 h-4 text-slate-400 ml-1" />
            <input
              type="text"
              value={homeworkSearch}
              onChange={(e) => setHomeworkSearch(e.target.value)}
              placeholder={`Search homework in ${selectedCourse?.name || 'this class'}...`}
              className="flex-1 text-xs outline-none bg-transparent"
            />
          </div>

          {classHomeworks.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-12 text-center space-y-3">
              <BookOpen className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700">No homework assigned to {selectedCourse?.name} yet</p>
              <button
                type="button"
                onClick={() => {
                  setCreateGroupId(selectedCourseId);
                  setShowCreateForm(true);
                }}
                className="px-4 py-2 rounded-xl bg-[#163252] text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <PlusCircle className="w-3.5 h-3.5" /> Assign First Homework
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {classHomeworks.map(({ hw, totalSubs, pendingSubs, gradedSubs }) => {
                const isUploadingThis = uploadingKeyForId === hw.id;
                return (
                  <div
                    key={hw.id}
                    className="bg-white border border-[#d3dfec] rounded-2xl p-5 shadow-2xs space-y-3 hover:border-[#9fb8d4] transition"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {hw.topicId && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#eef4fa] text-[#163252] border border-[#c5d6e8]">
                              Folder: {(courseFoldersMap[hw.courseId] || []).find((f) => f.id === hw.topicId)?.name || hw.topicId}
                            </span>
                          )}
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
                          {pendingSubs > 0 ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                              <Clock className="w-3 h-3" />
                              {pendingSubs} Pending to Correct
                            </span>
                          ) : (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                              {gradedSubs}/{totalSubs} Graded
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
                          onClick={() => {
                            setSubFilter('all');
                            setSelectedHomeworkId(hw.id);
                          }}
                          className="px-3.5 py-2 rounded-xl bg-[#163252] hover:bg-[#0f243d] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          <span>
                            {pendingSubs > 0
                              ? `Open & Correct (${pendingSubs} Pending)`
                              : `View Submissions (${totalSubs})`}
                          </span>
                        </button>
                      </div>
                    </div>

                    {hw.instructions && (
                      <p className="text-xs text-slate-600 whitespace-pre-wrap leading-relaxed bg-slate-50/70 rounded-xl p-3 border border-slate-100">
                        {hw.instructions}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                      <div className="flex flex-wrap items-center gap-2">
                        {hw.worksheetPdfUrl && sanitizeSafeHref(hw.worksheetPdfUrl) ? (
                          <>
                            <span className="text-[11px] font-semibold text-[#1B365D]">
                              Student PDF: {hw.worksheetPdfName || `${hw.title}.pdf`}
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
                              <Download className="w-3 h-3" /> Download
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

                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#eef4fa] hover:bg-[#dce6f0] border border-[#c5d6e8] text-[#163252] text-[11px] font-bold cursor-pointer">
                          {isUploadingThis ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UploadCloud className="w-3.5 h-3.5" />}
                          <span>
                            {isUploadingThis
                              ? 'Extracting...'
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
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-bold"
                        >
                          <FileKey2 className="w-3.5 h-3.5" />
                          <span>{hw.hasCustomModelKey ? 'View / Edit Key' : 'Paste Key'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditDetails(hw)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold"
                        >
                          <Edit3 className="w-3 h-3" /> Edit
                        </button>
                        {confirmDeleteId === hw.id ? (
                          <span className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDeleteAssignment(hw.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1.5 rounded-lg border border-slate-200 text-[11px]"
                            >
                              Cancel
                            </button>
                          </span>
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
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* LEVEL 3: SUBMISSIONS & CORRECTION STUDIO FOR SELECTED HOMEWORK */}
      {selectedHomework && (
        <div className="space-y-4">
          {/* Homework Model Key Quick Banner */}
          <div className="bg-white border border-[#d3dfec] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {selectedHomework.hasCustomModelKey ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                  <FileCheck2 className="w-3.5 h-3.5" />
                  Grading against Dedicated Model Key: {selectedHomework.modelAnswerKeyTitle || selectedHomework.title}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                  <AlertCircle className="w-3.5 h-3.5" />
                  No Dedicated Model Key attached to this homework yet
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#eef4fa] hover:bg-[#dce6f0] border border-[#c5d6e8] text-[#163252] text-[11px] font-bold cursor-pointer">
                <UploadCloud className="w-3.5 h-3.5" />
                <span>{selectedHomework.hasCustomModelKey ? 'Replace Model Key PDF' : 'Upload Model Key PDF'}</span>
                <input
                  type="file"
                  accept=".pdf,.txt,.md"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void handleQuickUploadModelKey(selectedHomework, f);
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => void openKeyEditor(selectedHomework)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-bold"
              >
                <FileKey2 className="w-3.5 h-3.5" />
                <span>View / Edit Model Key</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Column: Student Submissions List */}
            <div className="lg:col-span-4 bg-white border border-[#d3dfec] rounded-2xl p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#163252]">
                  Student Submissions ({homeworkSubmissions.length})
                </h2>
                <div className="flex gap-1">
                  {(['all', 'pending', 'graded'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setSubFilter(f)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold capitalize ${
                        subFilter === f ? 'bg-[#163252] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {homeworkSubmissions.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl space-y-1">
                  <Inbox className="w-7 h-7 mx-auto text-slate-300" />
                  <p className="font-semibold text-slate-600">No submissions yet</p>
                  <p>Students in {selectedCourse?.name} will appear here once they submit.</p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[680px] overflow-y-auto pr-1">
                  {homeworkSubmissions.map((sub) => {
                    const active = selectedSubmissionId === sub.id;
                    const report = sub.publishedReport || sub.draftReport;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => setSelectedSubmissionId(sub.id)}
                        className={`w-full text-left p-3 rounded-xl border transition space-y-1 ${
                          active
                            ? 'bg-[#eef4fa] border-[#163252] shadow-2xs'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-xs text-slate-900 truncate">{sub.studentName}</span>
                          {sub.status === 'graded' ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                              Graded{report ? ` · ${report.earnedMarks}/${report.totalMarks}` : ''}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                              Pending
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-slate-500">
                          <span>{new Date(sub.submittedAt).toLocaleString('en-GB')}</span>
                          <span>{sub.pageCount || 0} page(s)</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Column: Correction Workspace */}
            <div className="lg:col-span-8 space-y-4">
              {!selectedSubmissionDetail ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-xs text-slate-400">
                  {loadingDetail ? 'Loading submission...' : 'Select a student submission on the left to review and grade.'}
                </div>
              ) : (
                <>
                  {/* Student Header + Correction Actions */}
                  <div className="bg-white border border-[#d3dfec] rounded-2xl p-5 space-y-4 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                      <div>
                        <h3 className="text-base font-bold text-slate-900">
                          {selectedSubmissionDetail.studentName} — {selectedSubmissionDetail.assignment}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {selectedSubmissionDetail.courseTitle} · Submitted{' '}
                          {new Date(selectedSubmissionDetail.submittedAt).toLocaleString('en-GB')}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={gradingSystem}
                          onChange={(e) => {
                            const nextSys = e.target.value as GradingSystem;
                            setGradingSystem(nextSys);
                            setEditableReport((prev) => (prev ? recalculateReportTotals(prev, nextSys) : prev));
                          }}
                          className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 bg-white"
                        >
                          <option value="edexcel">Edexcel (A*–U)</option>
                          <option value="ib">IB (Band 1–7)</option>
                          <option value="marks">Raw Marks (%)</option>
                        </select>
                        <select
                          value={precisionMode}
                          onChange={(e) => setPrecisionMode(e.target.value as 'deep' | 'max')}
                          className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs text-slate-700 bg-white"
                        >
                          <option value="deep">Standard Review</option>
                          <option value="max">Detailed Handwriting</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => void handleGenerateAIDraft()}
                          disabled={isGeneratingDraft}
                          className="px-4 py-2 rounded-lg bg-[#163252] hover:bg-[#0f243d] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          {isGeneratingDraft ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <GraduationCap className="w-3.5 h-3.5" />}
                          <span>{editableReport ? 'Re-Run AI Correction' : 'Prepare AI Correction'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCreateManualDraft()}
                          disabled={isGeneratingDraft}
                          className="px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold disabled:opacity-50"
                        >
                          Manual Sheet
                        </button>
                        {(Boolean(selectedSubmissionDetail.fileBase64) ||
                          (selectedSubmissionDetail.pageImages && selectedSubmissionDetail.pageImages.length > 0)) && (
                          <button
                            type="button"
                            onClick={() => void handleDownloadStudentPdf()}
                            disabled={isDownloadingPdf}
                            title="Download student's submitted pages as a PDF for external correction"
                            className="px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                          >
                            {isDownloadingPdf ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Download className="w-3.5 h-3.5" />
                            )}
                            <span>Download PDF</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {selectedSubmissionDetail.submissionText && (
                      <div>
                        <span className="text-[11px] font-bold text-slate-600 block mb-1">Student Typed Notes:</span>
                        <pre className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs font-mono whitespace-pre-wrap text-slate-800">
                          {selectedSubmissionDetail.submissionText}
                        </pre>
                      </div>
                    )}

                    {selectedSubmissionDetail.pageImages && selectedSubmissionDetail.pageImages.length > 0 && (
                      <div>
                        <span className="text-[11px] font-bold text-slate-600 block mb-1.5">
                          Student Uploaded Pages (click to enlarge):
                        </span>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          {selectedSubmissionDetail.pageImages.map((pg) => (
                            <div key={pg.pageNumber} className="border border-slate-200 rounded-xl p-1.5 bg-slate-50">
                              <img
                                src={pg.dataUrl}
                                alt={`Page ${pg.pageNumber}`}
                                onClick={() => setLightboxImage(pg.dataUrl)}
                                className="w-full h-32 object-cover rounded-lg cursor-zoom-in"
                              />
                              <p className="text-[10px] font-semibold text-center text-slate-600 mt-1">
                                Page {pg.pageNumber}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Question-by-Question Editable Correction Sheet */}
                  {editableReport ? (
                    <div className="bg-white border border-[#d3dfec] rounded-2xl p-5 space-y-4 shadow-xs">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                        <div>
                          <h4 className="text-sm font-bold text-[#163252]">Correction Sheet</h4>
                          <p className="text-xs text-slate-500">
                            Score: <strong className="text-[#163252]">{editableReport.earnedMarks} / {editableReport.totalMarks}</strong> ({editableReport.percentage}%) · Grade: <strong>{editableReport.grade}</strong>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleAddQuestion}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add Question
                        </button>
                      </div>

                      <div className="space-y-3">
                        {editableReport.questions.map((q, idx) => (
                          <div key={`${q.questionNumber}-${idx}`} className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <input
                                type="text"
                                value={q.displayLabel || `Q${q.questionNumber}`}
                                onChange={(e) => handleUpdateQuestion(idx, { displayLabel: e.target.value })}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-bold text-[#163252] w-28"
                              />
                              <div className="flex items-center gap-2">
                                <label className="text-[11px] font-semibold text-slate-600">
                                  Earned:
                                  <input
                                    type="number"
                                    min={0}
                                    max={q.maxMarks}
                                    step={0.5}
                                    value={q.earnedMarks}
                                    onChange={(e) =>
                                      handleUpdateQuestion(idx, {
                                        earnedMarks: Math.max(0, Math.min(q.maxMarks, Number(e.target.value) || 0)),
                                      })
                                    }
                                    className="ml-1.5 w-16 px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-bold"
                                  />
                                </label>
                                <label className="text-[11px] font-semibold text-slate-600">
                                  / Max:
                                  <input
                                    type="number"
                                    min={0.5}
                                    step={0.5}
                                    value={q.maxMarks}
                                    onChange={(e) =>
                                      handleUpdateQuestion(idx, {
                                        maxMarks: Math.max(0.5, Number(e.target.value) || 1),
                                      })
                                    }
                                    className="ml-1.5 w-16 px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-bold"
                                  />
                                </label>
                                {editableReport.questions.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveQuestion(idx)}
                                    className="p-1 text-slate-400 hover:text-rose-600"
                                    title="Remove question"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                              <div>
                                <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                                  Student Working
                                </label>
                                <textarea
                                  rows={2}
                                  value={q.phase1Extraction || q.studentWorkingFound || ''}
                                  onChange={(e) =>
                                    handleUpdateQuestion(idx, {
                                      phase1Extraction: e.target.value,
                                      studentWorkingFound: e.target.value,
                                    })
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                                />
                              </div>
                              <div>
                                <label className="text-[10px] font-bold uppercase text-[#163252] block mb-1">
                                  Feedback / Mistake Notes
                                </label>
                                <textarea
                                  rows={2}
                                  value={q.phase2ErrorAnalysis || q.errorAnalysis || q.teacherFeedback || ''}
                                  onChange={(e) =>
                                    handleUpdateQuestion(idx, {
                                      phase2ErrorAnalysis: e.target.value,
                                      errorAnalysis: e.target.value,
                                      teacherFeedback: e.target.value,
                                    })
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                                />
                              </div>
                              <div>
                                <label className="text-[10px] font-bold uppercase text-emerald-700 block mb-1">
                                  Model Solution
                                </label>
                                <textarea
                                  rows={2}
                                  value={q.phase3Solution || q.modelSolution || ''}
                                  onChange={(e) =>
                                    handleUpdateQuestion(idx, {
                                      phase3Solution: e.target.value,
                                      modelSolution: e.target.value,
                                    })
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                        <div>
                          <label className="text-[11px] font-bold text-slate-700 block mb-1">
                            Teacher Note for Student &amp; Parent
                          </label>
                          <textarea
                            rows={2}
                            value={teacherNoteInput}
                            onChange={(e) => setTeacherNoteInput(e.target.value)}
                            placeholder="Write an encouraging summary or next steps..."
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-slate-700 block mb-1">
                            Optional Parent Email Override
                          </label>
                          <input
                            type="email"
                            value={publishParentEmail}
                            onChange={(e) => setPublishParentEmail(e.target.value)}
                            placeholder="Leave blank to use student's registered parent email"
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap justify-end gap-2 pt-2">
                        <button
                          type="button"
                          disabled={isPublishingReport}
                          onClick={() => void handlePublish(true)}
                          className="px-4 py-2.5 rounded-xl border border-[#163252] text-[#163252] hover:bg-[#eef4fa] text-xs font-bold disabled:opacity-50"
                        >
                          Approve Without Email
                        </button>
                        <button
                          type="button"
                          disabled={isPublishingReport}
                          onClick={() => void handlePublish(false)}
                          className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Mail className="w-3.5 h-3.5" />
                          <span>{isPublishingReport ? 'Approving...' : 'Approve & Send to Student & Parent'}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-8 text-center space-y-2">
                      <p className="text-sm font-bold text-slate-700">No correction sheet loaded yet</p>
                      <p className="text-xs text-slate-500">
                        Click <strong>Prepare AI Correction</strong> or <strong>Manual Sheet</strong> above to start grading.
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Lightbox for Enlarged Student Page */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh] overflow-auto bg-white rounded-2xl p-2">
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              className="absolute top-3 right-3 p-1.5 rounded-full bg-slate-900/70 text-white hover:bg-slate-900"
            >
              <X className="w-4 h-4" />
            </button>
            <img src={lightboxImage} alt="Enlarged student page" className="max-w-full h-auto rounded-xl" />
          </div>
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
                <p className="text-[11px] text-slate-500">{keyEditorAssignment.courseTitle}</p>
              </div>
              <button type="button" onClick={() => setKeyEditorAssignment(null)} className="text-slate-400 hover:text-slate-700">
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
              <div className="text-[11px] font-bold text-[#163252]">Upload a New Model Answer PDF / TXT</div>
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
                Model Answer Key Text (Extracted or Pasted)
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
              <button type="button" onClick={() => setEditingAssignment(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Class / Group</label>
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
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Topic / Folder</label>
                <select
                  value={editTopicId}
                  onChange={(e) => setEditTopicId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold bg-white"
                >
                  <option value="">General (All Homeworks)</option>
                  {editFolders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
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
