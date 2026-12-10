import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Lock,
  Send,
  X,
} from 'lucide-react';
import { apiUrl } from '../../utils/apiBase';
import { useDialogFocus } from '../landing/useDialogFocus';
import { VirtualCalculator, VirtualMeasureCanvas } from './VirtualMathTools';
import type { VirtualToolKind } from '../../data/diagnosticExams';

interface SafeDiagnosticQuestion {
  id: string;
  numberLabel: string;
  topic: string;
  prompt: string;
  unit?: string;
  placeholder?: string;
  options?: string[];
  virtualTool?: {
    kind: VirtualToolKind;
    targetValue: number;
    caption: string;
  };
  marks: number;
}

interface InvitePayload {
  token: string;
  studentName: string;
  trackId: string;
  title: string;
  shortLabel: string;
  paperSource: string;
  calculatorAllowed: boolean;
  questions: SafeDiagnosticQuestion[];
}

interface DiagnosticRunnerModalProps {
  token: string | null;
  onClose: () => void;
}

export function DiagnosticRunnerModal({ token, onClose }: DiagnosticRunnerModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invite, setInvite] = useState<InvitePayload | null>(null);
  const [studentName, setStudentName] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [showCalc, setShowCalc] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);

  const dialogRef = useDialogFocus(Boolean(token), onClose);

  useEffect(() => {
    if (!token) {
      setInvite(null);
      setError(null);
      setSubmittedMsg(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setSubmittedMsg(null);
    setAnswers({});
    setShowCalc(false);

    fetch(apiUrl(`/api/diagnostics/invite/${encodeURIComponent(token)}`))
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.success || !data?.invite) {
          throw new Error(
            data?.error || 'This diagnostic link is invalid or has already been submitted.'
          );
        }
        if (!cancelled) {
          setInvite(data.invite);
          setStudentName(data.invite.studentName || '');
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setError(err?.message || 'Unable to load diagnostic.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  if (!token) return null;

  const answeredCount = invite
    ? invite.questions.filter((q) => String(answers[q.id] || '').trim().length > 0).length
    : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invite || submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch(
        apiUrl(`/api/diagnostics/invite/${encodeURIComponent(invite.token)}/submit`),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            studentName: studentName.trim() || invite.studentName,
            answers,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Submission failed. Please try again.');
      }
      setSubmittedMsg(
        data.message ||
          'Thank you! Your diagnostic answers have been submitted securely to Mr. Haitham.'
      );
    } catch (err: any) {
      setError(err?.message || 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-in fade-in duration-150"
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Private Placement Diagnostic"
    >
      <div className="w-full max-w-4xl bg-[#F7F6F2] border-2 border-[#C5D6E8] rounded-3xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="bg-[#163252] text-white px-5 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-[#7DD3FC]">
              <Lock size={11} /> Private Placement Diagnostic · Final Answers Only
            </span>
            <h2 className="text-lg sm:text-xl font-bold math-serif">
              {invite ? invite.title : 'Placement Diagnostic'}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {invite?.calculatorAllowed && !submittedMsg && (
              <button
                type="button"
                onClick={() => setShowCalc((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                  showCalc
                    ? 'bg-[#7DD3FC] text-[#13294B]'
                    : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
              >
                <Calculator size={14} /> {showCalc ? 'Hide Calculator' : 'Calculator'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close diagnostic"
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-5 relative">
          {loading && (
            <div className="py-12 text-center text-sm font-semibold text-[#355070]">
              Loading your private diagnostic session...
            </div>
          )}

          {!loading && error && !invite && (
            <div className="bg-white border border-rose-200 rounded-2xl p-6 text-center space-y-3">
              <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
              <h3 className="text-base font-bold text-[#13294B]">Diagnostic Unavailable</h3>
              <p className="text-xs sm:text-sm text-[#355070] max-w-md mx-auto">{error}</p>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-full bg-[#163252] text-white text-xs font-bold cursor-pointer"
              >
                Return to Welcome Page
              </button>
            </div>
          )}

          {submittedMsg && (
            <div className="bg-white border border-emerald-200 rounded-2xl p-8 text-center space-y-3">
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
              <h3 className="text-xl font-bold text-[#13294B] math-serif">
                Diagnostic Submitted
              </h3>
              <p className="text-sm text-[#355070] max-w-md mx-auto leading-relaxed">
                {submittedMsg}
              </p>
              <p className="text-xs text-slate-500">
                Mr. Haitham will review your level placement and contact you directly.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-2 px-6 py-2.5 rounded-full bg-[#163252] text-white text-xs font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          )}

          {!loading && invite && !submittedMsg && (
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Floating Calculator Drawer */}
              {showCalc && invite.calculatorAllowed && (
                <div className="sticky top-0 z-20 flex justify-end">
                  <VirtualCalculator onClose={() => setShowCalc(false)} />
                </div>
              )}

              {/* Student Info & Instructions */}
              <div className="bg-white border border-[#DCE5F0] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 flex-1">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#355070]">
                    Student Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="Enter your name"
                    className="w-full sm:max-w-xs px-3.5 py-2 rounded-xl border border-[#C5D6E8] text-sm font-semibold text-[#13294B] focus:outline-none focus:ring-2 focus:ring-[#163252]"
                  />
                </div>
                <div className="text-xs text-[#355070] space-y-1">
                  <p className="font-semibold text-[#13294B]">
                    <ClipboardCheck size={14} className="inline mr-1 text-[#2563EB]" />
                    Enter final answers only — no working needed.
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {invite.calculatorAllowed
                      ? 'Virtual scientific calculator is enabled in the top bar.'
                      : 'Non-calculator paper — solve without a calculator.'}{' '}
                    ({answeredCount}/{invite.questions.length} answered)
                  </p>
                </div>
              </div>

              {error && (
                <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold px-4 py-2.5 rounded-xl">
                  {error}
                </div>
              )}

              {/* Questions */}
              <div className="space-y-4">
                {invite.questions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="bg-white border border-[#DCE5F0] rounded-2xl p-4 sm:p-5 space-y-3 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#EEF4FA] text-[#163252] border border-[#C5D6E8]">
                          Q{idx + 1} · {q.topic}
                        </span>
                        <p className="text-sm sm:text-base font-semibold text-[#13294B] leading-snug pt-1">
                          {q.prompt}
                        </p>
                      </div>
                      <span className="text-[11px] font-bold text-slate-400 shrink-0">
                        [{q.marks} {q.marks === 1 ? 'mark' : 'marks'}]
                      </span>
                    </div>

                    {q.virtualTool && (
                      <VirtualMeasureCanvas
                        kind={q.virtualTool.kind}
                        targetValue={q.virtualTool.targetValue}
                        caption={q.virtualTool.caption}
                      />
                    )}

                    {q.options && q.options.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        {q.options.map((opt) => {
                          const selected = answers[q.id] === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                              className={`text-left px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold transition cursor-pointer ${
                                selected
                                  ? 'bg-[#163252] text-white border-[#163252]'
                                  : 'bg-[#F8FAFC] text-[#13294B] border-[#DCE5F0] hover:border-[#163252]'
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 max-w-sm pt-1">
                        <input
                          type="text"
                          value={answers[q.id] || ''}
                          onChange={(e) =>
                            setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                          }
                          placeholder={q.placeholder || 'Final answer only'}
                          className="flex-1 px-3.5 py-2 rounded-xl border border-[#C5D6E8] bg-[#F8FAFC] text-sm font-semibold text-[#13294B] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#163252]"
                        />
                        {q.unit && (
                          <span className="text-xs font-bold text-[#355070] shrink-0">
                            {q.unit}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#163252] hover:bg-[#214266] disabled:opacity-60 text-white text-sm font-bold shadow-md transition cursor-pointer"
                >
                  <Send size={15} />
                  {submitting ? 'Submitting...' : 'Submit Final Answers to Mr. Haitham'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
