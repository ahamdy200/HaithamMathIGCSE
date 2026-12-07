import React from 'react';
import { Hammer, Lock, Sparkles } from 'lucide-react';
import { HAITHAM_LOGO_SRC } from './TeacherResourceUploadField';

interface UnderConstructionPageProps {
  onOpenPortalLogin?: () => void;
}

export const UnderConstructionPage: React.FC<UnderConstructionPageProps> = ({
  onOpenPortalLogin,
}) => {
  return (
    <div className="min-h-screen min-h-[100dvh] math-paper relative overflow-hidden flex flex-col justify-between px-4 py-8 sm:px-6 lg:px-8">
      {/* Subtle mathematical notebook background marks */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 overflow-hidden text-[#163252]/[0.05] math-serif"
      >
        <span className="absolute top-12 left-[6%] text-6xl sm:text-8xl -rotate-12">∑</span>
        <span className="absolute top-24 right-[8%] text-6xl sm:text-8xl rotate-12">π</span>
        <span className="absolute bottom-24 left-[10%] text-4xl sm:text-6xl teacher-handwriting -rotate-6">
          y = mx + c
        </span>
        <span className="absolute bottom-16 right-[9%] text-5xl sm:text-7xl rotate-6">√x</span>
      </div>

      {/* Top Spacer */}
      <div className="h-2" />

      {/* Center Feature Card */}
      <main className="relative z-10 max-w-3xl w-full mx-auto">
        <div className="bg-white/95 backdrop-blur-sm rounded-3xl border border-[#DCE5F0] shadow-[0_24px_60px_-18px_rgba(19,41,75,0.18)] overflow-hidden">
          {/* Deep Navy Notebook Top Ribbon */}
          <div className="navy-notebook-banner px-6 py-5 sm:px-10 sm:py-6 flex flex-wrap items-center justify-between gap-4 border-b border-[#2A4D77]">
            <div className="flex items-center gap-3.5">
              <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-white p-1.5 shadow-md flex items-center justify-center shrink-0">
                <img
                  src={HAITHAM_LOGO_SRC}
                  alt="Mr. Haitham Hussien Crest"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <p className="font-bold text-white text-base sm:text-lg math-serif leading-tight">
                  Math Made Easy
                </p>
                <p className="text-xs sm:text-sm text-sky-200 teacher-handwriting">
                  SMART WAY &bull; mr-haithamhussein.com
                </p>
              </div>
            </div>

            {/* Huge Update Is Coming Badge */}
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-300 text-[#13294B] text-[11px] sm:text-xs font-extrabold uppercase tracking-wider shadow-md ring-2 ring-amber-200/50">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#13294B] opacity-70" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#13294B]" />
              </span>
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Huge Update Is Coming</span>
            </div>
          </div>

          {/* Main Content Body */}
          <div className="px-6 py-8 sm:px-12 sm:py-11 text-center space-y-6">
            {/* Under Construction Status Pill */}
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#EEF4FA] border border-[#B8CCE0] text-[#163252] text-xs font-bold uppercase tracking-widest">
              <Hammer className="w-3.5 h-3.5 text-[#163252]" />
              <span>Under Construction</span>
            </div>

            <div className="space-y-3">
              <h1 className="text-2xl sm:text-4xl font-bold text-[#13294B] math-serif leading-tight">
                A Major Upgrade Is on the Way
              </h1>
              <p className="text-sm sm:text-base text-slate-600 max-w-xl mx-auto leading-relaxed">
                We are currently building a brand-new learning studio on{' '}
                <span className="font-semibold text-[#163252]">mr-haithamhussein.com</span> —
                bringing interactive lessons, smart homework feedback, quizzes, and upgraded student &amp; parent portals.
              </p>
            </div>

            {/* Curriculum Pills */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {[
                'Cambridge IGCSE (0580 / 0980)',
                'Pearson Edexcel (4MA1 / 4XMA1)',
                'Year 6–9 Foundations',
              ].map((track) => (
                <span
                  key={track}
                  className="px-3 py-1 rounded-full bg-[#FAF9F5] border border-[#DCE5F0] text-[11px] font-semibold text-[#163252]"
                >
                  {track}
                </span>
              ))}
            </div>

            {/* Mr. Haitham Handwritten Signature Block */}
            <div className="pt-6 mt-4 border-t border-slate-100 flex flex-col items-center">
              <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400 mb-1">
                Sincerely,
              </span>
              <div className="relative inline-flex flex-col items-center px-6 pt-1 pb-2">
                <span
                  className="teacher-handwriting text-4xl sm:text-5xl font-bold text-[#163252] -rotate-2 select-none leading-none"
                  aria-label="Mr. Haitham Hussien Signature"
                >
                  Mr. Haitham Hussien
                </span>
                {/* Fountain-pen calligraphic underline flourish */}
                <svg
                  viewBox="0 0 280 22"
                  fill="none"
                  aria-hidden="true"
                  className="w-56 sm:w-64 h-5 -mt-0.5 text-[#1B365D]"
                >
                  <path
                    d="M8 14 C 72 4, 178 4, 270 11 C 225 14, 150 17, 68 18"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <p className="text-xs font-semibold text-slate-500 mt-1">
                Founder &amp; Lead IGCSE Mathematics Educator &bull; SMART WAY
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* Quiet Footer with Optional Staff / Portal Access */}
      <footer className="relative z-10 max-w-3xl w-full mx-auto pt-6 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-500 px-2">
        <span>&copy; {new Date().getFullYear()} Mr. Haitham Hussien &bull; SMART WAY</span>
        {onOpenPortalLogin && (
          <button
            type="button"
            onClick={onOpenPortalLogin}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/80 hover:bg-white border border-[#DCE5F0] text-[#163252] font-semibold transition shadow-2xs cursor-pointer"
          >
            <Lock className="w-3 h-3" />
            <span>Educator / Test Access</span>
          </button>
        )}
      </footer>
    </div>
  );
};
