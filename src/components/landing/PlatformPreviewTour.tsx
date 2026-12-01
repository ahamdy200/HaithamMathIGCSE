import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FolderOpen,
  MailCheck,
  Sparkles,
  Video,
} from 'lucide-react';
import { HAITHAM_LOGO_SRC } from '../TeacherResourceUploadField';
import { LessonSketchSvg } from '../LessonSketchSvg';
import type { DemoTrackId } from './GuestDemoTestModal';

interface PlatformPreviewTourProps {
  isOpen: boolean;
  onClose: () => void;
  onBookLiveDemo: () => void;
  onStartDemoTest: (track: DemoTrackId) => void;
}

export function PlatformPreviewTour({
  isOpen,
  onClose,
  onBookLiveDemo,
  onStartDemoTest,
}: PlatformPreviewTourProps) {
  const [selectedPath, setSelectedPath] = useState<'edexcel' | 'cambridge'>('edexcel');

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#F7F6F2] text-[#13294B] flex flex-col overflow-hidden animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-label="Platform Preview Tour — Take a Sneak Peek"
    >
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 bg-[#F7F6F2]/90 backdrop-blur-md border-b border-[#C5D6E8] px-4 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={HAITHAM_LOGO_SRC}
            alt="Mr. Haitham Hussien Crest"
            className="w-10 h-10 rounded-xl object-cover shadow-sm ring-1 ring-[#163252]/20 bg-[#163252] shrink-0"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-bold text-[#13294B] text-sm sm:text-base math-serif truncate">
                Math Made Easy
              </span>
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#EEF4FA] text-[#163252] border border-[#C5D6E8]">
                Preview
              </span>
            </div>
            <p className="text-[11px] text-[#5b7797] truncate teacher-handwriting">
              The Blue Notebook &bull; Student &amp; Parent Tour
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-2xl border-2 border-[#13294B] bg-white hover:bg-[#DCE6F0] active:scale-95 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            <ArrowLeft size={14} /> Back to Website
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onStartDemoTest('full');
            }}
            className="px-3.5 py-2 rounded-2xl bg-[#EEF4FA] hover:bg-[#DCE7F5] border border-[#B8CCE0] text-[#163252] text-xs font-bold transition hidden sm:inline-flex items-center gap-1.5 cursor-pointer"
          >
            Demo Test
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onBookLiveDemo();
            }}
            className="px-4 py-2 rounded-2xl bg-[#163252] hover:bg-[#214266] text-white text-xs font-bold inline-flex items-center gap-1.5 transition shadow-sm cursor-pointer"
          >
            <Calendar size={14} /> Enroll / Book Demo
          </button>
        </div>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 pt-8 sm:pt-12">
        <div className="max-w-4xl mx-auto space-y-10 sm:space-y-14 pb-20">
          {/* Hero Promise Block */}
          <section className="text-center space-y-4">
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#EEF4FA] border border-[#B8CCE0] text-[#163252] text-xs font-black uppercase tracking-wider">
              <Sparkles size={13} className="text-[#2563EB]" /> No Signup Required &bull; Interactive Walkthrough
            </span>
            <h1 className="text-3xl sm:text-5xl font-bold math-serif text-[#13294B] leading-tight tracking-tight">
              Inside Mr. Haitham&apos;s{' '}
              <span className="text-[#163252] underline decoration-[#BAE6FD] decoration-4 underline-offset-4">
                Blue Notebook
              </span>
            </h1>
            <p className="text-sm sm:text-base text-[#355070] max-w-2xl mx-auto leading-relaxed">
              See exactly what your child gets every week: structured lessons and unit folders,
              7-page A3 homework checking against real mark schemes, and educator-approved reports
              for parents.
            </p>
          </section>

          {/* Pillar 1: Realistic Automated Parent Email Report Card + Progression Timeline */}
          <section className="bg-white rounded-3xl border-2 border-[#C5D6E8] p-6 sm:p-9 shadow-sm space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-black uppercase tracking-widest text-[#163252]">
                  Pillar 01 &bull; Parent &amp; Student Clarity
                </span>
                <h2 className="text-xl sm:text-2xl font-bold math-serif text-[#13294B] mt-0.5">
                  Educator-Verified Parent Progress Report
                </h2>
              </div>
              <span className="text-xs font-semibold px-3 py-1 rounded-full bg-[#EEF4FA] text-[#163252] border border-[#B8CCE0] inline-flex items-center gap-1">
                <MailCheck size={14} /> Approved Before Dispatch
              </span>
            </div>

            {/* Realistic Framed Email Preview */}
            <div className="bg-[#EEF3F9] p-4 sm:p-6 rounded-3xl border-2 border-[#C5D6E8] shadow-md space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D3DFEC] pb-3 text-xs">
                <div>
                  <p className="font-bold text-[#13294B]">
                    Weekly Math Report — Youssef Ahmed (OL Edexcel Linear 4MA1)
                  </p>
                  <p className="text-[#5b7797] text-[11px]">
                    From: Mr. Haitham Hussien &lt;portal@haithammath.com&gt; &bull; Verified by Educator
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-white border border-[#D3DFEC] text-[11px] font-bold text-[#163252]">
                  HW Sheet #4 (7 Pages)
                </span>
              </div>

              <div className="bg-[#EEF4FA] border border-[#B8CCE0] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#163252]">
                    Confirmed Homework Mark
                  </p>
                  <p className="text-2xl font-bold text-[#13294B] math-serif">
                    46 / 50 <span className="text-sm font-sans font-bold text-[#163252]">(92% · Grade 9)</span>
                  </p>
                </div>
                <div className="text-xs text-[#355070] space-y-0.5">
                  <p>&bull; Strongest: Surds, Simultaneous Equations</p>
                  <p>&bull; Review Item: Q14(b) Sign Error in Circle Chord Proof</p>
                </div>
              </div>

              <div className="bg-[#F7F6F2] border border-[#D3DFEC] rounded-2xl p-4 text-xs sm:text-sm text-[#13294B] leading-relaxed">
                <span className="font-bold text-[#163252] block mb-1">
                  Mr. Haitham&apos;s Note to Parent:
                </span>
                &ldquo;Youssef completed all 7 pages neatly and earned full method marks (M1) on
                every simultaneous equation problem. Only 4 marks slipped on Q14(b) — we marked the
                exact line in his corrected PDF and linked a 6-minute explanation clip.&rdquo;
              </div>
            </div>

            {/* 4-Step Progression Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { wk: 'Week 1–2', label: 'Baseline Audit', desc: 'Find hidden gaps in algebra & arithmetic' },
                { wk: 'Week 3–6', label: 'Method Habit', desc: 'Earn steady M1/A1 marks on full A3 packs' },
                { wk: 'Week 7–10', label: 'Monthly Exams', desc: 'Timed exam confidence under real rubrics' },
                {
                  wk: 'Exam Target',
                  label: 'Grade 8–9 / A*',
                  desc: 'Consistent mastery & parent peace of mind',
                  highlight: true,
                },
              ].map((step) => (
                <div
                  key={step.wk}
                  className={`rounded-2xl p-3.5 border ${
                    step.highlight
                      ? 'bg-[#EEF4FA] border-2 border-[#163252] text-[#13294B]'
                      : 'bg-[#F7F6F2] border-[#D3DFEC] text-[#13294B]'
                  }`}
                >
                  <span className="text-[10px] font-black uppercase tracking-wider opacity-75">
                    {step.wk}
                  </span>
                  <p className="text-xs sm:text-sm font-bold mt-0.5">{step.label}</p>
                  <p className="text-[11px] opacity-80 mt-1">{step.desc}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Pillar 2: Interactive Two-Pathway Switcher with Bouncing Callout Arrows */}
          <section className="bg-white rounded-3xl border-2 border-[#C5D6E8] p-6 sm:p-9 shadow-sm space-y-6">
            <div className="text-center space-y-2">
              <span className="text-[11px] font-black uppercase tracking-widest text-[#163252]">
                Pillar 02 &bull; Tailored Board Pathways
              </span>
              <h2 className="text-xl sm:text-2xl font-bold math-serif text-[#13294B]">
                Compare Your Child&apos;s IGCSE Pathway
              </h2>
            </div>

            {/* Animated Callout Arrows + Center Badge */}
            <div className="max-w-xl mx-auto space-y-2">
              <div className="flex items-center justify-between gap-2 px-2">
                <button
                  type="button"
                  onClick={() => setSelectedPath('edexcel')}
                  className="flex flex-col items-center gap-1 cursor-pointer group"
                >
                  <span
                    className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border transition ${
                      selectedPath === 'edexcel'
                        ? 'bg-[#163252] text-white border-[#163252]'
                        : 'bg-[#F7F6F2] text-[#5b7797] border-[#D3DFEC]'
                    }`}
                  >
                    {selectedPath === 'edexcel' ? 'Active: Edexcel' : 'Try Edexcel'}
                  </span>
                  <svg
                    width="20"
                    height="15"
                    viewBox="0 0 20 15"
                    fill="none"
                    className={selectedPath === 'edexcel' ? 'anim-path-arrow-bounce text-[#163252]' : 'text-[#9BB5CE]'}
                  >
                    <path
                      d="M 10 1 L 10 12 M 5 7 L 10 13 L 15 7"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>

                <span className="anim-path-guide-pulse text-[11px] font-bold px-3 py-1 rounded-full bg-[#EEF4FA] border border-[#B8CCE0] text-[#163252] inline-flex items-center gap-1">
                  <Sparkles size={12} /> Click to Switch Path
                </span>

                <button
                  type="button"
                  onClick={() => setSelectedPath('cambridge')}
                  className="flex flex-col items-center gap-1 cursor-pointer group"
                >
                  <span
                    className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border transition ${
                      selectedPath === 'cambridge'
                        ? 'bg-[#163252] text-white border-[#163252]'
                        : 'bg-[#F7F6F2] text-[#5b7797] border-[#D3DFEC]'
                    }`}
                  >
                    {selectedPath === 'cambridge' ? 'Active: Cambridge' : 'Try Cambridge'}
                  </span>
                  <svg
                    width="20"
                    height="15"
                    viewBox="0 0 20 15"
                    fill="none"
                    style={{ animationDelay: '0.35s' }}
                    className={selectedPath === 'cambridge' ? 'anim-path-arrow-bounce text-[#163252]' : 'text-[#9BB5CE]'}
                  >
                    <path
                      d="M 10 1 L 10 12 M 5 7 L 10 13 L 15 7"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              </div>

              {/* Segmented Tab Control */}
              <div className="bg-[#F7F6F2] p-1 rounded-2xl border border-[#C5D6E8] grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => setSelectedPath('edexcel')}
                  className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                    selectedPath === 'edexcel'
                      ? 'bg-[#163252] text-white shadow-sm'
                      : 'text-[#355070] hover:bg-white'
                  }`}
                >
                  Pearson Edexcel (4MA1 / 4XMA1)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPath('cambridge')}
                  className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                    selectedPath === 'cambridge'
                      ? 'bg-[#163252] text-white shadow-sm'
                      : 'text-[#355070] hover:bg-white'
                  }`}
                >
                  Cambridge IGCSE (0580 / 0980)
                </button>
              </div>
            </div>

            {/* Active Pathway Content */}
            <div key={selectedPath} className="animate-in fade-in duration-200 space-y-4">
              <div className="rounded-2xl bg-[#EEF4FA] border border-[#B8CCE0] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span>
                  <strong className="text-[#13294B]">Recommended for you:</strong>{' '}
                  {selectedPath === 'edexcel'
                    ? 'Full Higher Tier preparation across Linear 4MA1 (Papers 1H & 2H) and Modular 4XMA1 (Unit 1H & 2H), with calculator fluency.'
                    : 'Extended 0580 / 0980 mastery covering Non-Calculator Paper 2 and Calculator Paper 4, built directly from Cambridge mark schemes.'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center bg-[#F7F6F2] rounded-2xl border border-[#D3DFEC] p-5">
                <div className="md:col-span-7 space-y-3">
                  <h3 className="text-lg font-bold text-[#13294B] math-serif">
                    {selectedPath === 'edexcel'
                      ? 'Pearson Edexcel Higher Tier (Linear & Modular)'
                      : 'Cambridge IGCSE Extended (0580 / 0980)'}
                  </h3>
                  <ul className="space-y-2 text-xs sm:text-sm text-[#355070]">
                    {(selectedPath === 'edexcel'
                      ? [
                          'Separate dedicated study folders for Modular Group 1, Modular Group 2, and Linear 4MA1',
                          '10-Unit progressive curriculum covering Vectors, Differentiation, Series, and Probability',
                          'Monthly Exam diagnostics mapped directly to Grade 9 / Grade 8 boundaries',
                        ]
                      : [
                          'Full training for both Non-Calculator Paper 2 and Extended Paper 4 strategies',
                          'Pre-IGCSE Year 6–9 bridge pathway preparing younger students smoothly',
                          'Worked Model Keys and revision checklists aligned with 0580 / 0980 rubrics',
                        ]
                    ).map((bullet) => (
                      <li key={bullet} className="flex items-start gap-2">
                        <CheckCircle2 size={15} className="text-[#163252] shrink-0 mt-0.5" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="md:col-span-5">
                  <LessonSketchSvg
                    topicText={selectedPath === 'edexcel' ? 'Differentiation Calculus Algebra' : 'Circle Theorem Geometry'}
                    variant="hero"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Pillar 3: 4-Step Routine Grid */}
          <section className="space-y-6">
            <div className="text-center">
              <span className="text-[11px] font-black uppercase tracking-widest text-[#163252]">
                Pillar 03 &bull; Weekly Routine
              </span>
              <h2 className="text-xl sm:text-2xl font-bold math-serif text-[#13294B] mt-1">
                How Each Week Builds Calm Confidence
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  step: '1',
                  icon: Video,
                  title: 'Learn Step by Step',
                  text: 'Attend the live lesson or replay clear explanation clips inside the unit folder.',
                },
                {
                  step: '2',
                  icon: FolderOpen,
                  title: 'Download HW Spread',
                  text: 'Open the matched A3 / PDF homework pack organized cleanly under Unit Sub-Folders.',
                },
                {
                  step: '3',
                  icon: ClipboardCheck,
                  title: 'Submit 7-Page PDF',
                  text: 'Upload your handwritten work; our Studio splits pages and drafts method marks.',
                },
                {
                  step: '4',
                  icon: Award,
                  title: 'Approve & Track',
                  text: 'Mr. Haitham reviews marks, fixes pitfalls, and unlocks your parent progress report.',
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <div
                    key={card.step}
                    className="bg-white p-5 rounded-2xl border border-[#C5D6E8] flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <span className="w-7 h-7 rounded-full bg-[#163252] text-white text-xs font-black flex items-center justify-center">
                          {card.step}
                        </span>
                        <Icon size={18} className="text-[#163252]/70" />
                      </div>
                      <h3 className="text-sm font-bold text-[#13294B]">{card.title}</h3>
                      <p className="text-xs text-[#355070] mt-1.5 leading-relaxed">{card.text}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-4 border-t border-[#C5D6E8] text-center text-xs text-[#5b7797] font-medium">
              <BookOpen size={14} className="inline mr-1.5 text-[#163252]" />
              Everything stays organized in one Blue Notebook portal — from Year 6 foundations to Grade 9 O-Level mastery.
            </div>
          </section>

          {/* Bottom Gradient CTA Banner */}
          <section className="bg-gradient-to-r from-[#13294B] via-[#1B365D] to-[#10253E] text-white p-7 sm:p-10 rounded-3xl shadow-xl border-2 border-[#7DD3FC]/30 space-y-5">
            <div className="max-w-2xl space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-widest text-[#7DD3FC]">
                Ready to See It Live?
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold math-serif">
                Book a Free 30-Minute Live Demo with Mr. Haitham
              </h2>
              <p className="text-xs sm:text-sm text-sky-100/85 leading-relaxed">
                Meet Mr. Haitham with your child, review current level readiness, and walk out with
                the right Cambridge or Edexcel study plan.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onBookLiveDemo();
                }}
                className="px-6 py-3 rounded-2xl bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#13294B] text-xs sm:text-sm font-black transition shadow-md cursor-pointer"
              >
                Book Free 30-Min Live Demo
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartDemoTest('full');
                }}
                className="px-5 py-3 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs sm:text-sm font-bold transition cursor-pointer"
              >
                Try Free Demo Test
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-3 rounded-2xl bg-transparent hover:bg-white/10 text-sky-100 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <ArrowLeft size={14} /> Back to Website Homepage
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* Floating Persistent Return Pill */}
      <div className="fixed bottom-5 left-5 z-40 hidden sm:block">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2.5 rounded-2xl bg-[#13294B] text-white border-2 border-[#C5D6E8] shadow-2xl hover:scale-105 active:scale-95 text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer"
        >
          <ArrowLeft size={14} /> Back to Website Homepage
        </button>
      </div>
    </div>
  );
}
