import React, { useState, useEffect, useCallback, useRef, Suspense, lazy } from 'react';
import { ArrowLeft, Bell, Menu } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { DashboardPage } from './DashboardPage';
import { COURSES, type Course, CourseEnrollment } from './courses';
import { useAuth } from './AuthContext';
import { LessonSketchSvg } from '../components/LessonSketchSvg';
import { AdminPinModal, hasEducatorSession, clearEducatorSession } from '../components/Auth/AdminPinModal';
import { verifyEducatorSessionServer, educatorAuthHeaders } from '../utils/educatorApi';
import { portalAuthHeaders } from '../utils/portalAuth';
import { apiUrl, safeParseJson } from '../utils/apiBase';
import { getNotificationMeta } from '../utils/notificationMeta';
import type { PortalNotification } from '../types';

const loadCoursePage = () => import('./CoursePage');
const loadProgressPage = () => import('./ProgressPage');
const loadStudentHomeworkPortal = () => import('../components/StudentHomeworkPortal');
const loadStudentManagementView = () => import('../components/Admin/StudentManagementView');
const loadTeacherLessonsPage = () => import('../components/TeacherLessonsPage');
const loadTeacherMonthlyExamsPage = () => import('../components/TeacherMonthlyExamsPage');
const loadTeacherStudentsReportsPage = () => import('../components/TeacherStudentsReportsPage');
const loadTeacherAssistantsTrackerPage = () => import('../components/TeacherAssistantsTrackerPage');
const loadTeacherRevisionsPage = () => import('../components/TeacherRevisionsPage');
const loadTeacherPastPapersPage = () => import('../components/TeacherPastPapersPage');
const loadTeacherAssignmentsPage = () => import('../components/TeacherAssignmentsPage');
const loadAssistantHomeworkGradingPage = () =>
  import('../components/AssistantHomeworkGradingPage');

const CoursePage = lazy(() =>
  loadCoursePage().then((m) => ({ default: m.CoursePage }))
);
const ProgressPage = lazy(() =>
  loadProgressPage().then((m) => ({ default: m.ProgressPage }))
);
const StudentHomeworkPortal = lazy(() =>
  loadStudentHomeworkPortal().then((m) => ({ default: m.StudentHomeworkPortal }))
);
const StudentManagementView = lazy(() =>
  loadStudentManagementView().then((m) => ({ default: m.StudentManagementView }))
);
const TeacherLessonsPage = lazy(() =>
  loadTeacherLessonsPage().then((m) => ({ default: m.TeacherLessonsPage }))
);
const TeacherMonthlyExamsPage = lazy(() =>
  loadTeacherMonthlyExamsPage().then((m) => ({ default: m.TeacherMonthlyExamsPage }))
);
const TeacherStudentsReportsPage = lazy(() =>
  loadTeacherStudentsReportsPage().then((m) => ({ default: m.TeacherStudentsReportsPage }))
);
const TeacherAssistantsTrackerPage = lazy(() =>
  loadTeacherAssistantsTrackerPage().then((m) => ({ default: m.TeacherAssistantsTrackerPage }))
);
const TeacherRevisionsPage = lazy(() =>
  loadTeacherRevisionsPage().then((m) => ({ default: m.TeacherRevisionsPage }))
);
const TeacherPastPapersPage = lazy(() =>
  loadTeacherPastPapersPage().then((m) => ({ default: m.TeacherPastPapersPage }))
);
const TeacherAssignmentsPage = lazy(() =>
  loadTeacherAssignmentsPage().then((m) => ({ default: m.TeacherAssignmentsPage }))
);
const AssistantHomeworkGradingPage = lazy(() =>
  loadAssistantHomeworkGradingPage().then((m) => ({
    default: m.AssistantHomeworkGradingPage,
  }))
);

function prefetchViewChunk(view: string) {
  if (view === 'course') void loadCoursePage();
  else if (view === 'progress') void loadProgressPage();
  else if (view === 'homework-studio') void loadStudentHomeworkPortal();
  else if (view === 'admin-console') void loadStudentManagementView();
  else if (view === 'lessons-new' || view === 'lessons-edit') void loadTeacherLessonsPage();
  else if (view === 'monthly-exams-new' || view === 'monthly-exams-edit')
    void loadTeacherMonthlyExamsPage();
  else if (view === 'students-reports') void loadTeacherStudentsReportsPage();
  else if (view === 'assistants-tracker') void loadTeacherAssistantsTrackerPage();
  else if (view === 'revisions') void loadTeacherRevisionsPage();
  else if (view === 'past-papers') void loadTeacherPastPapersPage();
  else if (view === 'assignments') void loadTeacherAssignmentsPage();
  else if (view === 'pending-homework') void loadAssistantHomeworkGradingPage();
}

