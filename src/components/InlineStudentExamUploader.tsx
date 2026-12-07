import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FileCheck2,
  FileUp,
  Loader2,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useAuth } from '../educato/AuthContext';
import { apiUrl, safeParseJson } from '../utils/apiBase';
import { portalAuthHeaders } from '../utils/portalAuth';
import type { RenderedPageImage } from '../utils/pdfPageRenderer';

export interface InlineExamSubmissionSummary {
  id?: string | null;
  status?: 'pending' | 'graded';
  draftStatus?: 'idle' | 'queued' | 'generating' | 'ready' | 'error' | 'failed' | null;
  fileName?: string | null;
  pageCount?: number | null;
  submittedAt?: string | null;
  earnedMarks?: number | null;
  maxMarks?: number | null;
  percentage?: number | null;
  teacherNote?: string | null;
}

interface InlineStudentExamUploaderProps {
  examId: string;
  examTitle: string;
  courseId: string;
  courseTitle?: string;
  maxMarks?: number;
  dueDate?: string | null;
  existingSubmission?: InlineExamSubmissionSummary | null;
  compact?: boolean;
  onSubmitted?: () => Promise<void> | void;
  onViewGradedReport?: (submissionId?: string | null) => void;
}

function readFileAsBase64Payload(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({
        base64,
        mimeType: file.type || 'application/octet-stream',
      });
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

export const InlineStudentExamUploader: React.FC<InlineStudentExamUploaderProps> = ({
  examId,
  examTitle,
  courseId,
  courseTitle,
  maxMarks = 50,
  dueDate,
  existingSubmission,
  compact = false,
  onSubmitted,
  onViewGradedReport,
}) => {
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const idemRef = useRef<string>(`mexam_${examId}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pageImages, setPageImages] = useState<RenderedPageImage[]>([]);
  const [rawBase64, setRawBase64] = useState<string | null>(null);
  const [rawMimeType, setRawMimeType] = useState<string | null>(null);
  const [totalPdfPages, setTotalPdfPages] = useState<number>(0);
  const [a3SpreadCount, setA3SpreadCount] = useState<number>(0);
  const [notes, setNotes] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showResubmitForm, setShowResubmitForm] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  if (!user || user.role === 'parent') {
    return null;
  }

  const handleSelectFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setStatusBanner(null);
    setPreparing(true);
    try {
      const first = files[0];
      const isPdf = first.type === 'application/pdf' || first.name.toLowerCase().endsWith('.pdf');
      if (isPdf) {
        setSelectedFile(first);
        const { renderPdfPagesToImages } = await import('../utils/pdfPageRenderer');
        const rendered = await renderPdfPagesToImages(first, {
          maxPages: 25,
          quality: 0.86,
          a3SplitMode: 'auto',
        });
        setPageImages(rendered.pageImages);
        setTotalPdfPages(rendered.totalPages);
        setA3SpreadCount(rendered.a3SpreadCount || 0);
        setRawBase64(null);
        setRawMimeType('application/pdf');
      } else {
        // Multi-photo upload (up to 15 photos of handwritten exam pages)
        const limited = files.slice(0, 15);
        const converted: RenderedPageImage[] = [];
        for (let i = 0; i < limited.length; i++) {
          const { base64, mimeType } = await readFileAsBase64Payload(limited[i]);
          converted.push({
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
        setSelectedFile(limited[0]);
        setPageImages(converted);
        setTotalPdfPages(converted.length);
        setA3SpreadCount(0);
        if (converted.length === 1) {
          const comma = converted[0].dataUrl.indexOf(',');
          setRawBase64(comma >= 0 ? converted[0].dataUrl.slice(comma + 1) : null);
          setRawMimeType(converted[0].mimeType);
        } else {
          setRawBase64(null);
          setRawMimeType('image/jpeg');
        }
      }
    } catch (err: any) {
      setStatusBanner({
        type: 'err',
        text: err?.message || 'Could not process the selected PDF or photos. Please try again.',
      });
      setSelectedFile(null);
      setPageImages([]);
    } finally {
      setPreparing(false);
    }
  };

  const handleTurnIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || preparing) return;
    if (pageImages.length === 0 && !rawBase64 && !notes.trim()) {
      setStatusBanner({
        type: 'err',
        text: 'Please attach your answered exam PDF or photos first.',
      });
      return;
    }

    setSubmitting(true);
    setStatusBanner(null);
    try {
      const res = await fetch(apiUrl('/api/submissions'), {
        method: 'POST',
        headers: {
          ...portalAuthHeaders(),
          'Idempotency-Key': idemRef.current,
        },
        body: JSON.stringify({
          studentId: user.id,
          studentUsername: user.username,
          studentName: user.fullName || user.username,
          courseId,
          courseTitle: courseTitle || courseId,
          assignmentId: examId,
          monthlyExamId: examId,
          assignment: examTitle,
          assignmentKind: 'monthly_exam',
          dueDate: dueDate || null,
          gradingSystem: 'edexcel',
          submissionText: notes.trim(),
          fileName: selectedFile?.name || 'Monthly_Exam_Answers.pdf',
          fileBase64: pageImages.length > 0 ? null : rawBase64,
          fileMimeType: rawMimeType || 'application/pdf',
          totalPdfPages: totalPdfPages || pageImages.length,
          a3SpreadCount,
          pageImages: pageImages.map((p) => ({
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
        throw new Error(parsed.error || 'Upload failed. Please try again.');
      }
      idemRef.current = `mexam_${examId}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setSelectedFile(null);
      setPageImages([]);
      setRawBase64(null);
      setNotes('');
      setShowResubmitForm(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setStatusBanner({
        type: 'ok',
        text: 'Turned in! Our AI OCR agent is auto-correcting your exam against Mr. Haitham’s Model Answer Key.',
      });
      if (onSubmitted) {
        await onSubmitted();
      }
    } catch (err: any) {
      setStatusBanner({
        type: 'err',
        text: err?.message || 'Could not submit Monthly Exam answers.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const isGraded = existingSubmission?.status === 'graded';
  const hasTurnedIn = Boolean(existingSubmission && (existingSubmission.id || existingSubmission.submittedAt));

  return (
    <div
      className={`rounded-xl border ${
        isGraded
          ? 'border-emerald-200 bg-emerald-50/60'
          : hasTurnedIn
          ? 'border-[#b9cde2] bg-[#eef4fa]/80'
          : 'border-[#c5d6e8] bg-[#f7fafd]'
      } ${compact ? 'p-2.5' : 'p-3'} space-y-2 mt-2`}
    >
      {isGraded && existingSubmission && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <div className="text-xs">
              <span className="font-bold text-emerald-900">
                Returned Score: {existingSubmission.earnedMarks ?? 0} / {existingSubmission.maxMarks ?? maxMarks}
                {typeof existingSubmission.percentage === 'number' ? ` (${existingSubmission.percentage}%)` : ''}
              </span>
              {existingSubmission.teacherNote && (
                <p className="text-[11px] text-emerald-800 mt-0.5">{existingSubmission.teacherNote}</p>
              )}
            </div>
          </div>
          {onViewGradedReport && existingSubmission.id && (
            <button
              type="button"
              onClick={() => onViewGradedReport(existingSubmission.id)}
              className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold transition"
            >
              View Graded Report &rarr;
            </button>
          )}
        </div>
      )}

      {!isGraded && hasTurnedIn && existingSubmission && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[#163252] shrink-0 mt-0.5" />
            <div className="text-[11px] min-w-0">
              <div className="font-bold text-[#163252] flex items-center gap-1.5 flex-wrap">
                <span>Answers Turned In</span>
                <span className="px-1.5 py-0.5 rounded bg-white border border-[#c5d6e8] text-[10px] font-semibold text-[#163252]">
                  {existingSubmission.draftStatus === 'ready'
                    ? 'OCR Checked · Pending Teacher Return'
                    : existingSubmission.draftStatus === 'generating'
                    ? 'OCR Auto-Correcting...'
                    : 'Submitted for OCR Check'}
                </span>
              </div>
              <p className="text-slate-600 truncate">
                {existingSubmission.fileName || 'Uploaded Exam Answers'}
                {existingSubmission.pageCount ? ` · ${existingSubmission.pageCount} page(s)` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowResubmitForm((v) => !v)}
            className="text-[11px] font-bold text-[#163252] hover:underline shrink-0"
          >
            {showResubmitForm ? 'Cancel' : 'Replace File'}
          </button>
        </div>
      )}

      {statusBanner && (
        <div
          className={`text-[11px] px-2.5 py-1.5 rounded-lg border font-medium ${
            statusBanner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {statusBanner.text}
        </div>
      )}

      {(!hasTurnedIn || showResubmitForm) && !isGraded && (
        <form onSubmit={handleTurnIn} className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#163252]">
              <Clock className="w-3.5 h-3.5 text-amber-600" />
              <span>Submit Exam Answers (Auto-Corrected by OCR Agent)</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-[#eef4fa] border border-[#b9cde2] text-[#163252] text-[11px] font-bold cursor-pointer transition">
              {preparing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : selectedFile ? (
                <FileCheck2 className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              <span className="truncate max-w-[200px]">
                {preparing
                  ? 'Reading pages...'
                  : selectedFile
                  ? `${selectedFile.name} (${pageImages.length || 1} pg)`
                  : 'Choose PDF / Photos'}
              </span>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,image/*"
                onChange={handleSelectFiles}
                className="hidden"
              />
            </label>

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional note to Mr. Haitham..."
              className="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg border border-[#dce5f0] bg-white text-[11px] outline-none focus:border-[#163252]"
            />

            <button
              type="submit"
              disabled={submitting || preparing || (pageImages.length === 0 && !rawBase64 && !notes.trim())}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#163252] hover:bg-[#0f243d] disabled:opacity-50 text-white text-[11px] font-bold transition shadow-2xs"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading...
                </>
              ) : (
                <>
                  <FileUp className="w-3.5 h-3.5" /> Submit Answers &rarr;
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
