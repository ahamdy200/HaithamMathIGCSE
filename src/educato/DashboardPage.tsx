import React, { useEffect, useState, useCallback } from 'react';
import {
  Bell,
  Calendar,
  CheckCircle2,
  ChevronDown,
  FolderOpen,
  Plus,
  Search,
  Trash2,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from './AuthContext';
import { COURSES, Course, CourseEnrollment } from './courses';
import { STUDENTS } from './students';
import { apiUrl, safeParseJson } from '../utils/apiBase';
import { getNotificationMeta } from '../utils/notificationMeta';
import { educatorAuthHeaders } from '../utils/educatorApi';
import { portalAuthHeaders } from '../utils/portalAuth';
import { swrFetch } from '../utils/swrCache';
import type {
  DirectorySeatUser,
  HomeworkAssignmentRecord,
  MonthlyExamRecord,
  PastPaperRecord,
  PortalNotification,
  RevisionPackRecord,
  TeacherLessonRecord,
} from '../types';
import { LessonSketchSvg } from '../components/LessonSketchSvg';
import { HAITHAM_LOGO_SRC } from '../components/TeacherResourceUploadField';
import { TeacherBioCard } from '../components/TeacherBioCard';
import { TeacherDashboardWorkspace } from '../components/TeacherDashboardWorkspace';
import { PastPaperSimulatorModal } from '../components/PastPaperSimulatorModal';
import { TeacherDiagnosticsPanel } from '../components/diagnostic/TeacherDiagnosticsPanel';
import {
  InlineStudentExamUploader,
  type InlineExamSubmissionSummary,
} from '../components/InlineStudentExamUploader';
import {
  StudentAssignedWorkHub,
  buildStudentExamSummary,
} from '../components/StudentAssignedWorkHub';
import { WeeklyClassLeaderboard } from '../components/WeeklyClassLeaderboard';

interface DashboardProps {
  enrollment: CourseEnrollment | null;
  enrollmentLoading: boolean;
  visibleCourses: Course[];
  notifications?: PortalNotification[];
  onMarkNotificationRead?: (notifId: string) => Promise<void>;
  onOpenNotification?: (notif: PortalNotification) => void;
  focusTarget?: {
    section: 'lessons' | 'monthly-exams' | 'revisions' | 'past-papers';
    itemId?: string | null;
    nonce: number;
  } | null;
  onRefreshEnrollment: () => Promise<void>;
  onCoursesChanged?: () => Promise<void> | void;
  onSelectCourse: (courseId: string) => void;
  onOpenCourseTab?: (courseId: string, tab: 'classwork' | 'people' | 'marks' | 'materials') => void;
  onOpenQuiz?: (courseId: string, quizId: string) => void;
  onSelectView: (view: string) => void;
  onOpenAssignmentInStudio?: (assignmentId: string) => void;
  onHoverTopicChange?: (topic: string) => void;
}

export function DashboardPage({
  enrollment,
  enrollmentLoading,
  visibleCourses,
  notifications = [],
  onMarkNotificationRead,
  onOpenNotification,
  focusTarget = null,
  onRefreshEnrollment,
  onCoursesChanged,
  onSelectCourse,
  onOpenCourseTab,
  onOpenQuiz,
  onSelectView,
  onOpenAssignmentInStudio,
  onHoverTopicChange,
}: DashboardProps) {
  const { user } = useAuth();
  const isTeacher = user?.role === 'teacher';
  const isParent = user?.role === 'parent';

  const [highlightedSection, setHighlightedSection] = useState<string | null>(null);
  const [highlightedItemId, setHighlightedItemId] = useState<string | null>(null);

  useEffect(() => {
    if (!focusTarget) return;
    setHighlightedSection(focusTarget.section);
    setHighlightedItemId(focusTarget.itemId || null);
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`student-${focusTarget.section}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 120);
    const clearTimer = window.setTimeout(() => {
      setHighlightedSection(null);
      setHighlightedItemId(null);
    }, 5000);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(clearTimer);
    };
  }, [focusTarget]);

  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [switchingPending, setSwitchingPending] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);

  // Parent & student assignments state
  const [parentStats, setParentStats] = useState<any | null>(null);
  const [parentLoading, setParentLoading] = useState(false);
  const [groupAssignments, setGroupAssignments] = useState<HomeworkAssignmentRecord[]>([]);
  const [studentLessons, setStudentLessons] = useState<TeacherLessonRecord[]>([]);
  const [studentExams, setStudentExams] = useState<MonthlyExamRecord[]>([]);
  const [studentQuizzes, setStudentQuizzes] = useState<any[]>([]);
  const [studentSubmissions, setStudentSubmissions] = useState<any[]>([]);
  const [studentRevisions, setStudentRevisions] = useState<RevisionPackRecord[]>([]);
  const [studentPastPapers, setStudentPastPapers] = useState<PastPaperRecord[]>([]);
  const [simulatingPaper, setSimulatingPaper] = useState<PastPaperRecord | null>(null);

  // Teacher dashboard & RCIS Access Hub (3500 seats) state
  const [allEnrollments, setAllEnrollments] = useState<CourseEnrollment[]>([]);
  const [pendingSubmissionsCount, setPendingSubmissionsCount] = useState(0);
  const [assignStudentId, setAssignStudentId] = useState<number>(0);
  const [assignCourseId, setAssignCourseId] = useState<string>(COURSES[0]?.id || 'year-9');
  const [actionBusyId, setActionBusyId] = useState<number | null>(null);
  const [directorySeats, setDirectorySeats] = useState<DirectorySeatUser[]>([]);
  const [parentEmailsMap, setParentEmailsMap] = useState<Record<string, string>>({});
  const [activeSeatsCount, setActiveSeatsCount] = useState<number>(0);
  const [csvImportText, setCsvImportText] = useState<string>('');
  const [directoryNotice, setDirectoryNotice] = useState<string | null>(null);
  const [editParentStudentId, setEditParentStudentId] = useState<number>(0);
  const [editParentEmailVal, setEditParentEmailVal] = useState<string>('');
  const [outboxCount, setOutboxCount] = useState<number>(0);

  // Blue Notebook Hero, Humanized Pickers & Roster Modal state
  const [hoveredCourseTopic, setHoveredCourseTopic] = useState<string>('');
  const [hoveredCourseId, setHoveredCourseId] = useState<string>('');
  const [courseBoardFilter, setCourseBoardFilter] = useState<'all' | 'edexcel' | 'cambridge' | 'foundation'>('all');
  const [courseSearch, setCourseSearch] = useState<string>('');
  const [showCsvImportModal, setShowCsvImportModal] = useState<boolean>(false);
  const [showCreateClassModal, setShowCreateClassModal] = useState<boolean>(false);
  const [newClassName, setNewClassName] = useState<string>('');
  const [newClassCode, setNewClassCode] = useState<string>('');
  const [newClassBoard, setNewClassBoard] = useState<string>('IGCSE Mathematics');
  const [newClassColor, setNewClassColor] = useState<string>('#163252');
  const [newClassDesc, setNewClassDesc] = useState<string>('');
  const [creatingClass, setCreatingClass] = useState<boolean>(false);
  const [createClassError, setCreateClassError] = useState<string | null>(null);
  const [assignPickerOpen, setAssignPickerOpen] = useState<boolean>(false);
  const [parentPickerOpen, setParentPickerOpen] = useState<boolean>(false);
  const [studentPickerQuery, setStudentPickerQuery] = useState<string>('');
  const [demoBookings, setDemoBookings] = useState<any[]>([]);

  useEffect(() => {
    if (!showCsvImportModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowCsvImportModal(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showCsvImportModal]);

  const loadTeacherData = useCallback(async () => {
    if (!isTeacher) return;
    try {
      const headers = educatorAuthHeaders();
      const [enrRes, subRes, dirRes, outboxRes, demoRes] = await Promise.all([
        fetch(apiUrl('/api/enrollments'), { headers }),
        fetch(apiUrl('/api/submissions?role=teacher'), { headers }),
        fetch(apiUrl('/api/directory/users'), { headers }),
        fetch(apiUrl('/api/outbox'), { headers }),
        fetch(apiUrl('/api/demo-bookings'), { headers }),
      ]);
      const [enrP, subP, dirP, outP, demoP] = await Promise.all([
        safeParseJson<any>(enrRes),
        safeParseJson<any>(subRes),
        safeParseJson<any>(dirRes),
        safeParseJson<any>(outboxRes),
        safeParseJson<any>(demoRes),
      ]);
      if (enrP.ok && enrP.data) {
        setAllEnrollments(Array.isArray(enrP.data?.enrollments) ? enrP.data.enrollments : []);
      }
      if (subP.ok && subP.data) {
        const subs = Array.isArray(subP.data?.submissions) ? subP.data.submissions : [];
        setPendingSubmissionsCount(subs.filter((s: any) => s.status === 'pending').length);
      }
      if (dirP.ok && dirP.data) {
        const custom = Array.isArray(dirP.data?.customUsers) ? dirP.data.customUsers : [];
        setDirectorySeats(custom);
        setParentEmailsMap(dirP.data?.parentEmails || {});
        setActiveSeatsCount(custom.length);
        const firstStudent = custom.find((u: DirectorySeatUser) => u.role === 'student');
        if (firstStudent) {
          setAssignStudentId((prev) => (prev > 0 ? prev : firstStudent.id));
          setEditParentStudentId((prev) => (prev > 0 ? prev : firstStudent.id));
        }
      }
      if (outP.ok && outP.data) {
        setOutboxCount(Array.isArray(outP.data?.outbox) ? outP.data.outbox.length : 0);
      }
      if (demoP.ok && demoP.data) {
        setDemoBookings(Array.isArray(demoP.data?.bookings) ? demoP.data.bookings : []);
      }
    } catch (err) {
      console.error('Failed to load educator dashboard data:', err);
    }
  }, [isTeacher]);

  const handleCreateCustomClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassName.trim() || creatingClass) return;
    setCreatingClass(true);
    setCreateClassError(null);
    try {
      const res = await fetch(apiUrl('/api/courses'), {
        method: 'POST',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          name: newClassName.trim(),
          code: newClassCode.trim(),
          board: newClassBoard.trim() || 'IGCSE Mathematics',
          color: newClassColor,
          description: newClassDesc.trim(),
        }),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok || !parsed.data?.success) {
        throw new Error(parsed.error || 'Could not create class.');
      }
      setNewClassName('');
      setNewClassCode('');
      setNewClassBoard('IGCSE Mathematics');
      setNewClassDesc('');
      setShowCreateClassModal(false);
      await onCoursesChanged?.();
    } catch (err: any) {
      setCreateClassError(err?.message || 'Could not create class.');
    } finally {
      setCreatingClass(false);
    }
  };

  const handleDeleteCustomClass = async (courseId: string, courseName: string) => {
    if (!window.confirm(`Remove custom class "${courseName}"?`)) return;
    try {
      const res = await fetch(apiUrl(`/api/courses/${courseId}`), {
        method: 'DELETE',
        headers: educatorAuthHeaders(),
      });
      if (res.ok) {
        await onCoursesChanged?.();
      }
    } catch {
      // ignore transient errors
    }
  };

  const handleDismissDemoBooking = async (bookingId: string) => {
    try {
      const res = await fetch(apiUrl(`/api/demo-bookings/${bookingId}`), {
        method: 'DELETE',
        headers: educatorAuthHeaders(),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok) {
        setDirectoryNotice(parsed.error || 'Could not remove demo booking.');
        return;
      }
      setDemoBookings(Array.isArray(parsed.data?.bookings) ? parsed.data.bookings : []);
    } catch {
      setDirectoryNotice('Network error removing demo booking.');
    }
  };

  const loadParentData = useCallback(async () => {
    if (!isParent || !user?.linkedStudentId) return;
    setParentLoading(true);
    try {
      const data = await swrFetch(
        `parent-stats:${user.linkedStudentId}`,
        async () => {
          const res = await fetch(apiUrl(`/api/stats?role=parent&studentId=${user.linkedStudentId}`), {
            headers: portalAuthHeaders(),
          });
          if (!res.ok) return null;
          return res.json();
        },
        { ttlMs: 8000 }
      );
      if (data?.stats) {
        setParentStats(data.stats);
      }
    } catch (err) {
      console.error('Failed to load parent dashboard stats:', err);
    } finally {
      setParentLoading(false);
    }
  }, [isParent, user?.linkedStudentId]);

  useEffect(() => {
    loadTeacherData();
    loadParentData();
    if (!isTeacher) return;
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        loadTeacherData();
      }
    }, 60000);
    return () => clearInterval(timer);
  }, [loadTeacherData, loadParentData, isTeacher]);

  const loadStudentAssignedWork = useCallback(() => {
    if (isTeacher || enrollment?.status !== 'approved' || !enrollment.courseId) return;
    const cid = encodeURIComponent(enrollment.courseId);
    const headers = portalAuthHeaders();
    Promise.all([
      fetch(apiUrl(`/api/assignments?courseId=${cid}`), { headers }).then((r) => (r.ok ? r.json() : null)),
      fetch(apiUrl(`/api/lessons?courseId=${cid}`), { headers }).then((r) => (r.ok ? r.json() : null)),
      fetch(apiUrl(`/api/monthly-exams?courseId=${cid}`), { headers }).then((r) => (r.ok ? r.json() : null)),
      fetch(apiUrl(`/api/quizzes?courseId=${cid}`), { headers }).then((r) => (r.ok ? r.json() : null)),
      fetch(apiUrl(`/api/submissions?courseId=${cid}`), { headers }).then((r) => (r.ok ? r.json() : null)),
      fetch(apiUrl(`/api/revisions?courseId=${cid}`), { headers }).then((r) => (r.ok ? r.json() : null)),
      fetch(apiUrl(`/api/past-papers?courseId=${cid}`), { headers }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([aD, lD, eD, qD, sD, rD, pD]) => {
        if (Array.isArray(aD?.assignments)) setGroupAssignments(aD.assignments);
        if (Array.isArray(lD?.lessons)) setStudentLessons(lD.lessons);
        if (Array.isArray(eD?.exams)) setStudentExams(eD.exams);
        if (Array.isArray(qD?.quizzes)) setStudentQuizzes(qD.quizzes);
        if (Array.isArray(sD?.submissions)) setStudentSubmissions(sD.submissions);
        if (Array.isArray(rD?.revisions)) setStudentRevisions(rD.revisions);
        if (Array.isArray(pD?.pastPapers)) setStudentPastPapers(pD.pastPapers);
      })
      .catch(() => {});
  }, [isTeacher, enrollment?.status, enrollment?.courseId]);

  useEffect(() => {
    if (isTeacher || enrollment?.status !== 'approved' || !enrollment.courseId) return;
    loadStudentAssignedWork();
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        loadStudentAssignedWork();
      }
    }, 60000);
    return () => clearInterval(timer);
  }, [loadStudentAssignedWork, isTeacher, enrollment?.status, enrollment?.courseId]);

  const greeting = () => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  };

  const handleRequestCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedCourseId) return;
    const course = COURSES.find((c) => c.id === selectedCourseId);
    if (!course) return;
    setSubmittingRequest(true);
    setRequestError(null);
    try {
      const res = await fetch(apiUrl('/api/enrollments/request'), {
        method: 'POST',
        headers: portalAuthHeaders(),
        body: JSON.stringify({
          studentId: user.id,
          studentUsername: user.username,
          studentName: user.fullName,
          grade: user.grade,
          section: user.section,
          courseId: course.id,
          courseTitle: course.name,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || 'Could not submit course request.');
      }
      setSwitchingPending(false);
      await onRefreshEnrollment();
    } catch (err: any) {
      setRequestError(err?.message || 'Could not send request.');
    } finally {
      setSubmittingRequest(false);
    }
  };

  const handleTeacherApprove = async (studentId: number, overrideCourseId?: string) => {
    setActionBusyId(studentId);
    try {
      const st =
        STUDENTS.find((s) => s.id === studentId) ||
        directorySeats.find((u) => u.id === studentId);
      const course = overrideCourseId ? COURSES.find((c) => c.id === overrideCourseId) : undefined;
      const res = await fetch(apiUrl(`/api/enrollments/${studentId}/approve`), {
        method: 'POST',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          courseId: course?.id,
          courseTitle: course?.name,
          studentUsername: st?.username,
          studentName: st?.fullName,
        }),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok) {
        setDirectoryNotice(parsed.error || 'Could not approve enrollment.');
      } else {
        await loadTeacherData();
      }
    } catch {
      setDirectoryNotice('Network error approving enrollment.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleTeacherReject = async (studentId: number) => {
    setActionBusyId(studentId);
    try {
      const res = await fetch(apiUrl(`/api/enrollments/${studentId}/reject`), {
        method: 'POST',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          teacherNote: 'Please select your assigned class group and resubmit for approval.',
        }),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok) {
        setDirectoryNotice(parsed.error || 'Could not reject enrollment.');
      } else {
        await loadTeacherData();
      }
    } catch {
      setDirectoryNotice('Network error rejecting enrollment.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleApproveRegisteredStudent = async (student: DirectorySeatUser) => {
    setActionBusyId(student.id);
    try {
      const pendingEnr = allEnrollments.find((e) => e.studentId === student.id);
      const res = await fetch(apiUrl(`/api/directory/users/${student.id}/approve`), {
        method: 'POST',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          courseId: pendingEnr?.courseId,
          courseTitle: pendingEnr?.courseTitle,
        }),
      });
      const parsed = await safeParseJson<any>(res);
      if (parsed.ok) {
        setDirectoryNotice(`Approved & activated ${student.fullName} (@${student.username}).`);
        await loadTeacherData();
      } else {
        setDirectoryNotice(parsed.error || 'Could not approve registration.');
      }
    } catch {
      setDirectoryNotice('Network error approving registration.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRejectRegisteredStudent = async (student: DirectorySeatUser) => {
    setActionBusyId(student.id);
    try {
      const res = await fetch(apiUrl(`/api/directory/users/${student.id}`), {
        method: 'DELETE',
        headers: educatorAuthHeaders(),
      });
      const parsed = await safeParseJson<any>(res);
      if (parsed.ok) {
        setDirectoryNotice(`Declined & removed pending registration for ${student.fullName}.`);
        await loadTeacherData();
      } else {
        setDirectoryNotice(parsed.error || 'Could not remove registration.');
      }
    } catch {
      setDirectoryNotice('Network error removing registration.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleSaveParentEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editParentEmailVal.trim()) return;
    setDirectoryNotice(null);
    try {
      const res = await fetch(apiUrl('/api/directory/parent-email'), {
        method: 'POST',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({ studentId: editParentStudentId, parentEmail: editParentEmailVal.trim() }),
      });
      const parsed = await safeParseJson<any>(res);
      if (parsed.ok) {
        setDirectoryNotice(`Saved parent notification email for Student #${editParentStudentId}.`);
        setEditParentEmailVal('');
        await loadTeacherData();
      } else {
        setDirectoryNotice(parsed.error || 'Could not save parent email.');
      }
    } catch {
      setDirectoryNotice('Network error saving parent email.');
    }
  };

  const handleImportCsvSeats = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = csvImportText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    const parsedUsers = lines
      .map((line) => {
        const [username, password, fullName, role, domain, parentEmail] = line.split(',').map((p) => (p || '').trim());
        if (!username || !password) return null;
        return {
          username,
          password,
          fullName: fullName || username,
          role: role === 'assistant' || role === 'teacher' ? 'teacher' : role === 'parent' ? 'parent' : 'student',
          domain: domain || 'Mr.HaithamHusseinig',
          parentEmail: parentEmail || undefined,
        };
      })
      .filter(Boolean);
    if (parsedUsers.length === 0) {
      setDirectoryNotice('No valid rows found. Format: username,password,Full Name,student|parent,Mr.HaithamHusseinig,parent@email');
      return;
    }
    try {
      const res = await fetch(apiUrl('/api/directory/users'), {
        method: 'POST',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({ users: parsedUsers }),
      });
      const parsed = await safeParseJson<any>(res);
      if (parsed.ok) {
        setDirectoryNotice(
          `Imported ${parsed.data?.addedCount || parsedUsers.length} account(s) into Mr.HaithamHusseinig Directory.`
        );
        setCsvImportText('');
        await loadTeacherData();
      } else {
        setDirectoryNotice(parsed.error || 'Could not import CSV seats.');
      }
    } catch {
      setDirectoryNotice('Network error importing CSV seats.');
    }
  };

  // PARENT PORTAL VIEW (Strictly Mr. Haitham-approved courses and published reports only)
  if (isParent) {
    const approvedReports = Array.isArray(parentStats?.recentReports) ? parentStats.recentReports : [];
    const childCourse = visibleCourses[0] || null;
    return (
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="bg-gradient-to-r from-[#214266] via-[#163252] to-[#0f243d] rounded-2xl p-6 text-white shadow-lg border border-[#2b517c]">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-bold uppercase tracking-wider mb-2">
                Parent Portal
              </span>
              <h1 className="text-2xl font-bold">
                {greeting()}, {user?.fullName}!
              </h1>
              <p className="text-sky-100 mt-1 text-sm">
                Linked Student: <strong>{user?.linkedStudentName}</strong> ({user?.grade} Section {user?.section})
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => onSelectView('homework-studio')}
                className="px-4 py-2 rounded-xl bg-white text-[#163252] hover:bg-[#eef4fa] text-xs font-bold transition shadow-sm"
              >
                View Approved Reports
              </button>
              <button
                onClick={() => onSelectView('progress')}
                className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs font-semibold transition"
              >
                Child Statistics
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white rounded-xl border border-gray-200 p-5">
            <p className="text-3xl font-bold text-gray-900">
              {parentLoading ? '...' : parentStats?.gradedCount ?? 0}
            </p>
            <p className="text-xs text-gray-500 mt-1">Mr. Haitham Approved Reports</p>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-5">
            <p className="text-3xl font-bold text-[#163252]">
              {parentLoading ? '...' : `${parentStats?.avgPercentage ?? 0}%`}
            </p>
            <p className="text-xs text-gray-500 mt-1">Approved Overall Average</p>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-5">
            <p className="text-base font-bold text-emerald-700">
              {childCourse ? childCourse.name : 'Pending Course Approval'}
            </p>
            <p className="text-xs text-gray-500 mt-1">
              {childCourse ? `${childCourse.code} · Active Enrollment` : 'Awaiting Mr. Haitham course confirmation'}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-gray-900">Final Reports Released by Mr. Haitham</h2>
              <p className="text-xs text-gray-500">
                Only assignments, quizzes, and essays approved through the Approval Gateway appear here.
              </p>
            </div>
            <button
              onClick={() => onSelectView('homework-studio')}
              className="text-xs font-semibold text-[#163252] hover:underline"
            >
              Open Full Report Center &rarr;
            </button>
          </div>

          {approvedReports.length === 0 ? (
            <div className="rounded-xl border border-dashed border-gray-200 p-8 text-center text-sm text-gray-500">
              No finalized reports have been released yet for {user?.linkedStudentName}. You will receive an email once Mr. Haitham approves and sends the next submission.
            </div>
          ) : (
            <div className="space-y-3">
              {approvedReports.map((r: any) => (
                <div
                  key={r.id}
                  onClick={() => onSelectView('homework-studio')}
                  className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-gray-100 bg-[#f7f9fc]/70 hover:bg-white hover:border-[#163252]/30 cursor-pointer transition"
                >
                  <div>
                    <span className="inline-block px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase mr-2">
                      Approved · {String(r.gradingSystem || 'edexcel').toUpperCase()}
                    </span>
                    <span className="font-semibold text-sm text-gray-900">{r.assignment}</span>
                    <p className="text-xs text-gray-500 mt-1">
                      {r.courseTitle} · Released {r.publishedAt ? new Date(r.publishedAt).toLocaleDateString('en-GB') : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-base font-extrabold text-[#163252]">
                      {r.earnedMarks}/{r.totalMarks} ({r.percentage}%)
                    </p>
                    <p className="text-[11px] text-gray-500">{r.grade}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // STUDENT PRE-APPROVAL FLOW (Course Selection -> Waiting for Mr. Haitham's Approval)
  if (!isTeacher) {
    if (enrollmentLoading) {
      return (
        <div className="max-w-4xl mx-auto bg-white rounded-2xl border border-gray-200 p-10 text-center text-sm text-gray-500">
          Loading your course status...
        </div>
      );
    }

    if (enrollment?.status === 'pending' && !switchingPending) {
      return (
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="bg-gradient-to-r from-[#214266] via-[#163252] to-[#0f243d] rounded-2xl p-6 text-white shadow-lg">
            <h1 className="text-2xl font-bold">
              {greeting()}, {user?.fullName?.split(' ')[0]}!
            </h1>
            <p className="text-sky-100 mt-1 text-sm">
              {user?.grade} Section {user?.section} — Mr. Haitham Hussien Mathematics Portal
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-amber-200 p-8 shadow-sm text-center space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-3xl">
              ⏳
            </div>
            <div>
              <span className="inline-block px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold mb-2">
                Pending Mr. Haitham&apos;s Approval
              </span>
              <h2 className="text-xl font-bold text-gray-900">{enrollment.courseTitle}</h2>
              <p className="text-sm text-gray-600 mt-2 max-w-lg mx-auto">
                Your course selection has been sent to <strong>Mr. Haitham Hussien</strong>. Once Mr. Haitham approves your enrollment, your lessons, study materials, and homework portal will unlock here automatically.
              </p>
              <p className="text-xs text-gray-400 mt-2">
                Requested on {new Date(enrollment.requestedAt).toLocaleString('en-GB')}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                onClick={onRefreshEnrollment}
                className="px-5 py-2.5 rounded-xl bg-[#163252] hover:bg-[#214266] text-white text-xs font-bold transition shadow-xs"
              >
                Refresh Approval Status
              </button>
              <button
                onClick={() => {
                  setSelectedCourseId(enrollment.courseId);
                  setSwitchingPending(true);
                }}
                className="px-4 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold transition"
              >
                Change Selected Course
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (!enrollment || enrollment.status !== 'approved' || switchingPending) {
      return (
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="bg-gradient-to-r from-[#214266] via-[#163252] to-[#0f243d] rounded-2xl p-6 text-white shadow-lg">
            <h1 className="text-2xl font-bold">
              {greeting()}, {user?.fullName?.split(' ')[0]}!
            </h1>
            <p className="text-sky-100 mt-1 text-sm">
              Step 1: Select your registered IGCSE Mathematics group below to request Mr. Haitham&apos;s approval.
            </p>
          </div>

          {enrollment?.status === 'rejected' && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-800">
              <strong>Note from Mr. Haitham:</strong>{' '}
              {enrollment.teacherNote || 'Your previous request could not be approved. Please select your assigned course below.'}
            </div>
          )}

          {requestError && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-sm text-red-700">{requestError}</div>
          )}

          <form onSubmit={handleRequestCourse} className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {COURSES.map((course) => {
                const isSelected = selectedCourseId === course.id;
                return (
                  <button
                    type="button"
                    key={course.id}
                    onClick={() => setSelectedCourseId(course.id)}
                    className={`rounded-2xl border p-5 text-center transition flex flex-col items-center justify-between min-h-[190px] ${
                      isSelected
                        ? 'bg-[#eef4fa] border-[#163252] ring-2 ring-[#163252]/30 shadow-md'
                        : 'bg-white border-gray-200 hover:border-[#163252]/40 hover:shadow-sm'
                    }`}
                  >
                    <div className="flex flex-col items-center">
                      <div
                        className="w-14 h-14 rounded-2xl border border-gray-100 bg-[#fbfbfa] flex items-center justify-center mb-3 shadow-2xs"
                        style={{ boxShadow: `inset 0 0 0 1px ${course.color}20` }}
                      >
                        <span className="font-serif text-2xl font-black text-slate-900">{course.icon}</span>
                      </div>
                      <h3 className="font-semibold text-gray-900 text-sm leading-snug">{course.name}</h3>
                      <p className="text-[11px] font-medium text-gray-400 mt-1">{course.code}</p>
                      <p className="text-[11px] text-gray-500 mt-1">{course.board}</p>
                    </div>
                    <span
                      className={`mt-3 text-[11px] font-semibold px-3 py-1 rounded-full ${
                        isSelected ? 'bg-[#163252] text-white' : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {isSelected ? 'Selected ✓' : 'Select Group'}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-3">
              {switchingPending && (
                <button
                  type="button"
                  onClick={() => setSwitchingPending(false)}
                  className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-semibold text-gray-600 hover:bg-[#f7f9fc]"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={!selectedCourseId || submittingRequest}
                className="px-6 py-3 rounded-xl bg-[#163252] hover:bg-[#214266] disabled:opacity-50 text-white text-sm font-bold transition shadow-sm"
              >
                {submittingRequest ? 'Sending Request...' : 'Request Course Approval from Mr. Haitham'}
              </button>
            </div>
          </form>
        </div>
      );
    }
  }

  // EDUCATOR OR APPROVED STUDENT DASHBOARD
  const pendingRegistrations = directorySeats.filter(
    (u) => (u.role === 'student' || (u.role === 'teacher' && Boolean(u.isAssistant))) && u.status === 'pending'
  );
  const pendingEnrollments = allEnrollments.filter((e) => e.status === 'pending');
  const approvedEnrollments = allEnrollments.filter((e) => e.status === 'approved');
  const studentCourse = !isTeacher ? visibleCourses[0] : null;
  const featuredContinueCourse = studentCourse || visibleCourses[2] || visibleCourses[0] || COURSES[0];

  const filteredDashboardCourses = visibleCourses.filter((c) => {
    const q = courseSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      c.name.toLowerCase().includes(q) ||
      c.code.toLowerCase().includes(q) ||
      c.board.toLowerCase().includes(q) ||
      c.description.toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (courseBoardFilter === 'all') return true;
    const boardLow = c.board.toLowerCase();
    if (courseBoardFilter === 'edexcel') return boardLow.includes('edexcel');
    if (courseBoardFilter === 'cambridge') return boardLow.includes('cambridge');
    return (
      c.id.startsWith('year-') ||
      boardLow.includes('foundation') ||
      boardLow.includes('lower') ||
      boardLow.includes('pre-igcse') ||
      boardLow.includes('checkpoint')
    );
  });

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Slim One-Line Blue Notebook Bar */}
      <div className="relative navy-notebook-banner rounded-2xl px-5 py-3 shadow-md border border-[#2a4d77] overflow-hidden">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={`${import.meta.env.BASE_URL}assets/haitham-logo.png?v=3`}
              alt="Mr. Haitham Crest"
              className="w-9 h-9 rounded-xl object-cover shadow-sm ring-2 ring-sky-200/30 bg-[#163252] shrink-0"
            />
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
              <h1 className="text-base sm:text-lg font-bold math-serif text-white truncate">
                {isTeacher
                  ? `${greeting()}, Mr. Haitham.`
                  : `${greeting()}, ${user?.fullName?.split(' ')[0] || 'Student'}.`}
              </h1>
              <span className="text-xs text-sky-200/90 truncate">
                {isTeacher
                  ? 'Educator Studio & Marking Hub'
                  : 'Math makes sense — take your time, one step at a time.'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isTeacher && (
              <button
                type="button"
                onClick={() => {
                  setCreateClassError(null);
                  setShowCreateClassModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#13294B] text-xs font-extrabold transition shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Class</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelectView(isTeacher ? 'assignments' : 'homework-studio')}
              className="px-3.5 py-2 rounded-xl bg-white text-[#163252] hover:bg-sky-50 text-xs font-bold transition shadow-sm"
            >
              {isTeacher ? 'Assignments' : 'Homework & Reports'}
            </button>
            {isTeacher ? (
              <button
                type="button"
                onClick={() => {
                  if (featuredContinueCourse) {
                    onOpenCourseTab
                      ? onOpenCourseTab(featuredContinueCourse.id, 'materials')
                      : (() => {
                          onSelectCourse(featuredContinueCourse.id);
                          onSelectView('course');
                        })();
                  }
                }}
                className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs font-semibold transition"
              >
                Course Folders
              </button>
            ) : (
              studentCourse && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectCourse(studentCourse.id);
                    onSelectView('course');
                  }}
                  className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs font-semibold transition"
                >
                  Open {studentCourse.name} &rarr;
                </button>
              )
            )}
          </div>
        </div>
      </div>

      {/* Weekly Class Leaderboard (Students + Teacher Dashboard) */}
      <WeeklyClassLeaderboard
        courseId={enrollment?.courseId}
        isTeacher={isTeacher}
        courses={visibleCourses.map((c) => ({ id: c.id, name: c.name }))}
        headers={educatorAuthHeaders()}
      />

      {/* Google Classroom-Style Classes Grid (Directly Below One-Line Bar) */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-xl font-bold text-[#13294B] math-serif">
              {isTeacher ? 'Classes' : 'Your Class'}
            </h2>
            <span className="text-xs font-semibold text-slate-500">
              ({visibleCourses.length})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isTeacher && (
              <>
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'edexcel', label: 'Edexcel' },
                      { id: 'cambridge', label: 'Cambridge' },
                      { id: 'foundation', label: 'Pre-IGCSE' },
                    ] as const
                  ).map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setCourseBoardFilter(pill.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
                        courseBoardFilter === pill.id
                          ? 'bg-[#163252] text-white border-[#163252]'
                          : 'bg-white text-[#355070] border-[#E5E7EB] hover:bg-[#eef4fa]'
                      }`}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={courseSearch}
                    onChange={(e) => setCourseSearch(e.target.value)}
                    placeholder="Filter classes..."
                    className="ps-8 pe-3 py-1.5 rounded-lg border border-[#E5E7EB] bg-white text-xs text-slate-800 w-44 sm:w-56 outline-none focus:border-[#163252]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCreateClassError(null);
                    setShowCreateClassModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#163252] hover:bg-[#0f243d] text-white text-xs font-bold shadow-xs transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Class</span>
                </button>
              </>
            )}
          </div>
        </div>

        <div className={`grid gap-4 ${isTeacher ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4' : 'grid-cols-1 sm:grid-cols-2 max-w-2xl'}`}>
          {filteredDashboardCourses.map((course) => {
            const visibleMatCount = isTeacher
              ? course.materials.length
              : course.materials.filter((m) => !m.teacherOnly).length;
            const enrolledCount = approvedEnrollments.filter((e) => e.courseId === course.id).length;
            const accentColor = course.color || '#163252';
            return (
              <div
                key={course.id}
                onMouseEnter={() => {
                  const topic = `${course.name} ${course.description}`;
                  setHoveredCourseTopic(topic);
                  setHoveredCourseId(course.id);
                  onHoverTopicChange?.(topic);
                }}
                onMouseLeave={() => {
                  setHoveredCourseTopic('');
                  setHoveredCourseId('');
                  onHoverTopicChange?.('');
                }}
                className="bg-white rounded-2xl border border-[#DCE5F0] overflow-hidden hover:border-[#163252] hover:shadow-md transition group flex flex-col justify-between shadow-2xs"
              >
                {/* Google Classroom-Style Colored Navy Header Band */}
                <button
                  type="button"
                  onClick={() => {
                    onSelectCourse(course.id);
                    onSelectView('course');
                  }}
                  className="w-full text-left relative h-24 p-4 flex flex-col justify-between overflow-hidden"
                  style={{
                    background: `linear-gradient(135deg, ${accentColor} 0%, #163252 100%)`,
                  }}
                >
                  <div className="pointer-events-none absolute -right-4 -bottom-6 w-36 h-28 opacity-20">
                    <LessonSketchSvg
                      topicText={course.name}
                      courseId={course.id}
                      variant="watermark"
                      watermarkTone="dark"
                    />
                  </div>
                  <div className="relative z-10 pr-14">
                    <h3 className="font-bold text-white text-base sm:text-lg leading-tight truncate group-hover:underline">
                      {course.name}
                    </h3>
                    <p className="text-[11px] text-sky-100/90 font-medium truncate mt-0.5">
                      {course.code} &middot; {course.board}
                    </p>
                  </div>
                  <span className="relative z-10 text-[10px] text-sky-100/80 font-medium">
                    {course.teacher}
                  </span>
                  <img
                    src={HAITHAM_LOGO_SRC}
                    alt=""
                    aria-hidden="true"
                    className="absolute top-2.5 right-2.5 z-10 w-10 h-10 rounded-xl object-cover border border-white/20 bg-[#163252] shadow-md"
                  />
                </button>

                {/* Clean Card Body */}
                <button
                  type="button"
                  onClick={() => {
                    onSelectCourse(course.id);
                    onSelectView('course');
                  }}
                  className="w-full text-left px-4 pt-3.5 pb-3 flex-1 flex flex-col justify-between space-y-2"
                >
                  <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                    {course.description}
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                    <span>
                      {enrolledCount} {enrolledCount === 1 ? 'student' : 'students'}
                    </span>
                    <span>
                      {visibleMatCount} study {visibleMatCount === 1 ? 'file' : 'files'}
                    </span>
                  </div>
                </button>

                {/* Bottom Action Strip (Image 4 Grading Icon + Folder + People + Open) */}
                <div className="px-3 py-2 border-t border-slate-100 bg-[#fafbfd] flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCourse(course.id);
                      onSelectView('course');
                    }}
                    className="text-[11px] font-bold text-[#163252] hover:underline px-1.5 py-1 rounded"
                  >
                    Open Classwork
                  </button>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      title={isTeacher ? 'Open Class Grading (Grades)' : 'Open My Grades'}
                      aria-label={`Open grading for ${course.name}`}
                      onClick={() => {
                        if (onOpenCourseTab) {
                          onOpenCourseTab(course.id, 'marks');
                        } else {
                          onSelectCourse(course.id);
                          onSelectView('course');
                        }
                      }}
                      className="p-2 rounded-full text-slate-600 hover:bg-[#eef4fa] hover:text-[#163252] transition"
                    >
                      <TrendingUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      title={`Open folders & materials for "${course.name}"`}
                      aria-label={`Open folders for ${course.name}`}
                      onClick={() => {
                        if (onOpenCourseTab) {
                          onOpenCourseTab(course.id, 'materials');
                        } else {
                          onSelectCourse(course.id);
                          onSelectView('course');
                        }
                      }}
                      className="p-2 rounded-full text-slate-600 hover:bg-[#eef4fa] hover:text-[#163252] transition"
                    >
                      <FolderOpen className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      title={`People in "${course.name}"`}
                      aria-label={`People in ${course.name}`}
                      onClick={() => {
                        if (onOpenCourseTab) {
                          onOpenCourseTab(course.id, 'people');
                        } else {
                          onSelectCourse(course.id);
                          onSelectView('course');
                        }
                      }}
                      className="p-2 rounded-full text-slate-600 hover:bg-[#eef4fa] hover:text-[#163252] transition"
                    >
                      <Users className="w-4 h-4" />
                    </button>
                    {isTeacher && course.isCustom && (
                      <button
                        type="button"
                        title={`Delete custom class "${course.name}"`}
                        aria-label={`Delete ${course.name}`}
                        onClick={() => void handleDeleteCustomClass(course.id, course.name)}
                        className="p-2 rounded-full text-slate-400 hover:bg-red-50 hover:text-red-700 transition"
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
      </div>

      {/* Quick Stats */}
      {isTeacher ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-[#E5E7EB] p-4 shadow-2xs">
              <p className="text-3xl font-bold text-[#13294B] math-serif">{visibleCourses.length}</p>
              <p className="text-xs text-slate-500 mt-1">Math Classes &amp; Groups</p>
            </div>
            <div
              onClick={() => onSelectView('assignments')}
              className="bg-white rounded-xl border border-[#E5E7EB] p-4 cursor-pointer hover:border-[#1B365D]/40 hover:shadow-sm transition"
            >
              {pendingSubmissionsCount === 0 ? (
                <div className="flex items-center gap-2 text-emerald-700">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <span className="text-lg font-bold">All caught up</span>
                </div>
              ) : (
                <p className="text-3xl font-bold text-[#1B365D] math-serif">{pendingSubmissionsCount}</p>
              )}
              <p className="text-xs text-slate-500 mt-1">Homework Pending Review &rarr;</p>
            </div>
            <div className="bg-white rounded-xl border border-[#E5E7EB] p-4 shadow-2xs">
              {pendingEnrollments.length === 0 ? (
                <div className="flex items-center gap-2 text-emerald-700">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <span className="text-lg font-bold">All clear</span>
                </div>
              ) : (
                <p className="text-3xl font-bold text-amber-600 math-serif">{pendingEnrollments.length}</p>
              )}
              <p className="text-xs text-slate-500 mt-1">Course Approvals Waiting</p>
            </div>
            <div
              onClick={() => onSelectView('assignments')}
              className="bg-white rounded-xl border border-[#E5E7EB] p-4 cursor-pointer hover:border-[#1B365D]/40 hover:shadow-sm transition"
            >
              <p className="text-lg font-bold text-[#13294B]">Assignments</p>
              <p className="text-xs text-slate-500 mt-1">Classes, Model Keys &amp; Marks &rarr;</p>
            </div>
          </div>

          {(() => {
            const unreadTeacherNotifs = user
              ? notifications.filter((n) => !n.readByUserIds.includes(user.id))
              : [];
            if (unreadTeacherNotifs.length === 0) return null;
            return (
              <div className="bg-gradient-to-r from-[#eef4fa] via-white to-[#F7F6F2] rounded-2xl border border-[#c5d6e8] p-5 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-xl bg-[#1B365D] text-white flex items-center justify-center shadow-2xs">
                      <Bell className="w-4 h-4" />
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm font-bold text-[#13294B]">Portal Alerts &amp; Activity</h2>
                        <span className="px-2 py-0.5 rounded-full bg-[#1B365D] text-white text-[10px] font-bold">
                          {unreadTeacherNotifs.length} Unread
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        Recent student submissions and assistant activity across your classes.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectView('homework-studio')}
                    className="px-3.5 py-2 rounded-xl bg-[#1B365D] hover:bg-[#13294B] text-white text-xs font-bold transition"
                  >
                    Open Submissions Inbox &rarr;
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {unreadTeacherNotifs.slice(0, 6).map((notif) => {
                    const meta = getNotificationMeta(notif);
                    return (
                      <div
                        key={notif.id}
                        className="rounded-xl border border-[#c5d6e8] bg-white p-3 text-xs space-y-1.5 shadow-2xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase tracking-wider ${meta.pillClass}`}>
                              {meta.label}
                            </span>
                            <span className="font-bold text-gray-900">{notif.title}</span>
                          </div>
                          {onMarkNotificationRead && (
                            <button
                              type="button"
                              onClick={() => onMarkNotificationRead(notif.id)}
                              className="text-[10px] font-semibold text-[#163252] hover:underline shrink-0"
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                        <p className="text-[11px] text-gray-600 leading-relaxed">{notif.message}</p>
                        <div className="flex items-center justify-between pt-0.5 text-[10px] text-gray-400">
                          <span>{new Date(notif.createdAt).toLocaleString('en-GB')}</span>
                          <button
                            type="button"
                            onClick={() => {
                              if (onOpenNotification) {
                                onOpenNotification(notif);
                              } else {
                                onMarkNotificationRead?.(notif.id);
                                onSelectView(notif.type === 'assistant_activity' ? 'assistants-tracker' : 'homework-studio');
                              }
                            }}
                            className="text-[#163252] font-semibold hover:underline"
                          >
                            {meta.actionLabel}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div
            onClick={() => {
              if (studentCourse) {
                onSelectCourse(studentCourse.id);
                onSelectView('course');
              }
            }}
            className="bg-white rounded-xl border border-gray-100 p-4 cursor-pointer hover:border-[#163252]/40 hover:shadow-sm transition"
          >
            <p className="text-lg font-bold text-gray-900">{studentCourse?.name}</p>
            <p className="text-xs text-gray-500 mt-1">
              {studentCourse?.materials.filter((m) => !m.teacherOnly).length || 0} study files &amp; homework &rarr;
            </p>
          </div>
          <div
            onClick={() => onSelectView('homework-studio')}
            className="bg-white rounded-xl border border-gray-100 p-4 cursor-pointer hover:border-[#163252]/40 hover:shadow-sm transition"
          >
            <p className="text-lg font-bold text-[#163252]">Homework Portal</p>
            <p className="text-xs text-gray-500 mt-1">Upload work &amp; read Mr. Haitham&apos;s reports &rarr;</p>
          </div>
          <div
            onClick={() => onSelectView('progress')}
            className="bg-white rounded-xl border border-gray-100 p-4 cursor-pointer hover:border-blue-200 hover:shadow-sm transition"
          >
            <p className="text-lg font-bold text-blue-600">My Progress</p>
            <p className="text-xs text-gray-500 mt-1">View graded homework marks &rarr;</p>
          </div>
        </div>
      )}

      {/* Teacher-Only Course Enrollment & Class Roster Card */}
      {isTeacher && (() => {
        const allRosterStudents = [...STUDENTS, ...directorySeats.filter((u) => u.role === 'student')];
        const filteredPickerStudents = allRosterStudents.filter((s) => {
          const q = studentPickerQuery.trim().toLowerCase();
          return (
            !q ||
            s.fullName.toLowerCase().includes(q) ||
            `${s.grade || ''} ${s.section || ''}`.toLowerCase().includes(q)
          );
        });
        const selectedAssignStudent =
          allRosterStudents.find((s) => s.id === assignStudentId) || allRosterStudents[0];
        const selectedParentStudent =
          allRosterStudents.find((s) => s.id === editParentStudentId) || allRosterStudents[0];
        const getInitials = (name: string) =>
          name
            .split(' ')
            .filter(Boolean)
            .map((p) => p[0])
            .join('')
            .slice(0, 2)
            .toUpperCase();

        return (
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-6 space-y-5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
            <div>
              <h2 className="text-base font-bold text-[#13294B] math-serif">Student Course Approvals</h2>
              <p className="text-xs text-slate-500">
                Students see only the class you place them in. Approve new requests below or place a student directly.
              </p>
            </div>
            <span className="text-xs px-3 py-1 rounded-full bg-[#F7F6F2] text-[#13294B] border border-[#E5E7EB] font-semibold">
              {pendingRegistrations.length + pendingEnrollments.length === 0
                ? `All clear · ${approvedEnrollments.length} placed`
                : `${pendingRegistrations.length} account(s) · ${pendingEnrollments.length} course(s) pending`}
            </span>
          </div>

          {pendingRegistrations.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-800">
                New Account Registrations ({pendingRegistrations.length})
              </p>
              {pendingRegistrations.map((stu) => {
                const pendingReq = allEnrollments.find((e) => e.studentId === stu.id);
                const isTeamMember = stu.role === 'teacher' && Boolean(stu.isAssistant);
                return (
                  <div
                    key={stu.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200"
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-8 h-8 rounded-full bg-indigo-700 text-white text-xs font-bold flex items-center justify-center shrink-0">
                        {getInitials(stu.fullName)}
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-gray-900">
                          {stu.fullName}{' '}
                          <span className="ml-1.5 text-[10px] font-mono px-2 py-0.5 rounded-full bg-white border border-indigo-200 text-indigo-700">
                            @{stu.username}
                          </span>
                          {isTeamMember && (
                            <span className="ml-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-700 text-white">
                              Team Member
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-indigo-900 mt-0.5">
                          {isTeamMember ? (
                            <>
                              Role: <strong>Mr. Haitham Hussein Team</strong>
                              {stu.email ? ` · Email: ${stu.email}` : ''}
                            </>
                          ) : (
                            <>
                              Requested Group: <strong>{pendingReq?.courseTitle || stu.grade || 'IGCSE'}</strong>
                              {stu.email ? ` · Parent Email: ${stu.email}` : ''}
                            </>
                          )}
                          {stu.phone ? ` · Phone: ${stu.phone}` : ''}
                          {stu.password && !stu.password.startsWith('scrypt$') ? ` · Password: ${stu.password}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        disabled={actionBusyId === stu.id}
                        onClick={() => void handleApproveRegisteredStudent(stu)}
                        className="px-3.5 py-1.5 rounded-lg bg-[#1B365D] hover:bg-[#13294B] text-white text-xs font-bold transition"
                      >
                        Approve &amp; Activate
                      </button>
                      <button
                        disabled={actionBusyId === stu.id}
                        onClick={() => void handleRejectRegisteredStudent(stu)}
                        className="px-3.5 py-1.5 rounded-lg bg-white hover:bg-red-50 text-red-700 border border-red-200 text-xs font-semibold transition"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {pendingEnrollments.length > 0 ? (
            <div className="space-y-2.5">
              {pendingEnrollments.map((reqItem) => (
                <div
                  key={reqItem.studentId}
                  className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-amber-50/70 border border-amber-200"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-8 h-8 rounded-full bg-[#1B365D] text-white text-xs font-bold flex items-center justify-center shrink-0">
                      {getInitials(reqItem.studentName)}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-gray-900">
                        {reqItem.studentName}{' '}
                        <span className="ml-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white border border-amber-200 text-slate-600">
                          {reqItem.grade || 'IGCSE'} {reqItem.section || ''}
                        </span>
                      </p>
                      <p className="text-xs text-amber-900 mt-0.5">
                        Requested: <strong>{reqItem.courseTitle}</strong>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      disabled={actionBusyId === reqItem.studentId}
                      onClick={() => handleTeacherApprove(reqItem.studentId)}
                      className="px-3.5 py-1.5 rounded-lg bg-[#1B365D] hover:bg-[#13294B] text-white text-xs font-bold transition"
                    >
                      Approve
                    </button>
                    <button
                      disabled={actionBusyId === reqItem.studentId}
                      onClick={() => handleTeacherReject(reqItem.studentId)}
                      className="px-3.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-[#E5E7EB] text-xs font-semibold transition"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-slate-600 bg-[#F7F6F2] rounded-xl px-4 py-3 border border-[#E5E7EB]">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Everyone is placed &mdash; no pending requests.</span>
            </div>
          )}

          {/* Direct Student Course Placement (Humanized Picker) */}
          <div className="pt-2 border-t border-gray-100 flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[220px] relative">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Place Student</label>
              <button
                type="button"
                disabled={allRosterStudents.length === 0}
                onClick={() => {
                  setAssignPickerOpen((v) => !v);
                  setParentPickerOpen(false);
                  setStudentPickerQuery('');
                }}
                className="w-full px-3 py-2 border border-[#E5E7EB] rounded-xl text-xs bg-white flex items-center justify-between gap-2 hover:border-[#1B365D]/40 transition disabled:opacity-60"
              >
                {selectedAssignStudent ? (
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-full bg-[#eef4fa] text-[#13294B] text-[10px] font-bold flex items-center justify-center shrink-0">
                      {getInitials(selectedAssignStudent.fullName)}
                    </span>
                    <span className="font-semibold text-slate-800 truncate">
                      {selectedAssignStudent.fullName}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#F7F6F2] text-slate-600 border border-[#E5E7EB] shrink-0">
                      {selectedAssignStudent.grade || 'IGCSE'} {selectedAssignStudent.section || ''}
                    </span>
                  </span>
                ) : (
                  <span className="text-slate-400">No students in roster yet</span>
                )}
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
              {assignPickerOpen && (
                <div className="absolute left-0 right-0 mt-1 bg-white border border-[#E5E7EB] rounded-xl shadow-lg z-30 overflow-hidden">
                  <div className="p-2 border-b border-gray-100 flex items-center gap-1.5 bg-[#F7F6F2]">
                    <Search className="w-3.5 h-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={studentPickerQuery}
                      onChange={(e) => setStudentPickerQuery(e.target.value)}
                      placeholder="Find student by name..."
                      className="w-full text-xs bg-transparent outline-none text-slate-800"
                      autoFocus
                    />
                  </div>
                  <div className="max-h-52 overflow-y-auto divide-y divide-gray-50">
                    {filteredPickerStudents.map((s) => (
                      <button
                        type="button"
                        key={s.id}
                        onClick={() => {
                          setAssignStudentId(s.id);
                          setAssignPickerOpen(false);
                        }}
                        className="w-full px-3 py-2 text-left text-xs hover:bg-[#eef4fa] flex items-center justify-between gap-2"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="w-6 h-6 rounded-full bg-[#eef4fa] text-[#13294B] text-[10px] font-bold flex items-center justify-center shrink-0">
                            {getInitials(s.fullName)}
                          </span>
                          <span className="font-medium text-slate-800 truncate">{s.fullName}</span>
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#F7F6F2] text-slate-600 border border-[#E5E7EB] shrink-0">
                          {s.grade || 'IGCSE'} {s.section || ''}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="flex-1 min-w-[200px]">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Course Group</label>
              <select
                value={assignCourseId}
                onChange={(e) => setAssignCourseId(e.target.value)}
                className="w-full px-3 py-2.5 border border-[#E5E7EB] rounded-xl text-xs text-slate-800 bg-white font-medium"
              >
                {COURSES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={!selectedAssignStudent || actionBusyId === selectedAssignStudent.id}
              onClick={() => selectedAssignStudent && handleTeacherApprove(selectedAssignStudent.id, assignCourseId)}
              className="px-4 py-2.5 rounded-xl bg-[#1B365D] hover:bg-[#13294B] text-white text-xs font-bold transition shadow-2xs disabled:opacity-50"
            >
              Approve &amp; Place Student
            </button>
          </div>

          {/* Class Roster & Parent Contact Email */}
          <div className="mt-5 pt-5 border-t border-gray-100 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-[#eef4fa] text-[#13294B] border border-[#dce6f0] flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-[#13294B] math-serif">
                    Class Roster ({activeSeatsCount} people)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Manage student placements and parent contact emails
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectView('admin-console')}
                  className="px-3.5 py-2 rounded-xl bg-white border border-[#E5E7EB] hover:border-[#1B365D]/40 hover:bg-[#F7F6F2] text-[#13294B] text-xs font-semibold transition"
                >
                  Open Admin Console
                </button>
                <button
                  type="button"
                  onClick={() => setShowCsvImportModal(true)}
                  className="px-3.5 py-2 rounded-xl bg-white border border-[#E5E7EB] hover:border-[#1B365D]/40 hover:bg-[#F7F6F2] text-[#13294B] text-xs font-semibold transition"
                >
                  Manage Roster &amp; CSV Import
                </button>
                <button
                  onClick={() => onSelectView('progress')}
                  className="px-3.5 py-2 rounded-xl bg-[#1B365D] hover:bg-[#13294B] text-white text-xs font-semibold transition"
                >
                  Parent Emails ({outboxCount}) &amp; Stats &rarr;
                </button>
              </div>
            </div>

            {directoryNotice && (
              <div className="text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-2 rounded-lg">
                {directoryNotice}
              </div>
            )}

            <form onSubmit={handleSaveParentEmail} className="bg-[#F7F6F2] rounded-xl p-4 border border-[#E5E7EB] space-y-2.5">
              <p className="text-xs font-bold text-[#13294B]">Parent Contact Email</p>
              <div className="flex flex-wrap gap-2 items-center">
                <div className="flex-1 min-w-[210px] relative">
                  <button
                    type="button"
                    disabled={allRosterStudents.length === 0}
                    onClick={() => {
                      setParentPickerOpen((v) => !v);
                      setAssignPickerOpen(false);
                      setStudentPickerQuery('');
                    }}
                    className="w-full px-3 py-2 border border-[#E5E7EB] rounded-xl text-xs bg-white flex items-center justify-between gap-2 hover:border-[#1B365D]/40 transition disabled:opacity-60"
                  >
                    {selectedParentStudent ? (
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="w-6 h-6 rounded-full bg-[#eef4fa] text-[#13294B] text-[10px] font-bold flex items-center justify-center shrink-0">
                          {getInitials(selectedParentStudent.fullName)}
                        </span>
                        <span className="font-semibold text-slate-800 truncate">
                          {selectedParentStudent.fullName}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#F7F6F2] text-slate-600 border border-[#E5E7EB] shrink-0">
                          {selectedParentStudent.grade || 'IGCSE'} {selectedParentStudent.section || ''}
                        </span>
                      </span>
                    ) : (
                      <span className="text-slate-400">No students added yet</span>
                    )}
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </button>
                  {parentPickerOpen && (
                    <div className="absolute left-0 right-0 mt-1 bg-white border border-[#E5E7EB] rounded-xl shadow-lg z-30 overflow-hidden">
                      <div className="p-2 border-b border-gray-100 flex items-center gap-1.5 bg-[#F7F6F2]">
                        <Search className="w-3.5 h-3.5 text-slate-400" />
                        <input
                          type="text"
                          value={studentPickerQuery}
                          onChange={(e) => setStudentPickerQuery(e.target.value)}
                          placeholder="Find student by name..."
                          className="w-full text-xs bg-transparent outline-none text-slate-800"
                          autoFocus
                        />
                      </div>
                      <div className="max-h-52 overflow-y-auto divide-y divide-gray-50">
                        {filteredPickerStudents.map((s) => (
                          <button
                            type="button"
                            key={s.id}
                            onClick={() => {
                              setEditParentStudentId(s.id);
                              setParentPickerOpen(false);
                            }}
                            className="w-full px-3 py-2 text-left text-xs hover:bg-[#eef4fa] flex items-center justify-between gap-2"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span className="w-6 h-6 rounded-full bg-[#eef4fa] text-[#13294B] text-[10px] font-bold flex items-center justify-center shrink-0">
                                {getInitials(s.fullName)}
                              </span>
                              <span className="font-medium text-slate-800 truncate">{s.fullName}</span>
                            </span>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#F7F6F2] text-slate-600 border border-[#E5E7EB] shrink-0">
                              {s.grade || 'IGCSE'} {s.section || ''}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <input
                  type="email"
                  value={editParentEmailVal}
                  onChange={(e) => setEditParentEmailVal(e.target.value)}
                  placeholder={(selectedParentStudent && parentEmailsMap[String(selectedParentStudent.id)]) || 'parent@domain.com'}
                  disabled={!selectedParentStudent}
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-white text-xs outline-none focus:border-[#1B365D] disabled:opacity-60"
                  required
                />
                <button
                  type="submit"
                  disabled={!selectedParentStudent}
                  className="px-4 py-2 rounded-xl bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#13294B] transition disabled:opacity-50"
                >
                  Save Email
                </button>
              </div>
              {selectedParentStudent ? (
                <p className="text-[11px] text-slate-500">
                  Saved email for <strong>{selectedParentStudent.fullName}</strong>:{' '}
                  <span className="bg-white px-2 py-0.5 rounded-md border border-[#E5E7EB] text-slate-700 font-medium">
                    {parentEmailsMap[String(selectedParentStudent.id)] || selectedParentStudent.parentEmail || 'Not set yet'}
                  </span>
                </p>
              ) : (
                <p className="text-[11px] text-slate-500">
                  Use <strong>Manage Roster &amp; CSV Import</strong> above to add students before binding parent contact emails.
                </p>
              )}
            </form>
          </div>
        </div>
        );
      })()}

      {/* Educator Private Placement Diagnostics (On-Demand Invites & Results) */}
      {isTeacher && <TeacherDiagnosticsPanel />}

      {/* Educator Free Demo Bookings Panel */}
      {isTeacher && demoBookings.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#DCE5F0] p-6 space-y-4 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#163252]" />
              <h2 className="text-base font-bold text-[#13294B] math-serif">
                Free Live Demo Bookings ({demoBookings.length})
              </h2>
            </div>
            <span className="text-[11px] font-semibold text-slate-500">
              Submitted via public landing page
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {demoBookings.slice(0, 12).map((b: any) => (
              <div
                key={b.id}
                className="rounded-xl border border-[#DCE5F0] bg-[#F7F6F2] p-3.5 flex items-start justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-bold text-[#13294B] truncate">{b.name}</p>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EEF4FA] text-[#163252] border border-[#C5D6E8]">
                      {b.level || 'IGCSE'}
                    </span>
                  </div>
                  <p className="text-xs text-[#355070]">
                    <strong>{b.targetDate}</strong> · {b.timeSlot} (
                    {b.attendeeType === 'student' ? 'Student Only' : 'Student & Parent'})
                  </p>
                  <p className="text-xs font-mono text-[#163252]">Phone / WhatsApp: {b.phone}</p>
                  {b.notes && <p className="text-[11px] text-slate-600 italic">&ldquo;{b.notes}&rdquo;</p>}
                </div>
                <button
                  type="button"
                  onClick={() => handleDismissDemoBooking(b.id)}
                  title="Dismiss booking"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Clean Modal for Bulk Roster & CSV Import */}
      {showCsvImportModal && isTeacher && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Manage Roster and CSV Import"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowCsvImportModal(false)}
        >
          <div
            className="bg-white border border-[#E5E7EB] rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-[#13294B] math-serif">
                  Manage Roster &amp; CSV Import
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Add individual students, parents, or assistants ({directorySeats.length} custom accounts saved).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCsvImportModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-[#F7F6F2]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                await handleImportCsvSeats(e);
              }}
              className="space-y-3"
            >
              <div className="text-[11px] text-slate-600 bg-[#F7F6F2] rounded-xl p-3 border border-[#E5E7EB] space-y-1">
                <p className="font-semibold text-[#13294B]">Paste one account per line:</p>
                <p className="font-mono text-[10px] text-slate-500">
                  username,password,Full Name,student|parent|assistant,Mr.HaithamHusseinig,parent@email.com
                </p>
              </div>
              <textarea
                rows={4}
                value={csvImportText}
                onChange={(e) => setCsvImportText(e.target.value)}
                placeholder="hala.ahmed,hala2024,Hala Ahmed,student,Mr.HaithamHusseinig,parent@email.com"
                className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] bg-white text-xs font-mono outline-none focus:border-[#1B365D]"
              />
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCsvImportModal(false)}
                  className="px-4 py-2 rounded-xl bg-white border border-[#E5E7EB] hover:bg-[#F7F6F2] text-xs font-semibold text-slate-700"
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#1B365D] hover:bg-[#13294B] text-white text-xs font-bold transition"
                >
                  Add Accounts to Roster
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Student / Parent Unread Assignment & Report Notifications */}
      {!isTeacher && (() => {
        const unreadNotifs = user
          ? notifications.filter((n) => !n.readByUserIds.includes(user.id))
          : [];
        if (unreadNotifs.length === 0) return null;
        return (
          <div className="bg-gradient-to-r from-[#f4f8fc] via-white to-amber-50/40 rounded-2xl border-2 border-[#9ec2ea] p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-[#163252] text-white flex items-center justify-center shadow-2xs">
                  <Bell className="w-4 h-4" />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-[#163252]">New Notifications</h2>
                    <span className="px-2 py-0.5 rounded-full bg-[#163252] text-white text-[10px] font-bold">
                      {unreadNotifs.length} Unread
                    </span>
                  </div>
                  <p className="text-xs text-gray-500">
                    New homework, quizzes, exams, revisions, past papers &amp; reports assigned by Mr. Haitham Hussien.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectView('homework-studio')}
                className="px-3.5 py-2 rounded-xl bg-[#163252] hover:bg-[#214266] text-white text-xs font-bold transition"
              >
                Open Homework Portal &rarr;
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {unreadNotifs.slice(0, 6).map((notif) => {
                const meta = getNotificationMeta(notif);
                return (
                  <div
                    key={notif.id}
                    className="rounded-xl border border-[#c5d6e8] bg-white p-3 text-xs space-y-1.5 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase tracking-wider ${meta.pillClass}`}>
                          {meta.label}
                        </span>
                        <span className="font-bold text-gray-900">{notif.title}</span>
                      </div>
                      {onMarkNotificationRead && (
                        <button
                          type="button"
                          onClick={() => onMarkNotificationRead(notif.id)}
                          className="text-[10px] font-semibold text-[#163252] hover:underline shrink-0"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-gray-600 leading-relaxed">{notif.message}</p>
                    <div className="flex items-center justify-between pt-0.5 text-[10px] text-gray-400">
                      <span>{new Date(notif.createdAt).toLocaleString('en-GB')}</span>
                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenNotification) {
                            onOpenNotification(notif);
                          } else {
                            onMarkNotificationRead?.(notif.id);
                            onSelectView('homework-studio');
                          }
                        }}
                        className="text-[#163252] font-semibold hover:underline"
                      >
                        {meta.actionLabel}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Student Unified Assigned Work & Exams Hub */}
      {!isTeacher &&
        (groupAssignments.length > 0 || studentExams.length > 0 || studentQuizzes.length > 0) && (
          <StudentAssignedWorkHub
            courseId={enrollment?.courseId || studentCourse?.id || 'year-9'}
            courseTitle={enrollment?.courseTitle || studentCourse?.name}
            assignments={groupAssignments}
            quizzes={studentQuizzes}
            monthlyExams={studentExams}
            submissions={studentSubmissions}
            onOpenClasswork={
              studentCourse
                ? () => {
                    onSelectCourse(studentCourse.id);
                    onSelectView('course');
                  }
                : undefined
            }
            onOpenStudioAll={() => onSelectView('homework-studio')}
            onSelectHomework={(assignmentId) => {
              if (onOpenAssignmentInStudio) {
                onOpenAssignmentInStudio(assignmentId);
              } else {
                onSelectView('homework-studio');
              }
            }}
            onSelectQuiz={(quizId) => {
              if (studentCourse) {
                if (onOpenQuiz) {
                  onOpenQuiz(studentCourse.id, quizId);
                } else {
                  onSelectCourse(studentCourse.id);
                  onSelectView('course');
                }
              }
            }}
            onViewSubmission={() => onSelectView('homework-studio')}
            onRefresh={loadStudentAssignedWork}
          />
        )}

      {isTeacher && (
        <TeacherDashboardWorkspace
          directorySeats={directorySeats}
          onRefreshParentDashboard={loadTeacherData}
        />
      )}

      {/* Student Group Lessons, Monthly Exams, Revisions & Past Papers */}
      {!isTeacher &&
        (studentLessons.length > 0 ||
          studentExams.length > 0 ||
          studentRevisions.length > 0 ||
          studentPastPapers.length > 0) && (
          <div className="bg-white rounded-2xl border border-[#DCE5F0] p-5 space-y-4 shadow-xs">
            <h2 className="text-base font-bold text-[#13294B] math-serif">
              Class Lessons, Monthly Exams, Revisions &amp; Past Papers
            </h2>
            {studentLessons.length > 0 && (
              <div
                id="student-lessons"
                className={`space-y-2 rounded-xl transition ${
                  highlightedSection === 'lessons' ? 'ring-2 ring-[#1B365D] bg-[#eef4fa]/40 p-2' : ''
                }`}
              >
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Lessons ({studentLessons.length})</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {studentLessons.map((l) => (
                    <div
                      key={l.id}
                      className={`rounded-xl border p-3.5 space-y-1.5 transition ${
                        highlightedItemId === l.id
                          ? 'border-[#1B365D] bg-[#eef4fa] ring-2 ring-[#1B365D]/30'
                          : 'border-[#DCE5F0] bg-[#FAF9F5]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm text-[#13294B]">{l.name}</span>
                        {l.deadline && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                            Due {new Date(l.deadline).toLocaleDateString('en-GB')}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2 text-[11px] text-slate-600">
                        {(l.quizTitle || l.quizFileUrl || l.quizPrompt) && (
                          <span>Quiz: {l.quizTitle || 'Quiz'}{l.quizMaxMarks > 0 ? ` (${l.quizMaxMarks} marks)` : ''}</span>
                        )}
                        {(l.homeworkTitle || l.homeworkFileUrl || l.homeworkNotes) && (
                          <span>HW: {l.homeworkTitle || 'Homework'}{l.homeworkMaxMarks > 0 ? ` (${l.homeworkMaxMarks} marks)` : ''}</span>
                        )}
                      </div>
                      {l.homeworkNotes && <p className="text-xs text-slate-600">{l.homeworkNotes}</p>}
                      <div className="flex flex-wrap gap-2.5 pt-1">
                        {l.quizFileUrl && (
                          <a
                            href={l.quizFileUrl.startsWith('/api/') ? apiUrl(l.quizFileUrl) : l.quizFileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-bold text-indigo-700 hover:underline"
                          >
                            {l.quizFileName || l.quizTitle || 'Open Quiz File'} &rarr;
                          </a>
                        )}
                        {l.homeworkFileUrl && (
                          <a
                            href={l.homeworkFileUrl.startsWith('/api/') ? apiUrl(l.homeworkFileUrl) : l.homeworkFileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-bold text-emerald-700 hover:underline"
                          >
                            {l.homeworkFileName || l.homeworkTitle || 'Open Homework File'} &rarr;
                          </a>
                        )}
                        {l.youtubeUrl && (
                          <a href={l.youtubeUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-red-700 hover:underline">
                            Watch Lesson Video &rarr;
                          </a>
                        )}
                        {l.extraSheetsUrl && (
                          <a
                            href={l.extraSheetsUrl.startsWith('/api/') ? apiUrl(l.extraSheetsUrl) : l.extraSheetsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-bold text-[#1B365D] hover:underline"
                          >
                            {l.extraSheetsFileName || l.extraSheetsTitle || 'Open Extra Sheet'} &rarr;
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {studentExams.length > 0 && (
                <div
                  id="student-monthly-exams"
                  className={`rounded-xl border p-3 space-y-1.5 transition ${
                    highlightedSection === 'monthly-exams'
                      ? 'border-[#1B365D] bg-[#eef4fa]/70 ring-2 ring-[#1B365D]/30'
                      : 'border-slate-200'
                  }`}
                >
                  <h3 className="text-xs font-bold text-[#13294B]">Monthly Exams ({studentExams.length})</h3>
                  {studentExams.map((ex) => {
                    const examSummary = buildStudentExamSummary(ex, studentSubmissions);
                    return (
                      <div
                        key={ex.id}
                        className={`text-xs text-slate-700 border-t border-slate-100 pt-1.5 space-y-0.5 rounded px-1.5 py-1 ${
                          highlightedItemId === ex.id ? 'bg-amber-50/80 ring-1 ring-amber-300' : ''
                        }`}
                      >
                        <p className="font-semibold">{ex.title} ({ex.maxMarks}m)</p>
                        {ex.examDate && <p className="text-[10px] text-slate-500">Exam Date: {ex.examDate}</p>}
                        {ex.dueDate && (
                          <p className="text-[10px] font-bold text-amber-800">
                            Due: {new Date(ex.dueDate).toLocaleString('en-GB')}
                          </p>
                        )}
                        {ex.examFileUrl && (
                          <a
                            href={ex.examFileUrl.startsWith('/api/') ? apiUrl(ex.examFileUrl) : ex.examFileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#1B365D] font-semibold hover:underline inline-block"
                          >
                            {ex.examFileName || 'Open Exam File'} &rarr;
                          </a>
                        )}
                        <InlineStudentExamUploader
                          examId={ex.id}
                          examTitle={ex.title}
                          courseId={ex.courseId || enrollment?.courseId || 'year-9'}
                          courseTitle={enrollment?.courseTitle}
                          maxMarks={ex.maxMarks}
                          dueDate={ex.dueDate || ex.examDate}
                          existingSubmission={examSummary}
                          compact
                          onSubmitted={loadStudentAssignedWork}
                          onViewGradedReport={() => onSelectView('homework-studio')}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
              {studentRevisions.length > 0 && (
                <div
                  id="student-revisions"
                  className={`rounded-xl border p-3 space-y-1.5 transition ${
                    highlightedSection === 'revisions'
                      ? 'border-[#1B365D] bg-[#eef4fa]/70 ring-2 ring-[#1B365D]/30'
                      : 'border-slate-200'
                  }`}
                >
                  <h3 className="text-xs font-bold text-[#13294B]">Revisions ({studentRevisions.length})</h3>
                  {studentRevisions.map((r) => (
                    <div
                      key={r.id}
                      className={`text-xs text-slate-700 border-t border-slate-100 pt-1.5 space-y-0.5 rounded px-1.5 py-1 ${
                        highlightedItemId === r.id ? 'bg-purple-50/80 ring-1 ring-purple-300' : ''
                      }`}
                    >
                      <p className="font-semibold">{r.title}</p>
                      {r.topic && <p className="text-[10px] text-slate-500">{r.topic}</p>}
                      <div className="flex flex-wrap gap-2">
                        {r.resourceUrl && (
                          <a
                            href={r.resourceUrl.startsWith('/api/') ? apiUrl(r.resourceUrl) : r.resourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#1B365D] font-semibold hover:underline"
                          >
                            {r.fileName || 'Open Sheet'} &rarr;
                          </a>
                        )}
                        {r.videoUrl && (
                          <a
                            href={r.videoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-red-700 font-semibold hover:underline"
                          >
                            Watch Video &rarr;
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {studentPastPapers.length > 0 && (
                <div
                  id="student-past-papers"
                  className={`rounded-xl border p-3 space-y-1.5 transition ${
                    highlightedSection === 'past-papers'
                      ? 'border-[#1B365D] bg-[#eef4fa]/70 ring-2 ring-[#1B365D]/30'
                      : 'border-slate-200'
                  }`}
                >
                  <h3 className="text-xs font-bold text-[#13294B]">Past Papers ({studentPastPapers.length})</h3>
                  {studentPastPapers.map((p) => (
                    <div
                      key={p.id}
                      className={`text-xs text-slate-700 border-t border-slate-100 pt-1.5 space-y-0.5 rounded px-1.5 py-1 ${
                        highlightedItemId === p.id ? 'bg-sky-50/80 ring-1 ring-sky-300' : ''
                      }`}
                    >
                      <p className="font-semibold">{p.title} ({p.board})</p>
                      <div className="flex flex-wrap items-center gap-2.5">
                        {p.questionPaperUrl && (
                          <a
                            href={p.questionPaperUrl.startsWith('/api/') ? apiUrl(p.questionPaperUrl) : p.questionPaperUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#1B365D] font-semibold hover:underline"
                          >
                            Paper &rarr;
                          </a>
                        )}
                        {p.markSchemeUrl && (
                          <a
                            href={p.markSchemeUrl.startsWith('/api/') ? apiUrl(p.markSchemeUrl) : p.markSchemeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-emerald-700 font-semibold hover:underline"
                          >
                            Mark Scheme &rarr;
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => setSimulatingPaper(p)}
                          className="ml-auto px-2.5 py-1 rounded-lg bg-[#163252] text-white text-[11px] font-semibold hover:bg-[#214266] transition"
                        >
                          Timed Exam
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

      {/* Create New Class Modal */}
      {isTeacher && showCreateClassModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Create New Class"
          onClick={() => setShowCreateClassModal(false)}
        >
          <div
            className="bg-white border border-[#DCE5F0] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-[#13294B] math-serif">
                  Create New Class
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Add a new class or group to your Classes grid, Sidebar, and Lesson Builder.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateClassModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-[#F7F6F2]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createClassError && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                {createClassError}
              </div>
            )}

            <form onSubmit={handleCreateCustomClass} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#13294B] mb-1">
                  Class Name *
                </label>
                <input
                  type="text"
                  required
                  value={newClassName}
                  onChange={(e) => setNewClassName(e.target.value)}
                  placeholder="e.g., Grade 10 — Additional Maths"
                  className="w-full px-3 py-2 rounded-xl border border-[#DCE5F0] text-xs outline-none focus:border-[#163252]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#13294B] mb-1">
                    Class Code / Group
                  </label>
                  <input
                    type="text"
                    value={newClassCode}
                    onChange={(e) => setNewClassCode(e.target.value)}
                    placeholder="e.g., 0606 · Group A"
                    className="w-full px-3 py-2 rounded-xl border border-[#DCE5F0] text-xs outline-none focus:border-[#163252]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#13294B] mb-1">
                    Board / Subtitle
                  </label>
                  <input
                    type="text"
                    value={newClassBoard}
                    onChange={(e) => setNewClassBoard(e.target.value)}
                    placeholder="e.g., Cambridge IGCSE"
                    className="w-full px-3 py-2 rounded-xl border border-[#DCE5F0] text-xs outline-none focus:border-[#163252]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#13294B] mb-1.5">
                  Card Header Theme
                </label>
                <div className="flex items-center gap-2">
                  {['#163252', '#1d4ed8', '#0f766e', '#6d28d9', '#b45309'].map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => setNewClassColor(col)}
                      className={`w-7 h-7 rounded-full border-2 transition ${
                        newClassColor === col ? 'border-slate-900 scale-110' : 'border-white shadow-xs'
                      }`}
                      style={{ backgroundColor: col }}
                      aria-label={`Select color ${col}`}
                    />
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#13294B] mb-1">
                  Description (Optional)
                </label>
                <textarea
                  rows={2}
                  value={newClassDesc}
                  onChange={(e) => setNewClassDesc(e.target.value)}
                  placeholder="Topics, schedule, or group notes..."
                  className="w-full px-3 py-2 rounded-xl border border-[#DCE5F0] text-xs outline-none focus:border-[#163252]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateClassModal(false)}
                  className="px-4 py-2 rounded-xl border border-[#DCE5F0] text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingClass || !newClassName.trim()}
                  className="px-4 py-2 rounded-xl bg-[#163252] hover:bg-[#0f243d] disabled:opacity-50 text-white text-xs font-bold transition"
                >
                  {creatingClass ? 'Creating...' : 'Create Class'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <TeacherBioCard />

      {simulatingPaper && (
        <PastPaperSimulatorModal
          paper={simulatingPaper}
          onClose={() => setSimulatingPaper(null)}
        />
      )}
    </div>
  );
}
