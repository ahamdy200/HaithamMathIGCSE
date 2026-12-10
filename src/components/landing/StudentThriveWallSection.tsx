import React, { useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Heart,
  MessageCircleHeart,
  Sparkles,
  Trophy,
  X,
  ZoomIn,
} from 'lucide-react';
import { useDialogFocus } from './useDialogFocus';

type WallCategory = 'all' | 'wins' | 'chats' | 'classroom';

interface StudentWallItem {
  id: string;
  category: Exclude<WallCategory, 'all'>;
  studentName: string;
  tag: string;
  quote: string;
  imageSrc: string;
  imageAlt: string;
  tiltClass: string;
  tapeColor: string;
  featured?: boolean;
}

const BASE = import.meta.env.BASE_URL || '/';

/**
 * Authentic student screenshots and classroom moments.
 * Add new student reviews or grade screenshots here to extend the wall.
 */
const STUDENT_WALL_ITEMS: StudentWallItem[] = [
  {
    id: 'classroom-session',
    category: 'classroom',
    studentName: 'Live Classroom Session',
    tag: 'Real Class Energy',
    quote:
      'Packed sessions, clear board explanations, and an atmosphere where every student feels comfortable asking questions.',
    imageSrc: `${BASE}assets/student-wall/classroom-session.jpg`,
    imageAlt: 'Mr. Haitham Hussein teaching a full classroom of mathematics students',
    tiltClass: 'md:-rotate-0.5',
    tapeColor: 'bg-[#BAE6FD]/90',
    featured: true,
  },
  {
    id: 'edexcel-grade8-197',
    category: 'wins',
    studentName: 'Edexcel Higher Student',
    tag: 'Grade 8 · 197 / 200',
    quote:
      '"Allah ybrk f hdrtk ya mr kolo mn hadrtk walahi" — Scored 197/200 in Mathematics A Higher (101 in 1H, 96 in 2H).',
    imageSrc: `${BASE}assets/student-wall/edexcel-grade8-197.jpg`,
    imageAlt: 'WhatsApp screenshot showing Edexcel Mathematics A Higher Grade 8 with 197 out of 200',
    tiltClass: 'md:rotate-1',
    tapeColor: 'bg-[#FDE68A]/90',
  },
  {
    id: 'roqaya-100',
    category: 'wins',
    studentName: 'Roqaya',
    tag: '100 / 100 Report Card',
    quote:
      '"I received my report card for mathematics Alhamdulliah I scored 100/100 — شكرا جزيلا على كل جهودك معاية السنة دي."',
    imageSrc: `${BASE}assets/student-wall/roqaya-100.jpg`,
    imageAlt: 'WhatsApp message from Roqaya sharing 100 out of 100 on her mathematics report card',
    tiltClass: 'md:-rotate-1',
    tapeColor: 'bg-[#BBF7D0]/90',
  },
  {
    id: 'lilly-understand-math',
    category: 'chats',
    studentName: 'Lilly',
    tag: 'True Understanding',
    quote:
      '"Thank you so much for being the first person to make me understand math ❤️❤️❤️"',
    imageSrc: `${BASE}assets/student-wall/lilly-understand-math.jpg`,
    imageAlt: 'WhatsApp message from Lilly thanking Mr. Haitham for helping her understand math',
    tiltClass: 'md:rotate-0.5',
    tapeColor: 'bg-[#FBCFE8]/90',
  },
  {
    id: 'got-a-star',
    category: 'wins',
    studentName: 'IGCSE Student',
    tag: 'A* Achievement',
    quote:
      '"Hello Mr Haitham ❤️ Got a star because of your efforts, many thanks 😍😍"',
    imageSrc: `${BASE}assets/student-wall/got-a-star.jpg`,
    imageAlt: 'WhatsApp message from student celebrating achieving an A star in math',
    tiltClass: 'md:-rotate-1',
    tapeColor: 'bg-[#FDE68A]/90',
  },
  {
    id: 'yassin-impact',
    category: 'chats',
    studentName: 'Yassin Ruby',
    tag: 'Confidence & Mentorship',
    quote:
      '"You were never just a teacher who explains lessons and leaves... you always knew how to make stressful days easier. Your words and support actually stayed with me."',
    imageSrc: `${BASE}assets/student-wall/yassin-impact.jpg`,
    imageAlt: 'Long heartfelt WhatsApp message from Yassin Ruby about Mr. Haitham’s classes',
    tiltClass: 'md:rotate-1',
    tapeColor: 'bg-[#BAE6FD]/90',
  },
  {
    id: 'paper1-super-easy',
    category: 'wins',
    studentName: 'IGCSE Exam Student',
    tag: 'Exam Pack Hit',
    quote:
      '"Ya mr el emthan kan hlw w geh mn el pack kza question. Paper 1 was super easyyyy."',
    imageSrc: `${BASE}assets/student-wall/paper1-super-easy.jpg`,
    imageAlt: 'WhatsApp message saying Paper 1 was super easy and questions came from the practice pack',
    tiltClass: 'md:-rotate-0.5',
    tapeColor: 'bg-[#BBF7D0]/90',
  },
  {
    id: 'rawann-ol-group',
    category: 'wins',
    studentName: 'Rawann · OL Group',
    tag: 'June 2026 Cohort',
    quote:
      '"You’ve taught me so much... today fl exam geh 2 questions mn embareh, w i did good elhh. Best math teacher walahii ya mr ❤️"',
    imageSrc: `${BASE}assets/student-wall/rawann-ol-group.jpg`,
    imageAlt: 'WhatsApp message from Rawann in OL Group praising Mr. Haitham after her exam',
    tiltClass: 'md:rotate-1',
    tapeColor: 'bg-[#FBCFE8]/90',
  },
  {
    id: 'full-marks-sessions',
    category: 'chats',
    studentName: 'May 2025 Student',
    tag: 'Full Confidence',
    quote:
      '"Akeed ya Mr ma3 hadretak kolo bey2afel kefaya shar7 hadretak ❤️ Will miss your sessions so much."',
    imageSrc: `${BASE}assets/student-wall/full-marks-sessions.jpg`,
    imageAlt: 'WhatsApp message praising Mr. Haitham’s clear explanations and memorable sessions',
    tiltClass: 'md:-rotate-1',
    tapeColor: 'bg-[#BAE6FD]/90',
  },
  {
    id: 'youssef-selfie',
    category: 'classroom',
    studentName: 'Youssef Mo.',
    tag: 'Student-Teacher Bond',
    quote:
      '"Ahsan mister fi el donia... tafdl modarsee tool el 3omr ❤️"',
    imageSrc: `${BASE}assets/student-wall/youssef-selfie.jpg`,
    imageAlt: 'Instagram DM and selfie of Youssef with Mr. Haitham',
    tiltClass: 'md:rotate-0.5',
    tapeColor: 'bg-[#FDE68A]/90',
  },
  {
    id: 'haneen-sessions',
    category: 'chats',
    studentName: 'Haneen',
    tag: 'Memorable Sessions',
    quote:
      '"Best Mr Haitham bgdd missed ur sessions smm... Thank u smm for everything, I will never forget someone like u."',
    imageSrc: `${BASE}assets/student-wall/haneen-sessions.jpg`,
    imageAlt: 'WhatsApp message from Haneen missing Mr. Haitham’s math sessions',
    tiltClass: 'md:-rotate-0.5',
    tapeColor: 'bg-[#FBCFE8]/90',
  },
  {
    id: 'retal-story',
    category: 'chats',
    studentName: 'Retal',
    tag: 'IGCSE Memories',
    quote:
      '"Bgd ahsan mr math missed ur sessions so much ❤️"',
    imageSrc: `${BASE}assets/student-wall/retal-story.jpg`,
    imageAlt: 'Instagram story reply from Retal thanking Mr. Haitham',
    tiltClass: 'md:rotate-1',
    tapeColor: 'bg-[#BAE6FD]/90',
  },
  {
    id: 'exam-two-questions',
    category: 'wins',
    studentName: 'June 2025 Student',
    tag: 'Exam Night Revision',
    quote:
      '"Best math teacher bgdd you’ve taught me so much... today fl exam geh 2 questions mn embareh, w i did good elhh."',
    imageSrc: `${BASE}assets/student-wall/exam-two-questions.jpg`,
    imageAlt: 'WhatsApp message after exam thanking Mr. Haitham for night-before revision',
    tiltClass: 'md:-rotate-1',
    tapeColor: 'bg-[#BBF7D0]/90',
  },
];

