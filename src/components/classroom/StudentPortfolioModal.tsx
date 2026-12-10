import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  GraduationCap,
  X,
} from 'lucide-react';
import type {
  ClassroomClassworkItem,
  ClassroomRosterStudent,
  ClassroomStudentWorkStatus,
} from '../../types';
import { useDialogFocus } from '../landing/useDialogFocus';

export interface StudentPortfolioEntry {
  item: ClassroomClassworkItem;
  status: ClassroomStudentWorkStatus | null;
}

type PortfolioFilter = 'all' | 'handed_in' | 'missing' | 'pending';

interface StudentPortfolioModalProps {
  student: ClassroomRosterStudent | null;
  courseName: string;
  items: ClassroomClassworkItem[];
  overallAvg: number | null;
  isTeacher: boolean;
  onClose: () => void;
  onOpenSubmission?: (assignmentId: string, submissionId: string) => void;
}

export function buildStudentPortfolioEntries(
  studentId: number,
  items: ClassroomClassworkItem[]
): StudentPortfolioEntry[] {
  return items
    .filter((it) => it.kind === 'homework' || it.kind === 'quiz' || it.kind === 'monthly_exam')
    .map((item) => {
      const status =
        (item.studentStatuses || []).find((s) => Number(s.studentId) === Number(studentId)) || null;
      return { item, status };
    });
}

export function summarizeStudentPortfolio(entries: StudentPortfolioEntry[]) {
  let handedIn = 0;
  let graded = 0;
  let missing = 0;
  let pending = 0;

  for (const { status } of entries) {
    const st = status?.state || 'assigned';
    if (st === 'returned') {
      graded += 1;
      handedIn += 1;
    } else if (st === 'turned_in' || st === 'draft_graded' || st === 'late') {
      handedIn += 1;
    } else if (st === 'missing') {
      missing += 1;
    } else {
      pending += 1;
    }
  }

  return { handedIn, graded, missing, pending, total: entries.length };
}

