import React, { useState } from 'react';
import { GraduationCap, ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth } from './AuthContext';
import { DOMAINS } from './students';
import { COURSES } from './courses';
import { apiUrl } from '../utils/apiBase';
import { TeacherBioCard } from '../components/TeacherBioCard';
import { HAITHAM_LOGO_SRC } from '../components/TeacherResourceUploadField';

type LoginPortalTab = 'student' | 'teacher' | 'assistant';

export function LoginPage() {
  const { loginWithDirectory } = useAuth();
  const [portalTab, setPortalTab] = useState<LoginPortalTab>('student');
  const [studentAction, setStudentAction] = useState<'signin' | 'register'>('signin');
  const [domain, setDomain] = useState<string>(DOMAINS[0]);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [regCourseId, setRegCourseId] = useState(COURSES[0]?.id || 'year-9');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isRegistering = portalTab === 'student' && studentAction === 'register';

  const switchPortalTab = (next: LoginPortalTab) => {
    setPortalTab(next);
    setError('');
    setSuccessMsg('');
    if (next !== 'student') {
      setStudentAction('signin');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setIsSubmitting(true);
    if (isRegistering) {
      try {
        const selectedCourse = COURSES.find((c) => c.id === regCourseId);
        const res = await fetch(apiUrl('/api/auth/register'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            domain,
            fullName: fullName.trim(),
            username: username.trim(),
            password: password.trim(),
            courseId: selectedCourse?.id || regCourseId,
            courseTitle: selectedCourse?.name || regCourseId,
            grade: selectedCourse?.name || 'Year 9',
            email: regEmail.trim(),
            phone: regPhone.trim(),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.success) {
          setError(data?.error || 'Could not complete registration.');
        } else {
          setSuccessMsg(
            data?.message || "Registration submitted! Waiting for Mr. Haitham's approval."
          );
          setFullName('');
          setUsername('');
          setPassword('');
          setRegEmail('');
          setRegPhone('');
          setStudentAction('signin');
        }
      } catch {
        setError('Network error submitting registration. Please try again.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const result = await loginWithDirectory(username, password, domain, portalTab);
    setIsSubmitting(false);
    if (!result.success) {
      setError(result.error || 'Login failed');
    }
  };

  const tabMeta =
    portalTab === 'teacher'
      ? {
          title: 'Teacher Login',
          subtitle: 'Mr. Haitham Hussien — Full Educator Dashboard, Courses, Reports & Tracker',
          badgeBg: 'bg-[#eef4fa] border-[#c5d6e8] text-[#163252]',
          btnBg: 'bg-[#163252] hover:bg-[#214266]',
          usernamePlaceholder: 'Enter teacher username (teacher)',
          cta: 'Sign In as Teacher',
        }
      : portalTab === 'assistant'
      ? {
          title: 'Assistant Login',
          subtitle: 'Teaching Assistant — Pending Homework Grading Workflow Only',
          badgeBg: 'bg-indigo-50 border-indigo-200 text-indigo-900',
          btnBg: 'bg-indigo-700 hover:bg-indigo-800',
          usernamePlaceholder: 'Enter assistant username (assistant)',
          cta: 'Sign In as Assistant',
        }
      : {
          title: isRegistering ? 'New Student Registration' : 'Student & Parent Login',
          subtitle: isRegistering
            ? 'Create your student account — access unlocks once Mr. Haitham approves'
            : 'Access your approved math group, homework sheets, and feedback reports',
          badgeBg: 'bg-[#F4F7FB] border-[#DCE5F0] text-[#163252]',
          btnBg: 'bg-[#163252] hover:bg-[#214266]',
          usernamePlaceholder: 'Enter your student or parent username',
          cta: isRegistering ? 'Register & Wait for Teacher Approval' : 'Sign In as Student',
        };

  return (
    <main className="min-h-screen flex flex-col items-center justify-center bg-[#f7f9fc] math-paper py-10 px-4">
      <div className="relative w-full max-w-lg space-y-5">
        <div className="bg-white rounded-2xl shadow-xl border border-[#d3dfec] p-8">
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center mb-4">
              <img
                src={HAITHAM_LOGO_SRC}
                alt="Mr. Haitham Hussien Crest"
                className="w-20 h-20 rounded-2xl object-cover shadow-xl ring-2 ring-[#163252]/20 bg-[#163252]"
              />
            </div>
            <h1 className="text-2xl font-bold text-[#163252] math-serif">Math made easy</h1>
            <p className="text-[#5b7797] mt-1 text-sm">
              The Blue Notebook &bull; Cambridge &amp; Edexcel IGCSE Portal
            </p>
          </div>

          {/* Separate Role Login Switcher: Student | Teacher | Assistant */}
          <div
            role="tablist"
            aria-label="Portal Login Type"
            className="grid grid-cols-3 gap-1.5 bg-[#F4F7FB] p-1.5 rounded-xl border border-[#DCE5F0] mb-4"
          >
            <button
              type="button"
              role="tab"
              aria-selected={portalTab === 'student'}
              onClick={() => switchPortalTab('student')}
              className={`py-2 px-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                portalTab === 'student'
                  ? 'bg-[#163252] text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5 shrink-0" />
              <span>Student</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={portalTab === 'teacher'}
              onClick={() => switchPortalTab('teacher')}
              className={`py-2 px-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                portalTab === 'teacher'
                  ? 'bg-[#163252] text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Teacher</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={portalTab === 'assistant'}
              onClick={() => switchPortalTab('assistant')}
              className={`py-2 px-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                portalTab === 'assistant'
                  ? 'bg-indigo-700 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Assistant</span>
            </button>
          </div>

          {/* Active Portal Context Banner */}
          <div className={`rounded-xl border px-3.5 py-2.5 mb-4 text-xs ${tabMeta.badgeBg}`}>
            <p className="font-bold">{tabMeta.title}</p>
            <p className="opacity-85 mt-0.5 text-[11px]">{tabMeta.subtitle}</p>
          </div>

          {/* Student-only Sign In / Register Sub-toggle */}
          {portalTab === 'student' && (
            <div className="grid grid-cols-2 gap-1.5 bg-gray-50 p-1 rounded-xl border border-gray-200 mb-4">
              <button
                type="button"
                onClick={() => {
                  setStudentAction('signin');
                  setError('');
                }}
                className={`py-1.5 rounded-lg text-xs font-semibold transition ${
                  studentAction === 'signin'
                    ? 'bg-white text-[#163252] shadow-2xs border border-gray-200'
                    : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                Existing Student Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setStudentAction('register');
                  setError('');
                  setSuccessMsg('');
                }}
                className={`py-1.5 rounded-lg text-xs font-semibold transition ${
                  studentAction === 'register'
                    ? 'bg-white text-[#163252] shadow-2xs border border-gray-200'
                    : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                New Student Register
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {successMsg && (
              <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl text-xs font-semibold">
                {successMsg}
              </div>
            )}
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm flex items-center gap-2">
                <svg className="w-4 h-4 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                  <path
                    fillRule="evenodd"
                    d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                    clipRule="evenodd"
                  />
                </svg>
                {error}
              </div>
            )}

            {isRegistering && (
              <>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-4 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-gray-900 bg-gray-50 focus:bg-white text-sm"
                    placeholder="Student full name"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Class / Math Group
                  </label>
                  <select
                    value={regCourseId}
                    onChange={(e) => setRegCourseId(e.target.value)}
                    className="w-full px-4 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-gray-900 bg-gray-50 focus:bg-white text-sm font-medium"
                  >
                    {COURSES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">
                      Parent Email (Optional)
                    </label>
                    <input
                      type="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs bg-gray-50 focus:bg-white"
                      placeholder="parent@example.com"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">
                      Phone / WhatsApp (Optional)
                    </label>
                    <input
                      type="text"
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs bg-gray-50 focus:bg-white"
                      placeholder="+20 1..."
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">School Domain</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9"
                    />
                  </svg>
                </span>
                <select
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition text-gray-900 bg-gray-50 focus:bg-white font-medium"
                >
                  {DOMAINS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Username</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                    />
                  </svg>
                </span>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition text-gray-900 bg-gray-50 focus:bg-white"
                  placeholder={tabMeta.usernamePlaceholder}
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Password</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                    />
                  </svg>
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-10 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition text-gray-900 bg-gray-50 focus:bg-white"
                  placeholder={isRegistering ? 'Choose a password (min 6 chars)' : 'Enter your password'}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  {showPassword ? (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L3 3m6.878 6.878L21 21"
                      />
                    </svg>
                  ) : (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                      />
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                      />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className={`w-full py-2.5 text-white font-semibold rounded-xl transition shadow-md hover:shadow-lg active:scale-[0.98] disabled:opacity-60 ${tabMeta.btnBg}`}
            >
              {isSubmitting
                ? isRegistering
                  ? 'Submitting Registration...'
                  : 'Signing In...'
                : tabMeta.cta}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-gray-100 space-y-1.5">
            <p className="text-xs text-center text-gray-500">
              Select the matching portal tab above for{' '}
              <span className="font-semibold text-[#163252]">Student</span>,{' '}
              <span className="font-semibold text-[#163252]">Teacher</span>, or{' '}
              <span className="font-semibold text-indigo-700">Assistant</span> access.
            </p>
          </div>
        </div>

        <TeacherBioCard compact />

        <section
          aria-label="Portal Overview and Curriculum"
          className="bg-white/90 rounded-2xl border border-[#DCE5F0] p-5 text-xs text-slate-600 space-y-3 shadow-xs"
        >
          <h2 className="font-bold text-[#13294B] text-sm math-serif">
            Cambridge &amp; Pearson Edexcel IGCSE Mathematics Learning Studio
          </h2>
          <p className="leading-relaxed">
            Built for Mr. Haitham Hussien&apos;s Year 6 Checkpoint, Year 7, Year 8, Year 9
            Pre-IGCSE, OL Cambridge (0580 / 0980), and Pearson Edexcel International GCSE (Linear
            4MA1 &amp; Modular 4XMA1) cohorts.
          </p>
        </section>
      </div>
    </main>
  );
}
