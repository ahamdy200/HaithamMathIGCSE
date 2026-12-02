import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  CalendarClock,
  Download,
  FileCheck,
  FileSpreadsheet,
  Pencil,
  Plus,
  RefreshCw,
  ScrollText,
  Sparkles,
  Trash2,
  UserCheck,
  Video,
} from 'lucide-react';
import { COURSES } from '../educato/courses';
import { STUDENTS } from '../educato/students';
import { apiUrl } from '../utils/apiBase';
import { educatorAuthHeaders } from '../utils/educatorApi';
import type {
  AssistantActivityLog,
  DirectorySeatUser,
  HomeworkSubmissionRecord,
  MonthlyExamRecord,
  PastPaperRecord,
  RevisionPackRecord,
  TeacherLessonRecord,
} from '../types';

type DashboardWorkspaceTab =
  | 'lessons'
  | 'exams'
  | 'reports'
  | 'assistants'
  | 'revisions'
  | 'past-papers';

interface TeacherDashboardWorkspaceProps {
  directorySeats: DirectorySeatUser[];
  onRefreshParentDashboard?: () => void;
}

function escapeXml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function downloadExcelSheetXml(
  filename: string,
  sheetTitle: string,
  headers: string[],
  rows: Array<Array<string | number>>
) {
  const xmlRows = [
    `<Row>${headers
      .map((h) => `<Cell ss:StyleID="hdr"><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`)
      .join('')}</Row>`,
    ...rows.map(
      (r) =>
        `<Row>${r
          .map((cell) => {
            const isNum = typeof cell === 'number' && Number.isFinite(cell);
            return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${escapeXml(cell)}</Data></Cell>`;
          })
          .join('')}</Row>`
    ),
  ].join('');

  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="hdr">
   <Font ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#163252" ss:Pattern="Solid"/>
  </Style>
 </Styles>
 <Worksheet ss:Name="${escapeXml(sheetTitle.slice(0, 31) || 'Student Report')}">
  <Table>${xmlRows}</Table>
 </Worksheet>
</Workbook>`;

  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xls') ? filename : `${filename}.xls`;
  a.click();
  URL.revokeObjectURL(url);
}

