import React, { useState } from 'react';
import { CheckCircle2, HelpCircle, Loader2, RefreshCw, Sparkles, XCircle } from 'lucide-react';
import { apiUrl, safeParseJson } from '../utils/apiBase';
import { portalAuthHeaders } from '../utils/portalAuth';
import { educatorAuthHeaders } from '../utils/educatorApi';
import { MathText } from './MathText';

interface PracticeQuestion {
  id: string;
  topicTag: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  hint: string;
  explanation: string;
}

interface WeakSpotPracticeCardProps {
  studentId?: number | null;
  isTeacher?: boolean;
  defaultTopic?: string;
}

export const WeakSpotPracticeCard: React.FC<WeakSpotPracticeCardProps> = ({
  studentId,
  isTeacher = false,
  defaultTopic = '',
}) => {
  const [topic, setTopic] = useState(defaultTopic);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<'ai' | 'curated' | null>(null);
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [revealedHints, setRevealedHints] = useState<Record<string, boolean>>({});
  const [checked, setChecked] = useState(false);

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    setChecked(false);
    setAnswers({});
    setRevealedHints({});
    try {
      const headers = isTeacher ? educatorAuthHeaders() : portalAuthHeaders();
      const res = await fetch(apiUrl('/api/practice/from-weak-spots'), {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...(studentId ? { studentId } : {}),
          ...(topic.trim() ? { topic: topic.trim() } : {}),
        }),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok || !Array.isArray(parsed.data?.questions)) {
        throw new Error(parsed.data?.error || 'Could not generate practice set right now.');
      }
      setQuestions(parsed.data.questions);
      setSource(parsed.data.source === 'ai' ? 'ai' : 'curated');
    } catch (err: any) {
      setError(err?.message || 'Unable to generate targeted practice questions.');
    } finally {
      setLoading(false);
    }
  };

  const correctCount = questions.filter((q) => answers[q.id] === q.correctIndex).length;

  return (
    <div className="bg-white rounded-2xl border border-[#DCE5F0] p-5 space-y-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#EEF4FA] text-[#163252] border border-[#B8CCE0]">
              <Sparkles className="w-3 h-3" /> SMART WAY Drill
            </span>
            {source && (
              <span className="text-[11px] text-slate-500 font-medium">
                {source === 'ai' ? 'AI-tailored from missed steps' : 'Curated IGCSE Focus Bank'}
              </span>
            )}
          </div>
          <h2 className="math-serif text-base font-bold text-[#13294B] mt-1">
            Targeted Weak-Spot Practice Generator
          </h2>
          <p className="text-xs text-slate-500">
            Creates a 4-question IGCSE remediation drill from past missed questions or any topic you type.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Optional topic (e.g. Quadratics, Indices)"
            className="px-3 py-1.5 rounded-lg border border-[#E5E7EB] text-xs w-60 bg-[#FAF9F5]"
          />
          <button
            type="button"
            disabled={loading}
            onClick={handleGenerate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#163252] text-white text-xs font-semibold hover:bg-[#214266] disabled:opacity-60 transition"
          >
            {loading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Generating...
              </>
            ) : questions.length > 0 ? (
              <>
                <RefreshCw className="w-3.5 h-3.5" /> New Drill
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" /> Practice My Weak Spots
              </>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="text-xs bg-rose-50 border border-rose-200 text-rose-800 px-3 py-2 rounded-lg">
          {error}
        </div>
      )}

      {questions.length > 0 && (
        <div className="space-y-3 pt-1">
          {questions.map((q, idx) => {
            const chosen = answers[q.id];
            const isCorrect = chosen === q.correctIndex;
            return (
              <div key={q.id} className="p-4 rounded-xl border border-[#DCE5F0] bg-[#FAF9F5] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#163252] bg-white px-2.5 py-0.5 rounded-full border border-[#DCE5F0]">
                    Q{idx + 1} · {q.topicTag}
                  </span>
                  <div className="flex items-center gap-2">
                    {!checked && (
                      <button
                        type="button"
                        onClick={() =>
                          setRevealedHints((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-[#163252]"
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                        {revealedHints[q.id] ? 'Hide Hint' : 'Hint'}
                      </button>
                    )}
                    {checked && (
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-bold ${
                          isCorrect ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {isCorrect ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" /> Correct
                          </>
                        ) : (
                          <>
                            <XCircle className="w-3.5 h-3.5" /> Check Working
                          </>
                        )}
                      </span>
                    )}
                  </div>
                </div>

                <p className="text-sm font-semibold text-[#13294B]">
                  <MathText text={q.prompt} />
                </p>

                {revealedHints[q.id] && !checked && (
                  <div className="text-xs bg-amber-50 border border-amber-200 text-amber-900 px-3 py-2 rounded-lg">
                    <strong>Hint: </strong>
                    <MathText text={q.hint} />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {q.options.map((opt, optIdx) => {
                    const selected = chosen === optIdx;
                    let cls = 'border-[#DCE5F0] bg-white hover:bg-[#EEF4FA] text-[#13294B]';
                    if (checked) {
                      if (optIdx === q.correctIndex) {
                        cls = 'border-emerald-500 bg-emerald-50 text-emerald-900 font-bold';
                      } else if (selected && optIdx !== q.correctIndex) {
                        cls = 'border-rose-400 bg-rose-50 text-rose-800';
                      }
                    } else if (selected) {
                      cls = 'border-[#163252] bg-[#EEF4FA] text-[#163252] font-bold ring-1 ring-[#163252]';
                    }
                    return (
                      <button
                        key={`${q.id}_${optIdx}`}
                        type="button"
                        disabled={checked}
                        onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                        className={`text-left px-3 py-2 rounded-lg border text-xs sm:text-sm transition ${cls}`}
                      >
                        <span className="font-mono text-[11px] opacity-60 mr-2">
                          {String.fromCharCode(65 + optIdx)}.
                        </span>
                        <MathText text={opt} />
                      </button>
                    );
                  })}
                </div>

                {checked && (
                  <div className="text-xs bg-[#EEF3F9] border border-[#C5D6E8] text-[#163252] px-3 py-2.5 rounded-lg">
                    <strong>Worked Step-by-Step: </strong>
                    <MathText text={q.explanation} />
                  </div>
                )}
              </div>
            );
          })}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {checked ? (
              <div className="text-sm font-bold text-[#13294B]">
                Drill Score: <span className="text-emerald-700">{correctCount} / {questions.length}</span>
              </div>
            ) : (
              <div className="text-xs text-slate-500">
                Answered {Object.keys(answers).length} of {questions.length}
              </div>
            )}
            {!checked && (
              <button
                type="button"
                onClick={() => setChecked(true)}
                className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 transition"
              >
                Check Answers &amp; Worked Solutions
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
