import React, { useCallback, useEffect, useState } from 'react';
import { Trophy, Sparkles, Award, RefreshCw } from 'lucide-react';
import { apiUrl } from '../utils/apiBase';

interface LeaderboardEntry {
  rank: number;
  studentId: number;
  studentName: string;
  earnedMarks: number;
  totalMarks: number;
  percentage: number;
  homeworkMarks: number;
  quizMarks: number;
  examMarks: number;
  itemsCount: number;
}

interface LeaderboardResponse {
  success: boolean;
  courseId: string;
  courseTitle: string;
  monthStart?: string;
  monthEnd?: string;
  monthLabel?: string;
  winner: LeaderboardEntry | null;
  myStats: LeaderboardEntry | null;
  topStudents: LeaderboardEntry[];
}

interface WeeklyClassLeaderboardProps {
  courseId?: string;
  isTeacher?: boolean;
  courses?: Array<{ id: string; name: string }>;
  headers?: Record<string, string>;
}

export const WeeklyClassLeaderboard: React.FC<WeeklyClassLeaderboardProps> = ({
  courseId,
  isTeacher = false,
  courses = [],
  headers,
}) => {
  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    courseId || courses[0]?.id || 'year-6-checkpoint'
  );
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (courseId) setSelectedCourseId(courseId);
  }, [courseId]);

  const loadLeaderboard = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    const effectiveCourseId = isTeacher ? selectedCourseId : courseId;
    const qs = effectiveCourseId ? `?courseId=${encodeURIComponent(effectiveCourseId)}` : '';
    try {
      const r = await fetch(apiUrl(`/api/leaderboard${qs}`), {
        ...(headers ? { headers } : {}),
      });
      if (r.ok) {
        const json: LeaderboardResponse | null = await r.json();
        if (json?.success) setData(json);
      }
    } catch {
      // ignore transient network errors
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [courseId, selectedCourseId, isTeacher, headers]);

  useEffect(() => {
    void loadLeaderboard(true);
    const onFocus = () => void loadLeaderboard(true);
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [courseId, selectedCourseId, isTeacher]);

  if (loading) {
    return (
      <div className="bg-gradient-to-br from-amber-50 via-white to-yellow-50/70 border border-amber-200/80 rounded-2xl p-5 shadow-sm mb-6 text-xs text-slate-600">
        Loading Monthly Class Leaderboard...
      </div>
    );
  }

  const winner = data?.winner || null;
  const myStats = data?.myStats || null;
  const topStudents = data?.topStudents || [];
  const courseTitle = data?.courseTitle || courses.find((c) => c.id === selectedCourseId)?.name || 'Your Class';

  return (
    <div className="bg-gradient-to-br from-amber-50 via-white to-yellow-50/70 border border-amber-200/80 rounded-2xl p-5 shadow-sm mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
            <Trophy className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
              Monthly Class Leaderboard
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                {courseTitle}{data?.monthLabel ? ` • ${data.monthLabel}` : ''}
              </span>
            </h2>
            <p className="text-xs text-slate-600">
              Points = graded Homework + Quizzes + Monthly Exam marks this month • #1 wins a monthly surprise!
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isTeacher && courses.length > 0 && (
            <select
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-white border border-amber-200 text-xs font-semibold text-slate-800 outline-none"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => void loadLeaderboard(false)}
            disabled={refreshing}
            className="px-2.5 py-1.5 rounded-xl bg-white border border-amber-200 text-xs font-semibold text-amber-800 hover:bg-amber-50 flex items-center gap-1 transition disabled:opacity-50"
            title="Refresh leaderboard"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
        {myStats && (
          <div className="px-3 py-1.5 rounded-xl bg-white border border-amber-200 text-xs font-semibold text-slate-800">
            Your Rank: <span className="text-amber-700">#{myStats.rank}</span> • {myStats.earnedMarks} / {myStats.totalMarks} pts
          </div>
        )}
      </div>

      {winner ? (
        <div className="bg-white border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-amber-500 text-white flex items-center justify-center font-bold text-sm shadow-sm">
              #1
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-900">{winner.studentName}</span>
                <Sparkles className="w-4 h-4 text-amber-500" />
              </div>
              <p className="text-xs text-amber-700 font-medium">
                This Month&apos;s Leader • Surprise Winner
              </p>
            </div>
          </div>
          <div className="text-right">
            <div className="text-lg font-extrabold text-slate-900">
              {winner.earnedMarks} <span className="text-xs font-medium text-slate-500">/ {winner.totalMarks} pts</span>
            </div>
            <div className="text-[11px] text-slate-500">{winner.percentage}% overall</div>
          </div>
        </div>
      ) : (
        <div className="bg-white/80 border border-amber-100 rounded-xl p-4 text-xs text-slate-600 flex items-center gap-2">
          <Award className="w-4 h-4 text-amber-600 shrink-0" />
          No graded homework, quizzes, or exams yet this month for {courseTitle}. Submit your work to claim #1!
        </div>
      )}

      {topStudents.length > 1 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 mt-2">
          {topStudents.slice(1).map((entry) => (
            <div
              key={entry.studentId}
              className="bg-white/90 border border-slate-200/80 rounded-xl px-3 py-2 flex items-center justify-between text-xs"
            >
              <span className="font-semibold text-slate-700 truncate">
                #{entry.rank} {entry.studentName}
              </span>
              <span className="font-bold text-slate-900 shrink-0 ml-2">
                {entry.earnedMarks}/{entry.totalMarks}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
