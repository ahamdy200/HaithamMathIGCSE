import React from 'react';
import { Award } from 'lucide-react';

import { HAITHAM_LOGO_SRC } from './TeacherResourceUploadField';

interface TeacherBioCardProps {
  compact?: boolean;
}

export const TeacherBioCard: React.FC<TeacherBioCardProps> = ({ compact = false }) => {
  const portraitSrc = `${import.meta.env.BASE_URL}assets/mr-haitham-portrait.jpg`;
  const logoSrc = HAITHAM_LOGO_SRC;

  return (
    <section
      aria-label="About the teacher"
      className={`relative bg-white rounded-2xl border border-[#DCE5F0] shadow-xs overflow-hidden ${
        compact ? 'p-4' : 'p-5 sm:p-6'
      }`}
    >
      <img
        src={logoSrc}
        alt="Haitham Emblem"
        className="hidden sm:block absolute top-4 end-4 w-9 h-9 rounded-xl object-cover ring-1 ring-[#163252]/15 shadow-xs opacity-95"
      />
      <div className="flex flex-col sm:flex-row items-center sm:items-stretch gap-4 sm:gap-5">
        <div
          className={`shrink-0 rounded-2xl overflow-hidden border border-[#C5D6E8] bg-[#163252] shadow-sm ${
            compact
              ? 'w-32 h-40 sm:w-36 sm:h-auto sm:min-h-[168px] sm:self-stretch'
              : 'w-32 h-40 sm:w-40 sm:h-auto sm:min-h-[190px] sm:self-stretch'
          }`}
        >
          <img
            src={portraitSrc}
            alt="Mr. Haitham Hussien — IGCSE Mathematics Teacher"
            className="w-full h-full object-cover object-top"
            loading="lazy"
          />
        </div>
        <div className="flex-1 text-center sm:text-left space-y-2 sm:pr-10 flex flex-col justify-center">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#EEF3F9] border border-[#DCE5F0] text-[#1B365D] text-[10px] font-bold uppercase tracking-wider">
            <Award className="w-3 h-3" />
            <span>About the teacher</span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-[#13294B] math-serif">
            Mr. Haitham Hussien
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Mr. Haitham Hussien is an IGCSE Mathematics Teacher and Head of Department in Cairo,
            specializing in Cambridge and Edexcel IGCSE Mathematics. He is passionate about inspiring
            students, developing innovative learning materials, and helping learners achieve
            outstanding academic results.
          </p>
        </div>
      </div>
    </section>
  );
};
