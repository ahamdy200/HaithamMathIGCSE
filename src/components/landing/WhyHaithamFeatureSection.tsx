import { useDialogFocus } from './useDialogFocus';
import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  ClipboardCheck,
  Clock,
  Lightbulb,
  Sparkles,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { DemoTrackId } from './GuestDemoTestModal';
import { LessonSketchSvg } from '../LessonSketchSvg';

interface FeatureCardDef {
  id: string;
  delayMs: number;
  icon: LucideIcon;
  title: string;
  subtitle: string;
  description: string;
  isDemoDirect?: boolean;
  previewBadge?: string;
  previewHeadline?: string;
  previewBody?: string;
  previewBullets?: string[];
  sketchTopic?: string;
}

const FEATURES: FeatureCardDef[] = [
  {
    id: 'expert-teaching',
    delayMs: 200,
    icon: Lightbulb,
    title: 'Expert Teaching & Clear Explanations',
    subtitle: 'Understand the Logic, Not Just Formulas',
    description:
      'Complex concepts broken down step-by-step with practical examples and exam-style practice that build lasting confidence.',
    previewBadge: 'Concept-First Teaching',
    previewHeadline: 'Clarity Before Speed — Every Topic Clicks',
    previewBody:
      'Mr. Haitham explains complicated mathematical ideas in a simple, structured way so students understand the logic behind every rule instead of memorising blindly.',
    previewBullets: [
      'Structured unit-by-unit explanations with video & annotated notes',
      'Practical worked examples bridging basics to IGCSE exam questions',
      'Turns math anxiety into calm, step-by-step confidence',
    ],
    sketchTopic: 'quadratic equations algebra',
  },
  {
    id: 'continuous-followup',
    delayMs: 350,
    icon: ClipboardCheck,
    title: 'Continuous Follow-Up & Progress',
    subtitle: 'Every Homework & Quiz Tracked',
    description:
      'Consistent monitoring of homework, quizzes, and assignments spots weak areas early and keeps every student on track.',
    previewBadge: 'Personalised Tracking',
    previewHeadline: 'No Student Falls Behind Unnoticed',
    previewBody:
      'Every uploaded homework spread, quiz, and monthly exam is checked step-by-step by AI + Mr. Haitham’s team to pinpoint exact gaps and deliver individual feedback.',
    previewBullets: [
      'Consistent follow-up on homework, quizzes, and class assignments',
      'Pinpoints method marks (M1) vs accuracy gaps (A1) early',
      'Individual guidance tailored to each student’s performance',
    ],
    sketchTopic: 'statistics histogram probability',
  },
  {
    id: 'support-24-7',
    delayMs: 500,
    icon: Clock,
    title: '24/7 Learning Assistance',
    subtitle: 'Support Whenever Questions Come Up',
    description:
      'Round-the-clock guidance outside lesson hours so students can ask questions anytime and never feel stuck alone.',
    previewBadge: 'Always-On Support',
    previewHeadline: 'Help Outside Lesson Hours — Day or Night',
    previewBody:
      'Learning doesn’t stop when the live session ends. Students can ask questions, review worked steps, and get extra explanations whenever they hit a tough problem.',
    previewBullets: [
      '24/7 study & homework assistance when students face difficulties',
      'Extra explanations and guided hints outside class hours',
      'A supportive environment where no student feels left behind',
    ],
    sketchTopic: 'trigonometry sine cosine',
  },
  {
    id: 'exam-excellence',
    delayMs: 650,
    icon: Award,
    title: 'Exam Excellence & Math Skills',
    subtitle: 'Cambridge & Edexcel Mastery',
    description:
      'Sharpen problem-solving, logical reasoning, accuracy, and time management for Cambridge (0580/0980) and Edexcel (4MA1/4XMA1).',
    previewBadge: 'Exam Technique & Reasoning',
    previewHeadline: 'Built for A* / Grade 8–9 Exam Performance',
    previewBody:
      'Beyond syllabus coverage, students train on classified past-paper packs to master exam timing, avoid common traps, and present clear method marks.',
    previewBullets: [
      'Full preparation for Cambridge & Pearson Edexcel examinations',
      'Builds analytical thinking, logical reasoning, and problem-solving',
      'Focused drills on accuracy, pacing, and avoiding common mistakes',
    ],
    sketchTopic: 'circle theorem geometry',
  },
  {
    id: 'parents-course',
    delayMs: 800,
    icon: Users,
    title: "Parents' Course & Instant Updates",
    subtitle: 'Clear Partnership With Home',
    description:
      'A dedicated course for parents plus instant communication and verified progress updates to support your child at home.',
    previewBadge: 'Parent Partnership',
    previewHeadline: 'Informed Parents, Confident Students',
    previewBody:
      'Parents receive a dedicated orientation course explaining the IGCSE journey alongside educator-verified reports and direct communication whenever support is needed.',
    previewBullets: [
      'Dedicated Parents’ Course explaining how to support study at home',
      'Educator-approved weekly reports on marks, strengths, and gaps',
      'Immediate, direct communication whenever guidance is needed',
    ],
    sketchTopic: 'functions graphs coordinate geometry',
  },
];

interface WhyHaithamFeatureSectionProps {
  onStartDemoTest: (track: DemoTrackId) => void;
  onOpenBookingModal: () => void;
}

