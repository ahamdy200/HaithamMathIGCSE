import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FileUp,
  HelpCircle,
  Loader2,
  Lock,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiUrl, safeParseJson } from '../utils/apiBase';
import { educatorAuthHeaders } from '../utils/educatorApi';
import { portalAuthHeaders } from '../utils/portalAuth';
import { renderPdfPagesToImages, type RenderedPageImage } from '../utils/pdfPageRenderer';
import { FileOrLinkField } from './TeacherResourceUploadField';
import { MathText } from './MathText';
import type { GradingSystem, QuizDefinition, QuizQuestion } from '../types';

interface QuizzesEssaysPanelProps {
  courseId: string;
  courseTitle: string;
  user: {
    id: number;
    username: string;
    fullName: string;
    role: string;
  } | null;
  isTeacher: boolean;
  isParent: boolean;
  availableQuizzes: QuizDefinition[];
  selectedQuiz: QuizDefinition | null;
  onSelectQuiz: (quiz: QuizDefinition | null) => void;
  highlightedQuizId: string | null;
  quizNotice: string | null;
  onSetNotice: (msg: string | null) => void;
  onRefresh: () => Promise<void>;
  onBackToClasswork?: () => void;
}

function readFileAsBase64Payload(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve({
        base64: idx >= 0 ? result.slice(idx + 1) : result,
        mimeType: file.type || 'application/octet-stream',
      });
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

function resolveLetterAnswer(rawCorrect: string, options: string[]): string {
  const clean = rawCorrect.trim();
  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
  const letterIdx = letters.indexOf(clean.toUpperCase());
  if (letterIdx >= 0 && options[letterIdx]) {
    return options[letterIdx];
  }
  const prefixMatch = clean.match(/^([A-F])\s*[).:\-]\s*(.+)$/i);
  if (prefixMatch) {
    const idx = letters.indexOf(prefixMatch[1].toUpperCase());
    if (idx >= 0 && options[idx]) return options[idx];
    return prefixMatch[2].trim();
  }
  return clean;
}

