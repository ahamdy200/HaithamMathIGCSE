import { useDialogFocus } from './useDialogFocus';
import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, Compass, RotateCcw, Sparkles, X, XCircle } from 'lucide-react';
import { MathText } from '../MathText';

export type DemoTrackId = 'full' | 'foundations';

interface DemoQuestion {
  id: string;
  topic: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  showCircleDiagram?: boolean;
}

const DEMO_TRACKS: Record<
  DemoTrackId,
  {
    title: string;
    badge: string;
    subtitle: string;
    questions: DemoQuestion[];
  }
> = {
  full: {
    title: 'Full OL IGCSE Demo Test',
    badge: 'Edexcel 4MA1 / Cambridge 0580',
    subtitle: '5 representative Higher/Extended diagnostic problems with instant worked solutions.',
    questions: [
      {
        id: 'ol-1',
        topic: 'Surds & Indices',
        prompt: 'Rationalize and simplify: 12 / (√5 − 1)',
        options: ['3(√5 − 1)', '3(√5 + 1)', '6(√5 + 1)', '12√5 + 3'],
        correctIndex: 1,
        explanation:
          'Multiply numerator and denominator by (√5 + 1): 12(√5 + 1) / (5 − 1) = 12(√5 + 1) / 4 = 3(√5 + 1).',
      },
      {
        id: 'ol-2',
        topic: 'Quadratic Equations',
        prompt: 'Solve for x: 2x² − 7x + 3 = 0',
        options: ['x = −1/2 or x = −3', 'x = 3/2 or x = 1', 'x = 2 or x = 3', 'x = 1/2 or x = 3'],
        correctIndex: 3,
        explanation:
          'Factorize: (2x − 1)(x − 3) = 0, giving x = 1/2 or x = 3.',
      },
      {
        id: 'ol-3',
        topic: 'Circle Theorems',
        prompt:
          'A and B lie on a circle with centre O. C lies on the major arc AB. The smaller angle AOB is 116°. Find angle ACB.',
        showCircleDiagram: true,
        options: ['58°', '64°', '116°', '232°'],
        correctIndex: 0,
        explanation:
          'The angle at the circumference is half the angle at the center subtended by the same arc: 116° ÷ 2 = 58°.',
      },
      {
        id: 'ol-4',
        topic: 'Simultaneous Gradient',
        prompt:
          'Line L passes through (2, 7) and is perpendicular to y = (1/3)x − 4. What is the gradient of line L?',
        options: ['3', '−1/3', '−3', '1/3'],
        correctIndex: 2,
        explanation:
          'Perpendicular gradients multiply to −1: m × (1/3) = −1 ⇒ m = −3.',
      },
      {
        id: 'ol-5',
        topic: 'Trigonometry',
        prompt:
          'In a right-angled triangle, the opposite side to angle θ is 6 cm and the hypotenuse is 10 cm. What is cos θ?',
        options: ['0.6', '0.8', '0.75', '1.25'],
        correctIndex: 1,
        explanation:
          'By Pythagoras, adjacent side = √(10² − 6²) = 8 cm, so cos θ = 8/10 = 0.8.',
      },
    ],
  },
  foundations: {
    title: 'Pre-IGCSE Foundations Demo Test',
    badge: 'NEW · Year 6–9 Diagnostic',
    subtitle: '5 essential checkpoint & Year 9 algebra readiness problems before starting OL IGCSE.',
    questions: [
      {
        id: 'fd-1',
        topic: 'BIDMAS & Directed Numbers',
        prompt: 'Evaluate cleanly without a calculator: 18 − 3 × (4 − 7)',
        options: ['9', '−45', '27', '15'],
        correctIndex: 2,
        explanation:
          'Brackets first: (4 − 7) = −3. Multiply next: 3 × (−3) = −9. Finally: 18 − (−9) = 18 + 9 = 27.',
      },
      {
        id: 'fd-2',
        topic: 'Algebraic Manipulation',
        prompt: 'Expand and simplify: 4(2x − 3) − (x − 5)',
        options: ['7x − 7', '7x − 17', '9x − 7', '7x + 2'],
        correctIndex: 0,
        explanation:
          '4(2x − 3) = 8x − 12, and −(x − 5) = −x + 5. Combine like terms: 7x − 7.',
      },
      {
        id: 'fd-3',
        topic: 'Linear Equations',
        prompt: 'Solve for y: 5y + 9 = 2y + 24',
        options: ['y = 11', 'y = 3', 'y = 7', 'y = 5'],
        correctIndex: 3,
        explanation:
          'Subtract 2y and subtract 9 from both sides: 3y = 15 ⇒ y = 5.',
      },
      {
        id: 'fd-4',
        topic: 'Percentages & Ratio',
        prompt:
          'A notebook costs 240 EGP before a 15% discount. What is the discounted price?',
        options: ['225 EGP', '204 EGP', '196 EGP', '216 EGP'],
        correctIndex: 1,
        explanation:
          '10% of 240 is 24, 5% is 12 ⇒ 15% = 36 EGP. 240 − 36 = 204 EGP.',
      },
      {
        id: 'fd-5',
        topic: 'Foundational Geometry',
        prompt: 'Two interior angles of a triangle are 48° and 67°. What is the third angle?',
        options: ['75°', '55°', '65°', '115°'],
        correctIndex: 2,
        explanation:
          'Angles in a triangle sum to 180°: 180° − (48° + 67°) = 180° − 115° = 65°.',
      },
    ],
  },
};