export function WhyHaithamFeatureSection({
  onStartDemoTest,
  onOpenBookingModal,
}: WhyHaithamFeatureSectionProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [activePreview, setActivePreview] = useState<FeatureCardDef | null>(null);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.05, rootMargin: '100px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const dialogRef = useDialogFocus(Boolean(activePreview), () => setActivePreview(null));

  return (
    <section
      ref={sectionRef}
      aria-label="Why Mr. Haitham's SMART WAY"
      className="px-4 sm:px-6 lg:px-8 py-12 sm:py-16"
    >
      <div className="max-w-6xl mx-auto">
        <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-12">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.18em] px-3 py-1 rounded-full bg-[#EEF4FA] text-[#163252] border border-[#C5D6E8] mb-3">
            <BookOpen size={13} /> Inside The Learning Studio
          </span>
          <h2
            className={`text-2xl sm:text-4xl font-bold text-[#13294B] math-serif tracking-tight leading-snug ${
              visible ? 'anim-why-heading' : 'opacity-0'
            }`}
          >
            Why Students Thrive with{' '}
            <span className="relative inline-block px-1">
              <span
                aria-hidden="true"
                className={`absolute inset-x-0 bg-[#BAE6FD] h-[52%] bottom-1 rounded-[4px] -z-0 ${
                  visible ? 'anim-why-highlight' : ''
                }`}
              />
              <span className="relative z-10 text-[#13294B]">Mr. Haitham</span>
            </span>
          </h2>
          <p className="text-xs sm:text-sm text-[#355070] mt-3 leading-relaxed">
            With Mr. Haitham Hussein, students don&apos;t just learn mathematics — they
            understand it, practise it, receive continuous support, and build the confidence
            to achieve their full potential.
          </p>
        </div>

        {/* 3-Column Top Row + Centered 2-Column Bottom Row */}
        <div className="grid grid-cols-1 md:grid-cols-6 gap-5">
          {FEATURES.map((card, index) => {
            const Icon = card.icon;
            const placementClass =
              index < 3
                ? 'md:col-span-2'
                : index === 3
                ? 'md:col-start-2 md:col-span-2'
                : 'md:col-start-4 md:col-span-2';

            const handleActivate = () => {
              if (card.isDemoDirect) {
                onStartDemoTest('full');
              } else {
                setActivePreview(card);
              }
            };

            return (
              <div
                key={card.id}
                role="button"
                tabIndex={0}
                onClick={handleActivate}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleActivate();
                  }
                }}
                style={{ animationDelay: `${card.delayMs}ms` }}
                className={`${placementClass} group why-feature-card bg-[#EEF3F9] border border-[#D3DFEC] rounded-[24px] sm:rounded-[28px] p-6 sm:p-8 cursor-pointer flex flex-col justify-between text-left focus:outline-none focus:ring-2 focus:ring-[#163252] ${
                  visible ? 'anim-why-card' : 'opacity-0'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-5">
                    <div className="w-12 h-12 rounded-2xl bg-[#163252] text-white flex items-center justify-center shadow-sm shrink-0">
                      <Icon size={22} strokeWidth={1.9} />
                    </div>
                    {card.isDemoDirect ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-black uppercase tracking-wider px-3 py-1 rounded-full bg-[#163252] text-white shadow-xs">
                        <span>TRY DEMO</span>
                        <ArrowRight
                          size={12}
                          className="transition-transform duration-200 group-hover:translate-x-0.5"
                        />
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-[#5b7797] group-hover:text-[#163252] inline-flex items-center gap-1 transition">
                        Preview{' '}
                        <ArrowRight
                          size={12}
                          className="transition-transform duration-200 group-hover:translate-x-0.5"
                        />
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg font-bold text-[#13294B] math-serif">{card.title}</h3>
                  <p className="text-xs font-semibold text-[#163252]/80 mt-0.5">{card.subtitle}</p>
                  <p className="text-xs sm:text-sm text-[#355070] mt-2.5 leading-relaxed">
                    {card.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Rich Feature Preview Modal */}
      {activePreview && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-150"
          onClick={() => setActivePreview(null)}
          ref={dialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={activePreview.title}
        >
          <div
            className="w-full max-w-3xl bg-[#F7F6F2] border-2 border-[#C5D6E8] rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#163252] text-white px-6 py-4 flex items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-[#7DD3FC]">
                  {activePreview.previewBadge}
                </span>
                <h3 className="text-lg sm:text-xl font-bold math-serif">
                  {activePreview.previewHeadline}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActivePreview(null)}
                aria-label="Close preview"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                <div className="md:col-span-7 space-y-3">
                  <p className="text-sm text-[#13294B] leading-relaxed">
                    {activePreview.previewBody}
                  </p>
                  <ul className="space-y-2">
                    {(activePreview.previewBullets || []).map((b) => (
                      <li
                        key={b}
                        className="flex items-start gap-2 text-xs text-[#355070] bg-white rounded-xl border border-[#D3DFEC] px-3 py-2"
                      >
                        <Sparkles size={14} className="text-[#163252] shrink-0 mt-0.5" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="md:col-span-5">
                  <LessonSketchSvg
                    topicText={activePreview.sketchTopic || 'Pythagoras Algebra'}
                    variant="hero"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-[#D3DFEC] flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setActivePreview(null);
                    onStartDemoTest('full');
                  }}
                  className="px-4 py-2.5 rounded-full bg-white hover:bg-[#EEF4FA] border border-[#C5D6E8] text-[#163252] text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  Take a Free Demo Test &rarr;
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePreview(null);
                    onOpenBookingModal();
                  }}
                  className="px-5 py-2.5 rounded-full bg-[#163252] hover:bg-[#214266] text-white text-xs font-bold transition shadow-sm"
                >
                  Request a Free Live Demo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