export const QuizzesEssaysPanel: React.FC<QuizzesEssaysPanelProps> = ({
  courseId,
  courseTitle,
  user,
  isTeacher,
  isParent,
  availableQuizzes,
  selectedQuiz,
  onSelectQuiz,
  highlightedQuizId,
  quizNotice,
  onSetNotice,
  onRefresh,
  onBackToClasswork,
}) => {
  // Teacher Creator Mode: Option 1 (MCQ Questions + Excel Upload / MCQ PDF) OR Option 2 (Essay Questions + PDF Upload)
  const [creatorOption, setCreatorOption] = useState<'mcq' | 'essay'>('mcq');
  const [title, setTitle] = useState('');
  const [gradingSystem, setGradingSystem] = useState<GradingSystem>('edexcel');
  const [dueDate, setDueDate] = useState('');
  const [instructions, setInstructions] = useState('');
  const [quizFileUrl, setQuizFileUrl] = useState('');
  const [quizFileName, setQuizFileName] = useState('');
  const [quizModelAnswerUrl, setQuizModelAnswerUrl] = useState('');
  const [quizModelAnswerFileName, setQuizModelAnswerFileName] = useState('');
  const [quizModelAnswer, setQuizModelAnswer] = useState('');
  const [mcqQuestions, setMcqQuestions] = useState<QuizQuestion[]>([]);
  const [excelImportMsg, setExcelImportMsg] = useState<string | null>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);

  // Manual single MCQ quick-add state
  const [manualQPrompt, setManualQPrompt] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correctLetter, setCorrectLetter] = useState<'A' | 'B' | 'C' | 'D'>('A');
  const [manualQMarks, setManualQMarks] = useState(1);

  // Essay creator state
  const [essayPrompt, setEssayPrompt] = useState('');
  const [essayMarks, setEssayMarks] = useState(10);
  const [publishing, setPublishing] = useState(false);

  // Student submission state (Interactive Questions OR PDF/Photo Upload -> Auto-Correction)
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});
  const [quizSubmitting, setQuizSubmitting] = useState(false);
  const [quizIdemKey, setQuizIdemKey] = useState<string>(
    () => `quiz_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  );
  const [studentFile, setStudentFile] = useState<File | null>(null);
  const [studentPages, setStudentPages] = useState<RenderedPageImage[]>([]);
  const [studentRawBase64, setStudentRawBase64] = useState<string | null>(null);
  const [studentRawMime, setStudentRawMime] = useState<string | null>(null);
  const [studentTotalPdfPages, setStudentTotalPdfPages] = useState(0);
  const [studentNotes, setStudentNotes] = useState('');
  const [preparingStudentFile, setPreparingStudentFile] = useState(false);
  const studentFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setQuizAnswers({});
    setStudentFile(null);
    setStudentPages([]);
    setStudentRawBase64(null);
    setStudentNotes('');
    if (studentFileInputRef.current) studentFileInputRef.current.value = '';
  }, [selectedQuiz?.id]);

  const handleDownloadMcqTemplate = async () => {
    const XLSX = await import('xlsx');
    const sampleRows = [
      {
        Question: 'Simplify (3x^2)^3 / 9x^4',
        'Option A': '3x^2',
        'Option B': '9x^2',
        'Option C': '3x^4',
        'Option D': '27x^2',
        'Correct Answer': 'A',
        Marks: 2,
      },
      {
        Question: 'Solve 2x + 5 = 17',
        'Option A': 'x = 5',
        'Option B': 'x = 6',
        'Option C': 'x = 7',
        'Option D': 'x = 11',
        'Correct Answer': 'B',
        Marks: 1,
      },
      {
        Question: 'What is the gradient of y = -4x + 9?',
        'Option A': '9',
        'Option B': '4',
        'Option C': '-4',
        'Option D': '-9',
        'Correct Answer': 'C',
        Marks: 1,
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    ws['!cols'] = [
      { wch: 42 },
      { wch: 18 },
      { wch: 18 },
      { wch: 18 },
      { wch: 18 },
      { wch: 16 },
      { wch: 10 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'MCQ Questions');
    XLSX.writeFile(wb, `${courseId}_MCQ_Quiz_Template.xlsx`);
  };

  const handleUploadMcqExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExcelImportMsg(null);
    try {
      const XLSX = await import('xlsx');
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.SheetNames[0];
      if (!firstSheet) throw new Error('Excel sheet has no tabs.');
      const rows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[firstSheet], { defval: '' });
      const parsed: QuizQuestion[] = [];

      rows.forEach((row, idx) => {
        const normalized: Record<string, any> = {};
        for (const [k, v] of Object.entries(row)) {
          normalized[String(k).trim().toLowerCase()] = v;
        }
        const prompt = String(
          normalized['question'] || normalized['prompt'] || normalized['q'] || ''
        ).trim();
        if (!prompt) return;
        const options = [
          normalized['option a'] || normalized['a'] || normalized['opt a'] || '',
          normalized['option b'] || normalized['b'] || normalized['opt b'] || '',
          normalized['option c'] || normalized['c'] || normalized['opt c'] || '',
          normalized['option d'] || normalized['d'] || normalized['opt d'] || '',
        ]
          .map((o) => String(o).trim())
          .filter(Boolean);
        const rawCorrect = String(
          normalized['correct answer'] ||
            normalized['correct'] ||
            normalized['answer'] ||
            normalized['key'] ||
            ''
        ).trim();
        const correctAnswer = rawCorrect ? resolveLetterAnswer(rawCorrect, options) : options[0] || '';
        const marks = Math.max(1, Number(normalized['marks'] || normalized['mark'] || 1) || 1);

        parsed.push({
          id: `mcq_xl_${Date.now()}_${idx}`,
          prompt,
          type: 'mcq',
          options: options.length >= 2 ? options : ['True', 'False'],
          correctAnswer,
          marks,
        });
      });

      if (parsed.length === 0) {
        throw new Error(
          'No valid MCQ rows found. Use columns: Question, Option A, Option B, Option C, Option D, Correct Answer, Marks.'
        );
      }

      setMcqQuestions(parsed);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.(xlsx|xls|csv)$/i, ''));
      }
      // Build hidden model answer summary automatically from imported MCQs
      const autoKeySummary = parsed
        .map((q, i) => `Q${i + 1}: ${q.correctAnswer || ''}`)
        .join('\n');
      if (!quizModelAnswer.trim()) {
        setQuizModelAnswer(autoKeySummary);
      }
      setExcelImportMsg(`Imported ${parsed.length} MCQ question(s) from "${file.name}" cleanly.`);
    } catch (err: any) {
      setExcelImportMsg(err?.message || 'Could not parse Excel sheet.');
    } finally {
      if (excelInputRef.current) excelInputRef.current.value = '';
    }
  };

  const handleAddManualMcq = () => {
    if (!manualQPrompt.trim()) return;
    const opts = [optA.trim(), optB.trim(), optC.trim(), optD.trim()].filter(Boolean);
    if (opts.length < 2) {
      onSetNotice('Please enter at least Option A and Option B for the MCQ question.');
      return;
    }
    const letterIdx = ['A', 'B', 'C', 'D'].indexOf(correctLetter);
    const chosenCorrect = opts[letterIdx] || opts[0];
    setMcqQuestions((prev) => [
      ...prev,
      {
        id: `mcq_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        prompt: manualQPrompt.trim(),
        type: 'mcq',
        options: opts,
        correctAnswer: chosenCorrect,
        marks: Math.max(1, Number(manualQMarks) || 1),
      },
    ]);
    setManualQPrompt('');
    setOptA('');
    setOptB('');
    setOptC('');
    setOptD('');
  };

  const handlePublishAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || publishing) return;
    onSetNotice(null);

    if (creatorOption === 'mcq') {
      if (mcqQuestions.length === 0 && !quizFileUrl.trim()) {
        onSetNotice('Upload a filled MCQ Excel sheet, add MCQ questions, or attach an MCQ PDF paper.');
        return;
      }
    } else if (!essayPrompt.trim() && !quizFileUrl.trim()) {
      onSetNotice('Enter Essay question instructions OR upload an Essay PDF as homework.');
      return;
    }

    setPublishing(true);
    try {
      const questionsPayload: QuizQuestion[] =
        creatorOption === 'mcq'
          ? mcqQuestions
          : essayPrompt.trim()
          ? [
              {
                id: `essay_${Date.now()}`,
                type: 'short',
                prompt: essayPrompt.trim(),
                correctAnswer: quizModelAnswer.trim() || undefined,
                marks: Math.max(1, Number(essayMarks) || 10),
              },
            ]
          : [];

      const computedMax =
        creatorOption === 'mcq'
          ? mcqQuestions.reduce((sum, q) => sum + (Number(q.marks) || 1), 0) || Number(essayMarks) || 10
          : Number(essayMarks) || 10;

      const quizFormat =
        creatorOption === 'mcq'
          ? mcqQuestions.length > 0
            ? 'mcq_excel'
            : 'mcq_pdf'
          : quizFileUrl.trim()
          ? 'essay_pdf'
          : 'essay';

      const res = await fetch(apiUrl('/api/quizzes'), {
        method: 'POST',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({
          courseId,
          title: title.trim(),
          kind: creatorOption === 'mcq' ? 'quiz' : 'essay',
          quizFormat,
          gradingSystem,
          dueDate: dueDate || undefined,
          maxMarks: computedMax,
          instructions:
            instructions.trim() ||
            (creatorOption === 'mcq'
              ? quizFileUrl
                ? 'Download the MCQ PDF or answer every question carefully, then submit your answers.'
                : 'Select the correct option for every MCQ question and submit.'
              : 'Solve the Essay / Written questions in full steps and upload your PDF or type your solution.'),
          quizFileUrl: quizFileUrl.trim() || undefined,
          quizFileName: quizFileName.trim() || undefined,
          quizModelAnswerUrl: quizModelAnswerUrl.trim() || undefined,
          quizModelAnswerFileName: quizModelAnswerFileName.trim() || undefined,
          quizModelAnswer: quizModelAnswer.trim() || undefined,
          questions: questionsPayload,
        }),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok || !parsed.data?.success) {
        throw new Error(parsed.error || 'Could not publish quiz/essay.');
      }

      setTitle('');
      setDueDate('');
      setInstructions('');
      setQuizFileUrl('');
      setQuizFileName('');
      setQuizModelAnswerUrl('');
      setQuizModelAnswerFileName('');
      setQuizModelAnswer('');
      setMcqQuestions([]);
      setEssayPrompt('');
      setExcelImportMsg(null);
      onSetNotice(
        `Published "${parsed.data.quiz?.title}" to ${courseTitle} students with auto-correction enabled.`
      );
      await onRefresh();
    } catch (err: any) {
      onSetNotice(err?.message || 'Could not publish quiz/essay.');
    } finally {
      setPublishing(false);
    }
  };

  const handleDeleteQuiz = async (quiz: QuizDefinition) => {
    if (!window.confirm(`Delete "${quiz.title}"?`)) return;
    try {
      const res = await fetch(apiUrl(`/api/quizzes/${quiz.id}`), {
        method: 'DELETE',
        headers: educatorAuthHeaders(),
      });
      if (res.ok) {
        onSetNotice(`Deleted "${quiz.title}".`);
        await onRefresh();
      }
    } catch {
      onSetNotice('Failed to delete quiz.');
    }
  };

  const handleStudentPickPdfOrPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setPreparingStudentFile(true);
    try {
      const first = files[0];
      const isPdf = first.type === 'application/pdf' || first.name.toLowerCase().endsWith('.pdf');
      if (isPdf) {
        setStudentFile(first);
        const rendered = await renderPdfPagesToImages(first, {
          maxPages: 25,
          quality: 0.86,
          a3SplitMode: 'auto',
        });
        setStudentPages(rendered.pageImages);
        setStudentTotalPdfPages(rendered.totalPages);
        setStudentRawBase64(null);
        setStudentRawMime('application/pdf');
      } else {
        const limited = files.slice(0, 15);
        const imgs: RenderedPageImage[] = [];
        for (let i = 0; i < limited.length; i++) {
          const { base64, mimeType } = await readFileAsBase64Payload(limited[i]);
          imgs.push({
            pageNumber: i + 1,
            sourcePageNumber: i + 1,
            tilePosition: 'full',
            pageFormat: 'A4',
            dataUrl: `data:${mimeType};base64,${base64}`,
            mimeType,
            width: 0,
            height: 0,
            rotation: 0,
          });
        }
        setStudentFile(limited[0]);
        setStudentPages(imgs);
        setStudentTotalPdfPages(imgs.length);
        setStudentRawBase64(imgs.length === 1 ? imgs[0].dataUrl.split(',')[1] : null);
        setStudentRawMime(limited[0].type || 'image/jpeg');
      }
    } catch (err: any) {
      onSetNotice(err?.message || 'Could not process PDF or photos.');
    } finally {
      setPreparingStudentFile(false);
    }
  };

  const handleStudentSubmitQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedQuiz || quizSubmitting || preparingStudentFile) return;

    const hasInlineQuestions = Array.isArray(selectedQuiz.questions) && selectedQuiz.questions.length > 0;
    const hasUploadedMedia = studentPages.length > 0 || Boolean(studentRawBase64) || Boolean(studentNotes.trim());

    setQuizSubmitting(true);
    onSetNotice(null);
    try {
      if (hasUploadedMedia || !hasInlineQuestions) {
        if (!hasUploadedMedia) {
          throw new Error('Please upload your answer PDF/photos or type your answers before submitting.');
        }
        const res = await fetch(apiUrl('/api/submissions'), {
          method: 'POST',
          headers: {
            ...portalAuthHeaders(),
            'Idempotency-Key': quizIdemKey,
          },
          body: JSON.stringify({
            studentId: user.id,
            studentUsername: user.username,
            studentName: user.fullName,
            courseId,
            courseTitle,
            assignmentId: selectedQuiz.id,
            assignment: selectedQuiz.title,
            assignmentKind: selectedQuiz.kind === 'essay' ? 'essay' : 'quiz',
            gradingSystem: selectedQuiz.gradingSystem || 'edexcel',
            dueDate: selectedQuiz.dueDate || null,
            submissionText: studentNotes.trim(),
            fileName: studentFile?.name || `${selectedQuiz.title}_Submission.pdf`,
            fileBase64: studentPages.length > 0 ? null : studentRawBase64,
            fileMimeType: studentRawMime || 'application/pdf',
            totalPdfPages: studentTotalPdfPages || studentPages.length,
            pageImages: studentPages.map((p) => ({
              pageNumber: p.pageNumber,
              sourcePageNumber: p.sourcePageNumber,
              tilePosition: p.tilePosition,
              pageFormat: p.pageFormat,
              dataUrl: p.dataUrl,
              mimeType: p.mimeType,
            })),
          }),
        });
        const parsed = await safeParseJson<any>(res);
        if (!parsed.ok || !parsed.data?.submission) {
          throw new Error(parsed.error || 'Could not submit assessment.');
        }
      } else {
        const res = await fetch(apiUrl('/api/assessments/submit'), {
          method: 'POST',
          headers: {
            ...portalAuthHeaders(),
            'Idempotency-Key': quizIdemKey,
          },
          body: JSON.stringify({
            studentId: user.id,
            studentUsername: user.username,
            studentName: user.fullName,
            courseId,
            courseTitle,
            quizId: selectedQuiz.id,
            title: selectedQuiz.title,
            kind: selectedQuiz.kind,
            gradingSystem: selectedQuiz.gradingSystem,
            questions: selectedQuiz.questions,
            answers: quizAnswers,
          }),
        });
        const parsed = await safeParseJson<any>(res);
        if (!parsed.ok) {
          throw new Error(parsed.error || 'Could not submit answers.');
        }
      }

      setQuizIdemKey(`quiz_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
      setQuizAnswers({});
      setStudentFile(null);
      setStudentPages([]);
      setStudentRawBase64(null);
      setStudentNotes('');
      if (studentFileInputRef.current) studentFileInputRef.current.value = '';
      onSetNotice(
        `Submitted "${selectedQuiz.title}"! Our auto-correction engine has checked your answers against Mr. Haitham’s Model Answer Key.`
      );
      onSelectQuiz(null);
      await onRefresh();
    } catch (err: any) {
      onSetNotice(err?.message || 'Submission failed. Please try again.');
    } finally {
      setQuizSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {quizNotice && (
        <div
          className={`px-4 py-3 rounded-xl text-xs sm:text-sm font-medium border flex items-center justify-between gap-2 ${
            /fail|error|could not|please/i.test(quizNotice)
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <span>{quizNotice}</span>
          <button type="button" onClick={() => onSetNotice(null)} className="text-xs underline shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {/* Teacher 2-Option Quiz & Essay Creator */}
      {isTeacher && (
        <form
          onSubmit={handlePublishAssessment}
          className="bg-white rounded-2xl border border-[#DCE5F0] p-5 space-y-4 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-bold text-[#13294B] math-serif">
                Create Quiz or Essay Homework
              </h3>
              <p className="text-xs text-slate-500">
                Choose MCQ (Excel import or MCQ PDF) or Essay / Written Questions (PDF homework + OCR key).
              </p>
            </div>
            <div className="inline-flex bg-[#EEF4FA] p-1 rounded-xl border border-[#DCE5F0] gap-1">
              <button
                type="button"
                onClick={() => setCreatorOption('mcq')}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition inline-flex items-center gap-1.5 ${
                  creatorOption === 'mcq'
                    ? 'bg-[#163252] text-white shadow-xs'
                    : 'text-[#163252] hover:bg-white'
                }`}
              >
                <HelpCircle className="w-3.5 h-3.5" />
                1. MCQ Questions (Excel / PDF)
              </button>
              <button
                type="button"
                onClick={() => setCreatorOption('essay')}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition inline-flex items-center gap-1.5 ${
                  creatorOption === 'essay'
                    ? 'bg-[#163252] text-white shadow-xs'
                    : 'text-[#163252] hover:bg-white'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                2. Essay Questions (PDF Homework)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                creatorOption === 'mcq'
                  ? 'Quiz Title (e.g., Algebra MCQ Quiz 1) *'
                  : 'Essay Title (e.g., Circle Theorems Proof Sheet) *'
              }
              className="md:col-span-2 px-3 py-2 rounded-xl border border-[#DCE5F0] text-xs outline-none focus:border-[#163252]"
              required
            />
            <input
              type="datetime-local"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              aria-label="Due Date"
              className="px-3 py-2 rounded-xl border border-[#DCE5F0] text-xs outline-none focus:border-[#163252]"
            />
            <select
              value={gradingSystem}
              onChange={(e) => setGradingSystem(e.target.value as GradingSystem)}
              className="px-3 py-2 rounded-xl border border-[#DCE5F0] text-xs bg-white outline-none focus:border-[#163252]"
            >
              <option value="edexcel">Grading: Edexcel</option>
              <option value="ib">Grading: IB Criteria (1-7)</option>
              <option value="marks">Grading: Raw Marks</option>
            </select>
          </div>

          {creatorOption === 'mcq' ? (
            <div className="space-y-4">
              {/* Excel Sheet Builder & Upload Box */}
              <div className="rounded-xl border border-[#c5d6e8] bg-[#f4f8fc] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                    <div>
                      <p className="text-xs font-bold text-[#13294B]">
                        Build &amp; Upload MCQ Excel Sheet Directly
                      </p>
                      <p className="text-[11px] text-slate-600">
                        Download the pre-formatted Excel sheet, fill your MCQs + Correct Answer (A/B/C/D or option text), and upload it back.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadMcqTemplate}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-bold transition"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Excel Template (.xlsx)
                    </button>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#163252] hover:bg-[#0f243d] text-white text-xs font-bold cursor-pointer transition">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload MCQ Excel</span>
                      <input
                        ref={excelInputRef}
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        onChange={handleUploadMcqExcel}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                {excelImportMsg && (
                  <div className="text-xs font-semibold px-3 py-2 rounded-lg bg-white border border-emerald-200 text-emerald-800">
                    {excelImportMsg}
                  </div>
                )}

                {/* Quick Manual Single MCQ Adder */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-[#DCE5F0]">
                  <input
                    type="text"
                    value={manualQPrompt}
                    onChange={(e) => setManualQPrompt(e.target.value)}
                    placeholder="Or add MCQ question manually..."
                    className="sm:col-span-12 px-3 py-1.5 rounded-lg border border-[#DCE5F0] bg-white text-xs"
                  />
                  <input
                    type="text"
                    value={optA}
                    onChange={(e) => setOptA(e.target.value)}
                    placeholder="Option A"
                    className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-[#DCE5F0] bg-white text-xs"
                  />
                  <input
                    type="text"
                    value={optB}
                    onChange={(e) => setOptB(e.target.value)}
                    placeholder="Option B"
                    className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-[#DCE5F0] bg-white text-xs"
                  />
                  <input
                    type="text"
                    value={optC}
                    onChange={(e) => setOptC(e.target.value)}
                    placeholder="Option C"
                    className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-[#DCE5F0] bg-white text-xs"
                  />
                  <input
                    type="text"
                    value={optD}
                    onChange={(e) => setOptD(e.target.value)}
                    placeholder="Option D"
                    className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-[#DCE5F0] bg-white text-xs"
                  />
                  <div className="sm:col-span-2 flex items-center gap-1">
                    <select
                      value={correctLetter}
                      onChange={(e) => setCorrectLetter(e.target.value as any)}
                      title="Correct Option"
                      className="px-2 py-1.5 rounded-lg border border-[#DCE5F0] bg-white text-xs font-bold"
                    >
                      <option value="A">Ans: A</option>
                      <option value="B">Ans: B</option>
                      <option value="C">Ans: C</option>
                      <option value="D">Ans: D</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={manualQMarks}
                      onChange={(e) => setManualQMarks(Number(e.target.value))}
                      title="Marks"
                      className="w-12 px-1.5 py-1.5 rounded-lg border border-[#DCE5F0] bg-white text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddManualMcq}
                      className="px-2.5 py-1.5 rounded-lg bg-[#163252] text-white text-xs font-bold shrink-0"
                      title="Add MCQ"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {mcqQuestions.length > 0 && (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pt-2">
                    {mcqQuestions.map((q, idx) => (
                      <div
                        key={q.id}
                        className="flex items-center justify-between gap-2 bg-white border border-[#DCE5F0] rounded-lg px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-[#13294B]">
                            Q{idx + 1}. <MathText text={q.prompt} />
                          </span>
                          <span className="text-slate-500 ml-2">
                            ({(q.options || []).join(' | ')}) &middot;{' '}
                            <strong className="text-emerald-700">Key: {q.correctAnswer}</strong> &middot; {q.marks}m
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setMcqQuestions((prev) => prev.filter((x) => x.id !== q.id))}
                          className="text-slate-400 hover:text-red-600 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-[#DCE5F0] p-3.5 space-y-2">
                  <FileOrLinkField
                    label="Or Attach MCQ Question PDF (Optional)"
                    url={quizFileUrl}
                    fileName={quizFileName}
                    placeholder="Paste link or upload MCQ PDF paper..."
                    onChange={(nextUrl, nextName) => {
                      setQuizFileUrl(nextUrl);
                      setQuizFileName(nextName || '');
                    }}
                    onError={(msg) => onSetNotice(msg)}
                  />
                  <input
                    type="text"
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    placeholder="Student instructions (e.g., Calculator allowed)..."
                    className="w-full px-3 py-2 rounded-lg border border-[#DCE5F0] text-xs"
                  />
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Quiz Model Answer Key (Teacher Only · Auto-Correction)</span>
                  </div>
                  <FileOrLinkField
                    label="Model Answer PDF (Hidden from Students)"
                    url={quizModelAnswerUrl}
                    fileName={quizModelAnswerFileName}
                    isModelAnswer
                    placeholder="Upload MCQ answer key PDF..."
                    onChange={(nextUrl, nextName) => {
                      setQuizModelAnswerUrl(nextUrl);
                      setQuizModelAnswerFileName(nextName || '');
                    }}
                    onError={(msg) => onSetNotice(msg)}
                  />
                  <textarea
                    rows={2}
                    value={quizModelAnswer}
                    onChange={(e) => setQuizModelAnswer(e.target.value)}
                    placeholder="MCQ Answer Key (e.g., Q1: A, Q2: C, Q3: B... auto-filled from Excel or write for PDF matching)"
                    className="w-full px-3 py-1.5 rounded-lg border border-amber-200 bg-white text-xs"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[#DCE5F0] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#13294B]">
                    Essay / Written Questions &amp; PDF Upload
                  </span>
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-slate-500 font-semibold">Total Marks:</span>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={essayMarks}
                      onChange={(e) => setEssayMarks(Number(e.target.value))}
                      className="w-16 px-2 py-1 rounded-lg border border-[#DCE5F0] text-xs font-bold"
                    />
                  </div>
                </div>
                <FileOrLinkField
                  label="Upload Essay / Homework PDF (Students Receive Directly)"
                  url={quizFileUrl}
                  fileName={quizFileName}
                  placeholder="Paste PDF link or upload Essay worksheet PDF..."
                  onChange={(nextUrl, nextName) => {
                    setQuizFileUrl(nextUrl);
                    setQuizFileName(nextName || '');
                  }}
                  onError={(msg) => onSetNotice(msg)}
                />
                <textarea
                  rows={3}
                  value={essayPrompt}
                  onChange={(e) => setEssayPrompt(e.target.value)}
                  placeholder="Written essay prompt or questions (or leave summary instructions for the uploaded PDF above)..."
                  className="w-full px-3 py-2 rounded-lg border border-[#DCE5F0] text-xs"
                />
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Model Answer &amp; Mark Scheme (OCR Auto-Correction Key)</span>
                </div>
                <FileOrLinkField
                  label="Upload Model Answer PDF (Teacher Only)"
                  url={quizModelAnswerUrl}
                  fileName={quizModelAnswerFileName}
                  isModelAnswer
                  placeholder="Upload Essay / Quiz worked mark scheme PDF..."
                  onChange={(nextUrl, nextName) => {
                    setQuizModelAnswerUrl(nextUrl);
                    setQuizModelAnswerFileName(nextName || '');
                  }}
                  onError={(msg) => onSetNotice(msg)}
                />
                <textarea
                  rows={3}
                  value={quizModelAnswer}
                  onChange={(e) => setQuizModelAnswer(e.target.value)}
                  placeholder="Expected steps, marking rubric, or final solutions (our AI OCR agent grades student PDFs/photos against this)..."
                  className="w-full px-3 py-2 rounded-lg border border-amber-200 bg-white text-xs"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <span className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#163252]" />
              Students are notified immediately and answers auto-correct against your Model Answer Key (MCQ match or OCR agent).
            </span>
            <button
              type="submit"
              disabled={publishing}
              className="px-5 py-2.5 rounded-xl bg-[#163252] hover:bg-[#0f243d] disabled:opacity-50 text-white text-xs font-bold transition shadow-sm"
            >
              {publishing
                ? 'Publishing...'
                : creatorOption === 'mcq'
                ? `+ Publish MCQ Quiz (${mcqQuestions.length > 0 ? `${mcqQuestions.length} Qs` : 'PDF'}) →`
                : '+ Publish Essay Homework →'}
            </button>
          </div>
        </form>
      )}

      {/* Selected Quiz / Essay Student Runner & PDF/Photo Uploader */}
      {selectedQuiz && !isParent ? (
        <form
          onSubmit={handleStudentSubmitQuiz}
          className="bg-white rounded-2xl border border-[#DCE5F0] p-6 space-y-5 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between border-b border-gray-100 pb-3 gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {selectedQuiz.quizFormat === 'mcq_excel'
                    ? 'MCQ Quiz (Auto-Check)'
                    : selectedQuiz.quizFormat === 'mcq_pdf'
                    ? 'MCQ PDF Quiz'
                    : selectedQuiz.kind === 'essay'
                    ? 'Essay / PDF Homework'
                    : 'Quiz'}{' '}
                  · {selectedQuiz.gradingSystem.toUpperCase()}
                </span>
                {selectedQuiz.dueDate && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                    Due {new Date(selectedQuiz.dueDate).toLocaleString('en-GB')}
                  </span>
                )}
              </div>
              <h3 className="text-base font-bold text-gray-900 mt-1">{selectedQuiz.title}</h3>
              <p className="text-xs text-gray-500 mt-0.5">{selectedQuiz.instructions}</p>
              {selectedQuiz.quizFileUrl && (
                <a
                  href={
                    selectedQuiz.quizFileUrl.startsWith('/api/')
                      ? apiUrl(selectedQuiz.quizFileUrl)
                      : selectedQuiz.quizFileUrl
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 mt-2 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold transition"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Download / Open {selectedQuiz.quizFileName || 'Question PDF'} &rarr;
                </a>
              )}
            </div>
            <div className="flex items-center gap-2">
              {onBackToClasswork && (
                <button
                  type="button"
                  onClick={onBackToClasswork}
                  className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-[#f7f9fc] shrink-0 font-semibold text-[#163252]"
                >
                  &larr; Back to Classwork
                </button>
              )}
              <button
                type="button"
                onClick={() => onSelectQuiz(null)}
                className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-[#f7f9fc] shrink-0"
              >
                Back to Quizzes List
              </button>
            </div>
          </div>

          {Array.isArray(selectedQuiz.questions) &&
            selectedQuiz.questions.map((q, idx) => (
              <div key={q.id} className="p-4 rounded-xl bg-[#f7f9fc] border border-gray-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-gray-900">
                    Q{idx + 1}. <MathText text={q.prompt} />
                  </p>
                  <span className="text-xs font-bold text-gray-500">{q.marks} Marks</span>
                </div>
                {q.type === 'mcq' && Array.isArray(q.options) ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {q.options.map((opt, optIdx) => {
                      const letter = ['A', 'B', 'C', 'D', 'E'][optIdx] || '';
                      return (
                        <label
                          key={`${q.id}_${optIdx}`}
                          className={`flex items-center gap-2 p-2.5 rounded-lg border text-xs cursor-pointer transition ${
                            quizAnswers[q.id] === opt
                              ? 'border-[#163252] bg-[#eef4fa] text-[#163252] font-semibold ring-1 ring-[#163252]'
                              : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-100'
                          }`}
                        >
                          <input
                            type="radio"
                            name={`quiz_${q.id}`}
                            checked={quizAnswers[q.id] === opt}
                            onChange={() => setQuizAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                          />
                          {letter && (
                            <span className="w-5 h-5 rounded bg-slate-100 text-[#163252] font-bold flex items-center justify-center text-[10px]">
                              {letter}
                            </span>
                          )}
                          <span>{opt}</span>
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <textarea
                    rows={selectedQuiz.kind === 'essay' ? 4 : 3}
                    value={quizAnswers[q.id] || ''}
                    onChange={(e) => setQuizAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                    placeholder="Type your solution here (or upload your handwritten PDF / photos below)..."
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm"
                  />
                )}
              </div>
            ))}

          {/* PDF / Handwritten Photo Upload (for Essay PDF Homework OR MCQ PDF Matching) */}
          {(selectedQuiz.quizFileUrl ||
            selectedQuiz.kind === 'essay' ||
            selectedQuiz.questions.length === 0) && (
            <div className="rounded-xl border-2 border-dashed border-[#b8cde0] bg-[#f8fafd] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[#13294B]">
                    {selectedQuiz.quizFormat === 'mcq_pdf'
                      ? 'Upload Answered MCQ Sheet (PDF / Photos) — Auto-Matched Against Key'
                      : 'Upload Completed PDF or Handwritten Photos — Auto-Corrected by OCR Agent'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {selectedQuiz.quizFormat === 'mcq_pdf'
                      ? 'Upload your marked MCQ PDF/photo or type your answer list below (e.g. Q1: A, Q2: C...).'
                      : 'Upload your solved worksheet PDF/photos or type your essay working below.'}
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-[#eef4fa] border border-[#163252]/30 text-[#163252] text-xs font-bold cursor-pointer transition">
                  {preparingStudentFile ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : studentFile ? (
                    <FileCheck2 className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <FileUp className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {preparingStudentFile
                      ? 'Preparing pages...'
                      : studentFile
                      ? `${studentFile.name} (${studentPages.length || 1} pg)`
                      : 'Choose PDF / Photos'}
                  </span>
                  <input
                    ref={studentFileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,image/*"
                    onChange={handleStudentPickPdfOrPhotos}
                    className="hidden"
                  />
                </label>
              </div>
              <textarea
                rows={3}
                value={studentNotes}
                onChange={(e) => setStudentNotes(e.target.value)}
                placeholder={
                  selectedQuiz.quizFormat === 'mcq_pdf'
                    ? 'Optional typed MCQ answers (e.g., Q1: B, Q2: A, Q3: D)...'
                    : 'Optional typed answers or notes alongside your uploaded PDF/photos...'
                }
                className="w-full px-3 py-2 rounded-lg border border-[#DCE5F0] bg-white text-xs"
              />
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={quizSubmitting || preparingStudentFile}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#163252] hover:bg-[#214266] text-white text-xs font-bold transition shadow-sm disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" />
              {quizSubmitting
                ? 'Submitting & Auto-Correcting...'
                : 'Submit & Auto-Correct'}
            </button>
          </div>
        </form>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {availableQuizzes.map((quiz) => (
            <div
              key={quiz.id}
              className={`bg-white rounded-xl border p-5 flex flex-col justify-between gap-3 transition ${
                highlightedQuizId === quiz.id
                  ? 'border-[#1B365D] ring-2 ring-[#1B365D]/30 bg-[#eef4fa]/40'
                  : 'border-[#DCE5F0]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                      {quiz.quizFormat === 'mcq_excel'
                        ? 'MCQ (Excel)'
                        : quiz.quizFormat === 'mcq_pdf'
                        ? 'MCQ (PDF)'
                        : quiz.kind === 'essay'
                        ? 'Essay / PDF'
                        : quiz.kind}
                    </span>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-gray-100 text-gray-700">
                      {quiz.gradingSystem}
                    </span>
                    {quiz.dueDate && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                        Due {new Date(quiz.dueDate).toLocaleDateString('en-GB')}
                      </span>
                    )}
                  </div>
                  {isTeacher && quiz.courseId && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteQuiz(quiz)}
                      className="text-slate-400 hover:text-red-600 p-1"
                      title="Delete quiz"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <h4 className="font-bold text-gray-900 text-sm">{quiz.title}</h4>
                <p className="text-xs text-gray-500 mt-1">{quiz.instructions}</p>
                <p className="text-[11px] text-gray-400 mt-2">
                  {quiz.questions.length > 0 ? `${quiz.questions.length} question(s)` : 'PDF Assessment'} ·{' '}
                  {quiz.maxMarks ||
                    quiz.questions.reduce((s, q) => s + q.marks, 0) ||
                    10}{' '}
                  marks
                </p>
                {quiz.quizFileUrl && (
                  <a
                    href={quiz.quizFileUrl.startsWith('/api/') ? apiUrl(quiz.quizFileUrl) : quiz.quizFileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 mt-2 text-xs font-bold text-indigo-700 hover:underline"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    {quiz.quizFileName || 'Open Quiz / Essay PDF'} &rarr;
                  </a>
                )}
              </div>
              {!isParent && !isTeacher && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectQuiz(quiz);
                    setQuizAnswers({});
                    onSetNotice(null);
                  }}
                  className="w-full py-2 rounded-xl bg-[#163252] hover:bg-[#214266] text-white text-xs font-bold transition"
                >
                  {quiz.kind === 'essay' || quiz.quizFileUrl
                    ? 'Open & Upload Answer →'
                    : 'Start MCQ Quiz →'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
