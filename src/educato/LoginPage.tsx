import React, { useState } from 'react';
import { useAuth } from './AuthContext';
import { DOMAINS } from './students';

export function LoginPage() {
  const { loginWithDirectory } = useAuth();
  const [domain, setDomain] = useState<string>(DOMAINS[0]);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);
    const result = await loginWithDirectory(username, password, domain);
    setIsSubmitting(false);
    if (!result.success) {
      setError(result.error || 'Login failed');
    }
  };

  return (
    <main className="min-h-screen flex flex-col items-center justify-center bg-[#f7f9fc] math-paper py-10 px-4">
      <div className="relative w-full max-w-md">
        <div className="bg-white rounded-2xl shadow-xl border border-[#d3dfec] p-8">
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-16 h-16 bg-[#163252] rounded-2xl mb-4 shadow-lg text-white font-serif text-3xl font-black">
              H
            </div>
            <h1 className="text-2xl font-bold text-[#163252] math-serif">Math made easy</h1>
            <p className="text-[#5b7797] mt-1 text-sm">The Blue Notebook &bull; Cambridge &amp; Edexcel IGCSE Portal</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm flex items-center gap-2">
                <svg className="w-4 h-4 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                </svg>
                {error}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">School Domain</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9" />
                  </svg>
                </span>
                <select
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition text-gray-900 bg-gray-50 focus:bg-white font-medium"
                >
                  {DOMAINS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Username</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                </span>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition text-gray-900 bg-gray-50 focus:bg-white"
                  placeholder="Enter your username"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Password</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                  </svg>
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-10 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition text-gray-900 bg-gray-50 focus:bg-white"
                  placeholder="Enter your password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  {showPassword ? (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L3 3m6.878 6.878L21 21" /></svg>
                  ) : (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 bg-[#163252] text-white font-semibold rounded-xl hover:bg-[#214266] transition shadow-md hover:shadow-lg active:scale-[0.98] disabled:opacity-60"
            >
              {isSubmitting ? 'Signing In...' : 'Sign In'}
            </button>
          </form>

          <div className="mt-6 pt-6 border-t border-gray-100 space-y-1.5">
            <p className="text-xs text-center text-gray-500">
              Educator: <code className="bg-gray-100 px-1 rounded">teacher</code> &bull; Assistant: <code className="bg-gray-100 px-1 rounded">assistant</code>
            </p>
            <p className="text-xs text-center text-gray-400">
              Students &amp; parents sign in using accounts added to Mr. Haitham&apos;s roster
            </p>
          </div>
        </div>

        {/* Crawlable Curriculum & Portal Overview for Search/AI Discovery & First-Time Visitors */}
        <section
          aria-label="Portal Overview and Curriculum"
          className="mt-5 bg-white/90 rounded-2xl border border-[#DCE5F0] p-5 text-xs text-slate-600 space-y-3 shadow-xs"
        >
          <h2 className="font-bold text-[#13294B] text-sm math-serif">
            Cambridge &amp; Pearson Edexcel IGCSE Mathematics Learning Studio
          </h2>
          <p className="leading-relaxed">
            Built for Mr. Haitham Hussien&apos;s Year 8, Year 9 Pre-IGCSE, OL Cambridge (0580 / 0980),
            and Pearson Edexcel International GCSE (Linear 4MA1 &amp; Modular 4XMA1) cohorts.
          </p>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <div className="bg-[#FAF9F5] border border-[#E5E7EB] rounded-xl p-3">
              <dt className="font-bold text-[#13294B]">Structured Courses &amp; PDFs</dt>
              <dd className="mt-0.5 text-[11px] text-slate-500">
                Download printable homework sheets, study explain notes, and recorded lesson walkthroughs.
              </dd>
            </div>
            <div className="bg-[#FAF9F5] border border-[#E5E7EB] rounded-xl p-3">
              <dt className="font-bold text-[#13294B]">3-Phase Teacher Feedback</dt>
              <dd className="mt-0.5 text-[11px] text-slate-500">
                Every paper receives line-by-line working checks, mistake analysis, and parent portal updates.
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </main>
  );
}
