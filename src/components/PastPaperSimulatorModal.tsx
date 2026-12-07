import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileCheck2,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import type { PastPaperRecord } from '../types';
import { apiUrl } from '../utils/apiBase';

interface PastPaperSimulatorModalProps {
  paper: PastPaperRecord;
  onClose: () => void;
}

const DURATION_PRESETS_MIN = [45, 60, 90, 120];

function resolvePaperHref(raw?: string): string {
  if (!raw) return '';
  return raw.startsWith('/api/') ? apiUrl(raw) : raw;
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export const PastPaperSimulatorModal: React.FC<PastPaperSimulatorModalProps> = ({
  paper,
  onClose,
}) => {
  const [durationMin, setDurationMin] = useState(90);
  const [secondsLeft, setSecondsLeft] = useState(90 * 60);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [showMarkScheme, setShowMarkScheme] = useState(false);
  const [scratchNotes, setScratchNotes] = useState('');
  const [completedQs, setCompletedQs] = useState<Record<number, boolean>>({});

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          setFinished(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const selectPreset = (mins: number) => {
    setDurationMin(mins);
    setSecondsLeft(mins * 60);
    setRunning(false);
    setFinished(false);
  };

  const handleReset = () => {
    setSecondsLeft(durationMin * 60);
    setRunning(false);
    setFinished(false);
  };

  const handleFinishExam = () => {
    setRunning(false);
    setFinished(true);
    setShowMarkScheme(true);
  };

  const paperHref = resolvePaperHref(paper.questionPaperUrl);
  const msHref = resolvePaperHref(paper.markSchemeUrl);
  const isLowTime = secondsLeft > 0 && secondsLeft <= 300;
  const checkedCount = Object.values(completedQs).filter(Boolean).length;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F233D]/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={`Timed Past Paper Simulator: ${paper.title}`}
    >
      <div className="bg-white w-full max-w-6xl h-[92vh] rounded-2xl border border-[#DCE5F0] shadow-2xl flex flex-col overflow-hidden">
        {/* Top Exam Header Bar */}
        <div className="bg-[#163252] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-sky-200">
              SMART WAY · Timed IGCSE Exam Simulator
            </div>
            <h2 className="math-serif text-base sm:text-lg font-bold leading-tight">
              {paper.title} ({paper.board}
              {paper.paperCode ? ` · ${paper.paperCode}` : ''}
              {paper.sessionYear ? ` · ${paper.sessionYear}` : ''})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl font-mono text-sm font-bold border ${
                finished
                  ? 'bg-emerald-500/20 border-emerald-300 text-emerald-100'
                  : isLowTime
                  ? 'bg-amber-400/25 border-amber-300 text-amber-100 animate-pulse'
                  : 'bg-white/10 border-white/20 text-white'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>{formatClock(secondsLeft)}</span>
            </div>

            {!finished && (
              <button
                type="button"
                onClick={() => setRunning((r) => !r)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-[#163252] text-xs font-bold hover:bg-sky-50 transition"
              >
                {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {running ? 'Pause' : secondsLeft < durationMin * 60 ? 'Resume' : 'Start Timer'}
              </button>
            )}

            <button
              type="button"
              onClick={handleReset}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white"
              title="Reset Timer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleFinishExam}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold transition"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              Finish &amp; Check Mark Scheme
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Exam Simulator"
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Preset Duration Strip */}
        <div className="bg-[#FAF9F5] border-b border-[#DCE5F0] px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-slate-600 mr-1">Exam Duration:</span>
            {DURATION_PRESETS_MIN.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => selectPreset(m)}
                className={`px-2.5 py-1 rounded-lg font-semibold border transition ${
                  durationMin === m
                    ? 'bg-[#163252] text-white border-[#163252]'
                    : 'bg-white text-slate-700 border-[#DCE5F0] hover:bg-slate-50'
                }`}
              >
                {m} min
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3 text-slate-600">
            <span>
              Questions Checked: <strong className="text-[#163252]">{checkedCount} / 12</strong>
            </span>
            {paperHref && (
              <a
                href={paperHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-[#163252] hover:underline"
              >
                Open PDF in New Tab <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>

        {/* Main Split Workspace */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-3">
          {/* Question Paper / Mark Scheme Pane */}
          <div className="lg:col-span-2 border-b lg:border-b-0 lg:border-r border-[#DCE5F0] bg-slate-100 flex flex-col min-h-[280px]">
            {showMarkScheme && msHref ? (
              <iframe
                title={`${paper.title} Mark Scheme`}
                src={msHref}
                className="w-full flex-1 bg-white"
              />
            ) : paperHref ? (
              <iframe
                title={paper.title}
                src={paperHref}
                className="w-full flex-1 bg-white"
              />
            ) : (
              <div className="flex-1 flex items-center justify-center p-6 text-center text-sm text-slate-500">
                No PDF attached to this paper yet. Use your printed copy alongside the timer and checklist.
              </div>
            )}
          </div>

          {/* Right Exam Checklist & Mark Scheme Controls */}
          <div className="p-4 flex flex-col gap-4 overflow-y-auto bg-white">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#163252]">
                  Question Progress Checklist
                </h3>
                {finished && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Session Ended
                  </span>
                )}
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {Array.from({ length: 12 }, (_, idx) => idx + 1).map((num) => {
                  const done = Boolean(completedQs[num]);
                  return (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setCompletedQs((prev) => ({ ...prev, [num]: !prev[num] }))}
                      className={`py-1.5 rounded-lg text-xs font-bold border transition ${
                        done
                          ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                          : 'bg-[#FAF9F5] border-[#DCE5F0] text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      Q{num} {done ? '✓' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5 flex-1 flex flex-col">
              <label className="text-xs font-bold uppercase tracking-wider text-[#163252]">
                Rough Working / Self-Check Notes
              </label>
              <textarea
                value={scratchNotes}
                onChange={(e) => setScratchNotes(e.target.value)}
                placeholder="Write final answers, formula reminders, or questions to double-check..."
                className="w-full flex-1 min-h-[140px] rounded-xl border border-[#DCE5F0] bg-[#FAF9F5] p-3 text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#163252]/30"
              />
            </div>

            <div className="space-y-2 border-t border-[#DCE5F0] pt-3">
              {paper.markSchemeText && (
                <div className="text-xs bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 text-emerald-950">
                  <strong className="block mb-1">Mark Scheme Notes:</strong>
                  <p className="whitespace-pre-wrap">{showMarkScheme ? paper.markSchemeText : 'Click Finish & Check Mark Scheme to reveal.'}</p>
                </div>
              )}

              {msHref && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setShowMarkScheme((s) => !s)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#DCE5F0] bg-[#EEF4FA] hover:bg-[#dfe9f5] text-[#163252] text-xs font-bold transition"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {showMarkScheme ? 'View Question Paper' : 'Switch to Mark Scheme'}
                  </button>
                  <a
                    href={msHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-bold hover:bg-emerald-100"
                  >
                    Open MS <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
