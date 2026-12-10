import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  ChevronDown,
  Compass,
  GraduationCap,
  Lock,
  Menu,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from './AuthContext';
import { DOMAINS } from './students';
import { COURSES } from './courses';
import { apiUrl, safeParseJson } from '../utils/apiBase';
import { TeacherBioCard } from '../components/TeacherBioCard';
import { HAITHAM_LOGO_SRC } from '../components/TeacherResourceUploadField';
import { WhyHaithamFeatureSection } from '../components/landing/WhyHaithamFeatureSection';
import { StudentThriveWallSection } from '../components/landing/StudentThriveWallSection';
import { FreeDemoPromoSection } from '../components/landing/FreeDemoPromoSection';

import type { DemoTrackId } from '../components/landing/GuestDemoTestModal';

const BookFreeDemoModal = lazy(() => import('../components/landing/BookFreeDemoModal').then((module) => ({ default: module.BookFreeDemoModal })));
const GuestDemoTestModal = lazy(() => import('../components/landing/GuestDemoTestModal').then((module) => ({ default: module.GuestDemoTestModal })));
const PlatformPreviewTour = lazy(() => import('../components/landing/PlatformPreviewTour').then((module) => ({ default: module.PlatformPreviewTour })));
const DiagnosticRunnerModal = lazy(() => import('../components/diagnostic/DiagnosticRunnerModal').then((module) => ({ default: module.DiagnosticRunnerModal })));

import { isTestStudentUsername } from '../utils/portalAuth';
export { isTestStudentUsername };

type LoginPortalTab = 'student' | 'teacher' | 'assistant';

interface LoginPageProps {
  restrictedUnderConstruction?: boolean;
  onBackToUnderConstruction?: () => void;
}

