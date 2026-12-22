import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import { Folder, FolderOpen, FolderPlus, Home, Pencil, Eye, EyeOff, ChevronDown, ChevronRight, Download, FileText, Video, Upload, Trash2, CalendarClock, ClipboardList, Table2, Users } from 'lucide-react';
import { Course, CourseVideo, CourseMaterial, DEFAULT_COURSE_QUIZZES } from './courses';
import { useAuth } from './AuthContext';
import { LessonSketchSvg } from '../components/LessonSketchSvg';
import { CourseClassworkView } from '../components/classroom/CourseClassworkView';
import { ClassroomMarksGrid } from '../components/classroom/ClassroomMarksGrid';
import {
  StudentPortfolioModal,
  buildStudentPortfolioEntries,
  summarizeStudentPortfolio,
} from '../components/classroom/StudentPortfolioModal';
import { QuizzesEssaysPanel } from '../components/QuizzesEssaysPanel';

const StudentHomeworkPortal = lazy(() =>
  import('../components/StudentHomeworkPortal').then((m) => ({ default: m.StudentHomeworkPortal }))
);
import { apiUrl, safeParseJson } from '../utils/apiBase';
import { educatorAuthHeaders, openEducatorProtectedUrl } from '../utils/educatorApi';
import { portalAuthHeaders, sanitizeSafeHref } from '../utils/portalAuth';
import type { QuizDefinition, CourseMajorFolder, TeacherLessonRecord, ClassroomOverviewPayload, ClassroomRosterStudent } from '../types';

type CourseTab = 'classwork' | 'people' | 'marks' | 'materials' | 'quizzes' | 'homework';

interface CoursePageProps {
  course: Course;
  initialTab?: CourseTab;
  focusQuizId?: string | null;
  focusLessonId?: string | null;
  focusNonce?: number;
  onActiveTopicChange?: (topic: string) => void;
  onBackToDashboard?: () => void;
}

const DEFAULT_FALLBACK_FOLDERS: CourseMajorFolder[] = [
  'Algebra',
  'Geometry',
  'Number & BIDMAS',
  'Coordinate Geometry',
  'Trigonometry',
  'Graphs & Functions',
  'Quadratics & Equations',
  'Vectors & Matrices',
  'Probability & Statistics',
  'Revision & Keys',
].map((name, idx) => ({
  id: `mf-${idx + 1}`,
  name,
  hiddenForStudents: true,
  subFolders: Array.from({ length: 10 }, (_, sIdx) => ({
    id: `sf-${sIdx + 1}`,
    name: `Sub-Folder ${sIdx + 1}`,
    hiddenForStudents: true,
  })),
}));

function toYouTubeEmbedUrl(url?: string): string | null {
  if (!url || url === '#') return null;
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace('/', '').trim();
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (u.hostname.includes('youtube.com')) {
      if (u.pathname.startsWith('/embed/')) return url;
      const v = u.searchParams.get('v');
      return v ? `https://www.youtube.com/embed/${v}` : null;
    }
  } catch {
    return null;
  }
  return null;
}

