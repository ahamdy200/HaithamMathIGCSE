import type { PortalNotification, PortalNotificationType } from '../types';

export interface NotificationBadgeStyle {
  label: string;
  pillClass: string;
  defaultActionLabel: string;
}

const BADGE_MAP: Record<PortalNotificationType, NotificationBadgeStyle> = {
  homework: {
    label: 'Homework',
    pillClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    defaultActionLabel: 'Open Homework →',
  },
  assignment: {
    label: 'Homework',
    pillClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    defaultActionLabel: 'Open Homework →',
  },
  quiz: {
    label: 'Quiz',
    pillClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    defaultActionLabel: 'Open Quiz →',
  },
  lesson: {
    label: 'Lesson',
    pillClass: 'bg-sky-50 text-sky-800 border-sky-200',
    defaultActionLabel: 'Open Lesson →',
  },
  monthly_exam: {
    label: 'Monthly Exam',
    pillClass: 'bg-amber-50 text-amber-900 border-amber-200',
    defaultActionLabel: 'Open Monthly Exam →',
  },
  revision: {
    label: 'Revision',
    pillClass: 'bg-purple-50 text-purple-800 border-purple-200',
    defaultActionLabel: 'Open Revision →',
  },
  past_paper: {
    label: 'Past Paper',
    pillClass: 'bg-slate-100 text-slate-800 border-slate-300',
    defaultActionLabel: 'Open Past Paper →',
  },
  report: {
    label: 'Report',
    pillClass: 'bg-[#eef4fa] text-[#163252] border-[#b8cde0]',
    defaultActionLabel: 'View Report →',
  },
  submission: {
    label: 'Submission',
    pillClass: 'bg-blue-50 text-blue-800 border-blue-200',
    defaultActionLabel: 'Review Paper →',
  },
  assistant_activity: {
    label: 'Assistant',
    pillClass: 'bg-teal-50 text-teal-800 border-teal-200',
    defaultActionLabel: 'Open Assistants Tracker →',
  },
};

export function getNotificationMeta(notif: PortalNotification): NotificationBadgeStyle & {
  actionLabel: string;
} {
  if (notif.targetView === 'admin-console') {
    return {
      label: 'Roster',
      pillClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
      defaultActionLabel: 'Review in Roster →',
      actionLabel: notif.actionLabel || 'Review in Roster →',
    };
  }
  const base = BADGE_MAP[notif.type] || BADGE_MAP.report;
  return {
    ...base,
    actionLabel: notif.actionLabel || base.defaultActionLabel,
  };
}
