import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { COURSES } from '../educato/courses';
import { apiUrl, safeParseJson } from '../utils/apiBase';
import { educatorAuthHeaders } from '../utils/educatorApi';
import { HAITHAM_LOGO_SRC } from './TeacherResourceUploadField';
import type { AssistantActivityLog, AssistantWorkloadSummary } from '../types';

function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'No activity yet';
  const diffMs = Date.now() - Date.parse(iso);
  if (Number.isNaN(diffMs)) return iso;
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-GB');
}

export const TeacherAssistantsTrackerPage: React.FC = () => {
  const [logs, setLogs] = useState<AssistantActivityLog[]>([]);
  const [summaries, setSummaries] = useState<AssistantWorkloadSummary[]>([]);
  const [onlyAssistants, setOnlyAssistants] = useState(false);
  const [selectedActor, setSelectedActor] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const loadTracker = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch(
        apiUrl(`/api/assistants/activity?onlyAssistants=${onlyAssistants}`),
        { headers: educatorAuthHeaders() }
      );
      const parsed = await safeParseJson(res);
      if (!parsed.ok) throw new Error(parsed.error || 'Failed to load assistant activity.');
      setLogs(Array.isArray(parsed.data?.logs) ? parsed.data.logs : []);
      setSummaries(Array.isArray(parsed.data?.summaries) ? parsed.data.summaries : []);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not load assistant tracker.');
    } finally {
      setLoading(false);
    }
  }, [onlyAssistants]);

  useEffect(() => {
    void loadTracker();
  }, [loadTracker]);

  const courseNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of COURSES) map.set(c.id, c.name);
    return map;
  }, []);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((log) => {
      if (selectedActor !== 'all' && log.actorUsername.toLowerCase() !== selectedActor) {
        return false;
      }
      if (!q) return true;
      return (
        log.actorName.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.target.toLowerCase().includes(q) ||
        (log.details || '').toLowerCase().includes(q)
      );
    });
  }, [logs, selectedActor, searchQuery]);

  const totals = useMemo(() => {
    const totalGrading = summaries.reduce(
      (sum, s) => sum + s.homeworkGraded + s.quizzesGraded + s.examMarksRecorded,
      0
    );
    const activeToday = summaries.filter((s) => s.status === 'active_today').length;
    return {
      staffCount: summaries.length,
      totalActions: logs.length,
      totalGrading,
      activeToday,
    };
  }, [summaries, logs]);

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
            <h1 className="text-xl font-bold text-[#13294B] math-serif">Assistants Tracker</h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Monitor teaching assistants&apos; workload, assigned groups, grading progress (homework, quizzes &amp; monthly exams), and live activity feed.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="flex items-center bg-[#f3f6fa] p-1 rounded-xl border border-[#dde5ef]">
            <button
              type="button"
              onClick={() => setOnlyAssistants(false)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                !onlyAssistants ? 'bg-[#163252] text-white shadow-xs' : 'text-gray-600'
              }`}
            >
              All Staff
            </button>
            <button
              type="button"
              onClick={() => setOnlyAssistants(true)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                onlyAssistants ? 'bg-[#163252] text-white shadow-xs' : 'text-gray-600'
              }`}
            >
              Assistants Only
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadTracker()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-600 hover:bg-gray-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 shadow-2xs">
          <p className="text-[11px] font-semibold text-gray-500">Tracked Staff</p>
          <p className="text-2xl font-extrabold text-[#163252] mt-1">{totals.staffCount}</p>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 shadow-2xs">
          <p className="text-[11px] font-semibold text-gray-500">Active Today</p>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1">{totals.activeToday}</p>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 shadow-2xs">
          <p className="text-[11px] font-semibold text-gray-500">Grading Actions</p>
          <p className="text-2xl font-extrabold text-indigo-700 mt-1">{totals.totalGrading}</p>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 shadow-2xs">
          <p className="text-[11px] font-semibold text-gray-500">Total Logged Events</p>
          <p className="text-2xl font-extrabold text-amber-700 mt-1">{totals.totalActions}</p>
        </div>
      </div>

      {/* Assistant Workload Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {summaries.map((staff) => {
          const statusStyle =
            staff.status === 'active_today'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : staff.status === 'active_week'
              ? 'bg-sky-50 text-sky-800 border-sky-200'
              : 'bg-gray-100 text-gray-600 border-gray-200';
          const statusLabel =
            staff.status === 'active_today'
              ? 'Active Today'
              : staff.status === 'active_week'
              ? 'Active This Week'
              : 'Idle';

          return (
            <div
              key={staff.actorUsername}
              className="bg-white rounded-2xl border border-[#E5E7EB] p-5 shadow-2xs space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold text-xs ${
                      staff.isAssistant ? 'bg-indigo-700' : 'bg-[#163252]'
                    }`}
                  >
                    {staff.isAssistant ? (
                      <UserCheck className="w-5 h-5" />
                    ) : (
                      <ShieldCheck className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-[#13294B]">{staff.actorName}</h2>
                    <p className="text-[11px] text-gray-500">
                      @{staff.actorUsername} · {staff.isAssistant ? 'Teaching Assistant' : 'Lead Teacher'}
                    </p>
                  </div>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${statusStyle}`}>
                  {statusLabel}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 p-2">
                  <ClipboardCheck className="w-3.5 h-3.5 text-emerald-700 mx-auto mb-0.5" />
                  <p className="text-sm font-extrabold text-emerald-900">{staff.homeworkGraded}</p>
                  <p className="text-[10px] text-emerald-700 font-medium">HW Graded</p>
                </div>
                <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-2">
                  <BookOpen className="w-3.5 h-3.5 text-indigo-700 mx-auto mb-0.5" />
                  <p className="text-sm font-extrabold text-indigo-900">{staff.quizzesGraded}</p>
                  <p className="text-[10px] text-indigo-700 font-medium">Quizzes</p>
                </div>
                <div className="rounded-xl bg-amber-50/70 border border-amber-100 p-2">
                  <CalendarClock className="w-3.5 h-3.5 text-amber-700 mx-auto mb-0.5" />
                  <p className="text-sm font-extrabold text-amber-900">{staff.examMarksRecorded}</p>
                  <p className="text-[10px] text-amber-700 font-medium">Exam Marks</p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-2">
                  <Activity className="w-3.5 h-3.5 text-[#163252] mx-auto mb-0.5" />
                  <p className="text-sm font-extrabold text-[#163252]">{staff.contentManaged}</p>
                  <p className="text-[10px] text-slate-600 font-medium">Content Ops</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100 text-[11px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-gray-400 font-medium">Groups:</span>
                  {staff.activeGroups.length === 0 ? (
                    <span className="text-gray-400">All assigned</span>
                  ) : (
                    staff.activeGroups.slice(0, 4).map((cid) => (
                      <span
                        key={cid}
                        className="px-2 py-0.5 rounded-md bg-[#eef4fa] text-[#163252] font-semibold"
                      >
                        {courseNameById.get(cid) || cid}
                      </span>
                    ))
                  )}
                </div>
                <span className="inline-flex items-center gap-1 text-gray-500">
                  <Clock className="w-3 h-3" />
                  {formatRelativeTime(staff.lastActiveAt)}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Filterable Activity Audit Table */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs overflow-hidden">
        <div className="px-5 py-4 bg-[#f7f9fc] border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#163252]" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#163252]">
              Activity Audit Log ({filteredLogs.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search action, target..."
                className="ps-8 pe-3 py-1.5 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#1B365D]"
              />
            </div>
            <select
              value={selectedActor}
              onChange={(e) => setSelectedActor(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-medium text-gray-700"
            >
              <option value="all">All Actors</option>
              {summaries.map((s) => (
                <option key={s.actorUsername} value={s.actorUsername.toLowerCase()}>
                  {s.actorName} (@{s.actorUsername})
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading && logs.length === 0 ? (
          <div className="p-8 text-center text-xs text-gray-400">Loading activity log...</div>
        ) : filteredLogs.length === 0 ? (
          <div className="p-10 text-center text-xs text-gray-400">
            No activity recorded yet matching your current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start">
              <thead className="bg-gray-50 text-gray-600 font-semibold">
                <tr>
                  <th className="px-4 py-2.5 text-start">Staff Member</th>
                  <th className="px-4 py-2.5 text-start">Action</th>
                  <th className="px-4 py-2.5 text-start">Target</th>
                  <th className="px-4 py-2.5 text-start">Details / Group</th>
                  <th className="px-4 py-2.5 text-start">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredLogs.slice(0, 100).map((log) => (
                  <tr key={log.id} className="hover:bg-gray-50/70">
                    <td className="px-4 py-2.5 font-semibold text-gray-800 whitespace-nowrap">
                      <span>{log.actorName}</span>
                      {log.isAssistant && (
                        <span className="ms-1.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                          TA
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-[#163252]">{log.action}</td>
                    <td className="px-4 py-2.5 text-gray-700">{log.target}</td>
                    <td className="px-4 py-2.5 text-gray-500">
                      {log.details || (log.courseId ? courseNameById.get(log.courseId) || log.courseId : '—')}
                    </td>
                    <td className="px-4 py-2.5 text-gray-400 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
