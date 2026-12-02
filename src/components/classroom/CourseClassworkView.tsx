import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Folder,
  FolderPlus,
  HelpCircle,
  Link2,
  Lock,
  Pencil,
  Plus,
  Send,
  Trash2,
  Video,
} from 'lucide-react';
import { apiUrl, safeParseJson } from '../../utils/apiBase';
import { educatorAuthHeaders } from '../../utils/educatorApi';
import {
  CreateClassworkModal,
  type CreateClassworkMode,
} from './CreateClassworkModal';
import { ReviewWorkModal } from './ReviewWorkModal';
import { InlineStudentExamUploader } from '../InlineStudentExamUploader';
import type {
  ClassroomClassworkItem,
  ClassroomOverviewPayload,
  CourseMajorFolder,
} from '../../types';

interface CourseClassworkViewProps {
  courseId: string;
  courseTitle: string;
  isTeacher: boolean;
  isParent: boolean;
  studentPreviewMode: boolean;
  overview: ClassroomOverviewPayload | null;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onOpenStudentHomework?: (assignmentId: string) => void;
  onOpenStudentQuiz?: (quizId: string) => void;
  onOpenFullAiGrader?: (submissionId?: string | null) => void;
}

const KIND_META: Record<
  ClassroomClassworkItem['kind'],
  { label: string; badgeCls: string; iconBg: string }
> = {
  homework: {
    label: 'Homework',
    badgeCls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    iconBg: 'bg-[#163252] text-white',
  },
  quiz: {
    label: 'Quiz',
    badgeCls: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    iconBg: 'bg-indigo-700 text-white',
  },
  monthly_exam: {
    label: 'Monthly Exam',
    badgeCls: 'bg-amber-50 text-amber-900 border-amber-200',
    iconBg: 'bg-amber-600 text-white',
  },
  material: {
    label: 'Material',
    badgeCls: 'bg-sky-50 text-sky-800 border-sky-200',
    iconBg: 'bg-sky-700 text-white',
  },
  video: {
    label: 'Video',
    badgeCls: 'bg-rose-50 text-rose-800 border-rose-200',
    iconBg: 'bg-rose-700 text-white',
  },
};

function renderKindIcon(kind: ClassroomClassworkItem['kind']) {
  if (kind === 'homework') return <ClipboardList className="w-4 h-4" />;
  if (kind === 'quiz') return <HelpCircle className="w-4 h-4" />;
  if (kind === 'monthly_exam') return <CalendarClock className="w-4 h-4" />;
  if (kind === 'video') return <Video className="w-4 h-4" />;
  return <BookOpen className="w-4 h-4" />;
}

