import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  FileCheck2,
  FileSpreadsheet,
  Inbox,
  PencilLine,
  PlusCircle,
  ScrollText,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { useAuth } from './AuthContext';
import { Course } from './courses';
import { clearEducatorSession } from '../components/Auth/AdminPinModal';
import { HAITHAM_LOGO_SRC } from '../components/TeacherResourceUploadField';

interface SidebarProps {
  activeCourseId: string | null;
  activeView: string;
  visibleCourses: Course[];
  isApprovedStudent: boolean;
  unreadNotificationCount?: number;
  pendingHomeworkCount?: number;
  onSelectCourse: (courseId: string) => void;
  onSelectView: (view: string) => void;
  onPrefetchView?: (view: string) => void;
  collapsed: boolean;
  onToggle: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export function Sidebar({
  activeCourseId,
  activeView,
  visibleCourses,
  isApprovedStudent,
  unreadNotificationCount = 0,
  pendingHomeworkCount = 0,
  onSelectCourse,
  onSelectView,
  onPrefetchView,
  collapsed,
  onToggle,
  mobileOpen = false,
  onCloseMobile,
}: SidebarProps) {
  const { user, logout } = useAuth();
  const isTeacher = user?.role === 'teacher';
  const isAssistant = Boolean(user?.isAssistant);
  const isParent = user?.role === 'parent';
  const isLessonsRoute = activeView === 'lessons-new' || activeView === 'lessons-edit';
  const isMonthlyExamsRoute =
    activeView === 'monthly-exams-new' || activeView === 'monthly-exams-edit';
  const [lessonsOpen, setLessonsOpen] = useState(true);
  const [monthlyExamsOpen, setMonthlyExamsOpen] = useState(true);

  useEffect(() => {
    if (isLessonsRoute) {
      setLessonsOpen(true);
    }
  }, [isLessonsRoute]);

  useEffect(() => {
    if (isMonthlyExamsRoute) {
      setMonthlyExamsOpen(true);
    }
  }, [isMonthlyExamsRoute]);

  const isLeadTeacher = isTeacher && !isAssistant;

  const navItems = isAssistant
    ? [{ id: 'pending-homework', label: 'Pending Homework', badge: 'Queue', Icon: Inbox }]
    : isLeadTeacher
    ? [
        { id: 'pending-homework', label: 'Pending Homework', badge: 'Queue', Icon: Inbox },
        { id: 'admin-console', label: 'Admin Console', badge: 'Roster', Icon: ShieldCheck },
        { id: 'homework-studio', label: 'Homework Checking', badge: 'Studio', Icon: ClipboardCheck },
      ]
    : isParent
    ? [{ id: 'homework-studio', label: 'Approved Child Reports', badge: 'Parent', Icon: FileCheck2 }]
    : isApprovedStudent
    ? [{ id: 'homework-studio', label: 'Homework & Reports', badge: 'Submit', Icon: ClipboardCheck }]
    : [];

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-30 md:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside
        aria-label="Primary Sidebar Navigation"
        className={`bg-white border-e border-gray-200 flex flex-col transition-all duration-300 ${
          collapsed ? 'w-64 md:w-[68px]' : 'w-64'
        } h-screen fixed start-0 top-0 z-40 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
      {/* Header */}
      <div className="p-3.5 border-b border-gray-100 flex items-center justify-between gap-2">
        {!collapsed ? (
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={HAITHAM_LOGO_SRC}
              alt="Mr. Haitham Hussien Logo"
              className="w-10 h-10 rounded-xl object-cover shrink-0 shadow-sm ring-1 ring-[#163252]/20 bg-[#163252]"
            />
            <div className="min-w-0">
              <span className="font-bold text-[#163252] text-sm block truncate math-serif">Math made easy</span>
              <span className="text-[10px] text-[#5b7797] block truncate teacher-handwriting">The Blue Notebook</span>
            </div>
          </div>
        ) : (
          <img
            src={HAITHAM_LOGO_SRC}
            alt="Haitham Logo"
            className="w-8 h-8 rounded-lg object-cover shrink-0 shadow-xs ring-1 ring-[#163252]/20 bg-[#163252] hidden md:block"
          />
        )}
        <button
          onClick={onToggle}
          className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition shrink-0"
          title="Toggle Sidebar"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-3 px-2">
        {!isAssistant && (
          <>
            <button
              onClick={() => onSelectView('dashboard')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl mb-1 transition text-sm font-medium ${
                activeView === 'dashboard' ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"
                />
              </svg>
              {!collapsed && 'Dashboard'}
            </button>

            <button
              onClick={() => onSelectView('progress')}
              onMouseEnter={() => onPrefetchView?.('progress')}
              onFocus={() => onPrefetchView?.('progress')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl mb-1 transition text-sm font-medium ${
                activeView === 'progress' ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
                />
              </svg>
              {!collapsed && (isTeacher ? 'Stats & Outbox' : isParent ? 'Child Statistics' : 'My Statistics')}
            </button>
          </>
        )}

        {navItems.length > 0 && !collapsed && (
          <div className="px-3 pt-4 pb-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#163252]">
              {isAssistant
                ? 'Assistant Workspace'
                : isTeacher
                ? 'Educator Workspace'
                : isParent
                ? 'Parent Portal'
                : 'Homework & Feedback'}
            </p>
          </div>
        )}

        {navItems.map((item) => {
          const NavIcon = item.Icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectView(item.id)}
              onMouseEnter={() => onPrefetchView?.(item.id)}
              onFocus={() => onPrefetchView?.(item.id)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl mb-0.5 transition text-start ${
                isActive
                  ? item.id === 'pending-homework'
                    ? 'bg-[#163252] text-white font-semibold shadow-2xs'
                    : 'bg-[#eef4fa] text-[#1B365D] font-semibold border border-[#c5d6e8]'
                  : 'text-gray-600 hover:bg-gray-50'
              }`}
              title={item.label}
            >
              <NavIcon className="w-4 h-4 flex-shrink-0" />
              {!collapsed && (
                <>
                  <span className="text-xs flex-1 truncate">{item.label}</span>
                  {item.id === 'pending-homework' && pendingHomeworkCount > 0 ? (
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                        isActive
                          ? 'bg-amber-400 text-[#13294B]'
                          : 'bg-amber-100 text-amber-900 border border-amber-200'
                      }`}
                    >
                      {pendingHomeworkCount} pending
                    </span>
                  ) : item.id === 'homework-studio' && unreadNotificationCount > 0 ? (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#1B365D] text-white font-bold">
                      {unreadNotificationCount} new
                    </span>
                  ) : (
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                        isActive && item.id === 'pending-homework'
                          ? 'bg-white/15 text-sky-100'
                          : 'bg-gray-100 text-gray-500'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}

        {isLeadTeacher && (
          <div className="mt-1">
            <button
              type="button"
              onClick={() => {
                if (collapsed) {
                  onSelectView('lessons-new');
                } else {
                  setLessonsOpen((prev) => !prev);
                }
              }}
              onMouseEnter={() => onPrefetchView?.('lessons-new')}
              onFocus={() => onPrefetchView?.('lessons-new')}
              aria-expanded={collapsed ? undefined : lessonsOpen}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl mb-0.5 transition text-start ${
                isLessonsRoute
                  ? 'bg-[#eef4fa] text-[#1B365D] font-semibold border border-[#c5d6e8]'
                  : 'text-gray-600 hover:bg-gray-50'
              }`}
              title="Lessons"
            >
              <BookOpen className="w-4 h-4 flex-shrink-0" />
              {!collapsed && (
                <>
                  <span className="text-xs flex-1 truncate font-semibold">Lessons</span>
                  {lessonsOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                  )}
                </>
              )}
            </button>

            {!collapsed && lessonsOpen && (
              <div className="ms-3 ps-3 border-s border-[#d7e2ef] space-y-0.5 mt-0.5 mb-1">
                <button
                  type="button"
                  onClick={() => onSelectView('lessons-new')}
                  onMouseEnter={() => onPrefetchView?.('lessons-new')}
                  onFocus={() => onPrefetchView?.('lessons-new')}
                  className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg transition text-start text-xs ${
                    activeView === 'lessons-new'
                      ? 'bg-[#163252] text-white font-semibold shadow-2xs'
                      : 'text-gray-600 hover:bg-[#f1f6fc] hover:text-[#163252]'
                  }`}
                >
                  <PlusCircle className="w-3.5 h-3.5 flex-shrink-0" />
                  <span className="truncate">New Lesson</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectView('lessons-edit')}
                  onMouseEnter={() => onPrefetchView?.('lessons-edit')}
                  onFocus={() => onPrefetchView?.('lessons-edit')}
                  className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg transition text-start text-xs ${
                    activeView === 'lessons-edit'
                      ? 'bg-[#163252] text-white font-semibold shadow-2xs'
                      : 'text-gray-600 hover:bg-[#f1f6fc] hover:text-[#163252]'
                  }`}
                >
                  <PencilLine className="w-3.5 h-3.5 flex-shrink-0" />
                  <span className="truncate">Edit Lesson</span>
                </button>
              </div>
            )}

            {/* Monthly Exams collapsible dropdown */}
            <div className="mt-1">
              <button
                type="button"
                onClick={() => {
                  if (collapsed) {
                    onSelectView('monthly-exams-new');
                  } else {
                    setMonthlyExamsOpen((prev) => !prev);
                  }
                }}
                onMouseEnter={() => onPrefetchView?.('monthly-exams-new')}
                onFocus={() => onPrefetchView?.('monthly-exams-new')}
                aria-expanded={collapsed ? undefined : monthlyExamsOpen}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl mb-0.5 transition text-start ${
                  isMonthlyExamsRoute
                    ? 'bg-[#eef4fa] text-[#1B365D] font-semibold border border-[#c5d6e8]'
                    : 'text-gray-600 hover:bg-gray-50'
                }`}
                title="Monthly Exams"
              >
                <CalendarClock className="w-4 h-4 flex-shrink-0" />
                {!collapsed && (
                  <>
                    <span className="text-xs flex-1 truncate font-semibold">Monthly Exams</span>
                    {monthlyExamsOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                    )}
                  </>
                )}
              </button>

              {!collapsed && monthlyExamsOpen && (
                <div className="ms-3 ps-3 border-s border-[#d7e2ef] space-y-0.5 mt-0.5 mb-1">
                  <button
                    type="button"
                    onClick={() => onSelectView('monthly-exams-new')}
                    onMouseEnter={() => onPrefetchView?.('monthly-exams-new')}
                    onFocus={() => onPrefetchView?.('monthly-exams-new')}
                    className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg transition text-start text-xs ${
                      activeView === 'monthly-exams-new'
                        ? 'bg-[#163252] text-white font-semibold shadow-2xs'
                        : 'text-gray-600 hover:bg-[#f1f6fc] hover:text-[#163252]'
                    }`}
                  >
                    <PlusCircle className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className="truncate">New Monthly Exam</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectView('monthly-exams-edit')}
                    onMouseEnter={() => onPrefetchView?.('monthly-exams-edit')}
                    onFocus={() => onPrefetchView?.('monthly-exams-edit')}
                    className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg transition text-start text-xs ${
                      activeView === 'monthly-exams-edit'
                        ? 'bg-[#163252] text-white font-semibold shadow-2xs'
                        : 'text-gray-600 hover:bg-[#f1f6fc] hover:text-[#163252]'
                    }`}
                  >
                    <PencilLine className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className="truncate">Edit Monthly Exam</span>
                  </button>
                </div>
              )}
            </div>

            {/* Students Reports, Assistants Tracker, Revisions, Past Papers */}
            {[
              { id: 'students-reports', label: 'Students Reports', badge: 'Excel', Icon: FileSpreadsheet },
              { id: 'assistants-tracker', label: 'Assistants Tracker', badge: 'Activity', Icon: UserCheck },
              { id: 'revisions', label: 'Revisions', badge: 'Packs', Icon: Sparkles },
              { id: 'past-papers', label: 'Past Papers', badge: 'Add/Edit', Icon: ScrollText },
            ].map((item) => {
              const NavIcon = item.Icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectView(item.id)}
                  onMouseEnter={() => onPrefetchView?.(item.id)}
                  onFocus={() => onPrefetchView?.(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl mb-0.5 transition text-start ${
                    isActive
                      ? 'bg-[#163252] text-white font-semibold shadow-2xs'
                      : 'text-gray-600 hover:bg-gray-50'
                  }`}
                  title={item.label}
                >
                  <NavIcon className="w-4 h-4 flex-shrink-0" />
                  {!collapsed && (
                    <>
                      <span className="text-xs flex-1 truncate">{item.label}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                          isActive
                            ? 'bg-white/15 text-sky-100'
                            : 'bg-gray-100 text-gray-500'
                        }`}
                      >
                        {item.badge}
                      </span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {!isAssistant && (
          <>
            {!collapsed && (
              <div className="px-3 pt-4 pb-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                  {isTeacher
                    ? `Math Courses (${visibleCourses.length})`
                    : isParent
                    ? 'Child Approved Course'
                    : isApprovedStudent
                    ? 'My Approved Course'
                    : 'Course Enrollment'}
                </p>
              </div>
            )}

            {visibleCourses.length === 0 && !isTeacher && !collapsed && (
              <div className="px-3 py-2 mx-1 rounded-xl bg-amber-50 border border-amber-200/70 text-[11px] text-amber-800">
                {isParent
                  ? 'Your child will appear here once Mr. Haitham approves their course selection.'
                  : 'Select your course on the Dashboard to unlock lessons & homework.'}
              </div>
            )}

            {visibleCourses.map((course) => (
              <button
                key={course.id}
                onClick={() => {
                  onSelectCourse(course.id);
                  onSelectView('course');
                }}
                onMouseEnter={() => onPrefetchView?.('course')}
                onFocus={() => onPrefetchView?.('course')}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl mb-0.5 transition text-start ${
                  activeCourseId === course.id && activeView === 'course'
                    ? 'bg-blue-50 text-blue-700 font-medium'
                    : 'text-gray-600 hover:bg-gray-50'
                }`}
                title={course.name}
              >
                <span
                  className="w-6 h-6 rounded-md flex items-center justify-center text-xs font-serif font-extrabold flex-shrink-0"
                  style={{ backgroundColor: `${course.color}18`, color: course.color }}
                >
                  {course.icon}
                </span>
                {!collapsed && <span className="text-xs truncate">{course.name}</span>}
              </button>
            ))}
          </>
        )}
      </nav>

      {/* User footer */}
      <div className="p-3 border-t border-gray-100">
        {!collapsed && user && (
          <div className="flex items-center gap-2.5 px-2 py-1.5 mb-2">
            <div className="w-8 h-8 rounded-full bg-[#163252] flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
              {user.fullName
                .split(' ')
                .map((n) => n[0])
                .join('')
                .slice(0, 2)}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-gray-900 truncate">{user.fullName}</p>
              <p className="text-[11px] text-gray-400 truncate">
                {user.role === 'teacher'
                  ? `${user.isAssistant ? 'Assistant' : 'Educator'} · ${user.domain || 'Mr.HaithamHusseinig'}`
                  : user.role === 'parent'
                  ? `Parent · ${user.linkedStudentName || 'Student'}`
                  : `${user.domain || 'Mr.HaithamHusseinig'} · ${user.grade} - ${user.section}`}
              </p>
            </div>
          </div>
        )}
        <button
          onClick={() => {
            clearEducatorSession();
            logout();
          }}
          className="w-full flex items-center gap-2 px-3 py-2 text-red-600 hover:bg-red-50 rounded-xl transition text-xs font-medium"
          title="Sign Out"
        >
          <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
            />
          </svg>
          {!collapsed && 'Sign Out'}
        </button>
      </div>
      </aside>
    </>
  );
}
