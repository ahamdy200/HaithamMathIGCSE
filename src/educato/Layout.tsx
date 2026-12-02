import React, { useState, useEffect, useCallback, useRef, Suspense, lazy } from 'react';
import { Bell, Menu, Languages } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { DashboardPage } from './DashboardPage';
import { COURSES, CourseEnrollment } from './courses';
import { useAuth } from './AuthContext';
import { LessonSketchSvg } from '../components/LessonSketchSvg';
import { AdminPinModal, hasEducatorSession, clearEducatorSession } from '../components/Auth/AdminPinModal';
import { verifyEducatorSessionServer, educatorAuthHeaders } from '../utils/educatorApi';
import { portalAuthHeaders } from '../utils/portalAuth';
import { readStored, writeStored } from '../utils/safeStorage';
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
  else if (view === 'pending-homework') void loadAssistantHomeworkGradingPage();
}

export function Layout() {
  const { user } = useAuth();
  const [activeCourseId, setActiveCourseId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [textDir, setTextDir] = useState<'ltr' | 'rtl'>(() =>
    readStored('igcse_portal_dir') === 'rtl' ? 'rtl' : 'ltr'
  );

  const toggleTextDir = () => {
    const next = textDir === 'ltr' ? 'rtl' : 'ltr';
    setTextDir(next);
    writeStored('igcse_portal_dir', next);
  };

  const [enrollment, setEnrollment] = useState<CourseEnrollment | null>(null);
  const [enrollmentLoading, setEnrollmentLoading] = useState<boolean>(
    user?.role === 'student' || user?.role === 'parent'
  );
  const [notifications, setNotifications] = useState<PortalNotification[]>([]);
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
    tab?: 'materials' | 'quizzes' | 'homework';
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
    setActiveView(user?.isAssistant ? 'pending-homework' : 'dashboard');
    setActiveCourseId(null);
    refreshEnrollment();
  }, [refreshEnrollment, user?.isAssistant]);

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
    }, 8000);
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

  const unreadCount = user
    ? notifications.filter((n) => !n.readByUserIds.includes(user.id)).length
    : 0;

  const visibleCourses = isTeacher
    ? COURSES
    : isApprovedStudent || isApprovedParent
    ? COURSES.filter((c) => c.id === enrollment?.courseId)
    : [];

  const activeCourse = visibleCourses.find((c) => c.id === activeCourseId) || null;

  const handleSelectView = (view: string) => {
    if (isAssistant) {
      setActiveView('pending-homework');
      setMobileMenuOpen(false);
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
        setActiveView('dashboard');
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
    setActiveView(view);
    setMobileMenuOpen(false);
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
      if (targetCourse) setActiveCourseId(targetCourse);
      setCourseFocusTarget({
        tab: 'quizzes',
        quizId: notif.quizId || notif.targetItemId || null,
        lessonId: notif.lessonId || null,
        nonce: Date.now(),
      });
      if (isLeadTeacher || isApprovedStudent || isParent) {
        handleSelectView('course');
      }
      return;
    }

    if (notif.type === 'lesson') {
      const targetCourse = notif.courseId || enrollment?.courseId || visibleCourses[0]?.id || null;
      if (targetCourse) setActiveCourseId(targetCourse);
      setCourseFocusTarget({
        tab: 'materials',
        lessonId: notif.lessonId || notif.targetItemId || null,
        nonce: Date.now(),
      });
      if (isLeadTeacher || isApprovedStudent || isParent) {
        handleSelectView('course');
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
          setActiveCourseId(cid);
          setMobileMenuOpen(false);
        }}
        onSelectView={handleSelectView}
        onPrefetchView={prefetchViewChunk}
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />
      <main
        dir={textDir}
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

        {/* Top Mobile Drawer Trigger + Child Switcher + Notification Header */}
        <div className="relative z-20 px-4 sm:px-6 lg:px-8 pt-4 flex items-center justify-between md:justify-end gap-2">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-xl bg-white border border-[#E5E7EB] text-[#13294B] shadow-2xs"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTextDir}
            aria-label={textDir === 'ltr' ? 'Switch layout to Arabic RTL' : 'Switch layout to English LTR'}
            title={textDir === 'ltr' ? 'Switch to RTL (Arabic Layout)' : 'Switch to LTR (English Layout)'}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-white border border-[#E5E7EB] hover:border-[#1B365D]/40 shadow-2xs text-xs font-semibold text-gray-700 transition"
          >
            <Languages className="w-3.5 h-3.5 text-[#1B365D]" />
            <span>{textDir === 'ltr' ? 'EN' : 'AR'}</span>
          </button>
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
                <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-[#f7f9fc]">
                  <span className="text-xs font-bold text-gray-900">Portal Notifications</span>
                  <button
                    type="button"
                    onClick={() => setShowNotificationsMenu(false)}
                    className="text-xs text-gray-400 hover:text-gray-700"
                  >
                    Close
                  </button>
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
                    onSelectCourse={setActiveCourseId}
                    onSelectView={handleSelectView}
                    onHoverTopicChange={setActiveLessonTopic}
                  />
                )}
                {activeView === 'course' && activeCourse && (
                  <CoursePage
                    course={activeCourse}
                    initialTab={courseFocusTarget?.tab}
                    focusQuizId={courseFocusTarget?.quizId}
                    focusLessonId={courseFocusTarget?.lessonId}
                    focusNonce={courseFocusTarget?.nonce}
                    onActiveTopicChange={setActiveLessonTopic}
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