export const TeacherDashboardWorkspace: React.FC<TeacherDashboardWorkspaceProps> = ({
  directorySeats,
  onRefreshParentDashboard,
}) => {
  const [activeTab, setActiveTab] = useState<DashboardWorkspaceTab>('lessons');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const [lessons, setLessons] = useState<TeacherLessonRecord[]>([]);
  const [monthlyExams, setMonthlyExams] = useState<MonthlyExamRecord[]>([]);
  const [revisions, setRevisions] = useState<RevisionPackRecord[]>([]);
  const [pastPapers, setPastPapers] = useState<PastPaperRecord[]>([]);
  const [assistantLogs, setAssistantLogs] = useState<AssistantActivityLog[]>([]);
  const [submissions, setSubmissions] = useState<HomeworkSubmissionRecord[]>([]);

  // --- (a) Lessons form state (Create + Edit + Remove) ---
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [lessonName, setLessonName] = useState('');
  const [lessonGroupId, setLessonGroupId] = useState(COURSES[0]?.id || 'year-9');
  const [lessonDeadline, setLessonDeadline] = useState('');
  const [lessonQuizTitle, setLessonQuizTitle] = useState('');
  const [lessonQuizMarks, setLessonQuizMarks] = useState(10);
  const [lessonQuizPrompt, setLessonQuizPrompt] = useState('');
  const [lessonQuizKey, setLessonQuizKey] = useState('');
  const [lessonHwTitle, setLessonHwTitle] = useState('');
  const [lessonHwMarks, setLessonHwMarks] = useState(20);
  const [lessonHwNotes, setLessonHwNotes] = useState('');
  const [lessonHwKey, setLessonHwKey] = useState('');
  const [lessonYoutubeUrl, setLessonYoutubeUrl] = useState('');
  const [lessonExtraTitle, setLessonExtraTitle] = useState('');
  const [lessonExtraUrl, setLessonExtraUrl] = useState('');
  const [lessonExtraKey, setLessonExtraKey] = useState('');
  const [savingLesson, setSavingLesson] = useState(false);

  // --- (b) Monthly Exams form state ---
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [examTitle, setExamTitle] = useState('');
  const [examGroupId, setExamGroupId] = useState(COURSES[0]?.id || 'year-9');
  const [examDate, setExamDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [examMaxMarks, setExamMaxMarks] = useState(50);
  const [examFileUrl, setExamFileUrl] = useState('');
  const [examNotes, setExamNotes] = useState('');
  const [examModelKey, setExamModelKey] = useState('');
  const [savingExam, setSavingExam] = useState(false);

  // Monthly exam student mark entry
  const [scoreExamId, setScoreExamId] = useState<string>('');
  const [scoreStudentId, setScoreStudentId] = useState<number>(0);
  const [scoreMarks, setScoreMarks] = useState<number>(0);
  const [scoreNote, setScoreNote] = useState('');

  // --- (c) Student Excel Reports state ---
  const [reportStudentId, setReportStudentId] = useState<string>('all');

  // --- (d) Assistants Tracker state ---
  const [onlyAssistantsFilter, setOnlyAssistantsFilter] = useState(false);

  // --- (e) Revisions form state ---
  const [editingRevisionId, setEditingRevisionId] = useState<string | null>(null);
  const [revTitle, setRevTitle] = useState('');
  const [revGroupId, setRevGroupId] = useState(COURSES[0]?.id || 'year-9');
  const [revTopic, setRevTopic] = useState('');
  const [revUrl, setRevUrl] = useState('');
  const [revNotes, setRevNotes] = useState('');
  const [revKey, setRevKey] = useState('');
  const [revHidden, setRevHidden] = useState(false);
  const [savingRevision, setSavingRevision] = useState(false);

  // --- (f) Past Papers form state ---
  const [editingPaperId, setEditingPaperId] = useState<string | null>(null);
  const [ppTitle, setPpTitle] = useState('');
  const [ppBoard, setPpBoard] = useState<'Cambridge' | 'Edexcel' | 'Other'>('Cambridge');
  const [ppCode, setPpCode] = useState('');
  const [ppSession, setPpSession] = useState('');
  const [ppGroupId, setPpGroupId] = useState(COURSES[0]?.id || 'ol-cambridge');
  const [ppUrl, setPpUrl] = useState('');
  const [ppMsUrl, setPpMsUrl] = useState('');
  const [ppMsText, setPpMsText] = useState('');
  const [ppHidden, setPpHidden] = useState(false);
  const [savingPaper, setSavingPaper] = useState(false);

  const allStudents = useMemo(() => {
    const map = new Map<number, { id: number; fullName: string; grade?: string }>();
    for (const s of STUDENTS) map.set(s.id, { id: s.id, fullName: s.fullName, grade: s.grade });
    for (const u of directorySeats) {
      if (u.role === 'student') map.set(u.id, { id: u.id, fullName: u.fullName, grade: u.grade });
    }
    return Array.from(map.values()).sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [directorySeats]);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice(null), 5000);
  };

  const loadWorkspaceData = useCallback(async () => {
    setLoading(true);
    try {
      const headers = educatorAuthHeaders();
      const [lRes, eRes, rRes, pRes, aRes, sRes] = await Promise.all([
        fetch(apiUrl('/api/lessons'), { headers }),
        fetch(apiUrl('/api/monthly-exams'), { headers }),
        fetch(apiUrl('/api/revisions'), { headers }),
        fetch(apiUrl('/api/past-papers'), { headers }),
        fetch(apiUrl(`/api/assistants/activity?onlyAssistants=${onlyAssistantsFilter}`), { headers }),
        fetch(apiUrl('/api/submissions?limit=200'), { headers }),
      ]);
      if (lRes.ok) {
        const d = await lRes.json();
        setLessons(Array.isArray(d?.lessons) ? d.lessons : []);
      }
      if (eRes.ok) {
        const d = await eRes.json();
        const ex = Array.isArray(d?.exams) ? d.exams : [];
        setMonthlyExams(ex);
        if (!scoreExamId && ex[0]?.id) setScoreExamId(ex[0].id);
      }
      if (rRes.ok) {
        const d = await rRes.json();
        setRevisions(Array.isArray(d?.revisions) ? d.revisions : []);
      }
      if (pRes.ok) {
        const d = await pRes.json();
        setPastPapers(Array.isArray(d?.pastPapers) ? d.pastPapers : []);
      }
      if (aRes.ok) {
        const d = await aRes.json();
        setAssistantLogs(Array.isArray(d?.logs) ? d.logs : []);
      }
      if (sRes.ok) {
        const d = await sRes.json();
        setSubmissions(Array.isArray(d?.submissions) ? d.submissions : []);
      }
    } catch {
      // ignore transient network errors
    } finally {
      setLoading(false);
    }
  }, [onlyAssistantsFilter, scoreExamId]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  // --- Lesson handlers ---
  const resetLessonForm = () => {
    setEditingLessonId(null);
    setLessonName('');
    setLessonDeadline('');
    setLessonQuizTitle('');
    setLessonQuizMarks(10);
    setLessonQuizPrompt('');
    setLessonQuizKey('');
    setLessonHwTitle('');
    setLessonHwMarks(20);
    setLessonHwNotes('');
    setLessonHwKey('');
    setLessonYoutubeUrl('');
    setLessonExtraTitle('');
    setLessonExtraUrl('');
    setLessonExtraKey('');
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lessonName.trim()) return;
    setSavingLesson(true);
    try {
      const course = COURSES.find((c) => c.id === lessonGroupId);
      const url = editingLessonId ? `/api/lessons/${editingLessonId}` : '/api/lessons';
      const method = editingLessonId ? 'PUT' : 'POST';
      const res = await fetch(apiUrl(url), {
        method,
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          name: lessonName.trim(),
          courseId: lessonGroupId,
          courseTitle: course?.name || lessonGroupId,
          deadline: lessonDeadline,
          quizTitle: lessonQuizTitle.trim(),
          quizMaxMarks: Number(lessonQuizMarks) || 0,
          quizPrompt: lessonQuizPrompt.trim(),
          quizModelAnswer: lessonQuizKey.trim(),
          homeworkTitle: lessonHwTitle.trim(),
          homeworkMaxMarks: Number(lessonHwMarks) || 0,
          homeworkNotes: lessonHwNotes.trim(),
          homeworkModelAnswer: lessonHwKey.trim(),
          youtubeUrl: lessonYoutubeUrl.trim(),
          extraSheetsTitle: lessonExtraTitle.trim(),
          extraSheetsUrl: lessonExtraUrl.trim(),
          extraSheetsModelAnswer: lessonExtraKey.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Failed to save lesson.');
      const sentLabels = Array.isArray(data?.notificationsCreated)
        ? data.notificationsCreated
            .map((n: any) =>
              n.type === 'homework' ? 'Homework' : n.type === 'quiz' ? 'Quiz' : 'Lesson Material'
            )
            .filter(Boolean)
        : [];
      const notifSuffix =
        sentLabels.length > 0 ? ` Separate student alerts sent: ${sentLabels.join(' + ')}.` : '';
      showNotice(
        'ok',
        `${editingLessonId ? `Updated lesson "${lessonName}".` : `Created lesson "${lessonName}".`}${notifSuffix}`
      );
      resetLessonForm();
      await loadWorkspaceData();
      onRefreshParentDashboard?.();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save lesson.');
    } finally {
      setSavingLesson(false);
    }
  };

  const handleEditLessonClick = (lesson: TeacherLessonRecord) => {
    setEditingLessonId(lesson.id);
    setLessonName(lesson.name);
    setLessonGroupId(lesson.courseId);
    setLessonDeadline(lesson.deadline || '');
    setLessonQuizTitle(lesson.quizTitle || '');
    setLessonQuizMarks(lesson.quizMaxMarks || 0);
    setLessonQuizPrompt(lesson.quizPrompt || '');
    setLessonQuizKey(lesson.quizModelAnswer || '');
    setLessonHwTitle(lesson.homeworkTitle || '');
    setLessonHwMarks(lesson.homeworkMaxMarks || 0);
    setLessonHwNotes(lesson.homeworkNotes || '');
    setLessonHwKey(lesson.homeworkModelAnswer || '');
    setLessonYoutubeUrl(lesson.youtubeUrl || '');
    setLessonExtraTitle(lesson.extraSheetsTitle || '');
    setLessonExtraUrl(lesson.extraSheetsUrl || '');
    setLessonExtraKey(lesson.extraSheetsModelAnswer || '');
  };

  const handleDeleteLesson = async (id: string, name: string) => {
    const res = await fetch(apiUrl(`/api/lessons/${id}`), {
      method: 'DELETE',
      headers: educatorAuthHeaders(),
    });
    if (res.ok) {
      if (editingLessonId === id) resetLessonForm();
      showNotice('ok', `Removed lesson "${name}".`);
      await loadWorkspaceData();
    }
  };

  // --- Monthly Exams handlers ---
  const resetExamForm = () => {
    setEditingExamId(null);
    setExamTitle('');
    setExamDate(new Date().toISOString().slice(0, 10));
    setExamMaxMarks(50);
    setExamFileUrl('');
    setExamNotes('');
    setExamModelKey('');
  };

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!examTitle.trim()) return;
    setSavingExam(true);
    try {
      const course = COURSES.find((c) => c.id === examGroupId);
      const url = editingExamId ? `/api/monthly-exams/${editingExamId}` : '/api/monthly-exams';
      const method = editingExamId ? 'PUT' : 'POST';
      const res = await fetch(apiUrl(url), {
        method,
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          title: examTitle.trim(),
          courseId: examGroupId,
          courseTitle: course?.name || examGroupId,
          examDate,
          maxMarks: Number(examMaxMarks) || 50,
          examFileUrl: examFileUrl.trim(),
          examNotes: examNotes.trim(),
          modelAnswerText: examModelKey.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Failed to save monthly exam.');
      showNotice('ok', editingExamId ? `Updated monthly exam "${examTitle}".` : `Created monthly exam "${examTitle}".`);
      resetExamForm();
      await loadWorkspaceData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save monthly exam.');
    } finally {
      setSavingExam(false);
    }
  };

  const handleRecordExamScore = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetExamId = scoreExamId || monthlyExams[0]?.id;
    const student = allStudents.find((s) => s.id === (scoreStudentId || allStudents[0]?.id));
    if (!targetExamId || !student) return;
    const res = await fetch(apiUrl(`/api/monthly-exams/${targetExamId}/scores`), {
      method: 'POST',
      headers: educatorAuthHeaders(),
      body: JSON.stringify({
        studentId: student.id,
        studentName: student.fullName,
        earnedMarks: Number(scoreMarks) || 0,
        note: scoreNote.trim(),
      }),
    });
    if (res.ok) {
      showNotice('ok', `Saved monthly exam score for ${student.fullName}.`);
      setScoreNote('');
      await loadWorkspaceData();
    }
  };

  const handleDeleteExam = async (id: string, title: string) => {
    const res = await fetch(apiUrl(`/api/monthly-exams/${id}`), {
      method: 'DELETE',
      headers: educatorAuthHeaders(),
    });
    if (res.ok) {
      if (editingExamId === id) resetExamForm();
      showNotice('ok', `Removed monthly exam "${title}".`);
      await loadWorkspaceData();
    }
  };

  // --- Revisions handlers ---
  const resetRevisionForm = () => {
    setEditingRevisionId(null);
    setRevTitle('');
    setRevTopic('');
    setRevUrl('');
    setRevNotes('');
    setRevKey('');
    setRevHidden(false);
  };

  const handleSaveRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revTitle.trim()) return;
    setSavingRevision(true);
    try {
      const course = COURSES.find((c) => c.id === revGroupId);
      const url = editingRevisionId ? `/api/revisions/${editingRevisionId}` : '/api/revisions';
      const method = editingRevisionId ? 'PUT' : 'POST';
      const res = await fetch(apiUrl(url), {
        method,
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          title: revTitle.trim(),
          courseId: revGroupId,
          courseTitle: course?.name || revGroupId,
          topic: revTopic.trim(),
          resourceUrl: revUrl.trim(),
          notes: revNotes.trim(),
          modelAnswerText: revKey.trim(),
          hiddenForStudents: revHidden,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Failed to save revision.');
      showNotice('ok', editingRevisionId ? `Updated revision "${revTitle}".` : `Added revision "${revTitle}".`);
      resetRevisionForm();
      await loadWorkspaceData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save revision.');
    } finally {
      setSavingRevision(false);
    }
  };

  const handleDeleteRevision = async (id: string) => {
    const res = await fetch(apiUrl(`/api/revisions/${id}`), {
      method: 'DELETE',
      headers: educatorAuthHeaders(),
    });
    if (res.ok) {
      if (editingRevisionId === id) resetRevisionForm();
      await loadWorkspaceData();
    }
  };

  // --- Past Papers handlers ---
  const resetPaperForm = () => {
    setEditingPaperId(null);
    setPpTitle('');
    setPpCode('');
    setPpSession('');
    setPpUrl('');
    setPpMsUrl('');
    setPpMsText('');
    setPpHidden(false);
  };

  const handleSavePaper = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ppTitle.trim()) return;
    setSavingPaper(true);
    try {
      const course = COURSES.find((c) => c.id === ppGroupId);
      const url = editingPaperId ? `/api/past-papers/${editingPaperId}` : '/api/past-papers';
      const method = editingPaperId ? 'PUT' : 'POST';
      const res = await fetch(apiUrl(url), {
        method,
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          title: ppTitle.trim(),
          board: ppBoard,
          paperCode: ppCode.trim(),
          sessionYear: ppSession.trim(),
          courseId: ppGroupId,
          courseTitle: course?.name || ppGroupId,
          questionPaperUrl: ppUrl.trim(),
          markSchemeUrl: ppMsUrl.trim(),
          markSchemeText: ppMsText.trim(),
          hiddenForStudents: ppHidden,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Failed to save past paper.');
      showNotice('ok', editingPaperId ? `Updated past paper "${ppTitle}".` : `Added past paper "${ppTitle}".`);
      resetPaperForm();
      await loadWorkspaceData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save past paper.');
    } finally {
      setSavingPaper(false);
    }
  };

  const handleDeletePaper = async (id: string) => {
    const res = await fetch(apiUrl(`/api/past-papers/${id}`), {
      method: 'DELETE',
      headers: educatorAuthHeaders(),
    });
    if (res.ok) {
      if (editingPaperId === id) resetPaperForm();
      await loadWorkspaceData();
    }
  };

  // --- (c) Combined Student Report rows (Homework + Quizzes + Monthly Exams) ---
  const combinedReportRows = useMemo(() => {
    const rows: Array<{
      studentId: number;
      studentName: string;
      courseTitle: string;
      category: 'Homework' | 'Quiz' | 'Monthly Exam';
      title: string;
      date: string;
      earnedMarks: number | string;
      maxMarks: number | string;
      percentage: string;
      grade: string;
      status: string;
    }> = [];

    for (const sub of submissions) {
      const rep = sub.publishedReport || sub.draftReport;
      const cat = sub.assignmentKind === 'quiz' ? 'Quiz' : 'Homework';
      rows.push({
        studentId: sub.studentId,
        studentName: sub.studentName,
        courseTitle: sub.courseTitle,
        category: cat,
        title: sub.assignment,
        date: new Date(sub.submittedAt).toLocaleDateString('en-GB'),
        earnedMarks: rep ? rep.earnedMarks : '—',
        maxMarks: rep ? rep.totalMarks : '—',
        percentage: rep ? `${rep.percentage}%` : 'Pending',
        grade: rep?.grade || 'Pending',
        status: sub.status === 'graded' ? 'Approved' : 'Pending Review',
      });
    }

    for (const ex of monthlyExams) {
      for (const sc of ex.scores || []) {
        const pct = ex.maxMarks > 0 ? Math.round((sc.earnedMarks / ex.maxMarks) * 100) : 0;
        rows.push({
          studentId: sc.studentId,
          studentName: sc.studentName,
          courseTitle: ex.courseTitle,
          category: 'Monthly Exam',
          title: ex.title,
          date: ex.examDate,
          earnedMarks: sc.earnedMarks,
          maxMarks: ex.maxMarks,
          percentage: `${pct}%`,
          grade: `${pct}%`,
          status: 'Recorded',
        });
      }
    }

    if (reportStudentId !== 'all') {
      const targetNum = Number(reportStudentId);
      return rows.filter((r) => r.studentId === targetNum);
    }
    return rows;
  }, [submissions, monthlyExams, reportStudentId]);

  const handleExportStudentExcel = () => {
    const selectedStudent = allStudents.find((s) => String(s.id) === reportStudentId);
    const label = selectedStudent ? selectedStudent.fullName : 'All Students';
    const headers = [
      'Student Name',
      'Group / Course',
      'Category',
      'Assessment Title',
      'Date',
      'Earned Marks',
      'Max Marks',
      'Percentage',
      'Grade / Band',
      'Status',
    ];
    const dataRows = combinedReportRows.map((r) => [
      r.studentName,
      r.courseTitle,
      r.category,
      r.title,
      r.date,
      r.earnedMarks,
      r.maxMarks,
      r.percentage,
      r.grade,
      r.status,
    ]);
    const safeName = label.replace(/[^a-zA-Z0-9_-]+/g, '_');
    downloadExcelSheetXml(
      `MrHaitham_${safeName}_Report_${new Date().toISOString().slice(0, 10)}.xls`,
      `${label} Report`,
      headers,
      dataRows
    );
    showNotice('ok', `Downloaded Excel report sheet (${dataRows.length} rows) for ${label}.`);
  };

  const tabItems: Array<{ id: DashboardWorkspaceTab; label: string; count?: number; Icon: React.ElementType }> = [
    { id: 'lessons', label: 'Lessons (New / Edit)', count: lessons.length, Icon: BookOpen },
    { id: 'exams', label: 'Monthly Exams', count: monthlyExams.length, Icon: FileCheck },
    { id: 'reports', label: 'Students Reports (Excel)', count: combinedReportRows.length, Icon: FileSpreadsheet },
    { id: 'assistants', label: 'Assistants Tracker', count: assistantLogs.length, Icon: UserCheck },
    { id: 'revisions', label: 'Revisions', count: revisions.length, Icon: Sparkles },
    { id: 'past-papers', label: 'Past Papers', count: pastPapers.length, Icon: ScrollText },
  ];

  return (
    <section
      aria-label="Teacher Curriculum and Tracking Workspace"
      className="bg-white rounded-2xl border border-[#DCE5F0] shadow-xs overflow-hidden"
    >
      <div className="bg-[#163252] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-sky-200/80 block">
            TEACHER WORKSPACE
          </span>
          <h2 className="text-lg font-bold math-serif">
            Lessons, Monthly Exams, Excel Reports, Assistants, Revisions &amp; Past Papers
          </h2>
        </div>
        <button
          type="button"
          onClick={() => void loadWorkspaceData()}
          className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-semibold inline-flex items-center gap-1.5 transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Sub-navigation bar */}
      <div className="bg-[#F4F7FB] border-b border-[#DCE5F0] px-4 py-2.5 flex flex-wrap gap-1.5">
        {tabItems.map((t) => {
          const Icon = t.Icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                active
                  ? 'bg-[#163252] text-white shadow-xs'
                  : 'bg-white text-slate-700 border border-[#DCE5F0] hover:bg-[#EEF3F9]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
              {typeof t.count === 'number' && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {notice && (
        <div
          className={`mx-5 mt-4 px-4 py-2.5 rounded-xl text-xs font-semibold border ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="p-5 space-y-6">
        {/* ==================== TAB (a): LESSONS ==================== */}
        {activeTab === 'lessons' && (
          <div className="space-y-6">
            <form onSubmit={handleSaveLesson} className="bg-[#FAF9F5] border border-[#DCE5F0] rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#13294B]">
                  {editingLessonId ? 'Edit Lesson' : 'Create New Lesson'}
                </h3>
                {editingLessonId && (
                  <button
                    type="button"
                    onClick={resetLessonForm}
                    className="text-xs font-semibold text-slate-600 hover:underline"
                  >
                    Cancel Edit &amp; Switch to New Lesson
                  </button>
                )}
              </div>

              {/* 1. Name, 2. Assign to Group, 3. Deadline, 6. YouTube link */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">1. Lesson Name *</label>
                  <input
                    type="text"
                    value={lessonName}
                    onChange={(e) => setLessonName(e.target.value)}
                    placeholder="e.g. Lesson 4: Simultaneous Equations"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">2. Assign to Group *</label>
                  <select
                    value={lessonGroupId}
                    onChange={(e) => setLessonGroupId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                  >
                    {COURSES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">3. Deadline</label>
                  <input
                    type="datetime-local"
                    value={lessonDeadline}
                    onChange={(e) => setLessonDeadline(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">6. YouTube Lesson Link</label>
                  <input
                    type="url"
                    value={lessonYoutubeUrl}
                    onChange={(e) => setLessonYoutubeUrl(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                  />
                </div>
              </div>

              {/* 4. Quiz (mark) + model answer & 5. Homework (mark) + model answer */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#163252]">4. Quiz (Mark) + Model Answer</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-500">Marks:</span>
                      <input
                        type="number"
                        min={0}
                        value={lessonQuizMarks}
                        onChange={(e) => setLessonQuizMarks(Number(e.target.value))}
                        className="w-16 px-2 py-1 rounded border border-slate-200 text-xs font-bold text-center"
                      />
                    </div>
                  </div>
                  <input
                    type="text"
                    value={lessonQuizTitle}
                    onChange={(e) => setLessonQuizTitle(e.target.value)}
                    placeholder="Quiz title (optional)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                  />
                  <textarea
                    rows={2}
                    value={lessonQuizPrompt}
                    onChange={(e) => setLessonQuizPrompt(e.target.value)}
                    placeholder="Quiz questions / instructions for students..."
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                  />
                  <textarea
                    rows={2}
                    value={lessonQuizKey}
                    onChange={(e) => setLessonQuizKey(e.target.value)}
                    placeholder="Quiz model answer key (educator-only)..."
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-mono"
                  />
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#163252]">5. Homework (Mark) + Model Answer</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-500">Marks:</span>
                      <input
                        type="number"
                        min={0}
                        value={lessonHwMarks}
                        onChange={(e) => setLessonHwMarks(Number(e.target.value))}
                        className="w-16 px-2 py-1 rounded border border-slate-200 text-xs font-bold text-center"
                      />
                    </div>
                  </div>
                  <input
                    type="text"
                    value={lessonHwTitle}
                    onChange={(e) => setLessonHwTitle(e.target.value)}
                    placeholder="Homework sheet title (optional)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                  />
                  <textarea
                    rows={2}
                    value={lessonHwNotes}
                    onChange={(e) => setLessonHwNotes(e.target.value)}
                    placeholder="Homework prompt / worksheet instructions..."
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                  />
                  <textarea
                    rows={2}
                    value={lessonHwKey}
                    onChange={(e) => setLessonHwKey(e.target.value)}
                    placeholder="Homework model answer key (educator-only)..."
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-mono"
                  />
                </div>
              </div>

              {/* 7. Extra sheets + model answer */}
              <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2">
                <span className="text-xs font-bold text-[#163252] block">7. Extra Sheets + Model Answer</span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    value={lessonExtraTitle}
                    onChange={(e) => setLessonExtraTitle(e.target.value)}
                    placeholder="Extra sheet title"
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                  />
                  <input
                    type="url"
                    value={lessonExtraUrl}
                    onChange={(e) => setLessonExtraUrl(e.target.value)}
                    placeholder="Extra sheet PDF / Drive URL"
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                  />
                  <input
                    type="text"
                    value={lessonExtraKey}
                    onChange={(e) => setLessonExtraKey(e.target.value)}
                    placeholder="Extra sheet model answer summary..."
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                  />
                </div>
              </div>

              {/* Auto-Notification Preview */}
              {(() => {
                const hasHw = Boolean(lessonHwTitle.trim() || lessonHwNotes.trim());
                const hasQuiz = Boolean(lessonQuizTitle.trim() || lessonQuizPrompt.trim());
                const hasMat = Boolean(lessonYoutubeUrl.trim() || lessonExtraUrl.trim() || lessonExtraTitle.trim());
                const targetGroupName = COURSES.find((c) => c.id === lessonGroupId)?.name || lessonGroupId;
                return (
                  <div className="rounded-xl border border-[#DCE5F0] bg-white px-3.5 py-2.5 flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-[#13294B]">
                      <Bell className="w-3.5 h-3.5 text-[#1B365D]" />
                      Auto-Notify ({targetGroupName}):
                    </span>
                    {hasHw && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                        Homework → Homework Portal
                      </span>
                    )}
                    {hasQuiz && (
                      <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-bold">
                        Quiz → Course Quizzes
                      </span>
                    )}
                    {hasMat && (
                      <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200 text-[11px] font-bold">
                        Video / Extra Sheet → Course Materials
                      </span>
                    )}
                    {!hasHw && !hasQuiz && !hasMat && (
                      <span className="text-slate-500">
                        Only the sections you fill above will send separate notifications to students.
                      </span>
                    )}
                  </div>
                );
              })()}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingLesson || !lessonName.trim()}
                  className="px-5 py-2.5 rounded-xl bg-[#163252] hover:bg-[#0f243d] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{savingLesson ? 'Saving...' : editingLessonId ? 'Save Lesson Changes' : 'Create Lesson'}</span>
                </button>
              </div>
            </form>

            {/* Created Lessons List with Edit & Remove buttons */}
            <div className="space-y-2.5">
              <h3 className="text-sm font-bold text-[#13294B]">Created Lessons ({lessons.length})</h3>
              {lessons.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                  No lessons created yet. Use the form above to add your first structured lesson.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {lessons.map((l) => (
                    <div key={l.id} className="rounded-xl border border-[#DCE5F0] bg-white p-4 space-y-2 shadow-2xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EEF3F9] text-[#1B365D]">
                            {l.courseTitle}
                          </span>
                          <h4 className="text-sm font-bold text-slate-900 mt-1">{l.name}</h4>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleEditLessonClick(l)}
                            className="px-2.5 py-1 rounded-lg border border-[#DCE5F0] bg-[#FAF9F5] hover:bg-[#EEF3F9] text-[#1B365D] text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <Pencil className="w-3 h-3" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteLesson(l.id, l.name)}
                            className="px-2.5 py-1 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" /> Remove
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 text-[11px] text-slate-600">
                        {l.deadline && (
                          <span className="inline-flex items-center gap-1 text-amber-800 bg-amber-50 px-2 py-0.5 rounded">
                            <CalendarClock className="w-3 h-3" /> Due {new Date(l.deadline).toLocaleString('en-GB')}
                          </span>
                        )}
                        <span className="bg-slate-100 px-2 py-0.5 rounded">Quiz: {l.quizMaxMarks} marks</span>
                        <span className="bg-slate-100 px-2 py-0.5 rounded">HW: {l.homeworkMaxMarks} marks</span>
                        {l.youtubeUrl && (
                          <a
                            href={l.youtubeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 bg-red-50 text-red-700 px-2 py-0.5 rounded font-semibold hover:underline"
                          >
                            <Video className="w-3 h-3" /> YouTube Video
                          </a>
                        )}
                        {l.extraSheetsUrl && (
                          <a
                            href={l.extraSheetsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded font-semibold hover:underline"
                          >
                            {l.extraSheetsTitle || 'Extra Sheet'}
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB (b): MONTHLY EXAMS ==================== */}
        {activeTab === 'exams' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <form
                onSubmit={handleSaveExam}
                className="lg:col-span-7 bg-[#FAF9F5] border border-[#DCE5F0] rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#13294B]">
                    {editingExamId ? 'Edit Monthly Exam' : 'New Monthly Exam + Model Answer'}
                  </h3>
                  {editingExamId && (
                    <button type="button" onClick={resetExamForm} className="text-xs text-slate-600 hover:underline">
                      Cancel Edit
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={examTitle}
                    onChange={(e) => setExamTitle(e.target.value)}
                    placeholder="Monthly Exam Title (e.g. November Exam)"
                    className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                    required
                  />
                  <select
                    value={examGroupId}
                    onChange={(e) => setExamGroupId(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                  >
                    {COURSES.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={examDate}
                    onChange={(e) => setExamDate(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                  />
                  <div className="flex items-center gap-2">
                    <label className="text-xs text-slate-600 font-semibold shrink-0">Max Marks:</label>
                    <input
                      type="number"
                      min={1}
                      value={examMaxMarks}
                      onChange={(e) => setExamMaxMarks(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold"
                    />
                  </div>
                </div>
                <input
                  type="url"
                  value={examFileUrl}
                  onChange={(e) => setExamFileUrl(e.target.value)}
                  placeholder="Question paper link / PDF URL (optional)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                />
                <textarea
                  rows={2}
                  value={examNotes}
                  onChange={(e) => setExamNotes(e.target.value)}
                  placeholder="Exam instructions / topics covered..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                />
                <textarea
                  rows={3}
                  value={examModelKey}
                  onChange={(e) => setExamModelKey(e.target.value)}
                  placeholder="Model Answer Key & Mark Scheme (educator-only)..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                />
                <button
                  type="submit"
                  disabled={savingExam || !examTitle.trim()}
                  className="px-4 py-2 rounded-xl bg-[#163252] text-white text-xs font-bold hover:bg-[#0f243d] disabled:opacity-50"
                >
                  {savingExam ? 'Saving...' : editingExamId ? 'Save Exam Changes' : 'Create Monthly Exam'}
                </button>
              </form>

              <form
                onSubmit={handleRecordExamScore}
                className="lg:col-span-5 bg-white border border-[#DCE5F0] rounded-2xl p-4 space-y-3"
              >
                <h3 className="text-sm font-bold text-[#13294B]">Record Student Monthly Exam Score</h3>
                <select
                  value={scoreExamId || monthlyExams[0]?.id || ''}
                  onChange={(e) => setScoreExamId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                >
                  {monthlyExams.length === 0 ? (
                    <option value="">Create an exam first</option>
                  ) : (
                    monthlyExams.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.title} ({ex.courseTitle} · /{ex.maxMarks})
                      </option>
                    ))
                  )}
                </select>
                <select
                  value={scoreStudentId || allStudents[0]?.id || ''}
                  onChange={(e) => setScoreStudentId(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                >
                  {allStudents.map((s) => (
                    <option key={s.id} value={s.id}>{s.fullName} ({s.grade || 'Student'})</option>
                  ))}
                </select>
                <div className="flex items-center gap-2">
                  <label className="text-xs font-semibold text-slate-600 shrink-0">Score:</label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={scoreMarks}
                    onChange={(e) => setScoreMarks(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold"
                  />
                </div>
                <input
                  type="text"
                  value={scoreNote}
                  onChange={(e) => setScoreNote(e.target.value)}
                  placeholder="Optional teacher note"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
                <button
                  type="submit"
                  disabled={monthlyExams.length === 0 || allStudents.length === 0}
                  className="w-full py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold"
                >
                  Save Student Mark
                </button>
              </form>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-sm font-bold text-[#13294B]">Created Monthly Exams ({monthlyExams.length})</h3>
              {monthlyExams.map((ex) => (
                <div key={ex.id} className="rounded-xl border border-[#DCE5F0] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-slate-900">{ex.title}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#EEF3F9] text-[#1B365D] font-bold">
                        {ex.courseTitle}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {ex.examDate} &middot; {ex.maxMarks} marks &middot; {(ex.scores || []).length} marked
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingExamId(ex.id);
                        setExamTitle(ex.title);
                        setExamGroupId(ex.courseId);
                        setExamDate(ex.examDate);
                        setExamMaxMarks(ex.maxMarks);
                        setExamFileUrl(ex.examFileUrl || '');
                        setExamNotes(ex.examNotes || '');
                        setExamModelKey(ex.modelAnswerText || '');
                      }}
                      className="px-2.5 py-1 rounded-lg border border-[#DCE5F0] bg-[#FAF9F5] text-[#1B365D] text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Pencil className="w-3 h-3" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteExam(ex.id, ex.title)}
                      className="px-2.5 py-1 rounded-lg border border-red-200 bg-red-50 text-red-700 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" /> Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ==================== TAB (c): STUDENTS REPORTS (EXCEL) ==================== */}
        {activeTab === 'reports' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-[#FAF9F5] border border-[#DCE5F0] rounded-xl p-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="text-xs font-bold text-[#13294B]">Select Student:</label>
                <select
                  value={reportStudentId}
                  onChange={(e) => setReportStudentId(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                >
                  <option value="all">All Students ({combinedReportRows.length} entries)</option>
                  {allStudents.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.fullName} ({s.grade || 'Student'})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {reportStudentId !== 'all' && (
                  <button
                    type="button"
                    onClick={async () => {
                      const target = allStudents.find((s) => String(s.id) === reportStudentId);
                      if (!target) return;
                      try {
                        const res = await fetch(apiUrl(`/api/reports/student/${target.id}/notify`), {
                          method: 'POST',
                          headers: educatorAuthHeaders(),
                          body: JSON.stringify({ studentName: target.fullName }),
                        });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok) throw new Error(data?.error || 'Could not send notification.');
                        showNotice('ok', `Sent performance report notification to ${target.fullName} & parent.`);
                      } catch (err: any) {
                        showNotice('err', err?.message || 'Failed to notify student.');
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-[#163252] hover:bg-[#0f243d] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition"
                  >
                    <Bell className="w-4 h-4" />
                    <span>Notify Student &amp; Parent</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleExportStudentExcel}
                  className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Excel Sheet (.xls)</span>
                </button>
              </div>
            </div>

            {combinedReportRows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                No homework, quiz, or monthly exam records found for this selection yet.
              </div>
            ) : (
              <div className="overflow-x-auto border border-[#DCE5F0] rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#163252] text-white">
                      <th className="py-2.5 px-3">Student</th>
                      <th className="py-2.5 px-3">Group</th>
                      <th className="py-2.5 px-3">Type</th>
                      <th className="py-2.5 px-3">Title</th>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Mark</th>
                      <th className="py-2.5 px-3">%</th>
                      <th className="py-2.5 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {combinedReportRows.map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-semibold text-slate-900">{r.studentName}</td>
                        <td className="py-2 px-3 text-slate-600">{r.courseTitle}</td>
                        <td className="py-2 px-3">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#EEF3F9] text-[#1B365D]">
                            {r.category}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-slate-800">{r.title}</td>
                        <td className="py-2 px-3 text-slate-500">{r.date}</td>
                        <td className="py-2 px-3 font-bold text-slate-900">
                          {r.earnedMarks} / {r.maxMarks}
                        </td>
                        <td className="py-2 px-3 font-semibold">{r.percentage}</td>
                        <td className="py-2 px-3 text-slate-600">{r.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB (d): ASSISTANTS TRACKER ==================== */}
        {activeTab === 'assistants' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#13294B]">Assistants &amp; Staff Activity Tracker</h3>
                <p className="text-xs text-slate-500">
                  Tracks assistant approvals, graded paper releases, lesson/exam edits, and uploaded materials.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyAssistantsFilter}
                  onChange={(e) => setOnlyAssistantsFilter(e.target.checked)}
                />
                <span>Only Assistant Actions</span>
              </label>
            </div>
            {assistantLogs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                No staff activity recorded yet. When an assistant signs in and reviews homework or approves registrations, every action appears here.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-[#DCE5F0] rounded-xl overflow-hidden">
                {assistantLogs.slice(0, 60).map((log) => (
                  <div key={log.id} className="p-3 bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            log.isAssistant ? 'bg-indigo-100 text-indigo-800' : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {log.isAssistant ? 'Assistant' : 'Teacher'} ({log.actorUsername})
                        </span>
                        <span className="font-bold text-slate-900">{log.action}</span>
                        <span className="text-slate-600">&mdash; {log.target}</span>
                      </div>
                      {log.details && <p className="text-[11px] text-slate-500">{log.details}</p>}
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {new Date(log.createdAt).toLocaleString('en-GB')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB (e): REVISIONS ==================== */}
        {activeTab === 'revisions' && (
          <div className="space-y-5">
            <form onSubmit={handleSaveRevision} className="bg-[#FAF9F5] border border-[#DCE5F0] rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#13294B]">
                  {editingRevisionId ? 'Edit Revision Pack' : 'Add Revision Pack'}
                </h3>
                {editingRevisionId && (
                  <button type="button" onClick={resetRevisionForm} className="text-xs text-slate-600 hover:underline">
                    Cancel Edit
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={revTitle}
                  onChange={(e) => setRevTitle(e.target.value)}
                  placeholder="Revision Title (e.g. Final Algebra Revision)"
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                  required
                />
                <select
                  value={revGroupId}
                  onChange={(e) => setRevGroupId(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                >
                  {COURSES.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={revTopic}
                  onChange={(e) => setRevTopic(e.target.value)}
                  placeholder="Topics (e.g. Quadratics, Functions)"
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                />
              </div>
              <input
                type="url"
                value={revUrl}
                onChange={(e) => setRevUrl(e.target.value)}
                placeholder="Revision Sheet PDF / Drive URL (optional)"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <textarea
                  rows={2}
                  value={revNotes}
                  onChange={(e) => setRevNotes(e.target.value)}
                  placeholder="Student revision instructions / summary..."
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                />
                <textarea
                  rows={2}
                  value={revKey}
                  onChange={(e) => setRevKey(e.target.value)}
                  placeholder="Revision model answers (educator-only)..."
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                />
              </div>
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={revHidden} onChange={(e) => setRevHidden(e.target.checked)} />
                  <span>Hidden from students</span>
                </label>
                <button
                  type="submit"
                  disabled={savingRevision || !revTitle.trim()}
                  className="px-4 py-2 rounded-xl bg-[#163252] text-white text-xs font-bold hover:bg-[#0f243d]"
                >
                  {savingRevision ? 'Saving...' : editingRevisionId ? 'Save Revision' : 'Add Revision'}
                </button>
              </div>
            </form>

            <div className="space-y-2">
              {revisions.map((r) => (
                <div key={r.id} className="rounded-xl border border-[#DCE5F0] p-3.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-sm text-slate-900">{r.title}</span>
                    <span className="ml-2 text-[10px] px-2 py-0.5 rounded-full bg-[#EEF3F9] text-[#1B365D] font-bold">
                      {r.courseTitle}
                    </span>
                    {r.topic && <p className="text-xs text-slate-500 mt-0.5">{r.topic}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRevisionId(r.id);
                        setRevTitle(r.title);
                        setRevGroupId(r.courseId);
                        setRevTopic(r.topic || '');
                        setRevUrl(r.resourceUrl || '');
                        setRevNotes(r.notes || '');
                        setRevKey(r.modelAnswerText || '');
                        setRevHidden(Boolean(r.hiddenForStudents));
                      }}
                      className="px-2.5 py-1 rounded-lg border border-[#DCE5F0] bg-[#FAF9F5] text-xs font-semibold text-[#1B365D]"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteRevision(r.id)}
                      className="px-2.5 py-1 rounded-lg border border-red-200 bg-red-50 text-xs font-semibold text-red-700"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ==================== TAB (f): PAST PAPERS (ADD OR EDIT) ==================== */}
        {activeTab === 'past-papers' && (
          <div className="space-y-5">
            <form onSubmit={handleSavePaper} className="bg-[#FAF9F5] border border-[#DCE5F0] rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#13294B]">
                  {editingPaperId ? 'Edit Past Paper' : 'Add Past Paper'}
                </h3>
                {editingPaperId && (
                  <button type="button" onClick={resetPaperForm} className="text-xs text-slate-600 hover:underline">
                    Cancel Edit
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <input
                  type="text"
                  value={ppTitle}
                  onChange={(e) => setPpTitle(e.target.value)}
                  placeholder="Past Paper Title (e.g. Edexcel 1H June 2024)"
                  className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                  required
                />
                <select
                  value={ppBoard}
                  onChange={(e) => setPpBoard(e.target.value as 'Cambridge' | 'Edexcel' | 'Other')}
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                >
                  <option value="Cambridge">Cambridge</option>
                  <option value="Edexcel">Edexcel</option>
                  <option value="Other">Other</option>
                </select>
                <select
                  value={ppGroupId}
                  onChange={(e) => setPpGroupId(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                >
                  {COURSES.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <input
                  type="text"
                  value={ppCode}
                  onChange={(e) => setPpCode(e.target.value)}
                  placeholder="Paper Code (e.g. 4MA1/1H)"
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                />
                <input
                  type="text"
                  value={ppSession}
                  onChange={(e) => setPpSession(e.target.value)}
                  placeholder="Session / Year (e.g. May 2024)"
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                />
                <input
                  type="url"
                  value={ppUrl}
                  onChange={(e) => setPpUrl(e.target.value)}
                  placeholder="Question Paper PDF URL"
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                />
                <input
                  type="url"
                  value={ppMsUrl}
                  onChange={(e) => setPpMsUrl(e.target.value)}
                  placeholder="Mark Scheme PDF URL"
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                />
              </div>
              <textarea
                rows={2}
                value={ppMsText}
                onChange={(e) => setPpMsText(e.target.value)}
                placeholder="Mark scheme notes or worked answers (optional)..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
              />
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={ppHidden} onChange={(e) => setPpHidden(e.target.checked)} />
                  <span>Hidden from students</span>
                </label>
                <button
                  type="submit"
                  disabled={savingPaper || !ppTitle.trim()}
                  className="px-4 py-2 rounded-xl bg-[#163252] text-white text-xs font-bold hover:bg-[#0f243d]"
                >
                  {savingPaper ? 'Saving...' : editingPaperId ? 'Save Past Paper' : 'Add Past Paper'}
                </button>
              </div>
            </form>

            <div className="space-y-2">
              {pastPapers.map((p) => (
                <div key={p.id} className="rounded-xl border border-[#DCE5F0] p-3.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-slate-900">{p.title}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#EEF3F9] text-[#1B365D] font-bold">
                        {p.board} {p.paperCode}
                      </span>
                      {p.sessionYear && <span className="text-xs text-slate-500">{p.sessionYear}</span>}
                      <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">
                        {p.courseTitle}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPaperId(p.id);
                        setPpTitle(p.title);
                        setPpBoard(p.board);
                        setPpCode(p.paperCode || '');
                        setPpSession(p.sessionYear || '');
                        setPpGroupId(p.courseId);
                        setPpUrl(p.questionPaperUrl || '');
                        setPpMsUrl(p.markSchemeUrl || '');
                        setPpMsText(p.markSchemeText || '');
                        setPpHidden(Boolean(p.hiddenForStudents));
                      }}
                      className="px-2.5 py-1 rounded-lg border border-[#DCE5F0] bg-[#FAF9F5] text-xs font-semibold text-[#1B365D]"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeletePaper(p.id)}
                      className="px-2.5 py-1 rounded-lg border border-red-200 bg-red-50 text-xs font-semibold text-red-700"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
