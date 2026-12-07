import React, { useState } from 'react';
import { Check, Download, Send, X } from 'lucide-react';
import { apiUrl, safeParseJson } from '../../utils/apiBase';
import { educatorAuthHeaders } from '../../utils/educatorApi';
import { ReviewWorkModal } from './ReviewWorkModal';
import type {
  ClassroomClassworkItem,
  ClassroomGradebookColumn,
  ClassroomOverviewPayload,
} from '../../types';

interface ClassroomMarksGridProps {
  courseTitle: string;
  isTeacher: boolean;
  overview: ClassroomOverviewPayload | null;
  onRefresh: () => Promise<void>;
  onOpenFullAiGrader?: (submissionId?: string | null) => void;
}

export const ClassroomMarksGrid: React.FC<ClassroomMarksGridProps> = ({
  courseTitle,
  isTeacher,
  overview,
  onRefresh,
  onOpenFullAiGrader,
}) => {
  const columns = overview?.gradebook?.columns || [];
  const rows = overview?.gradebook?.rows || [];
  const items = overview?.items || [];

  const [editingCell, setEditingCell] = useState<{
    studentId: number;
    studentName: string;
    studentUsername: string;
    column: ClassroomGradebookColumn;
    submissionId?: string | null;
    value: string;
  } | null>(null);
  const [savingCell, setSavingCell] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [reviewTarget, setReviewTarget] = useState<{
    item: ClassroomClassworkItem;
    studentId: number;
  } | null>(null);

  const handleSaveInlineCell = async (action: 'save_draft' | 'return') => {
    if (!editingCell) return;
    const num = Number(editingCell.value);
    if (editingCell.value.trim() === '' || Number.isNaN(num) || num < 0) {
      setNotice({ type: 'err', text: 'Please enter a valid number.' });
      return;
    }
    setSavingCell(true);
    setNotice(null);
    try {
      let res: Response;
      if (editingCell.column.kind === 'monthly_exam') {
        res = await fetch(apiUrl(`/api/monthly-exams/${editingCell.column.id}/scores`), {
          method: 'POST',
          headers: educatorAuthHeaders(),
          body: JSON.stringify({
            studentId: editingCell.studentId,
            studentName: editingCell.studentName,
            earnedMarks: num,
          }),
        });
      } else {
        res = await fetch(apiUrl(`/api/assignments/${editingCell.column.id}/quick-grade`), {
          method: 'POST',
          headers: educatorAuthHeaders(),
          body: JSON.stringify({
            studentId: editingCell.studentId,
            studentName: editingCell.studentName,
            studentUsername: editingCell.studentUsername,
            submissionId: editingCell.submissionId || null,
            earnedMarks: num,
            maxMarks: editingCell.column.maxMarks,
            action,
          }),
        });
      }
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok || !parsed.data?.success) {
        throw new Error(parsed.error || parsed.data?.error || 'Could not save mark.');
      }
      setNotice({
        type: 'ok',
        text:
          editingCell.column.kind === 'monthly_exam' || action === 'return'
            ? `Returned ${num}/${editingCell.column.maxMarks} for ${editingCell.studentName}.`
            : `Saved draft mark ${num}/${editingCell.column.maxMarks} for ${editingCell.studentName}.`,
      });
      setEditingCell(null);
      await onRefresh();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Failed to save mark.' });
    } finally {
      setSavingCell(false);
    }
  };

  const handleExportGradebookExcel = async () => {
    const XLSX = await import('xlsx');
    const header = [
      'Student Name',
      'Username',
      'Overall Avg (%)',
      ...columns.map((c) => `${c.title} (/${c.maxMarks})`),
    ];
    const avgRow = [
      'Class Average',
      '',
      '',
      ...columns.map((c) => (c.classAvgMarks !== null ? `${c.classAvgMarks} (${c.classAvgPct}%)` : '—')),
    ];
    const body = rows.map((r) => [
      r.studentName,
      r.studentUsername,
      r.overallAvg !== null ? `${r.overallAvg}%` : '—',
      ...columns.map((c) => {
        const cell = r.cells[c.id];
        if (!cell) return '—';
        if (cell.earnedMarks !== null) {
          return cell.isDraftMark ? `${cell.earnedMarks} (Draft)` : cell.earnedMarks;
        }
        if (cell.state === 'missing') return 'Missing';
        if (cell.state === 'turned_in' || cell.state === 'late') return 'Turned In';
        return 'Assigned';
      }),
    ]);

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([header, avgRow, ...body]);
    XLSX.utils.book_append_sheet(wb, ws, 'Marks Gradebook');
    const safeName = courseTitle.replace(/[^a-zA-Z0-9_-]+/g, '_');
    XLSX.writeFile(wb, `${safeName}_Marks_Gradebook.xlsx`);
  };

  if (reviewTarget) {
    return (
      <ReviewWorkModal
        isOpen
        item={reviewTarget.item}
        initialStudentId={reviewTarget.studentId}
        backLabel="Back to Grades"
        onClose={() => setReviewTarget(null)}
        onUpdated={onRefresh}
        onOpenFullAiGrader={onOpenFullAiGrader}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-[#DCE5F0] p-4 shadow-2xs">
        <div>
          <h2 className="text-base font-bold text-[#13294B] math-serif">
            {isTeacher ? `${courseTitle} — Marks Gradebook` : `My Marks — ${courseTitle}`}
          </h2>
          <p className="text-xs text-slate-500">
            {isTeacher
              ? 'Click any cell to enter or return a mark directly, or export the entire class gradebook to Excel.'
              : 'Live breakdown of your Homework, Quiz, and Monthly Exam marks.'}
          </p>
        </div>
        {isTeacher && rows.length > 0 && columns.length > 0 && (
          <button
            type="button"
            onClick={handleExportGradebookExcel}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs transition"
          >
            <Download className="w-4 h-4" />
            Export Marks (.xlsx)
          </button>
        )}
      </div>

      {notice && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between ${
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

      {rows.length === 0 || columns.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DCE5F0] bg-white p-10 text-center space-y-1.5">
          <p className="text-sm font-bold text-[#13294B]">Gradebook is empty for now</p>
          <p className="text-xs text-slate-500">
            {columns.length === 0
              ? 'Assign a Homework, Quiz, or Monthly Exam from Classwork to automatically create gradebook columns.'
              : 'No approved students are placed in this class yet.'}
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#DCE5F0] overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[680px]">
              <thead>
                <tr className="bg-[#163252] text-white">
                  <th className="py-3 px-4 font-bold sticky start-0 bg-[#163252] z-10 min-w-[180px]">
                    Student
                  </th>
                  <th className="py-3 px-3 font-bold text-center min-w-[100px]">Overall Avg</th>
                  {columns.map((col) => (
                    <th key={col.id} className="py-3 px-3 font-bold min-w-[145px] border-s border-white/10">
                      <div className="truncate max-w-[170px]" title={col.title}>
                        {col.title}
                      </div>
                      <div className="text-[10px] font-normal text-sky-200 mt-0.5">
                        {col.kind === 'monthly_exam' ? 'Exam' : col.kind === 'quiz' ? 'Quiz' : 'HW'} · Out of {col.maxMarks}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {/* Class Average Row (Teacher) */}
                {isTeacher && (
                  <tr className="bg-[#EEF4FA]/80 font-bold text-[#13294B]">
                    <td className="py-2.5 px-4 sticky start-0 bg-[#EEF4FA] z-10">Class Average</td>
                    <td className="py-2.5 px-3 text-center">
                      {(() => {
                        const avgs = rows
                          .map((r) => r.overallAvg)
                          .filter((v): v is number => v !== null);
                        if (!avgs.length) return '—';
                        return `${Math.round(avgs.reduce((a, b) => a + b, 0) / avgs.length)}%`;
                      })()}
                    </td>
                    {columns.map((col) => (
                      <td key={col.id} className="py-2.5 px-3 border-s border-slate-200/70">
                        {col.classAvgMarks !== null ? (
                          <span>
                            {col.classAvgMarks} / {col.maxMarks}{' '}
                            <span className="text-slate-500 font-normal">({col.classAvgPct}%)</span>
                          </span>
                        ) : (
                          <span className="text-slate-400 font-normal">—</span>
                        )}
                      </td>
                    ))}
                  </tr>
                )}

                {rows.map((row) => (
                  <tr key={row.studentId} className="hover:bg-[#FAF9F5]">
                    <td className="py-3 px-4 sticky start-0 bg-white z-10 border-e border-slate-100">
                      <p className="font-bold text-[#13294B]">{row.studentName}</p>
                      <p className="text-[10px] text-slate-400">@{row.studentUsername}</p>
                    </td>
                    <td className="py-3 px-3 text-center">
                      {row.overallAvg !== null ? (
                        <span
                          className={`px-2 py-0.5 rounded-full font-extrabold ${
                            row.overallAvg >= 80
                              ? 'bg-emerald-50 text-emerald-800'
                              : row.overallAvg >= 60
                              ? 'bg-amber-50 text-amber-900'
                              : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {row.overallAvg}%
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    {columns.map((col) => {
                      const cell = row.cells[col.id];
                      const isEditing =
                        editingCell?.studentId === row.studentId &&
                        editingCell?.column.id === col.id;

                      if (isEditing && isTeacher) {
                        return (
                          <td key={col.id} className="py-2 px-2 border-s border-slate-100 bg-[#EEF4FA]">
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                step="0.5"
                                min={0}
                                max={col.maxMarks}
                                autoFocus
                                value={editingCell.value}
                                onChange={(e) =>
                                  setEditingCell((prev) => (prev ? { ...prev, value: e.target.value } : null))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void handleSaveInlineCell('return');
                                  if (e.key === 'Escape') setEditingCell(null);
                                }}
                                className="w-16 px-2 py-1 rounded-lg border border-[#1B365D] bg-white text-xs font-bold"
                              />
                              <button
                                type="button"
                                disabled={savingCell}
                                title="Return mark to student"
                                onClick={() => void handleSaveInlineCell('return')}
                                className="p-1 rounded-lg bg-[#163252] text-white hover:bg-[#0f243d]"
                              >
                                <Send className="w-3 h-3" />
                              </button>
                              {col.kind !== 'monthly_exam' && (
                                <button
                                  type="button"
                                  disabled={savingCell}
                                  title="Save draft mark"
                                  onClick={() => void handleSaveInlineCell('save_draft')}
                                  className="p-1 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
                                >
                                  <Check className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setEditingCell(null)}
                                className="p-1 rounded-lg text-slate-500 hover:bg-slate-200"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                        );
                      }

                      return (
                        <td
                          key={col.id}
                          className="py-3 px-3 border-s border-slate-100"
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <button
                              type="button"
                              disabled={!isTeacher}
                              onClick={() => {
                                if (!isTeacher) return;
                                setEditingCell({
                                  studentId: row.studentId,
                                  studentName: row.studentName,
                                  studentUsername: row.studentUsername,
                                  column: col,
                                  submissionId: cell?.submissionId,
                                  value:
                                    cell?.earnedMarks !== null && cell?.earnedMarks !== undefined
                                      ? String(cell.earnedMarks)
                                      : '',
                                });
                              }}
                              className={`text-left rounded-lg px-1.5 py-0.5 transition ${
                                isTeacher ? 'hover:bg-[#EEF4FA] cursor-pointer' : 'cursor-default'
                              }`}
                              title={isTeacher ? 'Click to enter or edit mark' : undefined}
                            >
                              {cell?.earnedMarks !== null && cell?.earnedMarks !== undefined ? (
                                <span
                                  className={
                                    cell.isDraftMark
                                      ? 'font-bold italic text-indigo-700'
                                      : 'font-extrabold text-emerald-700'
                                  }
                                >
                                  {cell.earnedMarks} / {col.maxMarks}
                                  {cell.isDraftMark ? ' (Draft)' : ''}
                                </span>
                              ) : cell?.state === 'missing' ? (
                                <span className="px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 text-[10px] font-bold">
                                  Missing
                                </span>
                              ) : cell?.state === 'turned_in' || cell?.state === 'late' ? (
                                <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 text-[10px] font-bold">
                                  {cell.state === 'late' ? 'Done Late' : 'Turned In'}
                                </span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </button>

                            {isTeacher && col.kind !== 'monthly_exam' && (
                              <button
                                type="button"
                                onClick={() => {
                                  const found = items.find((i) => i.id === col.id);
                                  if (found) setReviewTarget({ item: found, studentId: row.studentId });
                                }}
                                className="text-[10px] font-semibold text-[#163252] hover:underline shrink-0"
                              >
                                Review
                              </button>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