export function StudentPortfolioModal({
  student,
  courseName,
  items,
  overallAvg,
  isTeacher,
  onClose,
  onOpenSubmission,
}: StudentPortfolioModalProps) {
  const [filter, setFilter] = useState<PortfolioFilter>('all');
  const dialogRef = useDialogFocus(Boolean(student), onClose);

  if (!student) return null;

  const entries = buildStudentPortfolioEntries(student.studentId, items);
  const summary = summarizeStudentPortfolio(entries);

  const filteredEntries = entries.filter(({ status }) => {
    const st = status?.state || 'assigned';
    if (filter === 'all') return true;
    if (filter === 'handed_in') {
      return st === 'turned_in' || st === 'draft_graded' || st === 'returned' || st === 'late';
    }
    if (filter === 'missing') return st === 'missing';
    return st === 'assigned';
  });

  const renderBadge = (state: string) => {
    switch (state) {
      case 'returned':
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
            <CheckCircle2 size={11} /> Graded
          </span>
        );
      case 'turned_in':
      case 'draft_graded':
      case 'late':
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200">
            <FileText size={11} /> {state === 'draft_graded' ? 'Draft Ready' : state === 'late' ? 'Handed In (Late)' : 'Handed In'}
          </span>
        );
      case 'missing':
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200">
            <AlertCircle size={11} /> Missed
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
            <Clock size={11} /> Assigned
          </span>
        );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-in fade-in duration-150"
      onClick={onClose}
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`${student.studentName} Portfolio`}
    >
      <div
        className="w-full max-w-3xl bg-[#F7F6F2] border-2 border-[#C5D6E8] rounded-3xl shadow-2xl overflow-hidden my-auto max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#163252] text-white px-5 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-11 h-11 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center font-bold text-sm shrink-0">
              {student.studentName.slice(0, 2).toUpperCase()}
            </span>
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-widest text-[#7DD3FC]">
                Student Portfolio · {courseName}
              </span>
              <h3 className="text-lg sm:text-xl font-bold math-serif truncate">
                {student.studentName}
              </h3>
              <p className="text-[11px] text-sky-100/80 truncate">
                @{student.studentUsername}
                {student.grade ? ` · ${student.grade}` : ''}
                {isTeacher && student.email ? ` · ${student.email}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close student portfolio"
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-5">
          {/* Summary Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white border border-[#DCE5F0] rounded-2xl p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Handed In
              </p>
              <p className="text-xl font-extrabold text-emerald-700 mt-0.5">
                {summary.handedIn}
                <span className="text-xs font-semibold text-slate-400"> / {summary.total}</span>
              </p>
            </div>
            <div className="bg-white border border-[#DCE5F0] rounded-2xl p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Missed
              </p>
              <p className="text-xl font-extrabold text-rose-600 mt-0.5">{summary.missing}</p>
            </div>
            <div className="bg-white border border-[#DCE5F0] rounded-2xl p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Pending
              </p>
              <p className="text-xl font-extrabold text-amber-600 mt-0.5">{summary.pending}</p>
            </div>
            <div className="bg-white border border-[#DCE5F0] rounded-2xl p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Graded Average
              </p>
              <p className="text-xl font-extrabold text-[#163252] mt-0.5 flex items-center gap-1">
                <GraduationCap size={16} className="text-[#2563EB]" />
                {overallAvg !== null ? `${overallAvg}%` : '—'}
              </p>
            </div>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: `All (${summary.total})` },
                { id: 'handed_in', label: `Handed In (${summary.handedIn})` },
                { id: 'missing', label: `Missed (${summary.missing})` },
                { id: 'pending', label: `Pending (${summary.pending})` },
              ] as { id: PortfolioFilter; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                  filter === tab.id
                    ? 'bg-[#163252] text-white'
                    : 'bg-white text-[#355070] border border-[#DCE5F0] hover:border-[#163252]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Portfolio Work Items */}
          {filteredEntries.length === 0 ? (
            <div className="bg-white border border-dashed border-[#DCE5F0] rounded-2xl p-8 text-center text-xs text-slate-500">
              No items in this filter yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredEntries.map(({ item, status }) => {
                const st = status?.state || 'assigned';
                const kindLabel =
                  item.kind === 'monthly_exam'
                    ? 'Monthly Exam'
                    : item.kind === 'quiz'
                    ? 'Quiz'
                    : 'Homework';

                return (
                  <div
                    key={item.id}
                    className="bg-white border border-[#DCE5F0] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-[#EEF4FA] text-[#163252]">
                          {kindLabel}
                        </span>
                        {renderBadge(st)}
                        {item.dueDate && (
                          <span className="text-[11px] text-slate-500">Due: {item.dueDate}</span>
                        )}
                      </div>
                      <p className="text-sm font-bold text-[#13294B]">{item.title}</p>
                      {status?.submittedAt && (
                        <p className="text-[11px] text-slate-500">
                          Submitted {new Date(status.submittedAt).toLocaleString()}
                          {status.fileName ? ` · ${status.fileName}` : ''}
                        </p>
                      )}
                      {status?.teacherNote && (
                        <p className="text-[11px] text-[#355070] italic">
                          Note: &ldquo;{status.teacherNote}&rdquo;
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <p className="text-sm font-extrabold text-[#13294B]">
                          {status?.earnedMarks !== null && status?.earnedMarks !== undefined
                            ? `${status.earnedMarks} / ${status.maxMarks || item.maxMarks}`
                            : `— / ${item.maxMarks}`}
                        </p>
                        {status?.percentage !== null && status?.percentage !== undefined && (
                          <p className="text-[11px] font-bold text-[#2563EB]">
                            {status.percentage}%{status.grade ? ` · ${status.grade}` : ''}
                          </p>
                        )}
                      </div>

                      {isTeacher && status?.submissionId && onOpenSubmission && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenSubmission(item.id, status.submissionId!);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#163252] hover:bg-[#214266] text-white text-[11px] font-bold transition cursor-pointer"
                        >
                          Open <ArrowRight size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