export const CourseClassworkView: React.FC<CourseClassworkViewProps> = ({
  courseId,
  courseTitle,
  isTeacher,
  isParent,
  studentPreviewMode,
  overview,
  loading,
  onRefresh,
  onOpenStudentHomework,
  onOpenStudentQuiz,
  onOpenFullAiGrader,
}) => {
  const showTeacherControls = isTeacher && !studentPreviewMode;

  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const createMenuRef = useRef<HTMLDivElement | null>(null);
  const [createModalState, setCreateModalState] = useState<{
    open: boolean;
    mode: CreateClassworkMode;
    defaultTopicId?: string;
    editingItem?: ClassroomClassworkItem | null;
  }>({ open: false, mode: 'homework' });

  const [reviewItemId, setReviewItemId] = useState<string | null>(null);
  const [selectedTopicFilter, setSelectedTopicFilter] = useState<string>('all');
  const [showAllTemplateFolders, setShowAllTemplateFolders] = useState<boolean>(false);
  const [expandedItemIds, setExpandedItemIds] = useState<Record<string, boolean>>({});
  const [renamingTopicId, setRenamingTopicId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!createMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (createMenuRef.current && !createMenuRef.current.contains(e.target as Node)) {
        setCreateMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCreateMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [createMenuOpen]);

  const topics = overview?.topics || [];
  const allItems = overview?.items || [];

  const visibleItems = useMemo(() => {
    return allItems.filter((item) => {
      if (!showTeacherControls) {
        if (item.status === 'draft' || item.hiddenForStudents) return false;
      }
      return true;
    });
  }, [allItems, showTeacherControls]);

  const itemsByTopic = useMemo(() => {
    const map = new Map<string, ClassroomClassworkItem[]>();
    const uncategorized: ClassroomClassworkItem[] = [];
    const topicIdSet = new Set(topics.map((t) => t.id));
    for (const item of visibleItems) {
      if (item.topicId && topicIdSet.has(item.topicId)) {
        const list = map.get(item.topicId) || [];
        list.push(item);
        map.set(item.topicId, list);
      } else {
        uncategorized.push(item);
      }
    }
    return { map, uncategorized };
  }, [visibleItems, topics]);

  // Keep the default view Google-Classroom-clean: show visible folders, custom folders, or folders containing items;
  // hide untouched empty hidden template folders behind a 1-click toggle.
  const displayedTopics = useMemo(() => {
    return topics.filter((t) => {
      if (!showTeacherControls) return !t.hiddenForStudents;
      if (showAllTemplateFolders) return true;
      const hasItems = (itemsByTopic.map.get(t.id)?.length || 0) > 0;
      const isCustom = !/^mf-\d+$/.test(t.id);
      return hasItems || !t.hiddenForStudents || isCustom;
    });
  }, [topics, showTeacherControls, showAllTemplateFolders, itemsByTopic]);

  const hiddenEmptyTemplateCount = Math.max(0, topics.length - displayedTopics.length);

  const reviewItem = useMemo(
    () => (reviewItemId ? allItems.find((i) => i.id === reviewItemId) || null : null),
    [reviewItemId, allItems]
  );

  const flashNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((curr) => (curr?.text === text ? null : curr));
    }, 5500);
  };

  const toggleExpanded = (id: string) => {
    setExpandedItemIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handlePublishDraftNow = async (item: ClassroomClassworkItem) => {
    try {
      const endpoint = item.kind === 'quiz' ? `/api/quizzes/${item.id}` : `/api/assignments/${item.id}`;
      const res = await fetch(apiUrl(endpoint), {
        method: 'PATCH',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({ status: 'published' }),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok) throw new Error(parsed.error || 'Could not assign draft.');
      flashNotice('ok', `Assigned "${item.title}" to students & sent notification.`);
      await onRefresh();
    } catch (err: any) {
      flashNotice('err', err?.message || 'Failed to publish draft.');
    }
  };

  const handleDeleteItem = async (item: ClassroomClassworkItem) => {
    if (!window.confirm(`Delete "${item.title}"?`)) return;
    try {
      let url = '';
      if (item.kind === 'homework') url = `/api/assignments/${item.id}`;
      else if (item.kind === 'quiz') url = `/api/quizzes/${item.id}`;
      else if (item.kind === 'material') url = `/api/courses/${courseId}/materials/${encodeURIComponent(item.id)}`;
      else if (item.kind === 'video') url = `/api/courses/${courseId}/videos/${encodeURIComponent(item.id)}`;
      else if (item.kind === 'monthly_exam') url = `/api/monthly-exams/${item.id}`;
      if (!url) return;
      const res = await fetch(apiUrl(url), {
        method: 'DELETE',
        headers: educatorAuthHeaders(),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok) throw new Error(parsed.error || 'Could not delete item.');
      flashNotice('ok', `Removed "${item.title}".`);
      await onRefresh();
    } catch (err: any) {
      flashNotice('err', err?.message || 'Failed to delete item.');
    }
  };

  const handleToggleTopicVisibility = async (topic: CourseMajorFolder) => {
    try {
      const res = await fetch(apiUrl(`/api/courses/${courseId}/folders`), {
        method: 'PUT',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          majorFolderId: topic.id,
          hiddenForStudents: !topic.hiddenForStudents,
        }),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok) throw new Error(parsed.error || 'Failed to update folder visibility.');
      flashNotice(
        'ok',
        `"${topic.name}" is now ${topic.hiddenForStudents ? 'visible to students' : 'hidden from students'}.`
      );
      await onRefresh();
    } catch (err: any) {
      flashNotice('err', err?.message || 'Failed to toggle visibility.');
    }
  };

  const handleRenameTopic = async (topicId: string) => {
    const clean = renameDraft.trim();
    if (!clean) return;
    try {
      const res = await fetch(apiUrl(`/api/courses/${courseId}/folders`), {
        method: 'PUT',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({ majorFolderId: topicId, name: clean }),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok) throw new Error(parsed.error || 'Failed to rename folder.');
      setRenamingTopicId(null);
      setRenameDraft('');
      flashNotice('ok', `Renamed folder to "${clean}".`);
      await onRefresh();
    } catch (err: any) {
      flashNotice('err', err?.message || 'Could not rename folder.');
    }
  };

  const handleReorderTopic = async (topicId: string, direction: 'up' | 'down') => {
    try {
      const res = await fetch(apiUrl(`/api/courses/${courseId}/folders/reorder`), {
        method: 'PATCH',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({ majorFolderId: topicId, direction }),
      });
      if (res.ok) await onRefresh();
    } catch {
      // ignore transient errors
    }
  };

  const handleDeleteTopic = async (topic: CourseMajorFolder) => {
    if (!window.confirm(`Delete folder "${topic.name}"? Items inside will move to Uncategorized.`)) return;
    try {
      const res = await fetch(apiUrl(`/api/courses/${courseId}/folders`), {
        method: 'DELETE',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({ majorFolderId: topic.id }),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok) throw new Error(parsed.error || 'Failed to delete folder.');
      flashNotice('ok', `Deleted folder "${topic.name}".`);
      await onRefresh();
    } catch (err: any) {
      flashNotice('err', err?.message || 'Failed to delete folder.');
    }
  };

  const renderClassworkCard = (item: ClassroomClassworkItem) => {
    const meta = KIND_META[item.kind];
    const isExpanded = Boolean(expandedItemIds[item.id]);
    const isGradedItem = item.kind === 'homework' || item.kind === 'quiz' || item.kind === 'monthly_exam';
    const ownStatus = !showTeacherControls ? item.studentStatuses?.[0] || null : null;

    return (
      <div
        key={`${item.kind}_${item.id}`}
        className={`rounded-2xl border bg-white transition overflow-hidden ${
          isExpanded
            ? 'border-[#1B365D] shadow-sm'
            : 'border-[#DCE5F0] hover:border-[#1B365D]/50 hover:shadow-2xs'
        }`}
      >
        {/* Compact Row Header (Google Classroom style) */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => toggleExpanded(item.id)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggleExpanded(item.id);
            }
          }}
          className="px-4 py-3.5 flex items-center justify-between gap-3 cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${meta.iconBg}`}>
              {renderKindIcon(item.kind)}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-[#13294B] truncate">{item.title}</span>
                <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${meta.badgeCls}`}>
                  {meta.label}
                </span>
                {item.status === 'draft' && (
                  <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold">
                    Draft
                  </span>
                )}
                {item.hasModelKey && showTeacherControls && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200 text-[10px] font-bold">
                    <Lock className="w-2.5 h-2.5" /> AI Key
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                {item.maxMarks > 0 ? `${item.maxMarks} marks` : item.description || 'Study resource'}
                {item.dueDate ? ` · Due ${new Date(item.dueDate).toLocaleString('en-GB')}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Compact Teacher Counter Preview or Student Status Pill */}
            {showTeacherControls && isGradedItem && item.counts ? (
              <div className="hidden sm:flex items-center gap-2 text-[11px] font-semibold">
                <span className="px-2 py-0.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-200">
                  {item.counts.turnedIn} Turned in
                </span>
                {item.counts.missing > 0 && (
                  <span className="px-2 py-0.5 rounded-lg bg-red-50 text-red-700 border border-red-200">
                    {item.counts.missing} Missing
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200">
                  {item.counts.graded} Graded
                </span>
              </div>
            ) : ownStatus ? (
              <span
                className={`px-2.5 py-1 rounded-full border text-[11px] font-bold ${
                  ownStatus.state === 'returned'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : ownStatus.state === 'missing'
                    ? 'bg-red-50 text-red-700 border-red-200'
                    : ownStatus.state === 'turned_in' || ownStatus.state === 'late' || ownStatus.state === 'draft_graded'
                    ? 'bg-amber-50 text-amber-900 border-amber-200'
                    : 'bg-[#EEF4FA] text-[#163252] border-[#DCE5F0]'
                }`}
              >
                {ownStatus.state === 'returned'
                  ? `Graded: ${ownStatus.earnedMarks}/${ownStatus.maxMarks}`
                  : ownStatus.state === 'missing'
                  ? 'Missing'
                  : ownStatus.state === 'turned_in' || ownStatus.state === 'draft_graded'
                  ? 'Turned In'
                  : ownStatus.state === 'late'
                  ? 'Done Late'
                  : 'Assigned'}
              </span>
            ) : null}
            {isExpanded ? (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronRight className="w-4 h-4 text-slate-400" />
            )}
          </div>
        </div>

        {/* Expanded Google Classroom Detail Panel */}
        {isExpanded && (
          <div className="px-4 pb-4 pt-3 border-t border-slate-100 bg-[#FAF9F5]/70 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
              <div className="md:col-span-7 space-y-2.5">
                {item.description && (
                  <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                    {item.description}
                  </p>
                )}
                {(() => {
                  const combinedAtts: Array<{ id: string; type: 'video' | 'file' | 'link'; name: string; url: string; size?: string }> = [];
                  const seenUrls = new Set<string>();
                  if (item.resourceUrl) {
                    const isFile = item.resourceUrl.startsWith('/api/course-materials/file/');
                    combinedAtts.push({
                      id: `primary_${item.id}`,
                      type: item.kind === 'video' ? 'video' : isFile ? 'file' : 'link',
                      name: item.resourceName || (item.kind === 'video' ? 'Watch Video' : 'Open Attached Resource'),
                      url: item.resourceUrl,
                    });
                    seenUrls.add(item.resourceUrl);
                  }
                  if (Array.isArray(item.attachments)) {
                    for (const att of item.attachments) {
                      if (!att?.url || seenUrls.has(att.url)) continue;
                      seenUrls.add(att.url);
                      combinedAtts.push({
                        id: att.id,
                        type: att.type === 'file' ? 'file' : 'link',
                        name: att.name,
                        url: att.url,
                        size: att.size,
                      });
                    }
                  }
                  if (combinedAtts.length === 0) return null;
                  return (
                    <div className="flex flex-wrap gap-2">
                      {combinedAtts.map((att) => (
                        <a
                          key={att.id}
                          href={att.url.startsWith('/api/') ? apiUrl(att.url) : att.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-[#DCE5F0] hover:border-[#1B365D] text-xs font-bold text-[#163252] transition shadow-2xs"
                        >
                          {att.type === 'video' ? (
                            <Video className="w-4 h-4 text-rose-600 shrink-0" />
                          ) : att.type === 'link' ? (
                            <Link2 className="w-4 h-4 text-sky-600 shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-[#163252] shrink-0" />
                          )}
                          <span className="truncate max-w-[240px]">{att.name}</span>
                          {att.size && (
                            <span className="text-[10px] font-medium text-slate-400 shrink-0">
                              ({att.size})
                            </span>
                          )}
                          <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        </a>
                      ))}
                    </div>
                  );
                })()}
              </div>

              {/* Google Classroom 3-Column Big Counter Block (Teacher) */}
              {showTeacherControls && isGradedItem && item.counts && (
                <div className="md:col-span-5 flex items-center justify-around bg-white rounded-xl border border-[#DCE5F0] py-3 px-2">
                  <div className="text-center px-2">
                    <div className="text-2xl font-extrabold text-amber-600 leading-none">
                      {item.counts.turnedIn}
                    </div>
                    <div className="text-[11px] font-semibold text-slate-500 mt-1">Turned in</div>
                  </div>
                  <div className="h-9 w-px bg-slate-200" />
                  <div className="text-center px-2">
                    <div
                      className={`text-2xl font-extrabold leading-none ${
                        item.counts.missing > 0 ? 'text-red-600' : 'text-[#13294B]'
                      }`}
                    >
                      {item.counts.assigned + item.counts.missing}
                    </div>
                    <div className="text-[11px] font-semibold text-slate-500 mt-1">
                      {item.counts.missing > 0 ? `${item.counts.missing} Missing` : 'Assigned'}
                    </div>
                  </div>
                  <div className="h-9 w-px bg-slate-200" />
                  <div className="text-center px-2">
                    <div className="text-2xl font-extrabold text-emerald-700 leading-none">
                      {item.counts.graded}
                    </div>
                    <div className="text-[11px] font-semibold text-slate-500 mt-1">Graded</div>
                  </div>
                </div>
              )}
            </div>

            {/* Footer Action Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-200/70">
              {showTeacherControls ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    {isGradedItem && (
                      <button
                        type="button"
                        onClick={() => setReviewItemId(item.id)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#163252] hover:bg-[#0f243d] text-white text-xs font-bold shadow-xs transition"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Review Work &amp; Marks &rarr;
                      </button>
                    )}
                    {item.status === 'draft' && isGradedItem && (
                      <button
                        type="button"
                        onClick={() => void handlePublishDraftNow(item)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Assign Now
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(item.kind === 'homework' || item.kind === 'quiz') && (
                      <button
                        type="button"
                        onClick={() =>
                          setCreateModalState({
                            open: true,
                            mode: item.kind === 'quiz' ? 'quiz' : 'homework',
                            editingItem: item,
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#DCE5F0] bg-white hover:bg-[#EEF4FA] text-[#163252] text-xs font-semibold transition"
                      >
                        <Pencil className="w-3 h-3" /> Edit
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDeleteItem(item)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold transition"
                    >
                      <Trash2 className="w-3 h-3" /> Delete
                    </button>
                  </div>
                </>
              ) : (
                <div className="space-y-2.5 w-full">
                  <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                    <span className="text-[11px] text-slate-500">
                      {ownStatus?.teacherNote
                        ? `Teacher Note: ${ownStatus.teacherNote}`
                        : item.kind === 'monthly_exam'
                        ? 'Download the exam paper above, then upload your completed work below for AI/OCR correction.'
                        : 'Complete and turn in before the due date.'}
                    </span>
                    {!isParent && item.kind === 'homework' && onOpenStudentHomework && (
                      <button
                        type="button"
                        onClick={() => onOpenStudentHomework(item.id)}
                        className="px-4 py-2 rounded-xl bg-[#163252] hover:bg-[#0f243d] text-white text-xs font-bold transition"
                      >
                        {ownStatus?.state === 'returned' ? 'View Graded Report →' : 'Open & Turn In →'}
                      </button>
                    )}
                    {!isParent && item.kind === 'quiz' && onOpenStudentQuiz && (
                      <button
                        type="button"
                        onClick={() => onOpenStudentQuiz(item.id)}
                        className="px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold transition"
                      >
                        Start Quiz &rarr;
                      </button>
                    )}
                  </div>
                  {!isParent && item.kind === 'monthly_exam' && (
                    <InlineStudentExamUploader
                      examId={item.id}
                      examTitle={item.title}
                      courseId={courseId}
                      courseTitle={courseTitle}
                      maxMarks={item.maxMarks || 50}
                      dueDate={item.dueDate || null}
                      existingSubmission={
                        ownStatus &&
                        (ownStatus.submissionId || ownStatus.state === 'returned')
                          ? {
                              id: ownStatus.submissionId || null,
                              status: ownStatus.state === 'returned' ? 'graded' : 'pending',
                              draftStatus: ownStatus.draftStatus || null,
                              fileName: ownStatus.fileName || null,
                              pageCount: ownStatus.pageCount || null,
                              submittedAt: ownStatus.submittedAt || null,
                              earnedMarks: ownStatus.earnedMarks,
                              maxMarks: ownStatus.maxMarks,
                              percentage: ownStatus.percentage,
                              teacherNote: ownStatus.teacherNote,
                            }
                          : null
                      }
                      onSubmitted={onRefresh}
                      onViewGradedReport={
                        onOpenFullAiGrader ? (subId) => onOpenFullAiGrader(subId) : undefined
                      }
                    />
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  if (createModalState.open) {
    return (
      <CreateClassworkModal
        isOpen={createModalState.open}
        mode={createModalState.mode}
        courseId={courseId}
        courseTitle={courseTitle}
        topics={topics}
        defaultTopicId={createModalState.defaultTopicId}
        editingItem={createModalState.editingItem || null}
        onClose={() => setCreateModalState((s) => ({ ...s, open: false, editingItem: null }))}
        onCreated={(msg) => {
          flashNotice('ok', msg);
          void onRefresh();
        }}
      />
    );
  }

  if (reviewItem) {
    return (
      <ReviewWorkModal
        isOpen={Boolean(reviewItem)}
        item={reviewItem}
        backLabel="Back to Classwork"
        onClose={() => setReviewItemId(null)}
        onUpdated={onRefresh}
        onOpenFullAiGrader={onOpenFullAiGrader}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Feedback Notice */}
      {notice && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between ${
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

      {/* Google Classroom Top Action Bar (+ Create ▾ + Topic Filter Pills) */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-[#DCE5F0] p-4 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2.5">
          {showTeacherControls && (
            <div ref={createMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setCreateMenuOpen((v) => !v)}
                aria-expanded={createMenuOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#163252] hover:bg-[#0f243d] text-white text-xs sm:text-sm font-bold shadow-sm transition"
              >
                <Plus className="w-4 h-4" />
                <span>Create</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-80" />
              </button>

              {createMenuOpen && (
                <div
                  role="menu"
                  className="absolute start-0 mt-2 w-60 bg-white border border-[#DCE5F0] rounded-2xl shadow-xl z-30 py-1.5 overflow-hidden"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCreateMenuOpen(false);
                      setCreateModalState({
                        open: true,
                        mode: 'homework',
                        defaultTopicId: selectedTopicFilter !== 'all' ? selectedTopicFilter : '',
                      });
                    }}
                    className="w-full px-4 py-2.5 text-left hover:bg-[#EEF4FA] flex items-center gap-3 text-xs font-bold text-[#13294B]"
                  >
                    <ClipboardList className="w-4 h-4 text-emerald-700" />
                    <div>
                      <div>Homework Assignment</div>
                      <div className="text-[10px] font-normal text-slate-500">With marks, due date &amp; AI key</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCreateMenuOpen(false);
                      setCreateModalState({
                        open: true,
                        mode: 'quiz',
                        defaultTopicId: selectedTopicFilter !== 'all' ? selectedTopicFilter : '',
                      });
                    }}
                    className="w-full px-4 py-2.5 text-left hover:bg-[#EEF4FA] flex items-center gap-3 text-xs font-bold text-[#13294B]"
                  >
                    <HelpCircle className="w-4 h-4 text-indigo-700" />
                    <div>
                      <div>Quiz Assignment</div>
                      <div className="text-[10px] font-normal text-slate-500">Questions, PDF &amp; marks</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCreateMenuOpen(false);
                      setCreateModalState({
                        open: true,
                        mode: 'material',
                        defaultTopicId: selectedTopicFilter !== 'all' ? selectedTopicFilter : '',
                      });
                    }}
                    className="w-full px-4 py-2.5 text-left hover:bg-[#EEF4FA] flex items-center gap-3 text-xs font-bold text-[#13294B]"
                  >
                    <BookOpen className="w-4 h-4 text-sky-700" />
                    <div>
                      <div>Study Material</div>
                      <div className="text-[10px] font-normal text-slate-500">Notes PDF or worksheet link</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCreateMenuOpen(false);
                      setCreateModalState({
                        open: true,
                        mode: 'video',
                        defaultTopicId: selectedTopicFilter !== 'all' ? selectedTopicFilter : '',
                      });
                    }}
                    className="w-full px-4 py-2.5 text-left hover:bg-[#EEF4FA] flex items-center gap-3 text-xs font-bold text-[#13294B]"
                  >
                    <Video className="w-4 h-4 text-rose-700" />
                    <div>
                      <div>Video Lesson</div>
                      <div className="text-[10px] font-normal text-slate-500">YouTube recorded explanation</div>
                    </div>
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCreateMenuOpen(false);
                      setCreateModalState({ open: true, mode: 'topic' });
                    }}
                    className="w-full px-4 py-2.5 text-left hover:bg-[#EEF4FA] flex items-center gap-3 text-xs font-bold text-[#163252]"
                  >
                    <FolderPlus className="w-4 h-4 text-[#163252]" />
                    <div>
                      <div>New Topic Folder</div>
                      <div className="text-[10px] font-normal text-slate-500">Organize units &amp; chapters</div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Topic Filter Strip */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedTopicFilter('all')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${
                selectedTopicFilter === 'all'
                  ? 'bg-[#EEF4FA] text-[#163252] border-[#163252]/40'
                  : 'bg-white text-slate-600 border-[#DCE5F0] hover:bg-[#FAF9F5]'
              }`}
            >
              All Topics ({visibleItems.length})
            </button>
            {displayedTopics.map((t) => {
              const count = itemsByTopic.map.get(t.id)?.length || 0;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTopicFilter(t.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                    selectedTopicFilter === t.id
                      ? 'bg-[#EEF4FA] text-[#163252] border-[#163252]/40 font-bold'
                      : 'bg-white text-slate-600 border-[#DCE5F0] hover:bg-[#FAF9F5]'
                  }`}
                >
                  {t.name} {count > 0 ? `(${count})` : ''}
                </button>
              );
            })}
          </div>
        </div>

        {showTeacherControls && hiddenEmptyTemplateCount > 0 && (
          <button
            type="button"
            onClick={() => setShowAllTemplateFolders((v) => !v)}
            className="text-[11px] font-semibold text-slate-500 hover:text-[#163252] underline"
          >
            {showAllTemplateFolders
              ? 'Hide empty template folders'
              : `Show ${hiddenEmptyTemplateCount} hidden template folders`}
          </button>
        )}
      </div>

      {/* Loading Skeleton */}
      {loading && !overview ? (
        <div className="space-y-3 animate-pulse">
          <div className="h-16 rounded-2xl bg-white border border-[#DCE5F0]" />
          <div className="h-16 rounded-2xl bg-white border border-[#DCE5F0]" />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Uncategorized / General Classwork (Google Classroom puts no-topic items cleanly at top) */}
          {selectedTopicFilter === 'all' && itemsByTopic.uncategorized.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between border-b-2 border-[#163252]/20 pb-1.5">
                <h3 className="text-sm font-bold text-[#13294B] math-serif">
                  General Classwork ({itemsByTopic.uncategorized.length})
                </h3>
              </div>
              <div className="space-y-2.5">
                {itemsByTopic.uncategorized.map((item) => renderClassworkCard(item))}
              </div>
            </div>
          )}

          {/* Topic Folder Sections */}
          {displayedTopics
            .filter((t) => selectedTopicFilter === 'all' || selectedTopicFilter === t.id)
            .map((topic, idx) => {
              const topicItems = itemsByTopic.map.get(topic.id) || [];
              const isRenaming = renamingTopicId === topic.id;
              return (
                <div key={topic.id} className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#163252]/25 pb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Folder className="w-4 h-4 text-[#163252] shrink-0" />
                      {isRenaming ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleRenameTopic(topic.id);
                          }}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            autoFocus
                            className="px-2.5 py-1 rounded-lg border border-[#1B365D] bg-white text-xs font-bold"
                          />
                          <button type="submit" className="px-2.5 py-1 rounded-lg bg-[#163252] text-white text-xs font-bold">
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingTopicId(null)}
                            className="px-2 py-1 rounded-lg text-xs text-slate-500"
                          >
                            Cancel
                          </button>
                        </form>
                      ) : (
                        <h3 className="text-base font-bold text-[#13294B] math-serif truncate">
                          {topic.name}
                        </h3>
                      )}
                      <span className="text-xs text-slate-400 font-semibold">({topicItems.length})</span>
                      {showTeacherControls && (
                        <button
                          type="button"
                          onClick={() => void handleToggleTopicVisibility(topic)}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold transition ${
                            topic.hiddenForStudents
                              ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                          }`}
                        >
                          {topic.hiddenForStudents ? (
                            <>
                              <EyeOff className="w-3 h-3" /> Hidden
                            </>
                          ) : (
                            <>
                              <Eye className="w-3 h-3" /> Visible
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {showTeacherControls && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setCreateModalState({
                              open: true,
                              mode: 'homework',
                              defaultTopicId: topic.id,
                            })
                          }
                          className="px-2.5 py-1 rounded-lg bg-[#EEF4FA] hover:bg-[#dce8f5] text-[#163252] text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <Plus className="w-3 h-3" /> Add Homework
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingTopicId(topic.id);
                            setRenameDraft(topic.name);
                          }}
                          title="Rename folder"
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => void handleReorderTopic(topic.id, 'up')}
                          title="Move folder up"
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === displayedTopics.length - 1}
                          onClick={() => void handleReorderTopic(topic.id, 'down')}
                          title="Move folder down"
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteTopic(topic)}
                          title="Delete folder"
                          className="p-1.5 rounded-lg hover:bg-red-50 text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {topicItems.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#DCE5F0] bg-white/70 px-4 py-5 text-center text-xs text-slate-400">
                      No homework, quizzes, or materials in this folder yet.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {topicItems.map((item) => renderClassworkCard(item))}
                    </div>
                  )}
                </div>
              );
            })}

          {visibleItems.length === 0 && displayedTopics.length === 0 && (
            <div className="rounded-2xl border border-dashed border-[#DCE5F0] bg-white p-10 text-center space-y-2">
              <p className="text-sm font-bold text-[#13294B]">This class is ready for your first folder or homework</p>
              <p className="text-xs text-slate-500">
                {showTeacherControls
                  ? 'Click "+ Create" above to add a Topic folder, Homework Assignment, Quiz, or Study Material.'
                  : 'Mr. Haitham has not posted any classwork yet. Check back soon!'}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
