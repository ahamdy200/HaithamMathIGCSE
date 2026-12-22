import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  FileCheck2,
  FileSpreadsheet,
  GraduationCap,
  Home,
  Inbox,
  LogOut,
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
import { AppSidebar, type AppSidebarNavItem, type AppSidebarSection } from '../components/AppSidebar';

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
  onVisualCollapseChange?: (isRailOnly: boolean) => void;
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
  onVisualCollapseChange,
}: SidebarProps) {
  const { user, logout } = useAuth();
  const isTeacher = user?.role === 'teacher';
  const isAssistant = Boolean(user?.isAssistant);
  const isParent = user?.role === 'parent';
  const isLeadTeacher = isTeacher && !isAssistant;

  const isLessonsRoute = activeView === 'lessons-new' || activeView === 'lessons-edit';
  const isMonthlyExamsRoute =
    activeView === 'monthly-exams-new' || activeView === 'monthly-exams-edit';
  const isCourseRoute = activeView === 'course';

  const [lessonsOpen, setLessonsOpen] = useState(true);
  const [monthlyExamsOpen, setMonthlyExamsOpen] = useState(true);
  const [coursesOpen, setCoursesOpen] = useState(true);

  useEffect(() => {
    if (isLessonsRoute) setLessonsOpen(true);
  }, [isLessonsRoute]);

  useEffect(() => {
    if (isMonthlyExamsRoute) setMonthlyExamsOpen(true);
  }, [isMonthlyExamsRoute]);

  useEffect(() => {
    if (isCourseRoute) setCoursesOpen(true);
  }, [isCourseRoute]);

  const sections: AppSidebarSection[] = [];

  // Primary overview tabs (non-assistant users)
  if (!isAssistant) {
    sections.push({
      id: 'overview',
      items: [
        {
          kind: 'link',
          id: 'dashboard',
          label: 'Home',
          icon: Home,
          isActive: activeView === 'dashboard',
          onClick: () => onSelectView('dashboard'),
        },
        {
          kind: 'link',
          id: 'progress',
          label: isTeacher ? 'Stats & Outbox' : isParent ? 'Child Statistics' : 'My Statistics',
          icon: BarChart3,
          isActive: activeView === 'progress',
          onClick: () => onSelectView('progress'),
          onMouseEnter: () => onPrefetchView?.('progress'),
          onFocus: () => onPrefetchView?.('progress'),
        },
      ],
    });
  }

  // Workspace / Portal actions
  const workspaceItems: AppSidebarNavItem[] = [];

  if (isAssistant) {
    workspaceItems.push({
      kind: 'link',
      id: 'pending-homework',
      label: 'Pending Homework',
      icon: Inbox,
      isActive: activeView === 'pending-homework',
      badgeText: pendingHomeworkCount > 0 ? `${pendingHomeworkCount} pending` : undefined,
      badgeTone: pendingHomeworkCount > 0 ? 'warning' : 'default',
      showDotWhenCollapsed: pendingHomeworkCount > 0,
      onClick: () => onSelectView('pending-homework'),
      onMouseEnter: () => onPrefetchView?.('pending-homework'),
      onFocus: () => onPrefetchView?.('pending-homework'),
    });
  } else if (isLeadTeacher) {
    workspaceItems.push(
      {
        kind: 'link',
        id: 'pending-homework',
        label: 'Pending Homework',
        icon: Inbox,
        isActive: activeView === 'pending-homework',
        badgeText: pendingHomeworkCount > 0 ? `${pendingHomeworkCount} pending` : undefined,
        badgeTone: pendingHomeworkCount > 0 ? 'warning' : 'default',
        showDotWhenCollapsed: pendingHomeworkCount > 0,
        onClick: () => onSelectView('pending-homework'),
        onMouseEnter: () => onPrefetchView?.('pending-homework'),
        onFocus: () => onPrefetchView?.('pending-homework'),
      },
      {
        kind: 'link',
        id: 'admin-console',
        label: 'Admin Console',
        icon: ShieldCheck,
        isActive: activeView === 'admin-console',
        onClick: () => onSelectView('admin-console'),
        onMouseEnter: () => onPrefetchView?.('admin-console'),
        onFocus: () => onPrefetchView?.('admin-console'),
      },
      {
        kind: 'link',
        id: 'homework-studio',
        label: 'Homework Checking',
        icon: ClipboardCheck,
        isActive: activeView === 'homework-studio',
        badgeText: unreadNotificationCount > 0 ? `${unreadNotificationCount} new` : undefined,
        badgeTone: unreadNotificationCount > 0 ? 'accent' : 'default',
        showDotWhenCollapsed: unreadNotificationCount > 0,
        dotColorClass: 'bg-[#38BDF8]',
        onClick: () => onSelectView('homework-studio'),
        onMouseEnter: () => onPrefetchView?.('homework-studio'),
        onFocus: () => onPrefetchView?.('homework-studio'),
      },
      {
        kind: 'link',
        id: 'assignments',
        label: 'All Assignments',
        tooltip: 'All Assignments & Model Answers',
        icon: ClipboardList,
        isActive: activeView === 'assignments',
        onClick: () => onSelectView('assignments'),
        onMouseEnter: () => onPrefetchView?.('assignments'),
        onFocus: () => onPrefetchView?.('assignments'),
      },
      {
        kind: 'group',
        id: 'lessons',
        label: 'Lessons',
        icon: BookOpen,
        isActive: isLessonsRoute,
        isOpen: lessonsOpen,
        onToggleOpen: () => setLessonsOpen((prev) => !prev),
        onCollapsedClick: () => onSelectView('lessons-new'),
        onMouseEnter: () => onPrefetchView?.('lessons-new'),
        onFocus: () => onPrefetchView?.('lessons-new'),
        children: [
          {
            id: 'lessons-new',
            label: 'New Lesson',
            icon: PlusCircle,
            isActive: activeView === 'lessons-new',
            onClick: () => onSelectView('lessons-new'),
            onMouseEnter: () => onPrefetchView?.('lessons-new'),
            onFocus: () => onPrefetchView?.('lessons-new'),
          },
          {
            id: 'lessons-edit',
            label: 'Edit Lesson',
            icon: PencilLine,
            isActive: activeView === 'lessons-edit',
            onClick: () => onSelectView('lessons-edit'),
            onMouseEnter: () => onPrefetchView?.('lessons-edit'),
            onFocus: () => onPrefetchView?.('lessons-edit'),
          },
        ],
      },
      {
        kind: 'group',
        id: 'monthly-exams',
        label: 'Monthly Exams',
        icon: CalendarClock,
        isActive: isMonthlyExamsRoute,
        isOpen: monthlyExamsOpen,
        onToggleOpen: () => setMonthlyExamsOpen((prev) => !prev),
        onCollapsedClick: () => onSelectView('monthly-exams-new'),
        onMouseEnter: () => onPrefetchView?.('monthly-exams-new'),
        onFocus: () => onPrefetchView?.('monthly-exams-new'),
        children: [
          {
            id: 'monthly-exams-new',
            label: 'New Monthly Exam',
            icon: PlusCircle,
            isActive: activeView === 'monthly-exams-new',
            onClick: () => onSelectView('monthly-exams-new'),
            onMouseEnter: () => onPrefetchView?.('monthly-exams-new'),
            onFocus: () => onPrefetchView?.('monthly-exams-new'),
          },
          {
            id: 'monthly-exams-edit',
            label: 'Edit Monthly Exam',
            icon: PencilLine,
            isActive: activeView === 'monthly-exams-edit',
            onClick: () => onSelectView('monthly-exams-edit'),
            onMouseEnter: () => onPrefetchView?.('monthly-exams-edit'),
            onFocus: () => onPrefetchView?.('monthly-exams-edit'),
          },
        ],
      },
      {
        kind: 'link',
        id: 'students-reports',
        label: 'Students Reports',
        icon: FileSpreadsheet,
        isActive: activeView === 'students-reports',
        onClick: () => onSelectView('students-reports'),
        onMouseEnter: () => onPrefetchView?.('students-reports'),
        onFocus: () => onPrefetchView?.('students-reports'),
      },
      {
        kind: 'link',
        id: 'assistants-tracker',
        label: 'Assistants Tracker',
        icon: UserCheck,
        isActive: activeView === 'assistants-tracker',
        onClick: () => onSelectView('assistants-tracker'),
        onMouseEnter: () => onPrefetchView?.('assistants-tracker'),
        onFocus: () => onPrefetchView?.('assistants-tracker'),
      },
      {
        kind: 'link',
        id: 'revisions',
        label: 'Revisions',
        icon: Sparkles,
        isActive: activeView === 'revisions',
        onClick: () => onSelectView('revisions'),
        onMouseEnter: () => onPrefetchView?.('revisions'),
        onFocus: () => onPrefetchView?.('revisions'),
      },
      {
        kind: 'link',
        id: 'past-papers',
        label: 'Past Papers',
        icon: ScrollText,
        isActive: activeView === 'past-papers',
        onClick: () => onSelectView('past-papers'),
        onMouseEnter: () => onPrefetchView?.('past-papers'),
        onFocus: () => onPrefetchView?.('past-papers'),
      }
    );
  } else if (isParent) {
    workspaceItems.push({
      kind: 'link',
      id: 'homework-studio',
      label: 'Approved Child Reports',
      icon: FileCheck2,
      isActive: activeView === 'homework-studio',
      badgeText: unreadNotificationCount > 0 ? `${unreadNotificationCount} new` : undefined,
      badgeTone: unreadNotificationCount > 0 ? 'accent' : 'default',
      showDotWhenCollapsed: unreadNotificationCount > 0,
      dotColorClass: 'bg-[#349B68]',
      onClick: () => onSelectView('homework-studio'),
      onMouseEnter: () => onPrefetchView?.('homework-studio'),
      onFocus: () => onPrefetchView?.('homework-studio'),
    });
  } else if (isApprovedStudent) {
    workspaceItems.push({
      kind: 'link',
      id: 'homework-studio',
      label: 'Homework & Reports',
      icon: ClipboardCheck,
      isActive: activeView === 'homework-studio',
      badgeText: unreadNotificationCount > 0 ? `${unreadNotificationCount} new` : undefined,
      badgeTone: unreadNotificationCount > 0 ? 'accent' : 'default',
      showDotWhenCollapsed: unreadNotificationCount > 0,
      dotColorClass: 'bg-[#349B68]',
      onClick: () => onSelectView('homework-studio'),
      onMouseEnter: () => onPrefetchView?.('homework-studio'),
      onFocus: () => onPrefetchView?.('homework-studio'),
    });
  }

  if (workspaceItems.length > 0) {
    sections.push({
      id: 'workspace',
      title: isAssistant
        ? 'Assistant Workspace'
        : isTeacher
        ? 'Educator Workspace'
        : isParent
        ? 'Parent Portal'
        : 'Homework & Feedback',
      items: workspaceItems,
    });
  }

  // Courses accordion section (non-assistant users)
  if (!isAssistant) {
    const coursesTitle = isTeacher
      ? `Math Courses (${visibleCourses.length})`
      : isParent
      ? 'Child Approved Course'
      : isApprovedStudent
      ? 'My Approved Course'
      : 'Course Enrollment';

    sections.push({
      id: 'courses',
      title: coursesTitle,
      items:
        visibleCourses.length > 0
          ? [
              {
                kind: 'group',
                id: 'courses-group',
                label: isTeacher ? 'Course Groups' : 'Enrolled Course',
                icon: GraduationCap,
                badgeText: String(visibleCourses.length),
                isActive: isCourseRoute,
                isOpen: coursesOpen,
                onToggleOpen: () => setCoursesOpen((prev) => !prev),
                onCollapsedClick: () => {
                  const target =
                    visibleCourses.find((c) => c.id === activeCourseId) || visibleCourses[0];
                  if (target) {
                    onSelectCourse(target.id);
                    onSelectView('course');
                  }
                },
                onMouseEnter: () => onPrefetchView?.('course'),
                onFocus: () => onPrefetchView?.('course'),
                children: visibleCourses.map((course) => ({
                  id: course.id,
                  label: course.name,
                  leadingText: course.icon,
                  leadingColor: course.color,
                  isActive: activeCourseId === course.id && isCourseRoute,
                  onClick: () => {
                    onSelectCourse(course.id);
                    onSelectView('course');
                  },
                  onMouseEnter: () => onPrefetchView?.('course'),
                  onFocus: () => onPrefetchView?.('course'),
                })),
              },
            ]
          : [],
      notice:
        visibleCourses.length === 0 && !isTeacher
          ? isParent
            ? 'Your child will appear here once Mr. Haitham approves their course selection.'
            : 'Select your course on the Dashboard to unlock lessons & homework.'
          : undefined,
    });
  }

  const userSubtitle = !user
    ? undefined
    : user.role === 'teacher'
    ? `${user.isAssistant ? 'Assistant' : 'Educator'} · ${user.domain || 'Mr.HaithamHusseinig'}`
    : user.role === 'parent'
    ? `Parent · ${user.linkedStudentName || 'Student'}`
    : `${user.domain || 'Mr.HaithamHusseinig'} · ${user.grade} - ${user.section}`;

  return (
    <AppSidebar
      brand={{
        title: 'Math made easy',
        subtitle: 'SMART WAY',
        monogram: 'HH',
        logoSrc: HAITHAM_LOGO_SRC,
        onHomeClick: () => onSelectView(isAssistant ? 'pending-homework' : 'dashboard'),
      }}
      sections={sections}
      footer={{
        user: user
          ? {
              initials: user.fullName
                .split(' ')
                .map((n) => n[0])
                .join('')
                .slice(0, 2),
              fullName: user.fullName,
              subtitle: userSubtitle,
            }
          : undefined,
        action: {
          label: 'Sign Out',
          icon: LogOut,
          tone: 'danger',
          onClick: () => {
            clearEducatorSession();
            logout();
          },
        },
      }}
      isDesktopCollapsed={collapsed}
      onToggleDesktopCollapse={onToggle}
      isOpenMobile={mobileOpen}
      onCloseMobile={() => onCloseMobile?.()}
      onVisualCollapseChange={onVisualCollapseChange}
    />
  );
}
