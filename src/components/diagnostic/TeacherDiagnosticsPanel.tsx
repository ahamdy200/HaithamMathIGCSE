import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Copy,
  Link2,
  Lock,
  Mail,
  Plus,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiUrl } from '../../utils/apiBase';
import { educatorAuthHeaders } from '../../utils/educatorApi';
import { DIAGNOSTIC_TRACKS, type DiagnosticTrackId } from '../../data/diagnosticExams';

export function TeacherDiagnosticsPanel() {
  const [sessions, setSessions] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [trackId, setTrackId] = useState<DiagnosticTrackId>('igcse-core-0580');
  const [studentName, setStudentName] = useState('');
  const [parentEmail, setParentEmail] = useState('');
  const [sendEmail, setSendEmail] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createdBanner, setCreatedBanner] = useState<{
    inviteUrl: string;
    token: string;
    emailSent: boolean;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(apiUrl('/api/diagnostics/sessions'), {
        headers: educatorAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.success && Array.isArray(data.sessions)) {
        setSessions(data.sessions);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    setCreatedBanner(null);

    try {
      const res = await fetch(apiUrl('/api/diagnostics/invites'), {
        method: 'POST',
        headers: educatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          trackId,
          studentName: studentName.trim() || 'Prospective Student',
          parentEmail: parentEmail.trim(),
          sendEmail,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.success && data?.session) {
        const localUrl = `${window.location.origin}${data.invitePath}`;
        setSessions((prev) => [data.session, ...prev]);
        setCreatedBanner({
          inviteUrl: localUrl,
          token: data.session.token,
          emailSent: Boolean(data.emailSent),
        });
        setStudentName('');
        setParentEmail('');
      }
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(apiUrl(`/api/diagnostics/sessions/${encodeURIComponent(id)}`), {
      method: 'DELETE',
      headers: educatorAuthHeaders(),
    });
    if (res.ok) {
      setSessions((prev) => prev.filter((s) => s.id !== id));
    }
  };

  const completedCount = sessions.filter((s) => s.status === 'completed').length;
  const pendingCount = sessions.filter((s) => s.status === 'pending').length;

  return (
    <div className="bg-white rounded-2xl border border-[#DCE5F0] p-6 space-y-5 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
        <div className="flex items-center gap-2">
          <ClipboardList className="w-4 h-4 text-[#163252]" />
          <h2 className="text-base font-bold text-[#13294B] math-serif">
            Private Placement Diagnostics ({completedCount} Completed · {pendingCount} Pending)
          </h2>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#EEF4FA] text-[#163252] border border-[#C5D6E8]">
          <Lock size={11} /> Closed to public · Educator-only results
        </span>
      </div>

      {/* On-Demand Invite Generator */}
      <form
        onSubmit={handleCreateInvite}
        className="bg-[#F7F6F2] border border-[#DCE5F0] rounded-2xl p-4 space-y-3"
      >
        <p className="text-xs font-bold text-[#13294B]">
          Send a Private Diagnostic Invite (On-Demand)
        </p>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Diagnostic Paper
            </label>
            <select
              value={trackId}
              onChange={(e) => setTrackId(e.target.value as DiagnosticTrackId)}
              className="w-full px-3 py-2 rounded-xl border border-[#C5D6E8] bg-white text-xs font-semibold text-[#13294B]"
            >
              {Object.values(DIAGNOSTIC_TRACKS).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.shortLabel} — {t.targetGroup}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Student Name
            </label>
            <input
              type="text"
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              placeholder="e.g. Omar Khaled"
              className="w-full px-3 py-2 rounded-xl border border-[#C5D6E8] bg-white text-xs text-[#13294B]"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Parent / Student Email (Optional)
            </label>
            <input
              type="email"
              value={parentEmail}
              onChange={(e) => setParentEmail(e.target.value)}
              placeholder="parent@example.com"
              className="w-full px-3 py-2 rounded-xl border border-[#C5D6E8] bg-white text-xs text-[#13294B]"
            />
          </div>
          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={creating}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#163252] hover:bg-[#214266] text-white text-xs font-bold transition cursor-pointer"
            >
              <Plus size={14} /> {creating ? 'Creating...' : 'Create Invite'}
            </button>
          </div>
        </div>
        {parentEmail.trim() && (
          <label className="inline-flex items-center gap-2 text-xs text-[#355070] cursor-pointer">
            <input
              type="checkbox"
              checked={sendEmail}
              onChange={(e) => setSendEmail(e.target.checked)}
              className="accent-[#163252]"
            />
            <Mail size={13} /> Also email the private diagnostic link directly via Resend
          </label>
        )}

        {createdBanner && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="space-y-0.5 min-w-0">
              <p className="font-bold text-emerald-900">
                Invite Ready ({createdBanner.token})
                {createdBanner.emailSent ? ' · Emailed!' : ''}
              </p>
              <p className="text-emerald-800 font-mono text-[11px] truncate">
                {createdBanner.inviteUrl}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleCopy('banner', createdBanner.inviteUrl)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-bold text-[11px] cursor-pointer shrink-0"
            >
              {copiedId === 'banner' ? <Check size={12} /> : <Copy size={12} />}
              {copiedId === 'banner' ? 'Copied!' : 'Copy Link'}
            </button>
          </div>
        )}
      </form>

      {/* Sessions List */}
      {loading && sessions.length === 0 ? (
        <p className="text-xs text-slate-500">Loading diagnostic sessions...</p>
      ) : sessions.length === 0 ? (
        <p className="text-xs text-slate-500">
          No diagnostic invites created yet. Use the form above whenever you want a student to
          take a placement test.
        </p>
      ) : (
        <div className="space-y-3">
          {sessions.map((s) => {
            const evalRes = s.evaluation;
            const isExpanded = expandedId === s.id;
            const inviteUrl = `${window.location.origin}/?diagnostic=${encodeURIComponent(s.token)}`;

            return (
              <div
                key={s.id}
                className="rounded-xl border border-[#DCE5F0] bg-[#F8FAFC] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#13294B]">{s.studentName}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-[#163252] border border-[#C5D6E8]">
                        {DIAGNOSTIC_TRACKS[s.trackId as DiagnosticTrackId]?.shortLabel || s.trackTitle}
                      </span>
                      {s.status === 'completed' && evalRes ? (
                        <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                          {evalRes.earnedMarks}/{evalRes.totalMarks} ({evalRes.percentage}%) ·{' '}
                          {evalRes.recommendedLevel}
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                          Pending Student Submission · Code: {s.token}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Created {new Date(s.createdAt).toLocaleString()}
                      {s.submittedAt
                        ? ` · Submitted ${new Date(s.submittedAt).toLocaleString()}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {s.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => handleCopy(s.id, inviteUrl)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#C5D6E8] text-[#163252] text-[11px] font-bold hover:bg-[#EEF4FA] cursor-pointer"
                      >
                        {copiedId === s.id ? <Check size={12} /> : <Link2 size={12} />}
                        {copiedId === s.id ? 'Copied' : 'Copy Link'}
                      </button>
                    )}
                    {s.status === 'completed' && evalRes && (
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : s.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#163252] text-white text-[11px] font-bold cursor-pointer"
                      >
                        {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        {isExpanded ? 'Hide Details' : 'Inspect Answers'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDelete(s.id)}
                      title="Delete diagnostic record"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {/* Topic Breakdown & Question-by-Question Review (Educator Only) */}
                {isExpanded && evalRes && (
                  <div className="pt-3 border-t border-[#DCE5F0] space-y-3">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(evalRes.topicBreakdown || []).map((tb: any) => (
                        <div
                          key={tb.topic}
                          className="bg-white border border-[#DCE5F0] rounded-lg px-3 py-2"
                        >
                          <p className="text-[10px] font-bold uppercase text-slate-500">
                            {tb.topic}
                          </p>
                          <p className="text-xs font-extrabold text-[#13294B]">
                            {tb.earned}/{tb.total} ({tb.percentage}%)
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(evalRes.questionResults || []).map((qr: any, idx: number) => (
                        <div
                          key={qr.questionId}
                          className={`rounded-lg border px-3 py-2 text-xs flex items-start justify-between gap-2 ${
                            qr.correct
                              ? 'bg-emerald-50/60 border-emerald-200'
                              : 'bg-rose-50/60 border-rose-200'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-[#13294B]">
                              Q{idx + 1} ({qr.numberLabel}) · {qr.topic}
                            </p>
                            <p className="text-[11px] text-slate-700">
                              Student:{' '}
                              <span className="font-mono font-bold">
                                {qr.studentAnswer || '—'}
                              </span>{' '}
                              · Key:{' '}
                              <span className="font-mono font-semibold text-slate-600">
                                {qr.expectedAnswer}
                              </span>
                            </p>
                          </div>
                          {qr.correct ? (
                            <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" />
                          ) : (
                            <XCircle size={15} className="text-rose-600 shrink-0 mt-0.5" />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