interface GuestDemoTestModalProps {
  isOpen: boolean;
  initialTrack: DemoTrackId;
  onClose: () => void;
  onBookLiveDemo: () => void;
}

export function GuestDemoTestModal({
  isOpen,
  initialTrack,
  onClose,
  onBookLiveDemo,
}: GuestDemoTestModalProps) {
  const [trackId, setTrackId] = useState<DemoTrackId>(initialTrack);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    setTrackId(initialTrack);
    setAnswers({});
    setSubmitted(false);
  }, [initialTrack, isOpen]);

  const dialogRef = useDialogFocus(isOpen, onClose);

  const resultRef = React.useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (submitted) resultRef.current?.focus();
  }, [submitted]);

  if (!isOpen) return null;

  const track = DEMO_TRACKS[trackId];
  const answeredCount = track.questions.filter((q) => answers[q.id] !== undefined).length;
  const correctCount = track.questions.filter((q) => answers[q.id] === q.correctIndex).length;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-150"
      onClick={onClose}
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Free Guest Demo Diagnostic Test"
    >
      <div
        className="w-full max-w-3xl bg-[#F7F6F2] border-2 border-[#C5D6E8] rounded-3xl shadow-2xl overflow-hidden my-auto max-h-[90dvh] flex flex-col animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="bg-[#163252] text-white px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Compass size={16} className="text-[#7DD3FC] shrink-0" />
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#7DD3FC]">
                Interactive Diagnostic · Instant Worked Solutions
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold math-serif mt-0.5 truncate">{track.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close demo test"
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Track Switcher */}
        <div className="px-6 py-3 bg-[#EEF3F9] border-b border-[#D3DFEC] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            {(['full', 'foundations'] as DemoTrackId[]).map((id) => {
              const active = trackId === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTrackId(id);
                    setAnswers({});
                    setSubmitted(false);
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition ${
                    active
                      ? 'bg-[#163252] text-white shadow-xs'
                      : 'bg-white text-[#163252] border border-[#D3DFEC] hover:bg-[#EEF4FA]'
                  }`}
                >
                  {id === 'full' ? 'Track 1: Full OL IGCSE' : 'Track 2: Foundations (NEW)'}
                </button>
              );
            })}
          </div>
          <span className="text-xs font-medium text-[#5b7797]">{track.badge}</span>
        </div>

        {/* Questions Body */}
        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          <p className="text-xs sm:text-sm text-[#355070]">{track.subtitle}</p>

          {submitted && (
            <div className="rounded-2xl bg-white border-2 border-[#163252]/25 p-5 flex flex-wrap items-center justify-between gap-4 shadow-xs">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[#EEF4FA] text-[#163252] flex items-center justify-center shrink-0">
                  <Award size={24} />
                </div>
                <div>
                  <p ref={resultRef} tabIndex={-1} className="text-sm font-bold text-[#13294B]">
                    Diagnostic Score: {correctCount} / {track.questions.length} (
                    {Math.round((correctCount / track.questions.length) * 100)}%)
                  </p>
                  <p className="text-xs text-[#5b7797] mt-0.5">
                    {correctCount >= 4
                      ? 'Strong command! Book a 30-min session with Mr. Haitham to target top Grade 9 / A* past papers.'
                      : 'Great baseline check — Mr. Haitham can map your exact weak topics in a free live 30-min session.'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAnswers({});
                    setSubmitted(false);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-[#C5D6E8] bg-[#F7F6F2] hover:bg-[#DCE6F0] text-xs font-bold text-[#13294B] inline-flex items-center gap-1.5 transition"
                >
                  <RotateCcw size={13} /> Retry
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onBookLiveDemo();
                  }}
                  className="px-4 py-2 rounded-xl bg-[#163252] hover:bg-[#214266] text-white text-xs font-bold inline-flex items-center gap-1.5 transition shadow-sm"
                >
                  <Sparkles size={13} /> Request a Free Live Demo
                </button>
              </div>
            </div>
          )}

          {track.questions.map((q, idx) => {
            const chosen = answers[q.id];
            const isCorrect = submitted && chosen === q.correctIndex;
            return (
              <div
                key={q.id}
                className="bg-white rounded-2xl border border-[#D3DFEC] p-4 sm:p-5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#163252] bg-[#EEF4FA] px-2.5 py-0.5 rounded-full border border-[#D3DFEC]">
                    Q{idx + 1} · {q.topic}
                  </span>
                  {submitted && (
                    <span
                      className={`text-xs font-bold inline-flex items-center gap-1 ${
                        isCorrect ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {isCorrect ? (
                        <>
                          <CheckCircle2 size={14} /> Correct
                        </>
                      ) : (
                        <>
                          <XCircle size={14} /> Review Method
                        </>
                      )}
                    </span>
                  )}
                </div>

                <p className="text-sm font-semibold text-[#13294B]">
                  <MathText text={q.prompt} />
                </p>
                {q.showCircleDiagram && (
                  <svg viewBox="0 0 152 132" className="w-40 text-[#13294B]" role="img" aria-label="Circle with centre O, A and B above O, and C on the lower arc. The angle AOB is 116 degrees.">
                    <circle cx="76" cy="68" r="36" fill="none" stroke="currentColor" />
                    <path d="M45 49 L76 68 L107 49 M45 49 L76 104 L107 49" fill="none" stroke="currentColor" />
                    <path d="M66 62 A12 12 0 0 1 86 62" fill="none" stroke="currentColor" />
                    <circle cx="76" cy="68" r="2" fill="currentColor" />
                    <g fill="currentColor" fontSize="9" textAnchor="middle">
                      <text x="38" y="46">A</text>
                      <text x="114" y="46">B</text>
                      <text x="76" y="119">C</text>
                      <text x="76" y="82">O</text>
                      <text x="76" y="50">116°</text>
                    </g>
                  </svg>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {q.options.map((opt, optIdx) => {
                    const isSelected = chosen === optIdx;
                    let optClass =
                      'border-[#D3DFEC] bg-[#F7F6F2]/60 hover:bg-[#EEF4FA] text-[#13294B]';
                    if (submitted) {
                      if (optIdx === q.correctIndex) {
                        optClass = 'border-emerald-500 bg-emerald-50 text-emerald-900 font-bold';
                      } else if (isSelected && optIdx !== q.correctIndex) {
                        optClass = 'border-rose-400 bg-rose-50 text-rose-800';
                      }
                    } else if (isSelected) {
                      optClass = 'border-[#163252] bg-[#EEF4FA] text-[#163252] font-bold ring-1 ring-[#163252]';
                    }

                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={submitted}
                        aria-pressed={isSelected}
                        onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                        className={`px-3.5 py-2.5 rounded-xl border text-left text-xs sm:text-sm transition ${optClass}`}
                      >
                        <span className="font-mono text-[11px] opacity-65 mr-2">
                          {String.fromCharCode(65 + optIdx)}.
                        </span>
                        {opt}
                      </button>
                    );
                  })}
                </div>

                {submitted && (
                  <div className="rounded-xl bg-[#EEF3F9] border border-[#D3DFEC] px-3.5 py-2.5 text-xs text-[#163252]">
                    <strong className="font-bold">Worked Method: </strong>
                    <MathText text={q.explanation} />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-white border-t border-[#D3DFEC] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-[#5b7797]">
            Answered {answeredCount} of {track.questions.length} questions
          </span>
          {!submitted ? (
            <button
              type="button"
              disabled={answeredCount === 0}
              onClick={() => setSubmitted(true)}
              className="px-5 py-2.5 rounded-full bg-[#163252] hover:bg-[#214266] disabled:opacity-45 text-white text-xs sm:text-sm font-bold transition shadow-sm"
            >
              Check Answers &amp; Worked Methods
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-full border border-[#C5D6E8] bg-[#F7F6F2] hover:bg-[#DCE6F0] text-[#13294B] text-xs font-bold transition"
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