const PORTAL_VIEW_HASH_PREFIX = '#/';

function parsePortalHash(defaultView: string): { view: string; courseId: string | null } {
  if (typeof window === 'undefined') return { view: defaultView, courseId: null };
  const raw = window.location.hash || '';
  if (!raw.startsWith(PORTAL_VIEW_HASH_PREFIX)) return { view: defaultView, courseId: null };
  const parts = raw.slice(PORTAL_VIEW_HASH_PREFIX.length).split('/').filter(Boolean);
  if (parts.length === 0) return { view: defaultView, courseId: null };
  const view = decodeURIComponent(parts[0]);
  const courseId = parts[1] ? decodeURIComponent(parts[1]) : null;
  if (!view) return { view: defaultView, courseId: null };
  return { view, courseId };
}

function formatPortalHash(view: string, courseId: string | null): string {
  const base = `${PORTAL_VIEW_HASH_PREFIX}${encodeURIComponent(view)}`;
  return view === 'course' && courseId ? `${base}/${encodeURIComponent(courseId)}` : base;
}

export function Layout() {
  const { user } = useAuth();
  const initialDefaultView = user?.isAssistant ? 'pending-homework' : 'dashboard';
  const initialHashRoute = parsePortalHash(initialDefaultView);
  const [activeCourseId, setActiveCourseId] = useState<string | null>(initialHashRoute.courseId);
  const [activeView, setActiveView] = useState(initialHashRoute.view);
  const [navHistory, setNavHistory] = useState<Array<{ view: string; courseId: string | null }>>([]);
  const navStateRef = useRef<{ view: string; courseId: string | null }>(initialHashRoute);
  const isPoppingHistoryRef = useRef(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [enrollment, setEnrollment] = useState<CourseEnrollment | null>(null);
  const [enrollmentLoading, setEnrollmentLoading] = useState<boolean>(
    user?.role === 'student' || user?.role === 'parent'
  );
  const [notifications, setNotifications] = useState<PortalNotification[]>([]);
  const [customCourses, setCustomCourses] = useState<Course[]>([]);
  const [pendingHomeworkCount, setPendingHomeworkCount] = useState(0);
  const [showNotificationsMenu, setShowNotificationsMenu] = useState(false);
  const notifMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showNotificationsMenu) return;
    const onDown = (e: MouseEvent) => {
      if (notifMenuRef.current && !notifMenuRef.current.contains(e.target as Node)) {
        setShowNotificationsMenu(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowNotificationsMenu(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [showNotificationsMenu]);
  const [focusSubmissionId, setFocusSubmissionId] = useState<string | null>(null);
  const [focusAssignmentId, setFocusAssignmentId] = useState<string | null>(null);
  const [courseFocusTarget, setCourseFocusTarget] = useState<{
    tab?: 'classwork' | 'people' | 'marks' | 'materials' | 'quizzes' | 'homework';
    quizId?: string | null;
    lessonId?: string | null;
    nonce: number;
  } | null>(null);
  const [dashboardFocusTarget, setDashboardFocusTarget] = useState<{
    section: 'lessons' | 'monthly-exams' | 'revisions' | 'past-papers';
    itemId?: string | null;
    nonce: number;
  } | null>(null);
  const [activeLessonTopic, setActiveLessonTopic] = useState<string>('');
  const [isAdminPinModalOpen, setIsAdminPinModalOpen] = useState(false);
  const [selectedChildId, setSelectedChildId] = useState<number | undefined>(undefined);

  const isTeacher = user?.role === 'teacher';
  const isAssistant = Boolean(user?.isAssistant);
  const isLeadTeacher = isTeacher && !isAssistant;
  const isParent = user?.role === 'parent';
  const parentChildIds = isParent
    ? Array.from(
        new Set([
          ...(Array.isArray(user?.linkedStudentIds) ? user.linkedStudentIds : []),
          ...(user?.linkedStudentId ? [user.linkedStudentId] : []),
        ])
      )
    : [];
  const targetStudentId = isParent
    ? selectedChildId || parentChildIds[0] || user?.linkedStudentId
    : user?.role === 'student'
    ? user.id
    : null;
  const activeChildSummary = isParent
    ? user?.linkedChildren?.find((c) => c.id === targetStudentId) || user?.linkedChildren?.[0]
    : undefined;
  const activeChildName =
    activeChildSummary?.fullName ||
    user?.linkedStudentName?.split(',')[0]?.trim() ||
    user?.linkedStudentName;
  const isApprovedStudent = user?.role === 'student' && enrollment?.status === 'approved';
  const isApprovedParent = isParent && enrollment?.status === 'approved';

  const refreshEnrollment = useCallback(async () => {
    if (!user || (user.role !== 'student' && user.role !== 'parent') || !targetStudentId) {
      setEnrollment(null);
      setEnrollmentLoading(false);
      return;
    }
    setEnrollmentLoading(true);
    try {
      const res = await fetch(apiUrl(`/api/enrollments?studentId=${targetStudentId}`), {
        headers: portalAuthHeaders(),
      });
      const parsed = await safeParseJson<any>(res);
      if (parsed.ok && parsed.data) {
        const found: CourseEnrollment | null = parsed.data?.enrollment || null;
        setEnrollment(found);
        if (found?.status === 'approved' && found.courseId) {
          setActiveCourseId(found.courseId);
        }
      }
    } catch (err) {
      console.error('Failed to load course enrollment status:', err);
    } finally {
      setEnrollmentLoading(false);
    }
  }, [user, targetStudentId]);

  useEffect(() => {
    if (user?.isAssistant) {
      setActiveView('pending-homework');
      setActiveCourseId(null);
    }
    refreshEnrollment();
  }, [refreshEnrollment, user?.isAssistant]);

  const loadCustomCourses = useCallback(async () => {
    if (!user) return;
    try {
      const res = await fetch(apiUrl('/api/courses'), {
        headers: portalAuthHeaders(),
      });
      const parsed = await safeParseJson<any>(res);
      if (parsed.ok && Array.isArray(parsed.data?.courses)) {
        setCustomCourses(parsed.data.courses);
      }
    } catch {
      // ignore transient errors
    }
  }, [user]);

  useEffect(() => {
    void loadCustomCourses();
  }, [loadCustomCourses]);

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const courseParam = enrollment?.courseId ? `&courseId=${encodeURIComponent(enrollment.courseId)}` : '';
      const studentParam = targetStudentId ? `&studentId=${targetStudentId}` : '';
      const res = await fetch(
        apiUrl(`/api/notifications?role=${encodeURIComponent(user.role)}${courseParam}${studentParam}`),
        { headers: isTeacher ? educatorAuthHeaders() : portalAuthHeaders() }
      );
      const parsed = await safeParseJson<any>(res);
      if (parsed.ok && parsed.data) {
        setNotifications(Array.isArray(parsed.data?.notifications) ? parsed.data.notifications : []);
      }
      if (isTeacher) {
        const subRes = await fetch(apiUrl('/api/submissions?limit=1'), {
          headers: educatorAuthHeaders(),
        });
        const subParsed = await safeParseJson<any>(subRes);
        if (subParsed.ok && typeof subParsed.data?.pendingCount === 'number') {
          setPendingHomeworkCount(subParsed.data.pendingCount);
        }
      }
    } catch {
      // ignore transient errors
    }
  }, [user, enrollment?.courseId, targetStudentId, isTeacher]);

  useEffect(() => {
    loadNotifications();
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        loadNotifications();
      }
    }, 60000);
    return () => clearInterval(timer);
  }, [loadNotifications]);

  const handleMarkNotificationRead = async (notifId: string) => {
    if (!user) return;
    // Optimistic UI update with rollback on error
    const previous = notifications;
    setNotifications((prev) =>
      prev.map((n) =>
        n.id === notifId && !n.readByUserIds.includes(user.id)
          ? { ...n, readByUserIds: [...n.readByUserIds, user.id] }
          : n
      )
    );
    try {
      const res = await fetch(apiUrl(`/api/notifications/${notifId}/read`), {
        method: 'POST',
        headers: portalAuthHeaders(),
        body: JSON.stringify({ userId: user.id }),
      });
      if (!res.ok) throw new Error('Failed');
    } catch {
      setNotifications(previous);
    }
  };

  const handleKeepActiveAssignmentNotifications = async () => {
    if (!isLeadTeacher) return;
    try {
      const res = await fetch(apiUrl('/api/notifications?keep=active-assignments'), {
        method: 'DELETE',
        headers: educatorAuthHeaders(),
      });
      if (res.ok) {
        await loadNotifications();
      }
    } catch {
      // ignore transient error
    }
  };

  const unreadCount = user
    ? notifications.filter((n) => !n.readByUserIds.includes(user.id)).length
    : 0;

  const allCourses = React.useMemo(() => {
    const seen = new Set<string>();
    const combined: Course[] = [];
    for (const c of [...customCourses, ...COURSES]) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        combined.push(c);
      }
    }
    return combined;
  }, [customCourses]);

  const visibleCourses = isTeacher
    ? allCourses
    : isApprovedStudent || isApprovedParent
    ? allCourses.filter((c) => c.id === enrollment?.courseId)
    : [];

  const activeCourse = visibleCourses.find((c) => c.id === activeCourseId) || null;

  useEffect(() => {
    navStateRef.current = { view: activeView, courseId: activeCourseId };
  }, [activeView, activeCourseId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const current = navStateRef.current;
      window.history.replaceState(
        { portalView: current.view, portalCourseId: current.courseId },
        '',
        formatPortalHash(current.view, current.courseId)
      );
    } catch {
      // ignore sandbox history errors
    }
    const onPopState = (ev: PopStateEvent) => {
      const st = ev.state;
      if (st && typeof st.portalView === 'string') {
        isPoppingHistoryRef.current = true;
        navStateRef.current = { view: st.portalView, courseId: st.portalCourseId ?? null };
        setActiveCourseId(st.portalCourseId ?? null);
        setActiveView(st.portalView);
        setNavHistory((prev) => (prev.length > 0 ? prev.slice(0, -1) : prev));
        setMobileMenuOpen(false);
        return;
      }
      const fromHash = parsePortalHash('dashboard');
      if (window.location.hash.startsWith(PORTAL_VIEW_HASH_PREFIX)) {
        isPoppingHistoryRef.current = true;
        navStateRef.current = fromHash;
        setActiveCourseId(fromHash.courseId);
        setActiveView(fromHash.view);
        setMobileMenuOpen(false);
        return;
      }
      // Fallback: pop internal history stack if user hits browser back button
      setNavHistory((prev) => {
        if (prev.length === 0) return prev;
        const last = prev[prev.length - 1];
        isPoppingHistoryRef.current = true;
        navStateRef.current = { view: last.view, courseId: last.courseId };
        setActiveCourseId(last.courseId);
        setActiveView(last.view);
        return prev.slice(0, -1);
      });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const commitNavigation = (
    nextView: string,
    nextCourseId: string | null = navStateRef.current.courseId
  ) => {
    const curr = navStateRef.current;
    if (curr.view === nextView && curr.courseId === nextCourseId) {
      setMobileMenuOpen(false);
      return;
    }
    if (!isPoppingHistoryRef.current) {
      setNavHistory((prev) => [...prev.slice(-19), curr]);
      if (typeof window !== 'undefined') {
        try {
          window.history.pushState(
            { portalView: nextView, portalCourseId: nextCourseId },
            '',
            formatPortalHash(nextView, nextCourseId)
          );
        } catch {
          // ignore sandbox history errors
        }
      }
    }
    isPoppingHistoryRef.current = false;
    navStateRef.current = { view: nextView, courseId: nextCourseId };
    setActiveCourseId(nextCourseId);
    setActiveView(nextView);
    setMobileMenuOpen(false);
  };

  const handleGoBack = () => {
    if (navHistory.length > 0) {
      const prevEntry = navHistory[navHistory.length - 1];
      setNavHistory((prev) => prev.slice(0, -1));
      navStateRef.current = { view: prevEntry.view, courseId: prevEntry.courseId };
      setActiveCourseId(prevEntry.courseId);
      setActiveView(prevEntry.view);
      if (typeof window !== 'undefined') {
        try {
          window.history.replaceState(
            { portalView: prevEntry.view, portalCourseId: prevEntry.courseId },
            '',
            formatPortalHash(prevEntry.view, prevEntry.courseId)
          );
        } catch {
          // ignore
        }
      }
      setMobileMenuOpen(false);
      return;
    }
    navStateRef.current = { view: 'dashboard', courseId: navStateRef.current.courseId };
    setActiveView('dashboard');
    if (typeof window !== 'undefined') {
      try {
        window.history.replaceState(
          { portalView: 'dashboard', portalCourseId: navStateRef.current.courseId },
          '',
          formatPortalHash('dashboard', navStateRef.current.courseId)
        );
      } catch {
        // ignore
      }
    }
    setMobileMenuOpen(false);
  };

  const handleSelectView = (view: string, overrideCourseId?: string | null) => {
    if (isAssistant) {
      commitNavigation('pending-homework', overrideCourseId ?? navStateRef.current.courseId);
      return;
    }
    if (!isTeacher) {
      if (
        view === 'modelkey' ||
        view === 'upload-studio' ||
        view === 'admin-console' ||
        view === 'lessons-new' ||
        view === 'lessons-edit' ||
        view === 'monthly-exams-new' ||
        view === 'monthly-exams-edit' ||
        view === 'students-reports' ||
        view === 'assistants-tracker' ||
        view === 'revisions' ||
        view === 'past-papers' ||
        view === 'pending-homework'
      ) {
        return;
      }
      if (!isApprovedStudent && !isParent && (view === 'homework-studio' || view === 'course')) {
        commitNavigation('dashboard', null);
        return;
      }
    } else if (view === 'admin-console') {
      if (!hasEducatorSession()) {
        setIsAdminPinModalOpen(true);
        return;
      }
      void verifyEducatorSessionServer().then((ok) => {
        if (!ok) {
          setActiveView('dashboard');
          setIsAdminPinModalOpen(true);
        }
      });
    }
    if (view !== 'course') {
      setActiveLessonTopic('');
    }
    const nextCid =
      overrideCourseId !== undefined ? overrideCourseId : navStateRef.current.courseId;
    const ensuredCid =
      view === 'course' && !nextCid
        ? activeCourseId || visibleCourses[0]?.id || null
        : nextCid;
    commitNavigation(view, ensuredCid);
  };

  const handleOpenNotification = (notif: PortalNotification) => {
    const isUnread = user ? !notif.readByUserIds.includes(user.id) : false;
    if (isUnread) {
      void handleMarkNotificationRead(notif.id);
    }
    setShowNotificationsMenu(false);

    if (notif.type === 'assistant_activity') {
      if (isLeadTeacher) {
        handleSelectView('assistants-tracker');
      }
      return;
    }

    if (notif.targetView === 'admin-console') {
      if (isLeadTeacher) {
        handleSelectView('admin-console');
      }
      return;
    }

    if (notif.type === 'submission') {
      if (notif.submissionId) setFocusSubmissionId(notif.submissionId);
      handleSelectView(isAssistant ? 'pending-homework' : 'homework-studio');
      return;
    }

    if (notif.type === 'homework' || notif.type === 'assignment') {
      const targetHwId = notif.assignmentId || notif.targetItemId || null;
      if (targetHwId) setFocusAssignmentId(targetHwId);
      if (isLeadTeacher || isApprovedStudent || isParent) {
        handleSelectView('homework-studio');
      }
      return;
    }

    if (notif.type === 'quiz') {
      const targetCourse = notif.courseId || enrollment?.courseId || visibleCourses[0]?.id || null;
      setCourseFocusTarget({
        tab: 'quizzes',
        quizId: notif.quizId || notif.targetItemId || null,
        lessonId: notif.lessonId || null,
        nonce: Date.now(),
      });
      if (isLeadTeacher || isApprovedStudent || isParent) {
        handleSelectView('course', targetCourse);
      }
      return;
    }

    if (notif.type === 'lesson') {
      const targetCourse = notif.courseId || enrollment?.courseId || visibleCourses[0]?.id || null;
      setCourseFocusTarget({
        tab: 'materials',
        lessonId: notif.lessonId || notif.targetItemId || null,
        nonce: Date.now(),
      });
      if (isLeadTeacher || isApprovedStudent || isParent) {
        handleSelectView('course', targetCourse);
      }
      return;
    }

    if (notif.type === 'monthly_exam' || notif.type === 'revision' || notif.type === 'past_paper') {
      const section =
        notif.targetSection ||
        (notif.type === 'monthly_exam'
          ? 'monthly-exams'
          : notif.type === 'revision'
          ? 'revisions'
          : 'past-papers');
      setDashboardFocusTarget({
        section,
        itemId: notif.targetItemId || null,
        nonce: Date.now(),
      });
      handleSelectView('dashboard');
      return;
    }

    // Default: 'report' (progress summary, monthly exam score, or graded submission)
    if (notif.targetView === 'progress') {
      handleSelectView('progress');
      return;
    }
    if (notif.targetSection === 'monthly-exams') {
      setDashboardFocusTarget({
        section: 'monthly-exams',
        itemId: notif.targetItemId || null,
        nonce: Date.now(),
      });
      handleSelectView('dashboard');
      return;
    }
    if (notif.submissionId) {
      setFocusSubmissionId(notif.submissionId);
    }
    if (isLeadTeacher || isApprovedStudent || isParent) {
      handleSelectView('homework-studio');
    }
  };

  return (
    <div className="min-h-screen min-h-[100dvh] flex flex-row relative overflow-x-hidden bg-[#F7F6F2]">
      <Sidebar
        activeCourseId={activeCourseId}
        activeView={activeView}
        visibleCourses={visibleCourses}
        isApprovedStudent={isApprovedStudent}
        unreadNotificationCount={unreadCount}
        pendingHomeworkCount={pendingHomeworkCount}
        onSelectCourse={(cid) => {
          setCourseFocusTarget({ tab: 'classwork', nonce: Date.now() });
          commitNavigation('course', cid);
        }}
        onSelectView={handleSelectView}
        onPrefetchView={prefetchViewChunk}
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />
      <main
        className="flex-1 min-w-0 relative min-h-screen transition-[padding] duration-200"
      >
        {/* Large 30% Transparent Dynamic Math Shape Watermark (updates per chosen course/lesson) */}
        <div className="fixed bottom-2 right-4 w-[480px] sm:w-[660px] h-[300px] sm:h-[400px] pointer-events-none z-0 overflow-hidden">
          <LessonSketchSvg
            topicText={
              activeLessonTopic ||
              (activeView === 'course' && activeCourse
                ? `${activeCourse.name} ${activeCourse.description}`
                : activeView === 'progress'
                ? 'statistics histogram probability'
                : activeView === 'homework-studio'
                ? 'linear equations algebra'
                : 'OL Edexcel Linear')
            }
            courseId={activeView === 'course' ? activeCourse?.id || '' : ''}
            variant="watermark"
            watermarkTone="light"
          />
        </div>

        {/* Top Mobile Drawer Trigger + Back Button + Child Switcher + Notification Header */}
        <div className="relative z-20 px-4 sm:px-6 lg:px-8 pt-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-xl bg-white border border-[#E5E7EB] text-[#13294B] shadow-2xs"
            >
              <Menu className="w-5 h-5" />
            </button>
            {(navHistory.length > 0 || activeView !== 'dashboard') && !isAssistant && (
              <button
                type="button"
                onClick={handleGoBack}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#E5E7EB] hover:border-[#1B365D]/40 hover:bg-[#f4f8fc] shadow-2xs text-xs font-bold text-[#13294B] transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>
                  {navHistory.length > 0 && navHistory[navHistory.length - 1].view === 'course'
                    ? 'Back to Class'
                    : 'Back'}
                </span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
          {isParent && parentChildIds.length > 1 && (
            <select
              value={targetStudentId || ''}
              onChange={(e) => setSelectedChildId(Number(e.target.value))}
              className="px-3 py-2 rounded-xl bg-white border border-[#E5E7EB] text-xs font-semibold text-[#13294B]"
              title="Switch child profile"
            >
              {parentChildIds.map((cid, idx) => {
                const info = user?.linkedChildren?.find((c) => c.id === cid);
                const label = info
                  ? `${info.fullName}${info.grade ? ` · ${info.grade}` : ''}`
                  : `Child #${idx + 1}`;
                return (
                  <option key={cid} value={cid}>
                    {label}
                  </option>
                );
              })}
            </select>
          )}
          <div ref={notifMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setShowNotificationsMenu((v) => !v)}
              aria-expanded={showNotificationsMenu}
              aria-haspopup="menu"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-[#E5E7EB] hover:border-[#1B365D]/40 shadow-2xs text-xs font-semibold text-gray-700 transition"
            >
              <Bell className="w-3.5 h-3.5 text-[#1B365D]" />
              <span>Notifications</span>
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#1B365D] text-white text-[10px] font-bold">
                  {unreadCount}
                </span>
              )}
            </button>

            {showNotificationsMenu && (
              <div className="absolute end-0 mt-2 w-80 sm:w-96 bg-white border border-gray-200 rounded-2xl shadow-xl z-40 overflow-hidden">
                <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-2 bg-[#f7f9fc]">
                  <span className="text-xs font-bold text-gray-900">Portal Notifications</span>
                  <div className="flex items-center gap-2.5">
                    {isLeadTeacher && notifications.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleKeepActiveAssignmentNotifications()}
                        className="text-[11px] font-semibold text-[#163252] hover:underline"
                        title="Delete all notifications except active assignments"
                      >
                        Keep Active Only
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowNotificationsMenu(false)}
                      className="text-xs text-gray-400 hover:text-gray-700"
                    >
                      Close
                    </button>
                  </div>
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-gray-100">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-gray-400">No notifications yet.</div>
                  ) : (
                    notifications.slice(0, 15).map((n) => {
                      const isUnread = user ? !n.readByUserIds.includes(user.id) : false;
                      const meta = getNotificationMeta(n);
                      return (
                        <div
                          key={n.id}
                          className={`p-3.5 text-xs space-y-1.5 ${isUnread ? 'bg-[#eef4fa]/70' : 'bg-white'}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase tracking-wider ${meta.pillClass}`}
                              >
                                {meta.label}
                              </span>
                              <span className="font-bold text-gray-900">{n.title}</span>
                            </div>
                            {isUnread && (
                              <button
                                type="button"
                                onClick={() => handleMarkNotificationRead(n.id)}
                                className="text-[10px] font-semibold text-[#163252] hover:underline shrink-0"
                              >
                                Mark read
                              </button>
                            )}
                          </div>
                          <p className="text-gray-600 leading-relaxed">{n.message}</p>
                          <div className="flex items-center justify-between pt-1 text-[10px] text-gray-400">
                            <span>{new Date(n.createdAt).toLocaleString('en-GB')}</span>
                            <button
                              type="button"
                              onClick={() => handleOpenNotification(n)}
                              className="text-[#163252] font-semibold hover:underline"
                            >
                              {meta.actionLabel}
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
          </div>
        </div>

        <div className="relative z-10 p-6 lg:p-8 pt-4">
          <Suspense
            fallback={
              <div className="max-w-6xl mx-auto min-h-[420px] space-y-5 animate-pulse" aria-busy="true" aria-label="Loading workspace">
                <div className="h-24 rounded-2xl bg-white border border-[#E5E7EB]" />
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="h-32 rounded-2xl bg-white border border-[#E5E7EB]" />
                  <div className="h-32 rounded-2xl bg-white border border-[#E5E7EB]" />
                  <div className="h-32 rounded-2xl bg-white border border-[#E5E7EB]" />
                </div>
                <div className="h-64 rounded-2xl bg-white border border-[#E5E7EB]" />
              </div>
            }
          >
            {isAssistant ? (
              <AssistantHomeworkGradingPage
                onQueueChanged={() => {
                  void loadNotifications();
                }}
              />
            ) : (
              <>
                {activeView === 'dashboard' && (
                  <DashboardPage
                    enrollment={enrollment}
                    enrollmentLoading={enrollmentLoading}
                    visibleCourses={visibleCourses}
                    notifications={notifications}
                    onMarkNotificationRead={handleMarkNotificationRead}
                    onOpenNotification={handleOpenNotification}
                    focusTarget={dashboardFocusTarget}
                    onRefreshEnrollment={refreshEnrollment}
                    onCoursesChanged={loadCustomCourses}
                    onSelectCourse={(cid) => {
                      setCourseFocusTarget({ tab: 'classwork', nonce: Date.now() });
                      commitNavigation('course', cid);
                    }}
                    onOpenCourseTab={(cid, tab) => {
                      setCourseFocusTarget({ tab, nonce: Date.now() });
                      commitNavigation('course', cid);
                    }}
                    onOpenQuiz={(cid, quizId) => {
                      setCourseFocusTarget({
                        tab: 'quizzes',
                        quizId,
                        nonce: Date.now(),
                      });
                      commitNavigation('course', cid);
                    }}
                    onSelectView={handleSelectView}
                    onOpenAssignmentInStudio={(hwId) => {
                      setFocusAssignmentId(hwId);
                      handleSelectView('homework-studio');
                    }}
                    onHoverTopicChange={setActiveLessonTopic}
                  />
                )}
                {activeView === 'course' && (activeCourse || visibleCourses[0]) && (
                  <CoursePage
                    course={(activeCourse || visibleCourses[0])!}
                    initialTab={courseFocusTarget?.tab}
                    focusQuizId={courseFocusTarget?.quizId}
                    focusLessonId={courseFocusTarget?.lessonId}
                    focusNonce={courseFocusTarget?.nonce}
                    onActiveTopicChange={setActiveLessonTopic}
                    onBackToDashboard={() => handleSelectView('dashboard')}
                  />
                )}
                {activeView === 'progress' && (
                  <ProgressPage
                    visibleCourses={visibleCourses}
                    enrollment={enrollment}
                    activeStudentId={targetStudentId ?? undefined}
                    activeStudentName={activeChildName}
                  />
                )}
                {activeView === 'homework-studio' && (isLeadTeacher || isApprovedStudent || isParent) && (
                  <StudentHomeworkPortal
                    courseId={activeCourse?.id || enrollment?.courseId}
                    courseTitle={activeCourse?.name || enrollment?.courseTitle}
                    courseCode={activeCourse?.code}
                    defaultStudentName={
                      isParent
                        ? activeChildName
                        : user?.role === 'student'
                        ? user.fullName
                        : undefined
                    }
                    userRole={user?.role}
                    studentId={targetStudentId ?? user?.id}
                    studentUsername={user?.username}
                    viewerUserId={user?.id}
                    focusSubmissionId={focusSubmissionId}
                    onClearFocusSubmission={() => setFocusSubmissionId(null)}
                    focusAssignmentId={focusAssignmentId}
                    onClearFocusAssignment={() => setFocusAssignmentId(null)}
                    onOpenNotification={handleOpenNotification}
                    onNotificationsUpdated={loadNotifications}
                    onOpenCourseClasswork={() => {
                      const targetCid =
                        activeCourse?.id || enrollment?.courseId || visibleCourses[0]?.id || null;
                      if (targetCid) {
                        setCourseFocusTarget({
                          tab: 'classwork',
                          nonce: Date.now(),
                        });
                        commitNavigation('course', targetCid);
                      }
                    }}
                    onOpenCourseQuiz={(quizId) => {
                      const targetCid =
                        activeCourse?.id || enrollment?.courseId || visibleCourses[0]?.id || null;
                      if (targetCid) {
                        setCourseFocusTarget({
                          tab: 'quizzes',
                          quizId,
                          nonce: Date.now(),
                        });
                        commitNavigation('course', targetCid);
                      }
                    }}
                    onBack={handleGoBack}
                    backLabel={
                      navHistory.length > 0 && navHistory[navHistory.length - 1].view === 'course'
                        ? 'Back to Class'
                        : 'Back to Home'
                    }
                  />
                )}
                {activeView === 'admin-console' && isLeadTeacher && hasEducatorSession() && (
                  <StudentManagementView
                    onLockConsole={() => {
                      clearEducatorSession();
                      setActiveView('dashboard');
                    }}
                  />
                )}
                {(activeView === 'lessons-new' || activeView === 'lessons-edit') && isLeadTeacher && (
                  <TeacherLessonsPage
                    mode={activeView === 'lessons-new' ? 'new' : 'edit'}
                    onSwitchMode={(nextMode) =>
                      handleSelectView(nextMode === 'new' ? 'lessons-new' : 'lessons-edit')
                    }
                  />
                )}
                {(activeView === 'monthly-exams-new' || activeView === 'monthly-exams-edit') &&
                  isLeadTeacher && (
                    <TeacherMonthlyExamsPage
                      mode={activeView === 'monthly-exams-new' ? 'new' : 'edit'}
                      onSwitchMode={(nextMode) =>
                        handleSelectView(
                          nextMode === 'new' ? 'monthly-exams-new' : 'monthly-exams-edit'
                        )
                      }
                    />
                  )}
                {activeView === 'students-reports' && isLeadTeacher && <TeacherStudentsReportsPage />}
                {activeView === 'assistants-tracker' && isLeadTeacher && <TeacherAssistantsTrackerPage />}
                {activeView === 'revisions' && isLeadTeacher && <TeacherRevisionsPage />}
                {activeView === 'past-papers' && isLeadTeacher && <TeacherPastPapersPage />}
                {activeView === 'assignments' && isLeadTeacher && <TeacherAssignmentsPage />}
                {activeView === 'pending-homework' && isLeadTeacher && (
                  <AssistantHomeworkGradingPage
                    onQueueChanged={() => {
                      void loadNotifications();
                    }}
                  />
                )}
              </>
            )}
          </Suspense>
        </div>

        <AdminPinModal
          isOpen={isAdminPinModalOpen}
          onClose={() => setIsAdminPinModalOpen(false)}
          onSuccess={() => {
            setIsAdminPinModalOpen(false);
            setActiveView('admin-console');
          }}
        />
      </main>
    </div>
  );
}
