import React from 'react';
import { Calendar, Check, MessageCircle } from 'lucide-react';

interface FreeDemoPromoSectionProps {
  onOpenBookingModal: () => void;
  onScrollToPortalLogin: () => void;
}

const TAKEAWAYS = [
  {
    num: '1',
    tintBg: 'bg-[#EEF4FA] text-[#163252] border-[#C5D6E8]',
    title: 'Live Diagnostic Assessment',
    description:
      'See how Mr. Haitham pinpoints algebra, geometry, or exam-technique gaps within minutes.',
    footer: 'Baseline Level Check',
  },
  {
    num: '2',
    tintBg: 'bg-[#EEF4FA] text-[#163252] border-[#B8CCE0]',
    title: 'Live Concept & Past Paper Walkthrough',
    description:
      'Watch a real worked explanation from The Blue Notebook and get clear method marks strategies.',
    footer: 'Edexcel & Cambridge',
  },
  {
    num: '3',
    tintBg: 'bg-[#EEF4FA] text-[#163252] border-[#B8CCE0]',
    title: 'Custom Study & Parent Plan',
    description:
      'Leave with the exact group placement, weekly homework workflow, and exam timeline.',
    footer: 'Parent Q&A Included',
  },
];

export function FreeDemoPromoSection({
  onOpenBookingModal,
  onScrollToPortalLogin,
}: FreeDemoPromoSectionProps) {
  return (
    <section aria-label="Free Live Demo Session" className="px-4 sm:px-6 lg:px-8 py-10">
      <div className="max-w-4xl mx-auto rounded-3xl bg-gradient-to-br from-[#FFFFFF] via-[#F7F6F2] to-[#E8EFF7] border-2 border-[#C5D6E8] p-6 sm:p-9 shadow-md relative overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
          <div className="space-y-2 max-w-2xl">
            <span className="inline-block text-[10px] font-black uppercase tracking-[0.18em] px-3 py-1 rounded-full bg-[#EEF4FA] text-[#163252] border border-[#C5D6E8]">
              Try Before You Enroll
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#13294B] math-serif leading-tight">
              Experience Mr. Haitham&apos;s Method in a Free 30-Minute Live Demo
            </h2>
            <p className="text-xs sm:text-sm text-[#355070] leading-relaxed">
              Meet Mr. Haitham Hussien with your child, test the live Blue Notebook classroom style,
              and discover whether Pre-IGCSE, Edexcel (4MA1 / 4XMA1), or Cambridge (0580 / 0980)
              fits best.
            </p>
          </div>
          <span className="px-3.5 py-1.5 rounded-full text-xs font-black bg-[#EEF4FA] text-[#163252] border border-[#B8CCE0] shrink-0">
            100% FREE
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 mb-7">
          {TAKEAWAYS.map((item) => (
            <div
              key={item.num}
              className="bg-white/80 rounded-2xl p-4 border border-[#DCE5F0] flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <span
                  className={`inline-flex items-center justify-center w-8 h-8 rounded-xl border text-sm font-black ${item.tintBg}`}
                >
                  {item.num}
                </span>
                <h3 className="text-sm font-bold text-[#13294B]">{item.title}</h3>
                <p className="text-xs text-[#355070] leading-relaxed">{item.description}</p>
              </div>
              <div className="pt-2 border-t border-[#DCE6F0] flex items-center gap-1.5 text-[11px] font-bold text-[#163252]">
                <Check size={13} className="text-[#163252] shrink-0" />
                <span>{item.footer}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-[#D3DFEC]">
          <p className="text-xs font-semibold text-[#5b7797]">
            Interactive Video &bull; 30 Minutes &bull; Small Groups / 1-on-1
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onScrollToPortalLogin}
              className="px-4 py-2.5 rounded-full bg-white hover:bg-[#EEF4FA] border border-[#C5D6E8] text-[#163252] text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <MessageCircle size={14} /> Already a Student? Sign In
            </button>
            <button
              type="button"
              onClick={onOpenBookingModal}
              className="px-6 py-3 rounded-full bg-gradient-to-b from-[#214672] to-[#13294B] text-white text-xs sm:text-sm font-bold shadow-[0_4px_0_#0A192F,0_8px_16px_rgba(19,41,75,0.2)] active:translate-y-0.5 inline-flex items-center gap-2 transition cursor-pointer"
            >
              <Calendar size={15} /> Book Free 30-Min Live Demo
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