const FILTERS: { id: WallCategory; label: string; icon: React.ReactNode }[] = [
  { id: 'all', label: 'All Moments', icon: <Sparkles size={13} /> },
  { id: 'wins', label: 'Exam & Grade Wins', icon: <Trophy size={13} /> },
  { id: 'chats', label: 'Real Student Chats', icon: <MessageCircleHeart size={13} /> },
  { id: 'classroom', label: 'Class Vibes', icon: <Camera size={13} /> },
];

export function StudentThriveWallSection() {
  const [filter, setFilter] = useState<WallCategory>('all');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const visibleItems =
    filter === 'all'
      ? STUDENT_WALL_ITEMS
      : STUDENT_WALL_ITEMS.filter((item) => item.category === filter);

  const featuredClassroom =
    filter === 'all' || filter === 'classroom'
      ? visibleItems.find((item) => item.featured) || null
      : null;
  const wallCards = featuredClassroom
    ? visibleItems.filter((item) => item.id !== featuredClassroom.id)
    : visibleItems;

  const activeItem =
    lightboxIndex !== null && visibleItems[lightboxIndex] ? visibleItems[lightboxIndex] : null;

  const dialogRef = useDialogFocus(Boolean(activeItem), () => setLightboxIndex(null));

  const openLightboxForId = (id: string) => {
    const idx = visibleItems.findIndex((item) => item.id === id);
    if (idx >= 0) setLightboxIndex(idx);
  };

  const stepLightbox = (delta: number) => {
    if (lightboxIndex === null || visibleItems.length === 0) return;
    setLightboxIndex((lightboxIndex + delta + visibleItems.length) % visibleItems.length);
  };

  return (
    <section
      aria-label="What Our Students Say About Us"
      className="px-4 sm:px-6 lg:px-8 py-10 sm:py-14"
    >
      <div className="max-w-6xl mx-auto">
        {/* Heading */}
        <div className="text-center max-w-2xl mx-auto mb-8">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.18em] px-3 py-1 rounded-full bg-[#EEF4FA] text-[#163252] border border-[#C5D6E8] mb-3">
            <Heart size={13} className="text-rose-500" /> Real Screenshots · Zero Filters
          </span>
          <h2 className="text-2xl sm:text-4xl font-bold text-[#13294B] math-serif tracking-tight leading-snug">
            What Our{' '}
            <span className="relative inline-block px-1">
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bg-[#BAE6FD] h-[50%] bottom-1 rounded-[4px] -z-0"
              />
              <span className="relative z-10 text-[#13294B]">Students Say</span>
            </span>{' '}
            About Us
          </h2>
          <p className="text-xs sm:text-sm text-[#355070] mt-3 leading-relaxed">
            Unfiltered WhatsApp messages, report cards, Instagram stories, and real classroom
            moments — click any card to zoom in and read the full story.
          </p>

          {/* Filter Pills */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {FILTERS.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                    active
                      ? 'bg-[#163252] text-white shadow-sm'
                      : 'bg-white text-[#355070] border border-[#D3DFEC] hover:border-[#163252] hover:text-[#163252]'
                  }`}
                >
                  {f.icon}
                  <span>{f.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Non-Formal Pinboard Container */}
        <div className="bg-[#EEF3F9]/85 border border-[#D3DFEC] rounded-[28px] sm:rounded-[34px] p-5 sm:p-8 shadow-sm">
          {/* Featured Real Classroom Banner */}
          {featuredClassroom && (
            <div
              role="button"
              tabIndex={0}
              onClick={() => openLightboxForId(featuredClassroom.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openLightboxForId(featuredClassroom.id);
                }
              }}
              className="group relative bg-white border border-[#D3DFEC] rounded-3xl p-4 sm:p-5 mb-7 shadow-sm hover:shadow-lg transition-all duration-300 cursor-pointer grid grid-cols-1 md:grid-cols-12 gap-5 items-center"
            >
              <div className="md:col-span-6 relative overflow-hidden rounded-2xl border border-[#DCE5F0] bg-[#13294B]">
                <img
                  src={featuredClassroom.imageSrc}
                  alt={featuredClassroom.imageAlt}
                  loading="lazy"
                  className="w-full h-56 sm:h-64 object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                />
                <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-black/65 text-white backdrop-blur-xs">
                  <ZoomIn size={12} /> View Photo
                </span>
              </div>
              <div className="md:col-span-6 space-y-3 text-left">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider px-3 py-1 rounded-full bg-[#EEF4FA] text-[#163252] border border-[#C5D6E8]">
                  <Camera size={12} /> {featuredClassroom.tag}
                </span>
                <h3 className="text-xl sm:text-2xl font-bold text-[#13294B] math-serif leading-snug">
                  A Classroom Where Students Actually Enjoy Solving Math
                </h3>
                <p className="text-xs sm:text-sm text-[#355070] leading-relaxed">
                  {featuredClassroom.quote}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]">
                    100 / 100 Report Cards
                  </span>
                  <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]">
                    Grade 8 · 197 / 200 Edexcel
                  </span>
                  <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]">
                    A* &amp; Star Results
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Non-Formal Polaroid / Scrapbook Masonry Wall */}
          <div className="columns-1 sm:columns-2 lg:columns-3 gap-5 space-y-5">
            {wallCards.map((item) => (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => openLightboxForId(item.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openLightboxForId(item.id);
                  }
                }}
                className={`break-inside-avoid group relative bg-white border border-[#D3DFEC] rounded-2xl p-3.5 shadow-sm hover:shadow-xl hover:rotate-0 hover:-translate-y-1 transition-all duration-300 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#163252] ${item.tiltClass}`}
              >
                {/* Decorative Washi Tape */}
                <span
                  aria-hidden="true"
                  className={`absolute -top-2 left-1/2 -translate-x-1/2 w-14 h-3.5 rounded-xs ${item.tapeColor} shadow-2xs pointer-events-none`}
                />

                {/* Screenshot Frame */}
                <div className="relative overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#0F172A]">
                  <img
                    src={item.imageSrc}
                    alt={item.imageAlt}
                    loading="lazy"
                    className="w-full max-h-72 object-cover object-top transition-transform duration-500 group-hover:scale-[1.02]"
                  />
                  <span className="absolute bottom-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-black/70 text-white">
                    <ZoomIn size={11} /> Zoom
                  </span>
                </div>

                {/* Caption */}
                <div className="mt-3 space-y-1.5 text-left">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#13294B]">
                      {item.studentName}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EEF4FA] text-[#163252] border border-[#D3DFEC] shrink-0">
                      {item.tag}
                    </span>
                  </div>
                  <p className="text-xs text-[#355070] leading-relaxed">{item.quote}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Space for Future Stories */}
          <div className="mt-7 pt-5 border-t border-[#D3DFEC] flex flex-wrap items-center justify-between gap-3 text-xs text-[#355070]">
            <span>
              <strong className="text-[#13294B]">New exam wins added every session</strong> — real
              screenshots shared by Cambridge &amp; Edexcel students.
            </span>
            <span className="inline-flex items-center gap-1.5 font-bold text-[#163252]">
              <Sparkles size={13} className="text-[#2563EB]" /> Click any screenshot above to read
              in full size
            </span>
          </div>
        </div>
      </div>

      {/* Click-to-Zoom Lightbox */}
      {activeItem && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setLightboxIndex(null)}
          ref={dialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={activeItem.studentName}
        >
          <div
            className="w-full max-w-2xl bg-[#F7F6F2] border-2 border-[#C5D6E8] rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#163252] text-white px-5 py-3.5 flex items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-[#7DD3FC]">
                  {activeItem.tag}
                </span>
                <h3 className="text-base sm:text-lg font-bold math-serif">
                  {activeItem.studentName}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => stepLightbox(-1)}
                  aria-label="Previous student moment"
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition cursor-pointer"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => stepLightbox(1)}
                  aria-label="Next student moment"
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition cursor-pointer"
                >
                  <ChevronRight size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxIndex(null)}
                  aria-label="Close photo viewer"
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-5 space-y-3">
              <div className="bg-[#0F172A] rounded-2xl overflow-hidden border border-[#D3DFEC] flex items-center justify-center max-h-[65vh]">
                <img
                  src={activeItem.imageSrc}
                  alt={activeItem.imageAlt}
                  className="max-h-[65vh] w-auto object-contain"
                />
              </div>
              <p className="text-xs sm:text-sm text-[#13294B] leading-relaxed bg-white rounded-xl border border-[#D3DFEC] px-4 py-3">
                {activeItem.quote}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