export function LoginPage({
  restrictedUnderConstruction = false,
  onBackToUnderConstruction,
}: LoginPageProps) {
  const { loginWithDirectory } = useAuth();

  useEffect(() => {
    try {
      window.localStorage.removeItem('mr_haitham_demo_bookings');
    } catch {
      // Browsers can restrict access to local storage.
    }
  }, []);

  const [portalTab, setPortalTab] = useState<LoginPortalTab>(
    restrictedUnderConstruction ? 'teacher' : 'student'
  );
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

  // Discovery Header & Modals state
  const headerRef = useRef<HTMLElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const loginCardRef = useRef<HTMLDivElement | null>(null);
  const [demoDropdownOpen, setDemoDropdownOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [bookingModalOpen, setBookingModalOpen] = useState(
    () => !restrictedUnderConstruction && new URLSearchParams(window.location.search).get('demo') === 'request',
  );
  const [demoTestModalOpen, setDemoTestModalOpen] = useState(false);
  const [demoTestTrack, setDemoTestTrack] = useState<DemoTrackId>('full');
  const [tourOpen, setTourOpen] = useState(false);
  const [diagnosticToken, setDiagnosticToken] = useState<string | null>(
    () => new URLSearchParams(window.location.search).get('diagnostic')?.trim() || null,
  );

  const isRegistering =
    !restrictedUnderConstruction && portalTab === 'student' && studentAction === 'register';

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDemoDropdownOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDemoDropdownOpen(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, []);

  const launchDemoTest = (track: DemoTrackId) => {
    setDemoDropdownOpen(false);
    setMobileMenuOpen(false);
    setDemoTestTrack(track);
    setDemoTestModalOpen(true);
  };

  const scrollToLogin = () => {
    setMobileMenuOpen(false);
    loginCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleHeaderMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    const el = headerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    el.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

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
      const trimmedName = fullName.trim();
      const trimmedEmail = regEmail.trim();
      const trimmedPhone = regPhone.trim();
      if (trimmedName.length < 2) {
        setError('Please enter the student full name.');
        setIsSubmitting(false);
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        setError('Please enter a valid parent email address.');
        setIsSubmitting(false);
        return;
      }
      if (trimmedPhone.replace(/\D/g, '').length < 8) {
        setError('Please enter a valid phone / WhatsApp number (at least 8 digits).');
        setIsSubmitting(false);
        return;
      }
      try {
        const selectedCourse = COURSES.find((c) => c.id === regCourseId);
        const res = await fetch(apiUrl('/api/auth/register'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            domain,
            fullName: trimmedName,
            courseId: selectedCourse?.id || regCourseId,
            courseTitle: selectedCourse?.name || regCourseId,
            grade: selectedCourse?.name || 'Year 9',
            email: trimmedEmail,
            phone: trimmedPhone,
          }),
        });
        const parsed = await safeParseJson<any>(res);
        if (!parsed.ok || !parsed.data?.success) {
          setError(parsed.error || parsed.data?.error || 'Could not complete registration.');
        } else {
          setSuccessMsg(
            parsed.data?.message ||
              "Registration submitted! Mr. Haitham will review your request and send login details once approved."
          );
          setFullName('');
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

    if (restrictedUnderConstruction && portalTab === 'student' && !isTestStudentUsername(username)) {
      setIsSubmitting(false);
      setError(
        'Website is under construction. Only educators (Teacher / Assistant) and test student accounts (e.g. Student1) can sign in.'
      );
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
      : restrictedUnderConstruction
      ? {
          title: 'Test Student Check Login',
          subtitle: 'Educator verification only — use a test student username (e.g. Student1, test)',
          badgeBg: 'bg-[#F4F7FB] border-[#DCE5F0] text-[#163252]',
          btnBg: 'bg-[#163252] hover:bg-[#214266]',
          usernamePlaceholder: 'Enter test student username (e.g. Student1)',
          cta: 'Sign In as Test Student',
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

  if (restrictedUnderConstruction) {
    return (
      <div className="min-h-screen min-h-[100dvh] math-paper flex items-center justify-center px-4 py-8">
        <div className="bg-white rounded-3xl shadow-xl border border-[#d3dfec] p-5 sm:p-6 max-w-lg w-full">
          <div className="mb-4 flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold">
              <Lock className="w-3 h-3" /> Educator &amp; Test Access Only
            </span>
            {onBackToUnderConstruction && (
              <button
                type="button"
                onClick={onBackToUnderConstruction}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#163252] hover:underline cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back
              </button>
            )}
          </div>

          <div className="text-center mb-3">
            <div className="inline-flex items-center justify-center mb-2">
              <img
                src={HAITHAM_LOGO_SRC}
                alt="Mr. Haitham Hussien Crest"
                className="w-12 h-12 rounded-xl object-cover shadow-xl ring-2 ring-[#163252]/20 bg-[#163252]"
              />
            </div>
            <h2 className="text-2xl font-bold text-[#163252] math-serif">Math made easy</h2>
            <p className="text-[#5b7797] mt-1 text-sm">
              SMART WAY &bull; mr-haithamhussein.com
            </p>
          </div>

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
              <span>Test Student</span>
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

          <div className={`rounded-xl border px-3.5 py-2.5 mb-4 text-xs ${tabMeta.badgeBg}`}>
            <p className="font-bold">{tabMeta.title}</p>
            <p className="opacity-85 mt-0.5 text-[11px]">{tabMeta.subtitle}</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm flex items-center gap-2">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="restricted-username" className="block text-sm font-medium text-gray-700 mb-1">
                Username
              </label>
              <input
                id="restricted-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition text-gray-900 bg-gray-50 focus:bg-white text-sm"
                placeholder={tabMeta.usernamePlaceholder}
                autoComplete="username"
                required
              />
            </div>

            <div>
              <label htmlFor="restricted-password" className="block text-sm font-medium text-gray-700 mb-1">
                Password
              </label>
              <div className="relative">
                <input
                  id="restricted-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 pr-10 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition text-gray-900 bg-gray-50 focus:bg-white text-sm"
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className={`w-full py-2.5 text-white font-semibold rounded-xl transition shadow-md hover:shadow-lg active:scale-[0.98] disabled:opacity-60 ${tabMeta.btnBg}`}
            >
              {isSubmitting ? 'Signing In...' : tabMeta.cta}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#13294B] flex flex-col">
      {/* 1. Sticky Apple Liquid-Glass Header + Discovery Pills */}
      <header
        ref={headerRef}
        onMouseMove={handleHeaderMouseMove}
        className="apple-glass-header px-4 sm:px-6 lg:px-8"
      >
        <div className="apple-glass-spotlight" aria-hidden="true" />
        <div className="relative z-10 max-w-7xl mx-auto h-16 flex items-center justify-between gap-3">
          {/* Brand Crest */}
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={HAITHAM_LOGO_SRC}
              alt="Mr. Haitham Hussien Crest"
              className="w-10 h-10 rounded-xl object-cover shadow-sm ring-1 ring-[#163252]/20 bg-[#163252] shrink-0"
            />
            <div className="min-w-0">
              <span className="font-bold text-[#13294B] text-sm sm:text-base block truncate math-serif leading-tight">
                Math Made Easy
              </span>
              <span className="text-[11px] text-[#5b7797] block truncate teacher-handwriting">
                SMART WAY &bull; Mr. Haitham Hussien
              </span>
            </div>
          </div>

          {/* Center Desktop Discovery Pills */}
          <div className="hidden lg:flex items-center gap-1.5 xl:gap-2">
            {/* Pill 1: Request a Live Demo */}
            <button
              type="button"
              onClick={() => setBookingModalOpen(true)}
              className="anim-header-pill px-3 py-1.5 rounded-full text-[11px] xl:text-xs font-black bg-[#EEF4FA] hover:bg-[#DCE7F5] border border-[#B8CCE0] text-[#163252] inline-flex items-center gap-1.5 hover:scale-105 active:scale-95 transition cursor-pointer"
            >
              <Calendar size={13} className="anim-calendar-tilt text-[#163252]" />
              <span>Request a Live Demo</span>
              <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full bg-[#163252] text-white">
                LIVE
              </span>
            </button>

            {/* Pill 2: Free Demo Test / Diagnostic Dropdown */}
            <div ref={dropdownRef} className="relative">
              <button
                type="button"
                onClick={() => setDemoDropdownOpen((prev) => !prev)}
                aria-expanded={demoDropdownOpen}
                className="anim-header-pill px-3 py-1.5 rounded-full text-[11px] xl:text-xs font-black bg-[#EEF4FA] hover:bg-[#DCE7F5] border border-[#B8CCE0] text-[#163252] inline-flex items-center gap-1.5 hover:scale-105 active:scale-95 transition cursor-pointer"
              >
                <Compass size={14} className="anim-compass-wiggle text-[#163252]" />
                <span>5-Question Test</span>
                <ChevronDown
                  size={13}
                  className={`transition-transform duration-200 ${demoDropdownOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {demoDropdownOpen && (
                <div className="absolute left-0 mt-2 min-w-[260px] rounded-xl bg-white border border-[#B8CCE0] shadow-xl p-1.5 z-50 animate-in fade-in slide-in-from-top-2 duration-200">
                  <button
                    type="button"
                    onClick={() => launchDemoTest('full')}
                    className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-[#EEF4FA] transition flex items-start justify-between gap-2 cursor-pointer"
                  >
                    <div>
                      <p className="text-xs font-bold text-[#13294B]">Full OL IGCSE Demo Test</p>
                      <p className="text-[11px] text-[#5b7797] mt-0.5">
                        Edexcel 4MA1 &amp; Cambridge 0580 diagnostics
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => launchDemoTest('foundations')}
                    className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-[#EEF4FA] transition flex items-start justify-between gap-2 cursor-pointer"
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        <p className="text-xs font-bold text-[#13294B]">Foundations Demo Test</p>
                        <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full bg-[#163252] text-[#7DD3FC]">
                          NEW
                        </span>
                      </div>
                      <p className="text-[11px] text-[#5b7797] mt-0.5">
                        Year 6–9 Pre-IGCSE readiness check
                      </p>
                    </div>
                  </button>
                </div>
              )}
            </div>

            {/* Animated Hand-Drawn SVG Pointer Arrow (widest desktop viewports) */}
            <div className="hidden min-[1420px]:flex items-center pointer-events-none select-none pl-1">
              <div className="anim-simple-arrow-box">
                <svg width="105" height="34" viewBox="0 0 105 34" fill="none" className="overflow-visible">
                  <text x="6" y="13" fill="#163252" fontSize="11" fontWeight="bold" fontStyle="italic">
                    peek inside! ✏️
                  </text>
                  <path
                    d="M 6 23 C 32 21, 65 24, 96 23"
                    stroke="#1E3D59"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    className="anim-simple-arrow-path"
                  />
                  <path
                    d="M 88 17 L 98 23 L 88 29"
                    stroke="#1E3D59"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="anim-simple-arrow-path"
                  />
                </svg>
              </div>
            </div>

            {/* Pill 3: See How the Portal Works */}
            <button
              type="button"
              onClick={() => setTourOpen(true)}
              className="anim-sneak-peek-pill px-2.5 xl:px-3 py-1.5 rounded-full text-[11px] xl:text-xs font-black text-[#163252] bg-[#EEF4FA] hover:bg-[#DCE7F5] border border-[#B8CCE0] hover:scale-105 active:scale-95 transition-all inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span className="anim-sneak-peek-sparkle inline-flex">
                <Sparkles size={13} className="text-[#2563EB]" />
              </span>
              <span>See How the Portal Works</span>
            </button>
          </div>

          {/* Right Sign-In & Mobile Hamburger */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={scrollToLogin}
              className="px-4 py-2 rounded-full bg-[#163252] hover:bg-[#214266] text-white text-xs font-bold transition shadow-xs cursor-pointer"
            >
              Portal Sign In
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Open discovery menu"
              aria-expanded={mobileMenuOpen}
              className="lg:hidden w-9 h-9 rounded-full bg-white border border-[#C5D6E8] text-[#163252] flex items-center justify-center transition"
            >
              {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>

        {/* Mobile < lg Discovery Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden relative z-10 max-w-7xl mx-auto pb-4 pt-2 border-t border-[#D3DFEC]/80 animate-in slide-in-from-top-2 duration-150">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setBookingModalOpen(true);
                }}
                className="p-2.5 rounded-xl bg-[#EEF4FA] border border-[#B8CCE0] text-[#163252] text-xs font-bold flex items-center gap-1.5 text-left"
              >
                <Calendar size={14} className="shrink-0" />
                <span>Request a Live Demo</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setTourOpen(true);
                }}
                className="p-2.5 rounded-xl bg-[#EEF4FA] border border-[#B8CCE0] text-[#163252] text-xs font-bold flex items-center gap-1.5 text-left"
              >
                <Sparkles size={14} className="text-[#2563EB] shrink-0" />
                <span>Portal Preview</span>
              </button>
              <button
                type="button"
                onClick={() => launchDemoTest('full')}
                className="p-2.5 rounded-xl bg-white border border-[#D3DFEC] text-[#13294B] text-xs font-bold flex items-center gap-1.5 text-left"
              >
                <Compass size={14} className="text-[#163252] shrink-0" />
                <span>OL Demo Test</span>
              </button>
              <button
                type="button"
                onClick={() => launchDemoTest('foundations')}
                className="p-2.5 rounded-xl bg-white border border-[#D3DFEC] text-[#13294B] text-xs font-bold flex items-center gap-1.5 text-left"
              >
                <Compass size={14} className="text-[#163252] shrink-0" />
                <span>Foundations Test</span>
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Public Content + Embedded Portal Login */}
      <main className="flex-1 math-paper">
        {/* Hero Split */}
        <section className="px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12 pb-6">
          <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Editorial Landing Intro */}
            <div className="lg:col-span-6 space-y-6 pt-2">
              <div className="space-y-3">
                <h1 className="text-3xl sm:text-5xl font-bold math-serif text-[#13294B] leading-[1.12] tracking-tight">
                  IGCSE Mathematics Taught Clearly — One Step at a Time.
                </h1>
                <p className="text-sm sm:text-base text-[#355070] leading-relaxed max-w-xl">
                  Learn each topic step by step, submit your handwritten work, and get teacher-reviewed feedback.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setBookingModalOpen(true)}
                  className="px-5 py-3 rounded-full bg-gradient-to-b from-[#214672] to-[#13294B] text-white text-xs sm:text-sm font-bold shadow-[0_4px_0_#0A192F,0_8px_16px_rgba(19,41,75,0.2)] active:translate-y-0.5 inline-flex items-center gap-2 transition cursor-pointer"
                >
                  <Calendar size={15} /> Request a Free Live Demo
                </button>
                <button
                  type="button"
                  onClick={() => setTourOpen(true)}
                  className="px-5 py-3 rounded-full bg-white hover:bg-[#EEF4FA] border-2 border-[#C5D6E8] text-[#163252] text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition cursor-pointer"
                >
                  <Sparkles size={15} className="text-[#2563EB]" /> See How the Portal Works
                </button>
                <button
                  type="button"
                  onClick={() => launchDemoTest('full')}
                  className="px-4 py-2.5 rounded-full bg-[#EEF4FA] hover:bg-[#DCE7F5] border border-[#B8CCE0] text-[#163252] text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  Take the 5-Question Test <ArrowRight size={13} />
                </button>
              </div>

              <TeacherBioCard compact />
            </div>

            {/* Right Column: Student / Teacher / Assistant Portal Sign In Card */}
            <div ref={loginCardRef} id="portal-login" className="lg:col-span-6">
              <div className="bg-white rounded-3xl shadow-xl border border-[#d3dfec] p-5 sm:p-6 max-w-lg mx-auto lg:ml-auto">
                <div className="text-center mb-3">
                  <div className="inline-flex items-center justify-center mb-2">
                    <img
                      src={HAITHAM_LOGO_SRC}
                      alt="Mr. Haitham Hussien Crest"
                      className="w-12 h-12 rounded-xl object-cover shadow-xl ring-2 ring-[#163252]/20 bg-[#163252]"
                    />
                  </div>
                  <h2 className="text-2xl font-bold text-[#163252] math-serif">Math made easy</h2>
                  <p className="text-[#5b7797] mt-1 text-sm">
                    SMART WAY &bull; Cambridge &amp; Edexcel IGCSE Portal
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

                <form onSubmit={handleSubmit} className="space-y-3.5">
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
                        <label htmlFor="reg-fullname" className="block text-sm font-medium text-gray-700 mb-1">
                          Full Name <span className="text-red-500">*</span>
                        </label>
                        <input
                          id="reg-fullname"
                          type="text"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          className="w-full px-4 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-gray-900 bg-gray-50 focus:bg-white text-sm"
                          placeholder="Student full name"
                          autoComplete="name"
                          required
                        />
                      </div>
                      <div>
                        <label htmlFor="reg-course" className="block text-sm font-medium text-gray-700 mb-1">
                          Class / Math Group <span className="text-red-500">*</span>
                        </label>
                        <select
                          id="reg-course"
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
                          <label htmlFor="reg-parent-email" className="block text-xs font-medium text-gray-700 mb-1">
                            Parent Email <span className="text-red-500">*</span>
                          </label>
                          <input
                            id="reg-parent-email"
                            type="email"
                            value={regEmail}
                            onChange={(e) => setRegEmail(e.target.value)}
                            className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs bg-gray-50 focus:bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                            placeholder="parent@example.com"
                            autoComplete="email"
                            required
                          />
                        </div>
                        <div>
                          <label htmlFor="reg-phone" className="block text-xs font-medium text-gray-700 mb-1">
                            Phone / WhatsApp <span className="text-red-500">*</span>
                          </label>
                          <input
                            id="reg-phone"
                            type="tel"
                            value={regPhone}
                            onChange={(e) => setRegPhone(e.target.value)}
                            className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs bg-gray-50 focus:bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                            placeholder="+20 1..."
                            autoComplete="tel"
                            required
                          />
                        </div>
                      </div>
                    </>
                  )}

                  {DOMAINS.length > 1 && (
                    <div>
                      <label htmlFor="login-domain" className="block text-sm font-medium text-gray-700 mb-1">
                        School Domain
                      </label>
                      <select
                        id="login-domain"
                        aria-describedby="login-domain-help"
                        value={domain}
                        onChange={(e) => setDomain(e.target.value)}
                        className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition text-gray-900 bg-gray-50 focus:bg-white text-sm font-medium"
                      >
                        {DOMAINS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                      <p id="login-domain-help" className="mt-1 text-xs text-slate-600">
                        Choose the school domain your teacher gave you when setting up your account.
                      </p>
                    </div>
                  )}

                  {!isRegistering && (
                    <>
                      <div>
                        <label htmlFor="login-username" className="block text-sm font-medium text-gray-700 mb-1">
                          Username
                        </label>
                        <input
                          id="login-username"
                          type="text"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition text-gray-900 bg-gray-50 focus:bg-white text-sm"
                          placeholder={tabMeta.usernamePlaceholder}
                          autoComplete="username"
                          required
                        />
                      </div>

                      <div>
                        <label htmlFor="login-password" className="block text-sm font-medium text-gray-700 mb-1">
                          Password
                        </label>
                        <div className="relative">
                          <input
                            id="login-password"
                            type={showPassword ? 'text' : 'password'}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="w-full px-3.5 pr-10 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition text-gray-900 bg-gray-50 focus:bg-white text-sm"
                            placeholder="Enter your password"
                            autoComplete="current-password"
                            required
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                          >
                            {showPassword ? 'Hide' : 'Show'}
                          </button>
                        </div>
                      </div>
                    </>
                  )}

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

                <p className="mt-3 text-xs text-slate-600">
                  Need your username or password, or waiting for approval? Contact your teacher
                  through your class WhatsApp group.
                </p>
                {/* Undecided Visitor Footer Link */}
                <div className="mt-5 pt-4 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-gray-500">
                    Select <strong className="text-[#163252]">Student</strong>,{' '}
                    <strong className="text-[#163252]">Teacher</strong>, or{' '}
                    <strong className="text-indigo-700">Assistant</strong>.
                  </span>
                  <button
                    type="button"
                    onClick={() => setTourOpen(true)}
                    className="font-bold text-[#163252] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles size={12} className="text-[#2563EB]" /> Still exploring? See How the Portal Works &rarr;
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Feature Grid with Highlighter + Demo Test Card + Preview Modals */}
        <WhyHaithamFeatureSection
          onStartDemoTest={(track) => launchDemoTest(track)}
          onOpenBookingModal={() => setBookingModalOpen(true)}
        />

        {/* 2b. Non-Formal Student Wall of Love & Classroom Moments */}
        <StudentThriveWallSection />

        {/* 3. Free Live Demo Promo Section */}
        <FreeDemoPromoSection
          onOpenBookingModal={() => setBookingModalOpen(true)}
          onScrollToPortalLogin={scrollToLogin}
        />

        {/* Overview Footer */}
        <footer className="px-4 sm:px-6 lg:px-8 pb-10">
          <section
            aria-label="Portal Overview and Curriculum"
            className="max-w-4xl mx-auto bg-white/90 rounded-2xl border border-[#DCE5F0] p-5 text-xs text-slate-600 space-y-2 shadow-xs"
          >
            <h2 className="font-bold text-[#13294B] text-sm math-serif">
              Cambridge &amp; Pearson Edexcel IGCSE Mathematics Learning Studio
            </h2>
            <p className="leading-relaxed">
              Built for Mr. Haitham Hussien&apos;s Year 6 Checkpoint, Year 7, Year 8, Year 9
              Pre-IGCSE, OL Cambridge (0580 / 0980), and Pearson Edexcel International GCSE (Linear
              4MA1 &amp; Modular 4XMA1) cohorts.
            </p>
            <nav aria-label="Explore courses" className="flex flex-wrap gap-x-4 gap-y-2">
              <a className="underline" href={`${import.meta.env.BASE_URL}courses/cambridge/`}>Cambridge IGCSE</a>
              <a className="underline" href={`${import.meta.env.BASE_URL}courses/edexcel/`}>Pearson Edexcel</a>
              <a className="underline" href={`${import.meta.env.BASE_URL}courses/foundations/`}>Lower Secondary and Pre-IGCSE</a>
            </nav>
          </section>
        </footer>
      </main>

      {/* Guest Demo Diagnostic Modal */}
      {demoTestModalOpen && (
        <Suspense fallback={null}>
          <GuestDemoTestModal
            isOpen={demoTestModalOpen}
            initialTrack={demoTestTrack}
            onClose={() => setDemoTestModalOpen(false)}
            onBookLiveDemo={() => setBookingModalOpen(true)}
          />
        </Suspense>
      )}

      {/* Free Live Demo Booking Modal */}
      {bookingModalOpen && (
        <Suspense fallback={null}>
          <BookFreeDemoModal
            isOpen={bookingModalOpen}
            onClose={() => setBookingModalOpen(false)}
          />
        </Suspense>
      )}

      {/* Full-Screen Interactive Platform Preview Tour */}
      {tourOpen && (
        <Suspense fallback={null}>
          <PlatformPreviewTour
            isOpen={tourOpen}
            onClose={() => setTourOpen(false)}
            onBookLiveDemo={() => setBookingModalOpen(true)}
            onStartDemoTest={(track) => launchDemoTest(track)}
          />
        </Suspense>
      )}

      {/* Private Invite-Only Diagnostic Runner */}
      {diagnosticToken && (
        <Suspense fallback={null}>
          <DiagnosticRunnerModal
            token={diagnosticToken}
            onClose={() => {
              setDiagnosticToken(null);
              const url = new URL(window.location.href);
              if (url.searchParams.has('diagnostic')) {
                url.searchParams.delete('diagnostic');
                window.history.replaceState({}, '', url.pathname + url.search + url.hash);
              }
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
