import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Search,
  User,
} from 'lucide-react';
import { COURSES, CourseEnrollment } from '../educato/courses';
import { STUDENTS } from '../educato/students';
import { apiUrl, safeParseJson } from '../utils/apiBase';
import { educatorAuthHeaders } from '../utils/educatorApi';
import { openBrandedReportPdf } from '../utils/printableReportPdf';
import { HAITHAM_LOGO_SRC } from './TeacherResourceUploadField';
import type { DirectorySeatUser } from '../types';

interface StudentReportRow {
  id: string;
  title: string;
  courseId: string;
  courseTitle: string;
  status?: string;
  earnedMarks: number;
  maxMarks: number;
  percentage: number;
  grade?: string;
  date?: string;
  examDate?: string;
  note?: string;
}

interface StudentReportPayload {
  student: {
    id: number;
    fullName: string;
    username: string;
    grade: string;
    courseId: string;
    courseTitle: string;
  };
  homework: StudentReportRow[];
  quizzes: StudentReportRow[];
  monthlyExams: StudentReportRow[];
  summary: {
    homeworkCount: number;
    homeworkAvg: number | null;
    quizCount: number;
    quizAvg: number | null;
    monthlyExamCount: number;
    monthlyExamAvg: number | null;
    overallAvg: number | null;
  };
}

interface RosterStudentItem {
  id: number;
  fullName: string;
  username: string;
  grade: string;
  courseId: string;
  courseTitle: string;
}