export function CoursePage({
  course,
  initialTab,
  focusQuizId = null,
  focusLessonId = null,
  focusNonce = 0,
  onActiveTopicChange,
  onBackToDashboard,
}: CoursePageProps) {
  const { user } = useAuth();
  const isTeacher = user?.role === 'teacher';
  const isParent = user?.role === 'parent';
  const effectiveStudentId = isParent ? user?.linkedStudentId : user?.id;
  const [activeTab, setActiveTab] = useState<CourseTab>(initialTab || 'classwork');
  const consumedQuizFocusRef = React.useRef<string>('');
  const [highlightedLessonId, setHighlightedLessonId] = useState<string | null>(null);
  const [highlightedQuizId, setHighlightedQuizId] = useState<string | null>(null);
  const [classroomOverview, setClassroomOverview] = useState<ClassroomOverviewPayload | null>(null);
  const [classroomLoading, setClassroomLoading] = useState<boolean>(true);
  const [courseFocusAssignmentId, setCourseFocusAssignmentId] = useState<string | null>(null);
  const [courseFocusSubmissionId, setCourseFocusSubmissionId] = useState<string | null>(null);
  const [portfolioStudent, setPortfolioStudent] = useState<ClassroomRosterStudent | null>(null);

  // Video & Materials Integration state
  const [customVideos, setCustomVideos] = useState<CourseVideo[]>([]);
  const [customMaterials, setCustomMaterials] = useState<(CourseMaterial & { isCustom?: boolean })[]>([]);
  const [deletedBuiltInVideoIds, setDeletedBuiltInVideoIds] = useState<string[]>([]);
  const [deletedBuiltInMaterialIds, setDeletedBuiltInMaterialIds] = useState<string[]>([]);
  const [playingVideo, setPlayingVideo] = useState<CourseVideo | null>(null);
  const [newMatTitle, setNewMatTitle] = useState('');
  const [newMatCategory, setNewMatCategory] = useState<'explain' | 'homework' | 'resource'>('explain');
  const [newMatUrl, setNewMatUrl] = useState('');
  const [newMatFile, setNewMatFile] = useState<File | null>(null);
  const [newMatFileBase64, setNewMatFileBase64] = useState<string | null>(null);
  const [newMatIsA3, setNewMatIsA3] = useState(false);
  const [newMatHidden, setNewMatHidden] = useState(false);
  const [uploadingMat, setUploadingMat] = useState(false);

  // Inline Folder & Sub-Folder Upload / Video Link Tool state
  const [inlineUploadTarget, setInlineUploadTarget] = useState<{
    majorFolderId: string;
    subFolderId: string;
    mode: 'material' | 'video';
  } | null>(null);
  const [inlineMatTitle, setInlineMatTitle] = useState('');
  const [inlineMatCategory, setInlineMatCategory] = useState<'explain' | 'homework' | 'resource'>('explain');
  const [inlineMatUrl, setInlineMatUrl] = useState('');
  const [inlineMatFile, setInlineMatFile] = useState<File | null>(null);
  const [inlineMatFileBase64, setInlineMatFileBase64] = useState<string | null>(null);
  const [inlineMatIsA3, setInlineMatIsA3] = useState(false);
  const [inlineMatHidden, setInlineMatHidden] = useState(false);
  const [uploadingInline, setUploadingInline] = useState(false);

  const [inlineVidTitle, setInlineVidTitle] = useState('');
  const [inlineVidUrl, setInlineVidUrl] = useState('');
  const [inlineVidDuration, setInlineVidDuration] = useState('25:00');
  const [inlineVidHidden, setInlineVidHidden] = useState(false);
  const [uploadingInlineVid, setUploadingInlineVid] = useState(false);

  // 10 Major Folders x 10 Sub-Folders state (Renameable at any time)
  const [courseFolders, setCourseFolders] = useState<CourseMajorFolder[]>(DEFAULT_FALLBACK_FOLDERS);
  const [courseLessons, setCourseLessons] = useState<TeacherLessonRecord[]>([]);
  const [editingCourseLesson, setEditingCourseLesson] = useState<TeacherLessonRecord | null>(null);
  const [selectedMajorFolderId, setSelectedMajorFolderId] = useState<string>('mf-1');
  const [selectedSubFolderId, setSelectedSubFolderId] = useState<string>('all');
  const [expandedMajorIds, setExpandedMajorIds] = useState<Record<string, boolean>>({ 'mf-1': true });
  const [expandedSubIds, setExpandedSubIds] = useState<Record<string, boolean>>({});
  const [studentPreviewMode, setStudentPreviewMode] = useState<boolean>(false);
  const [renamingFolderTarget, setRenamingFolderTarget] = useState<{
    majorFolderId: string;
    subFolderId?: string;
  } | null>(null);
  const [renameDraftText, setRenameDraftText] = useState('');
  const [savingRename, setSavingRename] = useState(false);
  const [creatingFolderTarget, setCreatingFolderTarget] = useState<{
    majorFolderId?: string;
  } | null>(null);
  const [newFolderName, setNewFolderName] = useState('');
  const [savingNewFolder, setSavingNewFolder] = useState(false);
  const [deletingFolderKey, setDeletingFolderKey] = useState<string | null>(null);

  // Quizzes & Essays Engine state
  const [customQuizzes, setCustomQuizzes] = useState<QuizDefinition[]>([]);
  const [selectedQuiz, setSelectedQuiz] = useState<QuizDefinition | null>(null);
  const [quizNotice, setQuizNotice] = useState<string | null>(null);

  const loadCourseExtensions = useCallback(async () => {
    setClassroomLoading(true);
    try {
      const roleParam = encodeURIComponent(user?.role || 'student');
      const headers = isTeacher ? educatorAuthHeaders() : portalAuthHeaders();
      const [vRes, qRes, mRes, fRes, lRes, cRes] = await Promise.all([
        fetch(apiUrl(`/api/courses/${course.id}/videos?role=${roleParam}`), { headers }),
        fetch(apiUrl(`/api/quizzes?courseId=${course.id}`), { headers }),
        fetch(apiUrl(`/api/courses/${course.id}/materials?role=${roleParam}`), { headers }),
        fetch(apiUrl(`/api/courses/${course.id}/folders?role=${roleParam}`), { headers }),
        fetch(apiUrl(`/api/lessons?courseId=${course.id}`), { headers }),
        fetch(apiUrl(`/api/courses/${course.id}/classroom-overview`), { headers }),
      ]);
      const [vParsed, qParsed, mParsed, fParsed, lParsed, cParsed] = await Promise.all([
        safeParseJson<any>(vRes),
        safeParseJson<any>(qRes),
        safeParseJson<any>(mRes),
        safeParseJson<any>(fRes),
        safeParseJson<any>(lRes),
        safeParseJson<any>(cRes),
      ]);
      if (cParsed.ok && cParsed.data?.success) {
        setClassroomOverview(cParsed.data as ClassroomOverviewPayload);
      }
      if (vParsed.ok && vParsed.data) {
        setCustomVideos(Array.isArray(vParsed.data.videos) ? vParsed.data.videos : []);
        setDeletedBuiltInVideoIds(
          Array.isArray(vParsed.data.deletedBuiltInVideos) ? vParsed.data.deletedBuiltInVideos : []
        );
      }
      if (qParsed.ok && qParsed.data) {
        setCustomQuizzes(Array.isArray(qParsed.data.quizzes) ? qParsed.data.quizzes : []);
      }
      if (mParsed.ok && mParsed.data) {
        setCustomMaterials(Array.isArray(mParsed.data.materials) ? mParsed.data.materials : []);
        setDeletedBuiltInMaterialIds(
          Array.isArray(mParsed.data.deletedBuiltInMaterials) ? mParsed.data.deletedBuiltInMaterials : []
        );
      }
      if (fParsed.ok && Array.isArray(fParsed.data?.folders)) {
        const loadedFolders: CourseMajorFolder[] = fParsed.data.folders;
        setCourseFolders(loadedFolders);
        setSelectedMajorFolderId((prev) =>
          loadedFolders.length > 0 && !loadedFolders.some((f) => f.id === prev)
            ? loadedFolders[0].id
            : prev
        );
      }
      if (lParsed.ok && lParsed.data) {
        setCourseLessons(Array.isArray(lParsed.data.lessons) ? lParsed.data.lessons : []);
      }
    } catch {
      setQuizNotice('Could not refresh course content. Please check your connection and try again.');
    } finally {
      setClassroomLoading(false);
    }
  }, [course.id, user?.role, isTeacher]);

  useEffect(() => {
    loadCourseExtensions();
    setPlayingVideo(null);
    setSelectedQuiz(null);
    setQuizNotice(null);
  }, [loadCourseExtensions]);

  const courseQuizzes: QuizDefinition[] = [
    ...customQuizzes,
    ...DEFAULT_COURSE_QUIZZES.filter((q) => q.courseId === course.id),
  ];
  const fallbackCourseQuiz: QuizDefinition = {
    id: `essay-default-${course.id}`,
    courseId: course.id,
    title: `${course.name} — Structured Method & Justification Essay`,
    kind: 'essay',
    gradingSystem: 'edexcel',
    instructions: 'Show complete algebraic/geometric reasoning. Mr. Haitham grades and approves your submission.',
    createdAt: new Date().toISOString(),
    questions: [
      {
        id: 'eq1',
        type: 'short',
        prompt: `Write a full step-by-step solution and justification for a core problem from ${course.name}.`,
        correctAnswer: 'Full logical sequence with intermediate steps and units/conclusions.',
        marks: 6,
      },
    ],
  };
  const availableQuizzes = courseQuizzes.length > 0 ? courseQuizzes : [fallbackCourseQuiz];

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab, focusNonce]);

  useEffect(() => {
    if (!focusQuizId) return;
    const focusKey = `${focusQuizId}:${focusNonce}`;
    if (consumedQuizFocusRef.current === focusKey) return;
    setHighlightedQuizId(focusQuizId);
    const matched = availableQuizzes.find(
      (q) => q.id === focusQuizId || (q.lessonId && q.lessonId === focusLessonId)
    );
    if (matched) {
      consumedQuizFocusRef.current = focusKey;
      setActiveTab('quizzes');
      if (!isParent && !isTeacher) {
        setSelectedQuiz(matched);
        setQuizNotice(null);
      }
    }
    const timer = window.setTimeout(() => setHighlightedQuizId(null), 5000);
    return () => window.clearTimeout(timer);
  }, [focusQuizId, focusLessonId, focusNonce, customQuizzes, isParent, isTeacher]);

  useEffect(() => {
    if (!focusLessonId || initialTab === 'quizzes') return;
    setHighlightedLessonId(focusLessonId);
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`course-lesson-${focusLessonId}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 150);
    const clearTimer = window.setTimeout(() => setHighlightedLessonId(null), 5000);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(clearTimer);
    };
  }, [focusLessonId, focusNonce, initialTab, courseLessons]);

  const handleSelectCourseMaterialFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      setQuizNotice('File exceeds the 25 MB limit. Please upload a smaller PDF or document.');
      e.target.value = '';
      return;
    }
    setNewMatFile(file);
    if (!newMatTitle.trim()) setNewMatTitle(file.name.replace(/\.[^.]+$/, ''));
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setNewMatFileBase64(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleUploadCourseMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMatTitle.trim() || (!newMatFileBase64 && !newMatUrl.trim())) return;
    setUploadingMat(true);
    try {
      const targetSubId = selectedSubFolderId !== 'all' ? selectedSubFolderId : 'sf-1';
      const hiddenFlag = newMatCategory === 'resource' ? true : newMatHidden;
      const res = await fetch(apiUrl(`/api/courses/${course.id}/materials`), {
        method: 'POST',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          title: newMatTitle.trim(),
          category: newMatCategory,
          majorFolderId: selectedMajorFolderId,
          subFolderId: targetSubId,
          type: newMatFileBase64 ? 'pdf' : 'link',
          fileBase64: newMatFileBase64,
          fileName: newMatFile?.name,
          url: newMatUrl.trim(),
          isA3: newMatIsA3,
          teacherOnly: hiddenFlag,
          hiddenForStudents: hiddenFlag,
        }),
      });
      if (res.ok) {
        setNewMatTitle('');
        setNewMatUrl('');
        setNewMatFile(null);
        setNewMatFileBase64(null);
        setNewMatIsA3(false);
        setNewMatHidden(false);
        await loadCourseExtensions();
      } else {
        const errData = await res.json().catch(() => ({}));
        setQuizNotice(errData?.error || 'Could not upload course material.');
      }
    } catch {
      setQuizNotice('Network error uploading course material.');
    } finally {
      setUploadingMat(false);
    }
  };

  const handleSelectInlineMaterialFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      setQuizNotice('File exceeds the 25 MB limit. Please upload a smaller PDF or document.');
      e.target.value = '';
      return;
    }
    setInlineMatFile(file);
    if (!inlineMatTitle.trim()) setInlineMatTitle(file.name.replace(/\.[^.]+$/, ''));
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setInlineMatFileBase64(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleInlineSubUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inlineUploadTarget || !inlineMatTitle.trim() || (!inlineMatFileBase64 && !inlineMatUrl.trim())) return;
    setUploadingInline(true);
    try {
      const hiddenFlag = inlineMatCategory === 'resource' ? true : inlineMatHidden;
      const res = await fetch(apiUrl(`/api/courses/${course.id}/materials`), {
        method: 'POST',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          title: inlineMatTitle.trim(),
          category: inlineMatCategory,
          majorFolderId: inlineUploadTarget.majorFolderId,
          subFolderId: inlineUploadTarget.subFolderId,
          type: inlineMatFileBase64 ? 'pdf' : 'link',
          fileBase64: inlineMatFileBase64,
          fileName: inlineMatFile?.name,
          url: inlineMatUrl.trim(),
          isA3: inlineMatIsA3,
          teacherOnly: hiddenFlag,
          hiddenForStudents: hiddenFlag,
        }),
      });
      if (res.ok) {
        setInlineMatTitle('');
        setInlineMatUrl('');
        setInlineMatFile(null);
        setInlineMatFileBase64(null);
        setInlineMatIsA3(false);
        setInlineMatHidden(false);
        setInlineUploadTarget(null);
        await loadCourseExtensions();
      } else {
        const errData = await res.json().catch(() => ({}));
        setQuizNotice(errData?.error || 'Could not upload sub-folder file.');
      }
    } catch {
      setQuizNotice('Network error while uploading sub-folder file.');
    } finally {
      setUploadingInline(false);
    }
  };

  const handleInlineVideoUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inlineUploadTarget || !inlineVidTitle.trim() || !inlineVidUrl.trim()) return;
    setUploadingInlineVid(true);
    try {
      const res = await fetch(apiUrl(`/api/courses/${course.id}/videos`), {
        method: 'POST',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          title: inlineVidTitle.trim(),
          youtubeUrl: inlineVidUrl.trim(),
          duration: inlineVidDuration.trim() || '25:00',
          majorFolderId: inlineUploadTarget.majorFolderId,
          subFolderId: inlineUploadTarget.subFolderId,
          hiddenForStudents: inlineVidHidden,
        }),
      });
      if (res.ok) {
        setInlineVidTitle('');
        setInlineVidUrl('');
        setInlineVidDuration('25:00');
        setInlineVidHidden(false);
        setInlineUploadTarget(null);
        await loadCourseExtensions();
      } else {
        const errData = await res.json().catch(() => ({}));
        setQuizNotice(errData?.error || 'Could not add video link to folder.');
      }
    } catch {
      setQuizNotice('Network error while adding folder video link.');
    } finally {
      setUploadingInlineVid(false);
    }
  };

  const handleToggleVideoVisibility = async (videoId: string, nextHidden: boolean) => {
    try {
      const res = await fetch(apiUrl(`/api/courses/${course.id}/videos/${videoId}`), {
        method: 'PATCH',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({ hiddenForStudents: nextHidden }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.videos)) setCustomVideos(data.videos);
        else await loadCourseExtensions();
      }
    } catch {
      setQuizNotice('Network error while updating video visibility.');
    }
  };

  const handleToggleMaterialVisibility = async (matId: string, nextHidden: boolean) => {
    try {
      const res = await fetch(apiUrl(`/api/courses/${course.id}/materials/${matId}`), {
        method: 'PATCH',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({ hiddenForStudents: nextHidden }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.materials)) setCustomMaterials(data.materials);
        else await loadCourseExtensions();
      } else {
        const errData = await res.json().catch(() => ({}));
        setQuizNotice(errData?.error || 'Could not update material visibility.');
      }
    } catch {
      setQuizNotice('Network error while updating visibility.');
    }
  };

  const handleSaveFolderRename = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!renamingFolderTarget || !renameDraftText.trim()) return;
    setSavingRename(true);
    try {
      const res = await fetch(apiUrl(`/api/courses/${course.id}/folders`), {
        method: 'PUT',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          majorFolderId: renamingFolderTarget.majorFolderId,
          subFolderId: renamingFolderTarget.subFolderId || null,
          name: renameDraftText.trim(),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.folders)) setCourseFolders(data.folders);
        setRenamingFolderTarget(null);
        setRenameDraftText('');
      } else {
        const errData = await res.json().catch(() => ({}));
        setQuizNotice(errData?.error || 'Could not rename folder.');
      }
    } catch {
      setQuizNotice('Network error while renaming folder.');
    } finally {
      setSavingRename(false);
    }
  };

  const handleToggleFolderVisibility = async (
    majorFolderId: string,
    subFolderId: string | null,
    nextHidden: boolean
  ) => {
    try {
      const res = await fetch(apiUrl(`/api/courses/${course.id}/folders`), {
        method: 'PUT',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          majorFolderId,
          subFolderId,
          hiddenForStudents: nextHidden,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.folders)) setCourseFolders(data.folders);
      } else {
        const errData = await res.json().catch(() => ({}));
        setQuizNotice(errData?.error || 'Could not toggle folder visibility.');
      }
    } catch {
      setQuizNotice('Network error while toggling folder visibility.');
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creatingFolderTarget || !newFolderName.trim()) return;
    setSavingNewFolder(true);
    try {
      const parentMajorId = creatingFolderTarget.majorFolderId || null;
      const res = await fetch(apiUrl(`/api/courses/${course.id}/folders`), {
        method: 'POST',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          majorFolderId: parentMajorId,
          name: newFolderName.trim(),
          hiddenForStudents: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data?.folders)) {
        setCourseFolders(data.folders);
        if (parentMajorId) {
          setExpandedMajorIds((prev) => ({ ...prev, [parentMajorId]: true }));
        } else if (data?.created?.id) {
          setSelectedMajorFolderId(data.created.id);
          setExpandedMajorIds((prev) => ({ ...prev, [data.created.id]: true }));
        }
        setCreatingFolderTarget(null);
        setNewFolderName('');
      } else {
        setQuizNotice(data?.error || 'Could not create folder.');
      }
    } catch {
      setQuizNotice('Network error while creating folder.');
    } finally {
      setSavingNewFolder(false);
    }
  };

  const handleDeleteFolder = async (majorFolderId: string, subFolderId?: string | null) => {
    try {
      const res = await fetch(apiUrl(`/api/courses/${course.id}/folders`), {
        method: 'DELETE',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({ majorFolderId, subFolderId: subFolderId || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data?.folders)) {
        setCourseFolders(data.folders);
        setDeletingFolderKey(null);
        await loadCourseExtensions();
      } else {
        setQuizNotice(data?.error || 'Could not delete folder.');
      }
    } catch {
      setQuizNotice('Network error while deleting folder.');
    }
  };

  const resolveMaterialMajorId = (m: CourseMaterial): string => {
    if (m.majorFolderId) return m.majorFolderId;
    if (m.category === 'homework') return 'mf-2';
    if (m.teacherOnly || m.category === 'resource') return 'mf-10';
    return 'mf-1';
  };

  const resolveMaterialSubId = (m: CourseMaterial): string => m.subFolderId || 'sf-1';

  const allVideos = [
    ...customVideos,
    ...course.videos.filter((v) => !deletedBuiltInVideoIds.includes(v.id)),
  ];
  const visibleVideos =
    isTeacher && !studentPreviewMode
      ? allVideos
      : allVideos.filter((v) => !v.hiddenForStudents);

  const handleDeleteCourseMaterial = async (matId: string) => {
    try {
      const res = await fetch(apiUrl(`/api/courses/${course.id}/materials/${matId}`), {
        method: 'DELETE',
        headers: educatorAuthHeaders(),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok) {
        setQuizNotice(parsed.error || 'Could not delete material.');
        return;
      }
      await loadCourseExtensions();
    } catch {
      setQuizNotice('Network error deleting material.');
    }
  };

  const handleDeleteCourseVideo = async (videoId: string) => {
    try {
      const res = await fetch(apiUrl(`/api/courses/${course.id}/videos/${videoId}`), {
        method: 'DELETE',
        headers: educatorAuthHeaders(),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok) {
        setQuizNotice(parsed.error || 'Could not delete video.');
        return;
      }
      await loadCourseExtensions();
    } catch {
      setQuizNotice('Network error deleting video.');
    }
  };

  const allCourseMaterials = [
    ...customMaterials,
    ...course.materials.filter((m) => !deletedBuiltInMaterialIds.includes(m.id)),
  ];
  const visibleMaterials =
    isTeacher && !studentPreviewMode
      ? allCourseMaterials
      : allCourseMaterials.filter((m) => !m.teacherOnly && !m.hiddenForStudents);

  const tabs: { key: CourseTab; label: string; icon: React.ReactNode }[] = [
    {
      key: 'classwork',
      label: 'Classwork',
      icon: <ClipboardList className="w-4 h-4" />,
    },
    {
      key: 'people',
      label: 'People',
      icon: <Users className="w-4 h-4" />,
    },
    {
      key: 'marks',
      label: isTeacher ? 'Grades' : 'My Grades',
      icon: <Table2 className="w-4 h-4" />,
    },
    {
      key: 'materials',
      label: 'Folders, Videos & PDFs',
      icon: (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
          />
        </svg>
      ),
    },
    {
      key: 'quizzes',
      label: 'Quizzes & Essays',
      icon: (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
        </svg>
      ),
    },
    {
      key: 'homework',
      label: isTeacher ? 'Approval & Marking' : isParent ? 'Approved Reports' : 'Homework & Reports',
      icon: (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"
          />
        </svg>
      ),
    },
  ];

  const selectedMajorObj = courseFolders.find((f) => f.id === selectedMajorFolderId);
  const selectedSubObj = selectedMajorObj?.subFolders?.find((s) => s.id === selectedSubFolderId);
  const smartLessonTopic =
    playingVideo?.title ||
    (activeTab === 'materials' && selectedMajorObj
      ? `${selectedMajorObj.name} ${selectedSubObj?.name || ''}`
      : activeTab === 'quizzes' && selectedQuiz
      ? selectedQuiz.title
      : `${course.name} ${course.description}`);

  useEffect(() => {
    onActiveTopicChange?.(`${smartLessonTopic} ${course.id}`);
  }, [smartLessonTopic, course.id, onActiveTopicChange]);

  return (
    <div className="max-w-6xl mx-auto">
      <div className="relative navy-notebook-banner rounded-2xl p-6 mb-6 shadow-md border border-[#2a4d77] overflow-hidden">
        <div className="pointer-events-none absolute -left-8 -bottom-10 w-[440px] h-[270px]">
          <LessonSketchSvg
            topicText={smartLessonTopic}
            courseId={course.id}
            variant="watermark"
            watermarkTone="dark"
          />
        </div>
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs text-sky-200/85">{course.teacher}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white math-serif tracking-tight">
              {course.name}
            </h1>
            <p className="text-sky-100/85 text-xs sm:text-sm leading-relaxed max-w-xl">
              {course.description}
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-3">
              {onBackToDashboard && (
                <button
                  type="button"
                  onClick={onBackToDashboard}
                  className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs font-bold transition"
                >
                  &larr; Back
                </button>
              )}
              <button
                onClick={() => setActiveTab('homework')}
                className="px-4 py-2 rounded-xl bg-white text-[#163252] hover:bg-sky-50 text-xs font-bold transition shadow-sm"
              >
                {isTeacher ? 'Open Homework Inbox' : 'Submit Homework to Mr. Haitham'}
              </button>
              {playingVideo && (
                <span className="teacher-handwriting text-base text-sky-200/85">
                  Watching: {playingVideo.title}
                </span>
              )}
            </div>
          </div>

          <div className="lg:col-span-5">
            <LessonSketchSvg
              topicText={smartLessonTopic}
              courseId={course.id}
              variant="hero"
            />
          </div>
        </div>
      </div>

      {/* Google Classroom-Style Tab Strip (Home -> Classwork | People | Grades + Studio Tabs) */}
      <div className="bg-white rounded-2xl border border-[#DCE5F0] px-3 sm:px-5 mb-6 shadow-2xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 overflow-x-auto">
          {onBackToDashboard && (
            <>
              <button
                type="button"
                onClick={onBackToDashboard}
                className="inline-flex items-center gap-1.5 px-3 py-3 text-xs sm:text-sm font-bold text-[#163252] hover:text-[#0f243d] hover:bg-[#EEF4FA] rounded-lg transition shrink-0"
              >
                <Home className="w-4 h-4" />
                <span>Home</span>
              </button>
              <span className="h-5 w-px bg-slate-200 mx-1 shrink-0" />
            </>
          )}
          {tabs.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-3.5 text-xs sm:text-sm font-semibold border-b-[3px] transition shrink-0 ${
                  isActive
                    ? 'border-[#163252] text-[#163252] font-bold'
                    : 'border-transparent text-slate-600 hover:text-[#163252] hover:bg-[#FAF9F5]'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {activeTab === 'classwork' && (
        <CourseClassworkView
          courseId={course.id}
          courseTitle={course.name}
          isTeacher={isTeacher}
          isParent={isParent}
          studentPreviewMode={studentPreviewMode}
          overview={classroomOverview}
          loading={classroomLoading}
          onRefresh={loadCourseExtensions}
          onOpenStudentHomework={(assignmentId) => {
            setCourseFocusAssignmentId(assignmentId);
            setActiveTab('homework');
          }}
          onOpenStudentQuiz={(quizId) => {
            const matched = availableQuizzes.find((q) => q.id === quizId);
            if (matched && !isParent && !isTeacher) {
              setSelectedQuiz(matched);
              setQuizNotice(null);
            }
            setActiveTab('quizzes');
          }}
          onOpenFullAiGrader={(submissionId) => {
            setCourseFocusSubmissionId(submissionId || null);
            setActiveTab('homework');
          }}
        />
      )}

      {activeTab === 'people' && (
        <div className="bg-white rounded-2xl border border-[#DCE5F0] p-6 space-y-6 shadow-2xs">
          <div className="space-y-3">
            <h3 className="text-base font-bold text-[#13294B] border-b border-[#163252]/20 pb-2 math-serif">
              Teachers
            </h3>
            <div className="flex items-center justify-between py-2 px-3 rounded-xl bg-[#FAF9F5] border border-[#DCE5F0]">
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-full bg-[#163252] text-white flex items-center justify-center font-bold text-xs">
                  MH
                </span>
                <div>
                  <p className="text-sm font-bold text-[#13294B]">{course.teacher}</p>
                  <p className="text-[11px] text-slate-500">Lead IGCSE Mathematics Educator</p>
                </div>
              </div>
              <span className="text-[10px] font-bold uppercase px-2.5 py-1 rounded-full bg-[#EEF4FA] text-[#163252] border border-[#DCE5F0]">
                Class Owner
              </span>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-[#163252]/20 pb-2">
              <h3 className="text-base font-bold text-[#13294B] math-serif">
                Students ({classroomOverview?.roster?.length || 0})
              </h3>
              {isTeacher && (
                <button
                  type="button"
                  onClick={onBackToDashboard}
                  className="text-xs font-bold text-[#163252] hover:underline"
                >
                  Approve / Assign Students on Home &rarr;
                </button>
              )}
            </div>

            {classroomLoading && !classroomOverview ? (
              <p className="text-xs text-slate-500 py-6 text-center">Loading class roster...</p>
            ) : !classroomOverview?.roster?.length ? (
              <div className="rounded-xl border border-dashed border-[#DCE5F0] p-8 text-center text-xs text-slate-500">
                No approved students in {course.name} yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-[#DCE5F0] rounded-xl overflow-hidden">
                {classroomOverview.roster.map((stu) => {
                  const portfolioStats = summarizeStudentPortfolio(
                    buildStudentPortfolioEntries(stu.studentId, classroomOverview.items || [])
                  );
                  const gradeRow = (classroomOverview.gradebook?.rows || []).find(
                    (r) => Number(r.studentId) === Number(stu.studentId)
                  );

                  return (
                    <button
                      key={stu.studentId}
                      type="button"
                      onClick={() => setPortfolioStudent(stu)}
                      className="w-full text-left flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-white hover:bg-[#FAF9F5] transition cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-8 h-8 rounded-full bg-[#EEF4FA] border border-[#DCE5F0] text-[#163252] flex items-center justify-center font-bold text-xs shrink-0">
                          {stu.studentName.slice(0, 2).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-[#13294B] truncate">
                            {stu.studentName}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            @{stu.studentUsername}
                            {stu.grade ? ` · ${stu.grade}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {portfolioStats.total > 0 && (
                          <>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                              {portfolioStats.handedIn}/{portfolioStats.total} Handed In
                            </span>
                            {portfolioStats.missing > 0 && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                                {portfolioStats.missing} Missed
                              </span>
                            )}
                            {gradeRow?.overallAvg !== null && gradeRow?.overallAvg !== undefined && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EEF4FA] text-[#163252] border border-[#C5D6E8]">
                                {gradeRow.overallAvg}% Avg
                              </span>
                            )}
                          </>
                        )}
                        {isTeacher && stu.email && (
                          <span className="hidden md:inline text-[11px] text-slate-500 font-mono">
                            {stu.email}
                          </span>
                        )}
                        <span className="text-[11px] font-bold text-[#163252] inline-flex items-center gap-0.5 pl-1">
                          Portfolio <ChevronRight size={13} />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'marks' && (
        <ClassroomMarksGrid
          courseTitle={course.name}
          isTeacher={isTeacher && !studentPreviewMode}
          overview={classroomOverview}
          onRefresh={loadCourseExtensions}
          onOpenFullAiGrader={(submissionId) => {
            setCourseFocusSubmissionId(submissionId || null);
            setActiveTab('homework');
          }}
        />
      )}

      {activeTab === 'materials' && (
        <div className="space-y-6">
          {quizNotice && (
            <div
              className={`px-4 py-3 rounded-xl text-xs font-semibold border flex items-center justify-between gap-2 ${
                /fail|error|could not|unable|exceed|invalid|required/i.test(quizNotice)
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <span>{quizNotice}</span>
              <button
                type="button"
                onClick={() => setQuizNotice(null)}
                className="text-[11px] opacity-75 hover:opacity-100 underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}
          {courseLessons.length > 0 && (
            <div className="bg-white rounded-2xl border border-[#DCE5F0] p-5 space-y-3 shadow-xs">
              <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-2.5">
                <h3 className="math-serif text-base font-bold text-[#13294B]">
                  Created Lessons ({courseLessons.length})
                </h3>
              </div>
              {editingCourseLesson && isTeacher && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      const res = await fetch(apiUrl(`/api/lessons/${editingCourseLesson.id}`), {
                        method: 'PUT',
                        headers: educatorAuthHeaders(),
                        body: JSON.stringify(editingCourseLesson),
                      });
                      const parsed = await safeParseJson<any>(res);
                      if (!parsed.ok) {
                        setQuizNotice(parsed.error || 'Could not update lesson.');
                        return;
                      }
                      setEditingCourseLesson(null);
                      setQuizNotice('Lesson updated successfully.');
                      await loadCourseExtensions();
                    } catch {
                      setQuizNotice('Network error updating lesson.');
                    }
                  }}
                  className="bg-[#FAF9F5] border border-[#1B365D]/30 rounded-xl p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#13294B]">Edit Lesson: {editingCourseLesson.name}</span>
                    <button type="button" onClick={() => setEditingCourseLesson(null)} className="text-xs text-slate-500">Cancel</button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={editingCourseLesson.name}
                      onChange={(e) => setEditingCourseLesson({ ...editingCourseLesson, name: e.target.value })}
                      className="px-2.5 py-1.5 rounded border border-slate-200 bg-white text-xs"
                      required
                    />
                    <input
                      type="datetime-local"
                      value={editingCourseLesson.deadline}
                      onChange={(e) => setEditingCourseLesson({ ...editingCourseLesson, deadline: e.target.value })}
                      className="px-2.5 py-1.5 rounded border border-slate-200 bg-white text-xs"
                    />
                    <input
                      type="url"
                      value={editingCourseLesson.youtubeUrl || ''}
                      onChange={(e) => setEditingCourseLesson({ ...editingCourseLesson, youtubeUrl: e.target.value })}
                      placeholder="YouTube Link"
                      className="px-2.5 py-1.5 rounded border border-slate-200 bg-white text-xs"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-[#163252] text-white text-xs font-bold">
                      Save Lesson
                    </button>
                  </div>
                </form>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {courseLessons.map((lesson) => (
                  <div
                    key={lesson.id}
                    id={`course-lesson-${lesson.id}`}
                    className={`rounded-xl border p-3.5 space-y-2 transition ${
                      highlightedLessonId === lesson.id
                        ? 'border-[#1B365D] bg-[#eef4fa] ring-2 ring-[#1B365D]/30'
                        : 'border-[#DCE5F0] bg-[#FAF9F5]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-[#13294B]">{lesson.name}</p>
                        <div className="flex flex-wrap gap-2 text-[11px] text-slate-600 mt-1">
                          {lesson.deadline && (
                            <span className="inline-flex items-center gap-1 text-amber-800 bg-amber-50 px-2 py-0.5 rounded">
                              <CalendarClock className="w-3 h-3" /> {new Date(lesson.deadline).toLocaleString('en-GB')}
                            </span>
                          )}
                          {lesson.quizMaxMarks > 0 && <span>Quiz: {lesson.quizMaxMarks}m</span>}
                          {lesson.homeworkMaxMarks > 0 && <span>HW: {lesson.homeworkMaxMarks}m</span>}
                        </div>
                      </div>
                      {isTeacher && !studentPreviewMode && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setEditingCourseLesson(lesson)}
                            className="px-2 py-1 rounded-lg border border-[#DCE5F0] bg-white hover:bg-[#EEF3F9] text-[#1B365D] text-[10px] font-bold inline-flex items-center gap-1"
                          >
                            <Pencil className="w-3 h-3" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await fetch(apiUrl(`/api/lessons/${lesson.id}`), {
                                  method: 'DELETE',
                                  headers: educatorAuthHeaders(),
                                });
                                const parsed = await safeParseJson<any>(res);
                                if (!parsed.ok) {
                                  setQuizNotice(parsed.error || 'Could not delete lesson.');
                                  return;
                                }
                                setQuizNotice(`Removed lesson "${lesson.name}".`);
                                await loadCourseExtensions();
                              } catch {
                                setQuizNotice('Network error deleting lesson.');
                              }
                            }}
                            className="px-2 py-1 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-[10px] font-bold inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" /> Remove
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-3 text-xs">
                      {lesson.quizFileUrl && (
                        <a
                          href={lesson.quizFileUrl.startsWith('/api/') ? apiUrl(lesson.quizFileUrl) : lesson.quizFileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-indigo-700 font-semibold hover:underline"
                        >
                          {lesson.quizFileName || lesson.quizTitle || 'Quiz File'}
                        </a>
                      )}
                      {lesson.homeworkFileUrl && (
                        <a
                          href={lesson.homeworkFileUrl.startsWith('/api/') ? apiUrl(lesson.homeworkFileUrl) : lesson.homeworkFileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-emerald-700 font-semibold hover:underline"
                        >
                          {lesson.homeworkFileName || lesson.homeworkTitle || 'Homework File'}
                        </a>
                      )}
                      {lesson.youtubeUrl && (
                        <a href={lesson.youtubeUrl} target="_blank" rel="noopener noreferrer" className="text-red-700 font-semibold hover:underline inline-flex items-center gap-1">
                          <Video className="w-3.5 h-3.5" /> Video Lesson
                        </a>
                      )}
                      {lesson.extraSheetsUrl && (
                        <a
                          href={lesson.extraSheetsUrl.startsWith('/api/') ? apiUrl(lesson.extraSheetsUrl) : lesson.extraSheetsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#1B365D] font-semibold hover:underline"
                        >
                          {lesson.extraSheetsFileName || lesson.extraSheetsTitle || 'Extra Sheet'}
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {playingVideo && (
            <div className="bg-slate-900 rounded-2xl overflow-hidden border border-slate-800 shadow-lg">
              <div className="flex items-center justify-between px-4 py-3 text-white border-b border-slate-800">
                <div>
                  <p className="text-sm font-bold">{playingVideo.title}</p>
                  <p className="text-[11px] text-slate-400">YouTube Lesson Player · {playingVideo.duration}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setPlayingVideo(null)}
                  className="text-xs px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                >
                  Close Player
                </button>
              </div>
              {toYouTubeEmbedUrl(playingVideo.youtubeUrl || playingVideo.url) ? (
                <div className="aspect-video w-full bg-black">
                  <iframe
                    className="w-full h-full"
                    src={toYouTubeEmbedUrl(playingVideo.youtubeUrl || playingVideo.url) || ''}
                    title={playingVideo.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : (
                <div className="p-6 text-center text-slate-300 text-xs">
                  Invalid or missing YouTube link for this lesson.
                </div>
              )}
            </div>
          )}

          {/* Lined Expandable Folder & Sub-Folder Tree */}
          {(() => {
            const simulatingStudent = isTeacher && studentPreviewMode;
            const displayedMajors = simulatingStudent
              ? courseFolders.filter((f) => !f.hiddenForStudents)
              : courseFolders;

            const openFolderInlineAction = (
              majorId: string,
              subId: string,
              mode: 'material' | 'video',
              defaultHidden: boolean
            ) => {
              const isSame =
                inlineUploadTarget?.majorFolderId === majorId &&
                inlineUploadTarget?.subFolderId === subId &&
                inlineUploadTarget?.mode === mode;
              setSelectedMajorFolderId(majorId);
              if (subId !== 'root') setSelectedSubFolderId(subId);
              if (isSame) {
                setInlineUploadTarget(null);
                return;
              }
              setExpandedMajorIds((prev) => ({ ...prev, [majorId]: true }));
              if (subId !== 'root') {
                setExpandedSubIds((prev) => ({ ...prev, [`${majorId}::${subId}`]: true }));
              }
              setInlineUploadTarget({ majorFolderId: majorId, subFolderId: subId, mode });
              if (mode === 'material') {
                setInlineMatTitle('');
                setInlineMatUrl('');
                setInlineMatFile(null);
                setInlineMatFileBase64(null);
                setInlineMatCategory('explain');
                setInlineMatIsA3(false);
                setInlineMatHidden(defaultHidden);
              } else {
                setInlineVidTitle('');
                setInlineVidUrl('');
                setInlineVidDuration('25:00');
                setInlineVidHidden(defaultHidden);
              }
            };

            const renderInlineActionForm = (majorId: string, subId: string, folderLabel: string) => {
              if (
                !isTeacher ||
                simulatingStudent ||
                inlineUploadTarget?.majorFolderId !== majorId ||
                inlineUploadTarget?.subFolderId !== subId
              ) {
                return null;
              }
              if (inlineUploadTarget.mode === 'video') {
                return (
                  <form
                    onSubmit={handleInlineVideoUpload}
                    className="bg-white rounded-xl border border-[#1B365D]/30 p-3 space-y-2.5 shadow-2xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#13294B] inline-flex items-center gap-1.5">
                        <Video className="w-3.5 h-3.5 text-red-600" />
                        Add Video Link into {folderLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => setInlineVidHidden((prev) => !prev)}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border transition inline-flex items-center gap-1 ${
                          inlineVidHidden
                            ? 'bg-amber-50 text-amber-800 border-amber-300'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {inlineVidHidden ? (
                          <>
                            <EyeOff className="w-3 h-3" /> Hidden from Students
                          </>
                        ) : (
                          <>
                            <Eye className="w-3 h-3" /> Visible to Students
                          </>
                        )}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <input
                        type="text"
                        value={inlineVidTitle}
                        onChange={(e) => setInlineVidTitle(e.target.value)}
                        placeholder="Video Lesson Title"
                        className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-[11px]"
                        required
                      />
                      <input
                        type="url"
                        value={inlineVidUrl}
                        onChange={(e) => setInlineVidUrl(e.target.value)}
                        placeholder="https://www.youtube.com/watch?v=..."
                        className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-gray-200 text-[11px]"
                        required
                      />
                      <input
                        type="text"
                        value={inlineVidDuration}
                        onChange={(e) => setInlineVidDuration(e.target.value)}
                        placeholder="25:00"
                        className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-[11px]"
                      />
                    </div>
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setInlineUploadTarget(null)}
                        className="px-2.5 py-1 rounded-lg border border-gray-200 bg-white text-[11px] text-slate-600 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={uploadingInlineVid || !inlineVidTitle.trim() || !inlineVidUrl.trim()}
                        className="px-3 py-1 rounded-lg bg-[#1B365D] hover:bg-[#13294B] disabled:opacity-50 text-white text-[11px] font-bold transition"
                      >
                        {uploadingInlineVid ? 'Saving...' : 'Add Video Link'}
                      </button>
                    </div>
                  </form>
                );
              }
              return (
                <form
                  onSubmit={handleInlineSubUpload}
                  className="bg-white rounded-xl border border-[#1B365D]/30 p-3 space-y-2.5 shadow-2xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#13294B]">
                      Upload Material into {folderLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (inlineMatCategory !== 'resource') {
                          setInlineMatHidden((prev) => !prev);
                        }
                      }}
                      disabled={inlineMatCategory === 'resource'}
                      title="Toggle whether students can see this uploaded material"
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border transition inline-flex items-center gap-1 ${
                        inlineMatCategory === 'resource' || inlineMatHidden
                          ? 'bg-amber-50 text-amber-800 border-amber-300'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      {inlineMatCategory === 'resource' || inlineMatHidden ? (
                        <>
                          <EyeOff className="w-3 h-3" /> Hidden from Students
                        </>
                      ) : (
                        <>
                          <Eye className="w-3 h-3" /> Visible to Students
                        </>
                      )}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      value={inlineMatCategory}
                      onChange={(e) => {
                        const val = e.target.value as 'explain' | 'homework' | 'resource';
                        setInlineMatCategory(val);
                        if (val === 'resource') setInlineMatHidden(true);
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-[11px] font-semibold"
                    >
                      <option value="explain">Explain Notes</option>
                      <option value="homework">Homework (HW) PDF</option>
                      <option value="resource">Educator Model Key</option>
                    </select>
                    <input
                      type="text"
                      value={inlineMatTitle}
                      onChange={(e) => setInlineMatTitle(e.target.value)}
                      placeholder="Material / PDF Title"
                      className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-[11px]"
                      required
                    />
                    <input
                      type="url"
                      value={inlineMatUrl}
                      onChange={(e) => setInlineMatUrl(e.target.value)}
                      placeholder="Optional URL (or choose PDF)"
                      className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-[11px]"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <label className="px-2.5 py-1 rounded-lg bg-[#EEF3F9] hover:bg-[#DCE5F0] border border-[#C5D6E8] text-[#1B365D] text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1">
                        <Upload className="w-3 h-3" />
                        <span>{inlineMatFile ? inlineMatFile.name : 'Choose PDF / File'}</span>
                        <input
                          type="file"
                          accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.png,.jpg,.jpeg"
                          onChange={handleSelectInlineMaterialFile}
                          className="hidden"
                        />
                      </label>
                      <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={inlineMatIsA3}
                          onChange={(e) => setInlineMatIsA3(e.target.checked)}
                        />
                        <span>A3 Spread</span>
                      </label>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setInlineUploadTarget(null)}
                        className="px-2.5 py-1 rounded-lg border border-gray-200 bg-white text-[11px] text-slate-600 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={uploadingInline || (!inlineMatFileBase64 && !inlineMatUrl.trim())}
                        className="px-3 py-1 rounded-lg bg-[#1B365D] hover:bg-[#13294B] disabled:opacity-50 text-white text-[11px] font-bold transition"
                      >
                        {uploadingInline ? 'Uploading...' : 'Publish to Folder'}
                      </button>
                    </div>
                  </div>
                </form>
              );
            };

            const renderFolderItems = (folderVideos: CourseVideo[], folderMats: CourseMaterial[]) => (
              <>
                {folderVideos.map((vid) => {
                  const vidHidden = Boolean(vid.hiddenForStudents);
                  return (
                    <div
                      key={vid.id}
                      className={`flex flex-wrap items-center justify-between gap-2.5 px-3 py-2 bg-white rounded-lg border transition ${
                        vidHidden && !simulatingStudent
                          ? 'border-dashed border-slate-300 opacity-80'
                          : 'border-[#E5E7EB] hover:border-red-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 bg-red-50 text-red-600 rounded-lg flex items-center justify-center shrink-0">
                          <Video className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">{vid.title}</p>
                          <p className="text-[11px] text-slate-500">Video Link &middot; {vid.duration}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isTeacher && !simulatingStudent && vid.id.startsWith('yt_') && (
                          <button
                            type="button"
                            onClick={() => handleToggleVideoVisibility(vid.id, !vidHidden)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition inline-flex items-center gap-1 ${
                              vidHidden
                                ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            }`}
                          >
                            {vidHidden ? <EyeOff className="w-2.5 h-2.5" /> : <Eye className="w-2.5 h-2.5" />}
                            {vidHidden ? 'Hidden' : 'Visible'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPlayingVideo(vid)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition"
                        >
                          Watch Video
                        </button>
                        {isTeacher && !simulatingStudent && (
                          <button
                            type="button"
                            onClick={() => handleDeleteCourseVideo(vid.id)}
                            title="Delete video"
                            className="px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 rounded-lg transition inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" /> Delete
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {folderMats.map((mat) => {
                  const matHidden = Boolean(mat.hiddenForStudents || mat.teacherOnly);
                  return (
                    <div
                      key={mat.id}
                      className={`flex flex-wrap items-center justify-between gap-2.5 px-3 py-2 bg-white rounded-lg border transition ${
                        matHidden && !simulatingStudent
                          ? 'border-dashed border-slate-300 opacity-80'
                          : 'border-[#E5E7EB] hover:border-[#1B365D]/30'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 bg-[#EEF3F9] rounded-lg flex items-center justify-center shrink-0">
                          <FileText className="w-4 h-4 text-[#1B365D]" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">{mat.title}</p>
                          <p className="text-[11px] text-slate-500">
                            {mat.type.toUpperCase()} &middot;{' '}
                            {mat.category === 'homework'
                              ? 'Homework (HW)'
                              : mat.teacherOnly
                              ? 'Educator Key'
                              : 'Explain'}{' '}
                            &middot; {mat.size}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isTeacher && !simulatingStudent && (mat as any).isCustom && (
                          <button
                            type="button"
                            onClick={() => handleToggleMaterialVisibility(mat.id, !matHidden)}
                            title={
                              matHidden
                                ? 'Hidden from students — click to show'
                                : 'Visible to students — click to hide'
                            }
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition inline-flex items-center gap-1 ${
                              matHidden
                                ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            }`}
                          >
                            {matHidden ? (
                              <>
                                <EyeOff className="w-2.5 h-2.5" /> Hidden
                              </>
                            ) : (
                              <>
                                <Eye className="w-2.5 h-2.5" /> Visible
                              </>
                            )}
                          </button>
                        )}
                        {mat.url && mat.url !== '#' && sanitizeSafeHref(mat.url) ? (
                          mat.url.startsWith('/api/') && matHidden ? (
                            <button
                              type="button"
                              onClick={() => void openEducatorProtectedUrl(mat.url).catch(() => {})}
                              className="px-2.5 py-1 text-[11px] font-semibold text-[#1B365D] bg-[#EEF3F9] hover:bg-[#DCE5F0] rounded-lg transition"
                            >
                              Open Protected PDF
                            </button>
                          ) : (
                            <a
                              href={mat.url.startsWith('/api/') ? apiUrl(mat.url) : sanitizeSafeHref(mat.url) || '#'}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1 text-[11px] font-semibold text-[#1B365D] bg-[#EEF3F9] hover:bg-[#DCE5F0] rounded-lg transition"
                            >
                              Open PDF / Link
                            </a>
                          )
                        ) : (
                          <span className="px-2 py-1 text-[10px] font-medium text-gray-400 bg-[#f7f9fc] rounded-lg">
                            Template Item
                          </span>
                        )}
                        {mat.category === 'homework' && !isParent && (
                          <button
                            type="button"
                            onClick={() => setActiveTab('homework')}
                            className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#1B365D] hover:bg-[#13294B] rounded-lg transition"
                          >
                            Submit Solved PDF
                          </button>
                        )}
                        {isTeacher && !simulatingStudent && (
                          <button
                            type="button"
                            onClick={() => handleDeleteCourseMaterial(mat.id)}
                            title="Delete item"
                            className="px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 rounded-lg transition inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" /> Delete
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </>
            );

            return (
              <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3">
                  <div>
                    <h3 className="math-serif text-base font-bold text-[#13294B]">
                      Course Content &amp; Folders ({displayedMajors.length} Units)
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {isTeacher && !simulatingStudent
                        ? 'Upload materials or add video links directly inside any unit folder or sub-folder.'
                        : 'Expand a unit and subfolder below to watch videos and open your notes and homework sheets.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {isTeacher && !simulatingStudent && (
                      <button
                        type="button"
                        onClick={() => {
                          setCreatingFolderTarget(
                            creatingFolderTarget && !creatingFolderTarget.majorFolderId ? null : {}
                          );
                          setNewFolderName('');
                        }}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition inline-flex items-center gap-1 ${
                          creatingFolderTarget && !creatingFolderTarget.majorFolderId
                            ? 'bg-[#1B365D] text-white border-[#1B365D]'
                            : 'bg-[#EEF3F9] text-[#1B365D] border-[#C5D6E8] hover:bg-[#DFE9F5]'
                        }`}
                      >
                        <FolderPlus className="w-3.5 h-3.5" /> + New Folder
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const anyOpen = Object.values(expandedMajorIds).some(Boolean);
                        if (anyOpen) {
                          setExpandedMajorIds({});
                          setExpandedSubIds({});
                        } else {
                          const allOpen: Record<string, boolean> = {};
                          for (const f of displayedMajors) allOpen[f.id] = true;
                          setExpandedMajorIds(allOpen);
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] bg-[#FAF9F5] hover:bg-[#EEF3F9] text-[11px] font-semibold text-[#1B365D] transition"
                    >
                      {Object.values(expandedMajorIds).some(Boolean) ? 'Collapse All' : 'Expand All Units'}
                    </button>
                    {isTeacher && (
                      <div className="inline-flex rounded-lg border border-[#E5E7EB] overflow-hidden text-[11px] font-semibold">
                        <button
                          type="button"
                          onClick={() => setStudentPreviewMode(false)}
                          className={`px-2.5 py-1.5 transition ${
                            !studentPreviewMode
                              ? 'bg-[#1B365D] text-white'
                              : 'bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          Teacher View
                        </button>
                        <button
                          type="button"
                          onClick={() => setStudentPreviewMode(true)}
                          className={`px-2.5 py-1.5 transition ${
                            studentPreviewMode
                              ? 'bg-[#1B365D] text-white'
                              : 'bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          Student Preview
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {isTeacher && !simulatingStudent && creatingFolderTarget && !creatingFolderTarget.majorFolderId && (
                  <form
                    onSubmit={handleCreateFolder}
                    className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-[#EEF3F9]/70 border border-[#C5D6E8]"
                  >
                    <FolderPlus className="w-4 h-4 text-[#1B365D] shrink-0" />
                    <input
                      type="text"
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      placeholder="New unit folder name (starts Hidden by default)..."
                      className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-[#C5D6E8] bg-white text-xs text-slate-900 outline-none focus:border-[#1B365D]"
                      autoFocus
                      required
                    />
                    <button
                      type="submit"
                      disabled={savingNewFolder}
                      className="px-3.5 py-1.5 rounded-lg bg-[#1B365D] hover:bg-[#13294B] text-white text-xs font-bold transition disabled:opacity-60"
                    >
                      {savingNewFolder ? 'Creating...' : 'Create Folder'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingFolderTarget(null);
                        setNewFolderName('');
                      }}
                      className="px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-gray-600 hover:bg-gray-50"
                    >
                      Cancel
                    </button>
                  </form>
                )}

                {simulatingStudent && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                    <span>
                      <strong>Student Preview active:</strong> Hidden folders and sub-folders are concealed exactly as students see them.
                    </span>
                    <button
                      type="button"
                      onClick={() => setStudentPreviewMode(false)}
                      className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 shrink-0"
                    >
                      Exit Preview
                    </button>
                  </div>
                )}

                {displayedMajors.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                    No visible folders in this course yet.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {displayedMajors.map((major, idx) => {
                      const isMajorOpen = Boolean(expandedMajorIds[major.id]);
                      const itemsInMajor = visibleMaterials.filter(
                        (m) => resolveMaterialMajorId(m) === major.id
                      );
                      const videosInMajor = visibleVideos.filter((v) => (v.majorFolderId || 'mf-1') === major.id);
                      const homeworksInMajor = (classroomOverview?.items || []).filter(
                        (item) =>
                          item.kind === 'homework' &&
                          (!simulatingStudent && isTeacher ? true : item.status !== 'draft') &&
                          (item.topicId === major.id || (!item.topicId && /homework/i.test(major.name)))
                      );
                      const rootMats = itemsInMajor.filter((m) => resolveMaterialSubId(m) === 'root');
                      const rootVideos = videosInMajor.filter((v) => !v.subFolderId || v.subFolderId === 'root');
                      const visibleSubs = simulatingStudent
                        ? major.subFolders.filter((sf) => !sf.hiddenForStudents)
                        : major.subFolders;
                      const isEditingThis =
                        renamingFolderTarget?.majorFolderId === major.id &&
                        !renamingFolderTarget?.subFolderId;

                      return (
                        <div
                          key={major.id}
                          className={`rounded-xl border transition ${
                            major.hiddenForStudents && !simulatingStudent
                              ? 'bg-slate-50 border-dashed border-slate-300 opacity-80'
                              : selectedMajorFolderId === major.id
                              ? 'bg-white border-[#1B365D]/40 shadow-2xs'
                              : 'bg-white border-[#E5E7EB]'
                          }`}
                        >
                          {/* Major Folder Row */}
                          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                            {isEditingThis ? (
                              <form onSubmit={handleSaveFolderRename} className="flex flex-1 items-center gap-2">
                                <input
                                  type="text"
                                  value={renameDraftText}
                                  onChange={(e) => setRenameDraftText(e.target.value)}
                                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#1B365D] text-xs bg-white outline-none"
                                  autoFocus
                                  required
                                />
                                <button
                                  type="submit"
                                  disabled={savingRename}
                                  className="px-3 py-1.5 rounded-lg bg-[#1B365D] text-white text-[11px] font-bold"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRenamingFolderTarget(null)}
                                  className="px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-[11px] text-gray-600"
                                >
                                  Cancel
                                </button>
                              </form>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setExpandedMajorIds((prev) => ({
                                      ...prev,
                                      [major.id]: !prev[major.id],
                                    }));
                                    setSelectedMajorFolderId(major.id);
                                    setSelectedSubFolderId('all');
                                  }}
                                  className="flex items-center gap-2.5 text-left flex-1 min-w-0"
                                >
                                  {isMajorOpen ? (
                                    <ChevronDown className="w-4 h-4 text-[#1B365D] shrink-0" />
                                  ) : (
                                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                                  )}
                                  {isMajorOpen ? (
                                    <FolderOpen className="w-4 h-4 text-[#1B365D] shrink-0" />
                                  ) : (
                                    <Folder className="w-4 h-4 text-[#1B365D] shrink-0" />
                                  )}
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#EEF3F9] text-[#1B365D] shrink-0">
                                    {String(idx + 1).padStart(2, '0')}
                                  </span>
                                  <span className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                                    {major.name}
                                  </span>
                                  <span className="text-[11px] text-slate-400 font-medium shrink-0">
                                    {visibleSubs.length} subfolders &middot; {itemsInMajor.length} file{itemsInMajor.length === 1 ? '' : 's'}
                                    {homeworksInMajor.length > 0 ? ` · ${homeworksInMajor.length} homework${homeworksInMajor.length === 1 ? '' : 's'}` : ''}
                                    {videosInMajor.length > 0 ? ` · ${videosInMajor.length} video${videosInMajor.length === 1 ? '' : 's'}` : ''}
                                  </span>
                                </button>

                                {isTeacher && !simulatingStudent && (
                                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openFolderInlineAction(major.id, 'root', 'material', Boolean(major.hiddenForStudents))
                                      }
                                      title="Upload PDF or Material directly into this unit folder"
                                      className={`px-2 py-1 rounded-lg border text-[10px] font-bold transition inline-flex items-center gap-1 ${
                                        inlineUploadTarget?.majorFolderId === major.id &&
                                        inlineUploadTarget?.subFolderId === 'root' &&
                                        inlineUploadTarget?.mode === 'material'
                                          ? 'bg-[#1B365D] text-white border-[#1B365D]'
                                          : 'bg-white text-[#1B365D] border-[#DCE5F0] hover:bg-[#EEF3F9]'
                                      }`}
                                    >
                                      <Upload className="w-2.5 h-2.5" /> + Material
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openFolderInlineAction(major.id, 'root', 'video', Boolean(major.hiddenForStudents))
                                      }
                                      title="Add a YouTube video link directly into this unit folder"
                                      className={`px-2 py-1 rounded-lg border text-[10px] font-bold transition inline-flex items-center gap-1 ${
                                        inlineUploadTarget?.majorFolderId === major.id &&
                                        inlineUploadTarget?.subFolderId === 'root' &&
                                        inlineUploadTarget?.mode === 'video'
                                          ? 'bg-red-600 text-white border-red-600'
                                          : 'bg-white text-red-700 border-red-200 hover:bg-red-50'
                                      }`}
                                    >
                                      <Video className="w-2.5 h-2.5" /> + Video
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleToggleFolderVisibility(major.id, null, !major.hiddenForStudents)
                                      }
                                      title={
                                        major.hiddenForStudents
                                          ? 'Hidden from students — click to show'
                                          : 'Visible to students — click to hide'
                                      }
                                      className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition inline-flex items-center gap-1 ${
                                        major.hiddenForStudents
                                          ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                                          : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                      }`}
                                    >
                                      {major.hiddenForStudents ? (
                                        <>
                                          <EyeOff className="w-3 h-3" /> Hidden
                                        </>
                                      ) : (
                                        <>
                                          <Eye className="w-3 h-3" /> Visible
                                        </>
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRenamingFolderTarget({ majorFolderId: major.id });
                                        setRenameDraftText(major.name);
                                      }}
                                      className="px-2 py-1 rounded-lg border border-[#E5E7EB] bg-[#FAF9F5] hover:bg-[#EEF3F9] text-[10px] font-semibold text-[#1B365D] inline-flex items-center gap-1 transition"
                                    >
                                      <Pencil className="w-2.5 h-2.5" /> Rename
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCreatingFolderTarget(
                                          creatingFolderTarget?.majorFolderId === major.id
                                            ? null
                                            : { majorFolderId: major.id }
                                        );
                                        setNewFolderName('');
                                        setExpandedMajorIds((prev) => ({ ...prev, [major.id]: true }));
                                      }}
                                      title="Add a new sub-folder inside this unit folder"
                                      className={`px-2 py-1 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 transition ${
                                        creatingFolderTarget?.majorFolderId === major.id
                                          ? 'bg-[#1B365D] text-white border-[#1B365D]'
                                          : 'bg-white text-[#1B365D] border-[#DCE5F0] hover:bg-[#EEF3F9]'
                                      }`}
                                    >
                                      <FolderPlus className="w-2.5 h-2.5" /> + Sub-Folder
                                    </button>
                                    {deletingFolderKey === `major:${major.id}` ? (
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => void handleDeleteFolder(major.id)}
                                          className="px-2 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[10px] font-bold"
                                        >
                                          Confirm Delete
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setDeletingFolderKey(null)}
                                          className="px-2 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 text-[10px] font-semibold"
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setDeletingFolderKey(`major:${major.id}`)}
                                        title="Delete this unit folder"
                                        className="px-2 py-1 rounded-lg border border-red-200 bg-red-50/70 hover:bg-red-100 text-[10px] font-bold text-red-700 inline-flex items-center gap-1 transition"
                                      >
                                        <Trash2 className="w-2.5 h-2.5" /> Delete
                                      </button>
                                    )}
                                  </div>
                                )}
                              </>
                            )}
                          </div>

                          {/* Nested Folder Direct Items & Sub-Folders with Left Hierarchy Connector Line */}
                          {isMajorOpen && (
                            <div className="ms-5 ps-3.5 border-s-2 border-[#DCE5F0] pb-3 pe-3 space-y-2">
                              {isTeacher &&
                                !simulatingStudent &&
                                creatingFolderTarget?.majorFolderId === major.id && (
                                  <form
                                    onSubmit={handleCreateFolder}
                                    className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-[#EEF3F9]/70 border border-[#C5D6E8]"
                                  >
                                    <FolderPlus className="w-3.5 h-3.5 text-[#1B365D] shrink-0" />
                                    <input
                                      type="text"
                                      value={newFolderName}
                                      onChange={(e) => setNewFolderName(e.target.value)}
                                      placeholder={`New sub-folder inside ${major.name} (starts Hidden)...`}
                                      className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg border border-[#C5D6E8] bg-white text-xs text-slate-900 outline-none focus:border-[#1B365D]"
                                      autoFocus
                                      required
                                    />
                                    <button
                                      type="submit"
                                      disabled={savingNewFolder}
                                      className="px-3 py-1.5 rounded-lg bg-[#1B365D] hover:bg-[#13294B] text-white text-[11px] font-bold disabled:opacity-60"
                                    >
                                      {savingNewFolder ? 'Creating...' : 'Create Sub-Folder'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCreatingFolderTarget(null);
                                        setNewFolderName('');
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-[11px] font-semibold text-gray-600"
                                    >
                                      Cancel
                                    </button>
                                  </form>
                                )}
                              {renderInlineActionForm(major.id, 'root', `Unit ${idx + 1}: ${major.name}`)}
                              {homeworksInMajor.length > 0 && (
                                <div className="space-y-1.5">
                                  {homeworksInMajor.map((hw) => {
                                    const pdfHref = (hw as any).worksheetPdfUrl || hw.attachments?.[0]?.url;
                                    const pdfLabel = (hw as any).worksheetPdfName || hw.attachments?.[0]?.name || `${hw.title}.pdf`;
                                    return (
                                      <div
                                        key={hw.id}
                                        className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl border border-[#C5D6E8] bg-[#EEF3F9]/60 hover:bg-[#EEF3F9] transition"
                                      >
                                        <div className="min-w-0 flex-1 space-y-0.5">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#1B365D] text-white">
                                              Homework
                                            </span>
                                            {hw.status === 'draft' && (
                                              <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                                                Draft
                                              </span>
                                            )}
                                            <span className="text-xs font-bold text-[#13294B] truncate">{hw.title}</span>
                                          </div>
                                          <div className="text-[10px] text-slate-500 flex flex-wrap items-center gap-2">
                                            {hw.dueDate && (
                                              <span>Due: {new Date(hw.dueDate).toLocaleString('en-GB')}</span>
                                            )}
                                            {hw.maxMarks ? <span>&middot; {hw.maxMarks} marks</span> : null}
                                          </div>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                          {pdfHref && sanitizeSafeHref(pdfHref) && (
                                            <a
                                              href={
                                                pdfHref.startsWith('/api/')
                                                  ? `${apiUrl(pdfHref)}?download=1`
                                                  : sanitizeSafeHref(pdfHref) || '#'
                                              }
                                              download={pdfLabel}
                                              className="px-2.5 py-1 rounded-lg border border-[#C5D6E8] bg-white hover:bg-slate-50 text-[#1B365D] text-[10px] font-bold inline-flex items-center gap-1"
                                            >
                                              <Download className="w-3 h-3" /> PDF
                                            </a>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setCourseFocusAssignmentId(hw.id);
                                              setActiveTab('homework');
                                            }}
                                            className="px-2.5 py-1 rounded-lg bg-[#1B365D] hover:bg-[#13294B] text-white text-[10px] font-bold inline-flex items-center gap-1"
                                          >
                                            Open &amp; Submit &rarr;
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                              {(rootVideos.length > 0 || rootMats.length > 0) && (
                                <div className="space-y-1.5">
                                  {renderFolderItems(rootVideos, rootMats)}
                                </div>
                              )}

                              {visibleSubs.map((sub, sIdx) => {
                                const subKey = `${major.id}::${sub.id}`;
                                const subItems = itemsInMajor.filter((m) => resolveMaterialSubId(m) === sub.id);
                                const subVideos = videosInMajor.filter((v) => v.subFolderId === sub.id);
                                const isSubOpen = Boolean(expandedSubIds[subKey]);
                                const isEditingSub =
                                  renamingFolderTarget?.majorFolderId === major.id &&
                                  renamingFolderTarget?.subFolderId === sub.id;

                                return (
                                  <div
                                    key={sub.id}
                                    className={`rounded-lg border transition ${
                                      sub.hiddenForStudents && !simulatingStudent
                                        ? 'bg-slate-100/80 border-dashed border-slate-300 opacity-75'
                                        : selectedMajorFolderId === major.id && selectedSubFolderId === sub.id
                                        ? 'bg-[#F8FAFD] border-[#1B365D]/40'
                                        : 'bg-[#FAF9F5] border-[#E5E7EB]'
                                    }`}
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                                      {isEditingSub ? (
                                        <form onSubmit={handleSaveFolderRename} className="flex flex-1 items-center gap-1.5">
                                          <input
                                            type="text"
                                            value={renameDraftText}
                                            onChange={(e) => setRenameDraftText(e.target.value)}
                                            className="flex-1 px-2 py-1 rounded border border-[#1B365D] text-xs bg-white outline-none"
                                            autoFocus
                                            required
                                          />
                                          <button
                                            type="submit"
                                            disabled={savingRename}
                                            className="px-2.5 py-1 rounded bg-[#1B365D] text-white text-[10px] font-bold"
                                          >
                                            Save
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setRenamingFolderTarget(null)}
                                            className="px-2 py-1 rounded border border-gray-300 bg-white text-[10px]"
                                          >
                                            Cancel
                                          </button>
                                        </form>
                                      ) : (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setSelectedMajorFolderId(major.id);
                                              setSelectedSubFolderId(sub.id);
                                              setExpandedSubIds((prev) => ({
                                                ...prev,
                                                [subKey]: !prev[subKey],
                                              }));
                                            }}
                                            className="flex items-center gap-2 text-left flex-1 min-w-0"
                                          >
                                            {isSubOpen ? (
                                              <ChevronDown className="w-3.5 h-3.5 text-[#1B365D] shrink-0" />
                                            ) : (
                                              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                            )}
                                            <span className="text-[10px] font-bold text-slate-400 shrink-0">
                                              #{sIdx + 1}
                                            </span>
                                            <span className="text-xs font-semibold text-slate-800 truncate">
                                              {sub.name}
                                            </span>
                                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600 font-semibold shrink-0">
                                              {subItems.length} file{subItems.length === 1 ? '' : 's'}
                                              {subVideos.length > 0 ? ` · ${subVideos.length} vid` : ''}
                                            </span>
                                          </button>

                                          {isTeacher && !simulatingStudent && (
                                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  openFolderInlineAction(
                                                    major.id,
                                                    sub.id,
                                                    'material',
                                                    Boolean(sub.hiddenForStudents || major.hiddenForStudents)
                                                  )
                                                }
                                                title="Upload PDF or Link directly into this sub-folder"
                                                className={`px-1.5 py-0.5 rounded border text-[10px] font-bold transition inline-flex items-center gap-1 ${
                                                  inlineUploadTarget?.majorFolderId === major.id &&
                                                  inlineUploadTarget?.subFolderId === sub.id &&
                                                  inlineUploadTarget?.mode === 'material'
                                                    ? 'bg-[#1B365D] text-white border-[#1B365D]'
                                                    : 'bg-white text-[#1B365D] border-[#DCE5F0] hover:bg-[#EEF3F9]'
                                                }`}
                                              >
                                                <Upload className="w-2.5 h-2.5" /> + Material
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  openFolderInlineAction(
                                                    major.id,
                                                    sub.id,
                                                    'video',
                                                    Boolean(sub.hiddenForStudents || major.hiddenForStudents)
                                                  )
                                                }
                                                title="Add a YouTube Video Link directly into this sub-folder"
                                                className={`px-1.5 py-0.5 rounded border text-[10px] font-bold transition inline-flex items-center gap-1 ${
                                                  inlineUploadTarget?.majorFolderId === major.id &&
                                                  inlineUploadTarget?.subFolderId === sub.id &&
                                                  inlineUploadTarget?.mode === 'video'
                                                    ? 'bg-red-600 text-white border-red-600'
                                                    : 'bg-white text-red-700 border-red-200 hover:bg-red-50'
                                                }`}
                                              >
                                                <Video className="w-2.5 h-2.5" /> + Video
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleToggleFolderVisibility(
                                                    major.id,
                                                    sub.id,
                                                    !sub.hiddenForStudents
                                                  )
                                                }
                                                title={
                                                  sub.hiddenForStudents
                                                    ? 'Hidden from students — click to show'
                                                    : 'Visible to students — click to hide'
                                                }
                                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition inline-flex items-center gap-1 ${
                                                  sub.hiddenForStudents
                                                    ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                                }`}
                                              >
                                                {sub.hiddenForStudents ? (
                                                  <>
                                                    <EyeOff className="w-2.5 h-2.5" /> Hidden
                                                  </>
                                                ) : (
                                                  <>
                                                    <Eye className="w-2.5 h-2.5" /> Visible
                                                  </>
                                                )}
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setRenamingFolderTarget({
                                                    majorFolderId: major.id,
                                                    subFolderId: sub.id,
                                                  });
                                                  setRenameDraftText(sub.name);
                                                }}
                                                title="Rename Sub-Folder"
                                                className="px-1.5 py-0.5 rounded border border-[#E5E7EB] bg-white hover:bg-[#EEF3F9] text-[10px] font-semibold text-[#1B365D] inline-flex items-center gap-1"
                                              >
                                                <Pencil className="w-2.5 h-2.5" /> Rename
                                              </button>
                                              {deletingFolderKey === `sub:${major.id}::${sub.id}` ? (
                                                <div className="flex items-center gap-1">
                                                  <button
                                                    type="button"
                                                    onClick={() => void handleDeleteFolder(major.id, sub.id)}
                                                    className="px-2 py-0.5 rounded bg-red-600 hover:bg-red-700 text-white text-[10px] font-bold"
                                                  >
                                                    Confirm
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() => setDeletingFolderKey(null)}
                                                    className="px-2 py-0.5 rounded bg-gray-100 hover:bg-gray-200 text-gray-700 text-[10px] font-semibold"
                                                  >
                                                    Cancel
                                                  </button>
                                                </div>
                                              ) : (
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setDeletingFolderKey(`sub:${major.id}::${sub.id}`)
                                                  }
                                                  title="Delete Sub-Folder"
                                                  className="px-1.5 py-0.5 rounded border border-red-200 bg-red-50/70 hover:bg-red-100 text-[10px] font-bold text-red-700 inline-flex items-center gap-1"
                                                >
                                                  <Trash2 className="w-2.5 h-2.5" /> Delete
                                                </button>
                                              )}
                                            </div>
                                          )}
                                        </>
                                      )}
                                    </div>

                                    {/* Nested Upload Tool & Videos/Files Inside Sub-Folder with Connector Line */}
                                    {(isSubOpen ||
                                      (isTeacher &&
                                        !simulatingStudent &&
                                        inlineUploadTarget?.majorFolderId === major.id &&
                                        inlineUploadTarget?.subFolderId === sub.id)) && (
                                      <div className="ms-4 ps-3 border-s-2 border-[#E5E7EB] pb-2.5 pe-2.5 space-y-2">
                                        {renderInlineActionForm(major.id, sub.id, `Sub #${sIdx + 1}: ${sub.name}`)}

                                        {subItems.length === 0 && subVideos.length === 0 ? (
                                          <div className="px-3 py-2 rounded-lg bg-white border border-dashed border-slate-200 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
                                            <span>No files or videos inside this subfolder yet.</span>
                                            {isTeacher && !simulatingStudent && (
                                              <div className="flex items-center gap-3">
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    openFolderInlineAction(
                                                      major.id,
                                                      sub.id,
                                                      'material',
                                                      Boolean(sub.hiddenForStudents || major.hiddenForStudents)
                                                    )
                                                  }
                                                  className="text-[#1B365D] font-semibold hover:underline inline-flex items-center gap-1"
                                                >
                                                  <Upload className="w-3 h-3" /> Upload file
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    openFolderInlineAction(
                                                      major.id,
                                                      sub.id,
                                                      'video',
                                                      Boolean(sub.hiddenForStudents || major.hiddenForStudents)
                                                    )
                                                  }
                                                  className="text-red-700 font-semibold hover:underline inline-flex items-center gap-1"
                                                >
                                                  <Video className="w-3 h-3" /> Add video link
                                                </button>
                                              </div>
                                            )}
                                          </div>
                                        ) : (
                                          renderFolderItems(subVideos, subItems)
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {isTeacher && (
            <form onSubmit={handleUploadCourseMaterial} className="bg-white rounded-2xl border border-[#d3dfec] p-4 space-y-3 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#163252]">
                  + Upload PDF, Worksheet or Material Link to {course.name} &rarr;{' '}
                  {courseFolders.find((f) => f.id === selectedMajorFolderId)?.name || 'Folder 1'} /{' '}
                  {selectedSubFolderId === 'all'
                    ? 'Sub-Folder 1'
                    : courseFolders
                        .find((f) => f.id === selectedMajorFolderId)
                        ?.subFolders.find((s) => s.id === selectedSubFolderId)?.name || 'Sub-Folder 1'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
                <select
                  value={selectedMajorFolderId}
                  onChange={(e) => {
                    const nextMajorId = e.target.value;
                    setSelectedMajorFolderId(nextMajorId);
                    const nextMajor = courseFolders.find((mf) => mf.id === nextMajorId);
                    setSelectedSubFolderId(nextMajor?.subFolders?.[0]?.id || 'root');
                  }}
                  className="px-2.5 py-2 rounded-lg border border-gray-200 bg-white text-xs font-semibold"
                >
                  {courseFolders.map((mf, i) => (
                    <option key={mf.id} value={mf.id}>
                      {i + 1}. {mf.name}
                    </option>
                  ))}
                </select>
                <select
                  value={
                    selectedSubFolderId === 'all'
                      ? courseFolders.find((mf) => mf.id === selectedMajorFolderId)?.subFolders?.[0]?.id || 'root'
                      : selectedSubFolderId
                  }
                  onChange={(e) => setSelectedSubFolderId(e.target.value)}
                  className="px-2.5 py-2 rounded-lg border border-gray-200 bg-white text-xs font-semibold"
                >
                  <option value="root">Folder Root (No Sub-Folder)</option>
                  {(courseFolders.find((mf) => mf.id === selectedMajorFolderId)?.subFolders || []).map((sf, i) => (
                    <option key={sf.id} value={sf.id}>
                      Sub #{i + 1}: {sf.name}
                    </option>
                  ))}
                </select>
                <select
                  value={newMatCategory}
                  onChange={(e) => {
                    const val = e.target.value as 'explain' | 'homework' | 'resource';
                    setNewMatCategory(val);
                    if (val === 'resource') setNewMatHidden(true);
                  }}
                  className="px-2.5 py-2 rounded-lg border border-gray-200 bg-white text-xs font-semibold"
                >
                  <option value="explain">Explain Notes</option>
                  <option value="homework">Homework (HW) PDF</option>
                  <option value="resource">Educator Model Key</option>
                </select>
                <input
                  type="text"
                  value={newMatTitle}
                  onChange={(e) => setNewMatTitle(e.target.value)}
                  placeholder="PDF or Material Title"
                  className="px-3 py-2 rounded-lg border border-gray-200 text-xs"
                  required
                />
                <input
                  type="url"
                  value={newMatUrl}
                  onChange={(e) => setNewMatUrl(e.target.value)}
                  placeholder="Optional URL (or pick PDF)"
                  className="px-3 py-2 rounded-lg border border-gray-200 text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="px-3 py-1.5 rounded-lg bg-[#EEF3F9] hover:bg-[#DCE5F0] border border-[#c5d6e8] text-[#163252] text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{newMatFile ? `Selected: ${newMatFile.name}` : 'Choose PDF / File'}</span>
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.png,.jpg,.jpeg"
                      onChange={handleSelectCourseMaterialFile}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (newMatCategory !== 'resource') setNewMatHidden((v) => !v);
                    }}
                    disabled={newMatCategory === 'resource'}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition inline-flex items-center gap-1.5 ${
                      newMatCategory === 'resource' || newMatHidden
                        ? 'bg-amber-50 text-amber-800 border-amber-300'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {newMatCategory === 'resource' || newMatHidden ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" /> Hidden from Students
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" /> Visible to Students
                      </>
                    )}
                  </button>
                  <label className="inline-flex items-center gap-1.5 text-xs text-gray-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newMatIsA3}
                      onChange={(e) => setNewMatIsA3(e.target.checked)}
                    />
                    <span>A3 Spread Ready</span>
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={uploadingMat || (!newMatFileBase64 && !newMatUrl.trim())}
                  className="px-4 py-2 rounded-lg bg-[#163252] hover:bg-[#214266] disabled:opacity-50 text-white text-xs font-bold transition"
                >
                  {uploadingMat ? 'Uploading...' : 'Publish to Section'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {activeTab === 'quizzes' && (
        <QuizzesEssaysPanel
          courseId={course.id}
          courseTitle={course.name}
          user={user}
          isTeacher={isTeacher}
          isParent={isParent}
          availableQuizzes={availableQuizzes}
          selectedQuiz={selectedQuiz}
          onSelectQuiz={setSelectedQuiz}
          highlightedQuizId={highlightedQuizId}
          quizNotice={quizNotice}
          onSetNotice={setQuizNotice}
          onRefresh={loadCourseExtensions}
          onBackToClasswork={() => {
            setSelectedQuiz(null);
            setActiveTab('classwork');
          }}
        />
      )}

      {activeTab === 'homework' && (
        <div className="-mx-4">
          <Suspense fallback={<div className="py-10 text-center text-xs text-slate-500">Loading Homework Portal...</div>}>
            <StudentHomeworkPortal
              key={course.id}
              courseId={course.id}
              courseTitle={course.name}
              courseCode={course.code}
              defaultStudentName={
                isParent ? user?.linkedStudentName : user?.role === 'student' ? user.fullName : undefined
              }
              userRole={user?.role}
              studentId={effectiveStudentId}
              studentUsername={user?.username}
              viewerUserId={user?.id}
              focusSubmissionId={courseFocusSubmissionId}
              onClearFocusSubmission={() => setCourseFocusSubmissionId(null)}
              focusAssignmentId={courseFocusAssignmentId}
              onClearFocusAssignment={() => setCourseFocusAssignmentId(null)}
              onBack={() => {
                setCourseFocusAssignmentId(null);
                setCourseFocusSubmissionId(null);
                setActiveTab('classwork');
              }}
              onOpenCourseClasswork={() => setActiveTab('classwork')}
              onOpenCourseQuiz={(quizId) => {
                const matched = availableQuizzes.find((q) => q.id === quizId);
                if (matched && !isParent && !isTeacher) {
                  setSelectedQuiz(matched);
                  setQuizNotice(null);
                }
                setActiveTab('quizzes');
              }}
              backLabel="Back to Classwork"
            />
          </Suspense>
        </div>
      )}
      <StudentPortfolioModal
        student={portfolioStudent}
        courseName={course.name}
        items={classroomOverview?.items || []}
        overallAvg={
          portfolioStudent
            ? (classroomOverview?.gradebook?.rows || []).find(
                (r) => Number(r.studentId) === Number(portfolioStudent.studentId)
              )?.overallAvg ?? null
            : null
        }
        isTeacher={isTeacher}
        onClose={() => setPortfolioStudent(null)}
        onOpenSubmission={(assignmentId, submissionId) => {
          setCourseFocusAssignmentId(assignmentId);
          setCourseFocusSubmissionId(submissionId);
          setActiveTab('homework');
        }}
      />
    </div>
  );
}