export const TeacherStudentsReportsPage: React.FC = () => {
  const [directorySeats, setDirectorySeats] = useState<DirectorySeatUser[]>([]);
  const [enrollments, setEnrollments] = useState<CourseEnrollment[]>([]);
  const [rosterLoading, setRosterLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterGroupId, setFilterGroupId] = useState('all');
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [report, setReport] = useState<StudentReportPayload | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [notifyingStudent, setNotifyingStudent] = useState(false);
  const [notifySuccessMsg, setNotifySuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const loadRoster = useCallback(async () => {
    setRosterLoading(true);
    setErrorMsg('');
    try {
      const headers = educatorAuthHeaders();
      const [dirRes, enrRes] = await Promise.all([
        fetch(apiUrl('/api/directory/users'), { headers }),
        fetch(apiUrl('/api/enrollments'), { headers }),
      ]);
      const [dirParsed, enrParsed] = await Promise.all([
        safeParseJson(dirRes),
        safeParseJson(enrRes),
      ]);
      if (dirParsed.ok) {
        const d = dirParsed.data;
        const list = Array.isArray(d?.customUsers)
          ? d.customUsers
          : Array.isArray(d?.users)
          ? d.users
          : [];
        setDirectorySeats(list);
      } else if (dirParsed.error) {
        setErrorMsg(dirParsed.error);
      }
      if (enrParsed.ok) {
        setEnrollments(Array.isArray(enrParsed.data?.enrollments) ? enrParsed.data.enrollments : []);
      }
    } catch {
      setErrorMsg('Failed to load student roster.');
    } finally {
      setRosterLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRoster();
  }, [loadRoster]);

  const rosterStudents = useMemo<RosterStudentItem[]>(() => {
    const enrMap = new Map<number, CourseEnrollment>();
    for (const e of enrollments) enrMap.set(Number(e.studentId), e);

    const map = new Map<number, RosterStudentItem>();
    for (const s of STUDENTS) {
      const enr = enrMap.get(s.id);
      map.set(s.id, {
        id: s.id,
        fullName: s.fullName,
        username: s.username,
        grade: s.grade,
        courseId: enr?.courseId || '',
        courseTitle: enr?.courseTitle || s.grade,
      });
    }
    for (const u of directorySeats) {
      if (u.role !== 'student') continue;
      const enr = enrMap.get(u.id);
      map.set(u.id, {
        id: u.id,
        fullName: u.fullName,
        username: u.username,
        grade: u.grade || '',
        courseId: enr?.courseId || '',
        courseTitle: enr?.courseTitle || u.grade || 'Unassigned',
      });
    }
    return Array.from(map.values()).sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [directorySeats, enrollments]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rosterStudents.filter((s) => {
      if (filterGroupId !== 'all') {
        const courseObj = COURSES.find((c) => c.id === filterGroupId);
        const matchesCourse =
          s.courseId === filterGroupId ||
          (courseObj && s.grade.toLowerCase() === courseObj.name.toLowerCase());
        if (!matchesCourse) return false;
      }
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.username.toLowerCase().includes(q) ||
        s.courseTitle.toLowerCase().includes(q)
      );
    });
  }, [rosterStudents, searchQuery, filterGroupId]);

  useEffect(() => {
    if (!selectedStudentId && filteredStudents.length > 0) {
      setSelectedStudentId(filteredStudents[0].id);
    }
  }, [filteredStudents, selectedStudentId]);

  const loadStudentReport = useCallback(async (studentId: number) => {
    setReportLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch(apiUrl(`/api/reports/student/${studentId}`), {
        headers: educatorAuthHeaders(),
      });
      const parsed = await safeParseJson(res);
      if (!parsed.ok || !parsed.data?.success) {
        throw new Error(parsed.error || 'Could not load student report.');
      }
      setReport(parsed.data as StudentReportPayload);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load student report.');
      setReport(null);
    } finally {
      setReportLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedStudentId) {
      void loadStudentReport(selectedStudentId);
    }
  }, [selectedStudentId, loadStudentReport]);

  const handleExportXlsx = async () => {
    if (!report) return;
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();

    const summaryRows = [
      ['Mr. Haitham Hussien — IGCSE Mathematics Student Performance Report'],
      ['Generated On', new Date().toLocaleString('en-GB')],
      ['Student Name', report.student.fullName],
      ['Username', report.student.username || '—'],
      ['Group / Course', report.student.courseTitle || report.student.grade || '—'],
      [],
      ['Category', 'Count', 'Average (%)'],
      [
        'Homework',
        report.summary.homeworkCount,
        report.summary.homeworkAvg !== null ? `${report.summary.homeworkAvg}%` : 'N/A',
      ],
      [
        'Quizzes',
        report.summary.quizCount,
        report.summary.quizAvg !== null ? `${report.summary.quizAvg}%` : 'N/A',
      ],
      [
        'Monthly Exams',
        report.summary.monthlyExamCount,
        report.summary.monthlyExamAvg !== null ? `${report.summary.monthlyExamAvg}%` : 'N/A',
      ],
      [
        'Overall Combined Average',
        report.summary.homeworkCount + report.summary.quizCount + report.summary.monthlyExamCount,
        report.summary.overallAvg !== null ? `${report.summary.overallAvg}%` : 'N/A',
      ],
    ];
    const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
    wsSummary['!cols'] = [{ wch: 30 }, { wch: 24 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

    const hwData = [
      ['Homework Title', 'Group', 'Status', 'Earned Marks', 'Total Marks', 'Percentage (%)', 'Grade', 'Date'],
      ...report.homework.map((h) => [
        h.title,
        h.courseTitle,
        h.status || '',
        h.earnedMarks,
        h.maxMarks,
        h.percentage,
        h.grade || '',
        h.date ? new Date(h.date).toLocaleDateString('en-GB') : '',
      ]),
    ];
    const wsHw = XLSX.utils.aoa_to_sheet(hwData);
    wsHw['!cols'] = [
      { wch: 32 },
      { wch: 22 },
      { wch: 12 },
      { wch: 14 },
      { wch: 14 },
      { wch: 15 },
      { wch: 12 },
      { wch: 14 },
    ];
    XLSX.utils.book_append_sheet(wb, wsHw, 'Homework');

    const quizData = [
      ['Quiz Title', 'Group', 'Status', 'Earned Marks', 'Total Marks', 'Percentage (%)', 'Grade', 'Date'],
      ...report.quizzes.map((q) => [
        q.title,
        q.courseTitle,
        q.status || '',
        q.earnedMarks,
        q.maxMarks,
        q.percentage,
        q.grade || '',
        q.date ? new Date(q.date).toLocaleDateString('en-GB') : '',
      ]),
    ];
    const wsQuiz = XLSX.utils.aoa_to_sheet(quizData);
    wsQuiz['!cols'] = wsHw['!cols'];
    XLSX.utils.book_append_sheet(wb, wsQuiz, 'Quizzes');

    const examData = [
      ['Monthly Exam', 'Group', 'Exam Date', 'Earned Marks', 'Total Marks', 'Percentage (%)', 'Teacher Note'],
      ...report.monthlyExams.map((m) => [
        m.title,
        m.courseTitle,
        m.examDate || '',
        m.earnedMarks,
        m.maxMarks,
        m.percentage,
        m.note || '',
      ]),
    ];
    const wsExams = XLSX.utils.aoa_to_sheet(examData);
    wsExams['!cols'] = [
      { wch: 32 },
      { wch: 22 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
      { wch: 15 },
      { wch: 32 },
    ];
    XLSX.utils.book_append_sheet(wb, wsExams, 'Monthly Exams');

    const safeName = report.student.fullName.replace(/[^a-zA-Z0-9_-]+/g, '_');
    XLSX.writeFile(wb, `${safeName}_Math_Report.xlsx`);
  };

  const handleNotifyStudentReport = async () => {
    if (!report) return;
    setNotifyingStudent(true);
    setErrorMsg('');
    setNotifySuccessMsg('');
    try {
      const res = await fetch(apiUrl(`/api/reports/student/${report.student.id}/notify`), {
        method: 'POST',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({ studentName: report.student.fullName }),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok || !parsed.data?.success) {
        throw new Error(parsed.error || parsed.data?.error || 'Could not send report notification.');
      }
      setNotifySuccessMsg(
        `Sent performance report notification to ${report.student.fullName} & linked parent.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to send report notification.');
    } finally {
      setNotifyingStudent(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <img
            src={HAITHAM_LOGO_SRC}
            alt="Haitham Emblem"
            className="w-11 h-11 rounded-xl object-cover shrink-0 shadow-xs ring-1 ring-[#163252]/15 bg-[#163252]"
          />
          <div>
            <h1 className="text-xl font-bold text-[#13294B] math-serif">
              Students Reports (Per-Student Excel Export)
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Select any student to inspect consolidated Homework, Quiz, and Monthly Exam marks and download a formatted .xlsx workbook.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleNotifyStudentReport}
            disabled={!report || reportLoading || notifyingStudent}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#163252] hover:bg-[#0f243d] text-white text-xs font-bold shadow-xs transition disabled:opacity-50"
          >
            <Bell className="w-4 h-4" />
            {notifyingStudent ? 'Notifying...' : 'Notify Student & Parent'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!report) return;
              const rows = [
                ...(report.homework || [])
                  .filter((h: any) => h.status === 'graded')
                  .map((h: any) => ({
                    title: h.title,
                    type: 'Homework',
                    scale: String(h.gradingSystem || 'edexcel').toUpperCase(),
                    score: `${h.earnedMarks}/${h.maxMarks} (${h.percentage}%)`,
                    grade: h.grade || '—',
                  })),
                ...(report.quizzes || [])
                  .filter((q: any) => q.status === 'graded')
                  .map((q: any) => ({
                    title: q.title,
                    type: 'Quiz / Essay',
                    scale: String(q.gradingSystem || 'edexcel').toUpperCase(),
                    score: `${q.earnedMarks}/${q.maxMarks} (${q.percentage}%)`,
                    grade: q.grade || '—',
                  })),
                ...(report.monthlyExams || []).map((m: any) => ({
                  title: m.title,
                  type: 'Monthly Exam',
                  scale: 'MARKS',
                  score: `${m.score}/${m.maxMarks} (${m.percentage}%)`,
                  grade: m.percentage >= 85 ? 'Distinction' : m.percentage >= 70 ? 'Merit' : 'Pass',
                })),
              ];
              openBrandedReportPdf({
                studentName: report.student.fullName,
                subtitle: `${report.student.courseTitle || report.student.grade || 'IGCSE Mathematics'} (@${report.student.username})`,
                approvedCount: rows.length,
                averagePct: report.summary.overallAvg ?? '—',
                rows,
              });
            }}
            disabled={!report || reportLoading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#DCE5F0] bg-white hover:bg-[#EEF4FA] text-[#163252] text-xs font-bold shadow-xs transition disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            Export PDF Report
          </button>
          <button
            type="button"
            onClick={handleExportXlsx}
            disabled={!report || reportLoading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs transition disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            Export to Excel (.xlsx)
          </button>
        </div>
      </div>

      {notifySuccessMsg && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notifySuccessMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Student Selector Panel */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs overflow-hidden">
          <div className="p-4 bg-[#f7f9fc] border-b border-gray-100 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#163252]">
                Select Student ({filteredStudents.length})
              </h2>
              <button
                type="button"
                onClick={() => void loadRoster()}
                className="p-1.5 rounded-lg text-gray-500 hover:text-[#163252] hover:bg-white transition"
                title="Refresh roster"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${rosterLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student name or username..."
                className="w-full ps-8 pe-3 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
              />
            </div>
            <select
              value={filterGroupId}
              onChange={(e) => setFilterGroupId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-medium text-gray-700"
            >
              <option value="all">All Groups</option>
              {COURSES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="max-h-[540px] overflow-y-auto divide-y divide-gray-100">
            {rosterLoading ? (
              <div className="p-6 text-center text-xs text-gray-400">Loading students...</div>
            ) : filteredStudents.length === 0 ? (
              <div className="p-6 text-center text-xs text-gray-400">No students match filter.</div>
            ) : (
              filteredStudents.map((st) => {
                const isSelected = selectedStudentId === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setSelectedStudentId(st.id)}
                    className={`w-full px-4 py-3 text-start flex items-center gap-3 transition ${
                      isSelected
                        ? 'bg-[#163252] text-white'
                        : 'hover:bg-[#f4f8fc] text-gray-800'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                        isSelected ? 'bg-white/15 text-white' : 'bg-[#eef4fa] text-[#163252]'
                      }`}
                    >
                      {st.fullName.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold truncate">{st.fullName}</p>
                      <p
                        className={`text-[11px] truncate ${
                          isSelected ? 'text-sky-200' : 'text-gray-500'
                        }`}
                      >
                        @{st.username} · {st.courseTitle}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Consolidated Report View */}
        <div className="lg:col-span-8 space-y-5">
          {reportLoading ? (
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-10 text-center text-xs text-gray-400 animate-pulse">
              Aggregating student Homework, Quizzes, and Monthly Exams...
            </div>
          ) : !report ? (
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-10 text-center space-y-2">
              <FileSpreadsheet className="w-8 h-8 text-gray-300 mx-auto" />
              <p className="text-sm font-semibold text-gray-600">Select a student to view report</p>
            </div>
          ) : (
            <>
              {/* Student Summary Header + KPI Cards */}
              <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 shadow-2xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-[#163252] text-white flex items-center justify-center font-bold text-sm">
                      <User className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-[#13294B]">
                        {report.student.fullName}
                      </h2>
                      <p className="text-xs text-gray-500">
                        @{report.student.username || 'student'} ·{' '}
                        {report.student.courseTitle || report.student.grade || 'Unassigned'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportXlsx}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold transition"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Download .xlsx
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl bg-[#f4f8fc] border border-[#dce6f2] p-3">
                    <p className="text-[11px] font-semibold text-gray-500">Overall Average</p>
                    <p className="text-xl font-extrabold text-[#163252] mt-1">
                      {report.summary.overallAvg !== null ? `${report.summary.overallAvg}%` : '—'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-emerald-50/60 border border-emerald-200/70 p-3">
                    <p className="text-[11px] font-semibold text-emerald-800">
                      Homework ({report.summary.homeworkCount})
                    </p>
                    <p className="text-xl font-extrabold text-emerald-900 mt-1">
                      {report.summary.homeworkAvg !== null ? `${report.summary.homeworkAvg}%` : '—'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-indigo-50/60 border border-indigo-200/70 p-3">
                    <p className="text-[11px] font-semibold text-indigo-800">
                      Quizzes ({report.summary.quizCount})
                    </p>
                    <p className="text-xl font-extrabold text-indigo-900 mt-1">
                      {report.summary.quizAvg !== null ? `${report.summary.quizAvg}%` : '—'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-amber-50/60 border border-amber-200/70 p-3">
                    <p className="text-[11px] font-semibold text-amber-800">
                      Monthly Exams ({report.summary.monthlyExamCount})
                    </p>
                    <p className="text-xl font-extrabold text-amber-900 mt-1">
                      {report.summary.monthlyExamAvg !== null
                        ? `${report.summary.monthlyExamAvg}%`
                        : '—'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Homework Table */}
              <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs overflow-hidden">
                <div className="px-5 py-3.5 bg-[#f7f9fc] border-b border-gray-100 flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-emerald-700" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#163252]">
                    Homework Marks ({report.homework.length})
                  </h3>
                </div>
                {report.homework.length === 0 ? (
                  <p className="p-5 text-xs text-gray-400">No homework submissions recorded yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-start">
                      <thead className="bg-gray-50 text-gray-600 font-semibold">
                        <tr>
                          <th className="px-4 py-2.5 text-start">Assignment</th>
                          <th className="px-4 py-2.5 text-start">Status</th>
                          <th className="px-4 py-2.5 text-start">Mark</th>
                          <th className="px-4 py-2.5 text-start">%</th>
                          <th className="px-4 py-2.5 text-start">Grade</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {report.homework.map((row) => (
                          <tr key={row.id}>
                            <td className="px-4 py-2.5 font-semibold text-gray-800">{row.title}</td>
                            <td className="px-4 py-2.5 capitalize text-gray-500">{row.status}</td>
                            <td className="px-4 py-2.5 font-bold text-[#163252]">
                              {row.earnedMarks} / {row.maxMarks}
                            </td>
                            <td className="px-4 py-2.5 font-semibold text-emerald-700">
                              {row.percentage}%
                            </td>
                            <td className="px-4 py-2.5">{row.grade}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Quizzes Table */}
              <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs overflow-hidden">
                <div className="px-5 py-3.5 bg-[#f7f9fc] border-b border-gray-100 flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-indigo-700" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#163252]">
                    Quiz Marks ({report.quizzes.length})
                  </h3>
                </div>
                {report.quizzes.length === 0 ? (
                  <p className="p-5 text-xs text-gray-400">No quiz submissions recorded yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-start">
                      <thead className="bg-gray-50 text-gray-600 font-semibold">
                        <tr>
                          <th className="px-4 py-2.5 text-start">Quiz</th>
                          <th className="px-4 py-2.5 text-start">Status</th>
                          <th className="px-4 py-2.5 text-start">Mark</th>
                          <th className="px-4 py-2.5 text-start">%</th>
                          <th className="px-4 py-2.5 text-start">Grade</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {report.quizzes.map((row) => (
                          <tr key={row.id}>
                            <td className="px-4 py-2.5 font-semibold text-gray-800">{row.title}</td>
                            <td className="px-4 py-2.5 capitalize text-gray-500">{row.status}</td>
                            <td className="px-4 py-2.5 font-bold text-[#163252]">
                              {row.earnedMarks} / {row.maxMarks}
                            </td>
                            <td className="px-4 py-2.5 font-semibold text-indigo-700">
                              {row.percentage}%
                            </td>
                            <td className="px-4 py-2.5">{row.grade}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Monthly Exams Table */}
              <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs overflow-hidden">
                <div className="px-5 py-3.5 bg-[#f7f9fc] border-b border-gray-100 flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-amber-700" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#163252]">
                    Monthly Exam Marks ({report.monthlyExams.length})
                  </h3>
                </div>
                {report.monthlyExams.length === 0 ? (
                  <p className="p-5 text-xs text-gray-400">No monthly exam marks recorded yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-start">
                      <thead className="bg-gray-50 text-gray-600 font-semibold">
                        <tr>
                          <th className="px-4 py-2.5 text-start">Monthly Exam</th>
                          <th className="px-4 py-2.5 text-start">Date</th>
                          <th className="px-4 py-2.5 text-start">Mark</th>
                          <th className="px-4 py-2.5 text-start">%</th>
                          <th className="px-4 py-2.5 text-start">Note</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {report.monthlyExams.map((row) => (
                          <tr key={row.id}>
                            <td className="px-4 py-2.5 font-semibold text-gray-800">{row.title}</td>
                            <td className="px-4 py-2.5 text-gray-500">{row.examDate}</td>
                            <td className="px-4 py-2.5 font-bold text-[#163252]">
                              {row.earnedMarks} / {row.maxMarks}
                            </td>
                            <td className="px-4 py-2.5 font-semibold text-amber-800">
                              {row.percentage}%
                            </td>
                            <td className="px-4 py-2.5 text-gray-500">{row.note || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
